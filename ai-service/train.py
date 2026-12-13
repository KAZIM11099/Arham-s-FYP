import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import matplotlib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

matplotlib.use("Agg")
import matplotlib.pyplot as plt


ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
MODEL_DIR = ROOT / "models"
REPORT_DIR = ROOT / "reports"
RANDOM_STATE = 42
THRESHOLDS = {"otp": 0.30, "hold": 0.60, "block": 0.85}
FEATURES = {
    "ato": [
        "device_changed",
        "failed_logins_24h",
        "amount_z",
        "is_new_receiver",
    ],
    "scam_receiver": [
        "receiver_complaints",
        "receiver_trust",
        "receiver_age_days",
        "amount_z",
    ],
    "collusion": [
        "pair_txn_count",
        "both_accounts_new",
        "reciprocal_5star_count",
        "receiver_other_senders_count",
    ],
}


def _new_random_forest():
    return RandomForestClassifier(
        n_estimators=300,
        max_depth=8,
        min_samples_leaf=5,
        class_weight="balanced_subsample",
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )


def _load_dataset(path, feature_names):
    data = pd.read_csv(path)
    expected_columns = feature_names + ["is_fraud", "fraud_variant"]
    if data.columns.tolist() != expected_columns:
        raise ValueError(
            f"{path.name} columns must be exactly {expected_columns}; "
            f"found {data.columns.tolist()}"
        )
    if data["is_fraud"].nunique() != 2:
        raise ValueError(f"{path.name} must contain both label classes")
    return data


def _threshold_metrics(labels, probabilities, threshold):
    predictions = (probabilities >= threshold).astype("int64")
    true_negatives, false_positives, _, _ = confusion_matrix(
        labels,
        predictions,
        labels=[0, 1],
    ).ravel()
    negative_count = true_negatives + false_positives
    return {
        "precision": float(precision_score(labels, predictions, zero_division=0)),
        "recall": float(recall_score(labels, predictions, zero_division=0)),
        "false_positive_rate": (
            float(false_positives / negative_count) if negative_count else 0.0
        ),
    }


def _recall_by_variant(labels, predictions, variants):
    recalls = {}
    for variant in sorted(set(variants) - {"none"}):
        mask = (variants == variant) & (labels == 1)
        count = int(mask.sum())
        if count:
            recalls[variant] = {
                "count": count,
                "recall": float(recall_score(labels[mask], predictions[mask])),
            }
    return recalls


def _operational_fpr(probabilities, variants):
    normal_mask = np.asarray(variants) == "none"
    normal_count = int(normal_mask.sum())
    if not normal_count:
        raise ValueError("The test split contains no rows with fraud_variant='none'")
    normal_probabilities = probabilities[normal_mask]
    return {
        "normal_rows": normal_count,
        "fpr_at_0.30": float(np.mean(normal_probabilities >= 0.30)),
        "fpr_at_0.60": float(np.mean(normal_probabilities >= 0.60)),
    }


def _evaluate(model, features, labels, variants):
    probabilities = model.predict_proba(features)[:, 1]
    predictions = (probabilities >= 0.5).astype("int64")
    matrix = confusion_matrix(labels, predictions, labels=[0, 1])
    return {
        "precision_at_0_5": float(precision_score(labels, predictions, zero_division=0)),
        "recall_at_0_5": float(recall_score(labels, predictions, zero_division=0)),
        "f1_at_0_5": float(f1_score(labels, predictions, zero_division=0)),
        "pr_auc": float(average_precision_score(labels, probabilities)),
        "roc_auc": float(roc_auc_score(labels, probabilities)),
        "confusion_matrix_at_0_5": matrix.tolist(),
        "threshold_metrics": {
            "0.30": _threshold_metrics(labels, probabilities, 0.30),
            "0.60": _threshold_metrics(labels, probabilities, 0.60),
            "0.85": _threshold_metrics(labels, probabilities, 0.85),
        },
        "recall_per_fraud_variant_at_0_5": _recall_by_variant(
            np.asarray(labels),
            predictions,
            np.asarray(variants),
        ),
        "probabilities": probabilities,
    }


def _plot_precision_recall(module, labels, lr_probabilities, rf_probabilities):
    figure, axis = plt.subplots(figsize=(7, 5))
    for name, probabilities in (
        ("Baseline logistic regression", lr_probabilities),
        ("Calibrated random forest", rf_probabilities),
    ):
        precision, recall, _ = precision_recall_curve(labels, probabilities)
        score = average_precision_score(labels, probabilities)
        axis.plot(recall, precision, label=f"{name} (AP={score:.3f})")

    axis.set(
        title=f"{module.replace('_', ' ').title()} - Precision-Recall",
        xlabel="Recall",
        ylabel="Precision",
        xlim=(0, 1),
        ylim=(0, 1.02),
    )
    axis.grid(alpha=0.25)
    axis.legend(loc="best")
    figure.tight_layout()
    figure.savefig(REPORT_DIR / f"{module}_precision_recall.png", dpi=150)
    plt.close(figure)


def _plot_confusion_matrix(module, matrix):
    matrix = np.asarray(matrix)
    figure, axis = plt.subplots(figsize=(5, 4))
    image = axis.imshow(matrix, cmap="Blues")
    figure.colorbar(image, ax=axis, label="Transactions")
    axis.set(
        title=f"{module.replace('_', ' ').title()} - RF Confusion Matrix (0.5)",
        xlabel="Predicted label",
        ylabel="Actual label",
        xticks=[0, 1],
        yticks=[0, 1],
        xticklabels=["Normal", "Fraud"],
        yticklabels=["Normal", "Fraud"],
    )
    midpoint = max(float(matrix.max()) / 2, 1)
    for row in range(2):
        for column in range(2):
            axis.text(
                column,
                row,
                str(matrix[row][column]),
                ha="center",
                va="center",
                color="white" if matrix[row][column] > midpoint else "black",
            )
    figure.tight_layout()
    figure.savefig(REPORT_DIR / f"{module}_rf_confusion_matrix.png", dpi=150)
    plt.close(figure)


def _plot_feature_importance(module, feature_names, importances):
    order = np.argsort(importances)
    figure, axis = plt.subplots(figsize=(7, 4.5))
    axis.barh(
        [feature_names[index] for index in order],
        importances[order],
        color="#2878a5",
    )
    axis.set(
        title=f"{module.replace('_', ' ').title()} - RF Feature Importance",
        xlabel="Gini importance",
    )
    axis.grid(axis="x", alpha=0.25)
    figure.tight_layout()
    figure.savefig(REPORT_DIR / f"{module}_feature_importance.png", dpi=150)
    plt.close(figure)


def _format_metric_row(module, model_name, split, metrics):
    threshold_30 = metrics["threshold_metrics"]["0.30"]
    threshold_60 = metrics["threshold_metrics"]["0.60"]
    tn, fp, fn, tp = np.asarray(metrics["confusion_matrix_at_0_5"]).ravel()
    return (
        f"| {module} | {model_name} | {split} "
        f"| {metrics['precision_at_0_5']:.3f} | {metrics['recall_at_0_5']:.3f} "
        f"| {metrics['f1_at_0_5']:.3f} | {metrics['pr_auc']:.3f} "
        f"| {metrics['roc_auc']:.3f} "
        f"| {threshold_30['precision']:.3f} | {threshold_30['recall']:.3f} "
        f"| {threshold_30['false_positive_rate']:.3f} "
        f"| {threshold_60['precision']:.3f} | {threshold_60['recall']:.3f} "
        f"| {threshold_60['false_positive_rate']:.3f} "
        f"| {tn}/{fp}/{fn}/{tp} |"
    )


def _build_operational_impact(metrics_by_module):
    by_module = {
        module: module_metrics["operational_impact"]
        for module, module_metrics in metrics_by_module.items()
    }
    combined = {}
    for threshold, key, description in (
        ("0.30", "fpr_at_0.30", "reaches OTP or higher"),
        ("0.60", "fpr_at_0.60", "reaches hold or higher"),
    ):
        probability_no_flag = 1.0
        for module_values in by_module.values():
            probability_no_flag *= 1.0 - module_values[key]
        combined[threshold] = {
            "description": description,
            "false_positive_rate": float(1.0 - probability_no_flag),
        }
    return {
        "model": "calibrated_rf",
        "normal_row_definition": (
            "fraud_variant == 'none'; the dataset does not retain pre-noise labels"
        ),
        "by_module": by_module,
        "combined_independence_estimate": combined,
        "assumption": (
            "The combined estimate assumes the three module scores are independent."
        ),
    }


def _write_metrics_report(metrics_by_module, operational_impact, warnings):
    lines = [
        "# Synthetic Fraud Model Evaluation",
        "",
        "Threshold metrics use the app thresholds 0.30 (OTP) and 0.60 (hold). "
        "Confusion cells are shown as TN/FP/FN/TP at 0.50.",
        "",
        "| Module | Model | Split | Precision@0.5 | Recall@0.5 | F1@0.5 "
        "| PR-AUC | ROC-AUC | P@0.30 | R@0.30 | FPR@0.30 "
        "| P@0.60 | R@0.60 | FPR@0.60 | TN/FP/FN/TP |",
        "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: "
        "| ---: | ---: | ---: | ---: | ---: | --- |",
    ]

    for module, module_metrics in metrics_by_module.items():
        for model_name, display_name in (
            ("baseline_lr", "Baseline LR"),
            ("calibrated_rf", "Calibrated RF"),
        ):
            for split in ("test", "shifted"):
                lines.append(
                    _format_metric_row(
                        module,
                        display_name,
                        split,
                        module_metrics[model_name][split],
                    )
                )

    lines.extend(["", "## RF Training Cross-Validation", ""])
    lines.extend([
        "| Module | Mean PR-AUC | Std PR-AUC |",
        "| --- | ---: | ---: |",
    ])
    for module, module_metrics in metrics_by_module.items():
        cv = module_metrics["rf_training_cv_pr_auc"]
        lines.append(f"| {module} | {cv['mean']:.3f} | {cv['std']:.3f} |")

    lines.extend(["", "## RF Recall by Fraud Variant at 0.5", ""])
    lines.extend([
        "| Module | Split | Variant | Rows | Recall |",
        "| --- | --- | --- | ---: | ---: |",
    ])
    for module, module_metrics in metrics_by_module.items():
        for split in ("test", "shifted"):
            recalls = module_metrics["calibrated_rf"][split][
                "recall_per_fraud_variant_at_0_5"
            ]
            for variant, values in recalls.items():
                lines.append(
                    f"| {module} | {split} | {variant} "
                    f"| {values['count']} | {values['recall']:.3f} |"
                )

    lines.extend(["", "## RF Fraud Recall at Action Thresholds", ""])
    lines.extend([
        "| Module | Split | Recall@0.30 (OTP) | Recall@0.60 (hold) "
        "| Recall@0.85 (block) |",
        "| --- | --- | ---: | ---: | ---: |",
    ])
    for module, module_metrics in metrics_by_module.items():
        for split in ("test", "shifted"):
            threshold_metrics = module_metrics["calibrated_rf"][split][
                "threshold_metrics"
            ]
            lines.append(
                f"| {module} | {split} "
                f"| {threshold_metrics['0.30']['recall']:.3f} "
                f"| {threshold_metrics['0.60']['recall']:.3f} "
                f"| {threshold_metrics['0.85']['recall']:.3f} |"
            )

    lines.extend(["", "## Operational Impact", ""])
    lines.append(
        "False-positive rates use test-split rows with "
        "`fraud_variant == 'none'` as the normal-row proxy; pre-noise labels "
        "are not stored. The combined estimates assume independence between "
        "the three model scores."
    )
    lines.extend([
        "",
        "| Module | Normal rows | FPR@0.30 (OTP or higher) "
        "| FPR@0.60 (hold or higher) |",
        "| --- | ---: | ---: | ---: |",
    ])
    for module, values in operational_impact["by_module"].items():
        lines.append(
            f"| {module} | {values['normal_rows']} "
            f"| {values['fpr_at_0.30']:.3%} | {values['fpr_at_0.60']:.3%} |"
        )
    combined = operational_impact["combined_independence_estimate"]
    lines.append(
        f"| All three (independence estimate) | N/A "
        f"| {combined['0.30']['false_positive_rate']:.3%} "
        f"| {combined['0.60']['false_positive_rate']:.3%} |"
    )

    lines.extend(["", "## Sanity Warnings", ""])
    if warnings:
        lines.extend(f"- {warning}" for warning in warnings)
    else:
        lines.append("No sanity warnings.")
    lines.append("")
    (REPORT_DIR / "metrics.md").write_text("\n".join(lines), encoding="utf-8")


def train_module(module, feature_names):
    main_path = DATA_DIR / f"{module}_data.csv"
    shifted_path = DATA_DIR / f"{module}_shifted.csv"
    main_data = _load_dataset(main_path, feature_names)
    shifted_data = _load_dataset(shifted_path, feature_names)

    features = main_data.loc[:, feature_names]
    labels = main_data["is_fraud"].astype("int64")
    variants = main_data["fraud_variant"].to_numpy()
    x_train, x_test, y_train, y_test, _, variant_test = train_test_split(
        features,
        labels,
        variants,
        test_size=0.20,
        random_state=RANDOM_STATE,
        stratify=labels,
    )

    baseline_lr = Pipeline([
        ("scaler", StandardScaler()),
        ("classifier", LogisticRegression(
            class_weight="balanced",
            max_iter=1000,
        )),
    ])
    baseline_lr.fit(x_train, y_train)

    cv_folds = StratifiedKFold(
        n_splits=5,
        shuffle=True,
        random_state=RANDOM_STATE,
    )
    cv_scores = cross_val_score(
        _new_random_forest(),
        x_train,
        y_train,
        scoring="average_precision",
        cv=cv_folds,
        n_jobs=1,
    )

    calibrated_rf = CalibratedClassifierCV(
        estimator=_new_random_forest(),
        method="sigmoid",
        cv=5,
    )
    calibrated_rf.fit(x_train, y_train)

    importance_model = _new_random_forest()
    importance_model.fit(x_train, y_train)
    importances = importance_model.feature_importances_

    shifted_features = shifted_data.loc[:, feature_names]
    shifted_labels = shifted_data["is_fraud"].astype("int64")
    shifted_variants = shifted_data["fraud_variant"].to_numpy()
    model_metrics = {}
    probabilities_for_plot = {}
    for model_name, model in (
        ("baseline_lr", baseline_lr),
        ("calibrated_rf", calibrated_rf),
    ):
        test_result = _evaluate(model, x_test, y_test, variant_test)
        shifted_result = _evaluate(
            model,
            shifted_features,
            shifted_labels,
            shifted_variants,
        )
        probabilities_for_plot[model_name] = test_result.pop("probabilities")
        shifted_result.pop("probabilities")
        model_metrics[model_name] = {
            "test": test_result,
            "shifted": shifted_result,
        }

    module_metrics = {
        **model_metrics,
        "rf_training_cv_pr_auc": {
            "fold_scores": [float(score) for score in cv_scores],
            "mean": float(np.mean(cv_scores)),
            "std": float(np.std(cv_scores, ddof=0)),
        },
        "operational_impact": _operational_fpr(
            probabilities_for_plot["calibrated_rf"],
            variant_test,
        ),
    }

    joblib.dump(calibrated_rf, MODEL_DIR / f"{module}_model.joblib")
    joblib.dump(baseline_lr, MODEL_DIR / f"{module}_baseline_lr.joblib")
    _plot_precision_recall(
        module,
        y_test,
        probabilities_for_plot["baseline_lr"],
        probabilities_for_plot["calibrated_rf"],
    )
    _plot_confusion_matrix(
        module,
        module_metrics["calibrated_rf"]["test"]["confusion_matrix_at_0_5"],
    )
    _plot_feature_importance(module, feature_names, importances)

    return module_metrics, {
        feature: float(importance)
        for feature, importance in zip(feature_names, importances)
    }


def _collect_sanity_warnings(metrics_by_module, importances_by_module):
    warnings = []
    for module, importances in importances_by_module.items():
        for feature, importance in importances.items():
            if importance > 0.70:
                warnings.append(
                    f"{module}: {feature} has feature importance {importance:.3f} (>0.70)."
                )

    for module, module_metrics in metrics_by_module.items():
        for model_name in ("baseline_lr", "calibrated_rf"):
            test_auc = module_metrics[model_name]["test"]["pr_auc"]
            shifted_auc = module_metrics[model_name]["shifted"]["pr_auc"]
            if test_auc > 0.995 or shifted_auc > 0.995:
                warnings.append(
                    f"{module} {model_name}: PR-AUC is above 0.995 "
                    f"(test={test_auc:.3f}, shifted={shifted_auc:.3f})."
                )
            if test_auc - shifted_auc > 0.15:
                warnings.append(
                    f"{module} {model_name}: PR-AUC drops by "
                    f"{test_auc - shifted_auc:.3f} on shifted data."
                )
        test_rf_auc = module_metrics["calibrated_rf"]["test"]["pr_auc"]
        shifted_rf_auc = module_metrics["calibrated_rf"]["shifted"]["pr_auc"]
        if shifted_rf_auc > test_rf_auc:
            warnings.append(
                f"{module}: shifted set is not harder than test set "
                f"(RF PR-AUC {shifted_rf_auc:.3f} > {test_rf_auc:.3f})."
            )
    return warnings


def main():
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    metrics_by_module = {}
    importances_by_module = {}

    for module, feature_names in FEATURES.items():
        print(f"Training {module}...")
        module_metrics, module_importances = train_module(module, feature_names)
        metrics_by_module[module] = module_metrics
        importances_by_module[module] = module_importances
        print(
            f"  RF test PR-AUC: {module_metrics['calibrated_rf']['test']['pr_auc']:.3f}; "
            f"shifted PR-AUC: {module_metrics['calibrated_rf']['shifted']['pr_auc']:.3f}"
        )

    warnings = _collect_sanity_warnings(metrics_by_module, importances_by_module)
    operational_impact = _build_operational_impact(metrics_by_module)
    metadata = {
        "version": "1.0.0",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "features": FEATURES,
        "thresholds": THRESHOLDS,
        "metrics": metrics_by_module,
        "operational_impact": operational_impact,
        "importances": importances_by_module,
        "notes": [
            "One separate model is trained for each fraud module.",
            "fraud_variant is metadata for evaluation only and is never a model feature.",
            "All data is simulated; scores do not establish performance on real fraud.",
            "Threshold calibration reflects the app's 0.30, 0.60, and 0.85 action cutoffs.",
            "Operational combined FPR estimates assume independent module scores.",
        ],
        "sanity_warnings": warnings,
    }
    (MODEL_DIR / "model_meta.json").write_text(
        json.dumps(metadata, indent=2),
        encoding="utf-8",
    )
    report_metrics = {
        "version": metadata["version"],
        "trained_at": metadata["trained_at"],
        "thresholds": THRESHOLDS,
        "modules": metrics_by_module,
        "operational_impact": operational_impact,
        "importances": importances_by_module,
        "sanity_warnings": warnings,
    }
    (REPORT_DIR / "metrics.json").write_text(
        json.dumps(report_metrics, indent=2),
        encoding="utf-8",
    )
    _write_metrics_report(metrics_by_module, operational_impact, warnings)

    print("\nRandom Forest summary:")
    print("| Module | Test PR-AUC | Test ROC-AUC | Test F1 | Shifted PR-AUC | Shifted ROC-AUC | Shifted F1 |")
    print("| --- | ---: | ---: | ---: | ---: | ---: | ---: |")
    for module, module_metrics in metrics_by_module.items():
        test = module_metrics["calibrated_rf"]["test"]
        shifted = module_metrics["calibrated_rf"]["shifted"]
        print(
            f"| {module} | {test['pr_auc']:.3f} | {test['roc_auc']:.3f} "
            f"| {test['f1_at_0_5']:.3f} | {shifted['pr_auc']:.3f} "
            f"| {shifted['roc_auc']:.3f} | {shifted['f1_at_0_5']:.3f} |"
        )
    print("\nOperational impact (calibrated RF, test split):")
    print("| Module | Normal rows | FPR@0.30 (OTP+) | FPR@0.60 (hold+) |")
    print("| --- | ---: | ---: | ---: |")
    for module, values in operational_impact["by_module"].items():
        print(
            f"| {module} | {values['normal_rows']} "
            f"| {values['fpr_at_0.30']:.3%} | {values['fpr_at_0.60']:.3%} |"
        )
    combined = operational_impact["combined_independence_estimate"]
    print(
        f"| All three (independence estimate) | N/A "
        f"| {combined['0.30']['false_positive_rate']:.3%} "
        f"| {combined['0.60']['false_positive_rate']:.3%} |"
    )
    print("Combined estimates assume independent module scores.")
    print("\nSanity warnings:")
    if warnings:
        for warning in warnings:
            print(f"WARNING: {warning}")
    else:
        print("None.")
    print(f"\nDetailed metrics and charts are in {REPORT_DIR}.")


if __name__ == "__main__":
    main()
