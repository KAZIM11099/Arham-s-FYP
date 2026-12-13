import argparse
import json
import logging
import os
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from dotenv import load_dotenv

import train
from registry import (
    MODEL_DIR,
    bump_minor_version,
    ensure_registry,
    load_version_artifacts,
    read_registry,
    write_registry,
)


ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
REPORT_DIR = ROOT / "reports"
CONFIG_PATH = ROOT / "retrain_config.json"
DEFAULT_CONFIG = {
    "minimum_labels": 20,
    "minimum_per_class": 5,
    "admin_sample_weight": 5.0,
    "original_pr_auc_drop": 0.01,
    "shifted_pr_auc_drop": 0.015,
    "fpr_rise": 0.01,
    "admin_holdout_pr_auc_drop": 0.0,
    "admin_holdout_seed": 777,
}
ADMIN_HOLDOUT_EVIDENCE_MIN_ROWS = 20
logger = logging.getLogger("uvicorn.error")
load_dotenv(ROOT / ".env")


def load_config(overrides=None):
    config = dict(DEFAULT_CONFIG)
    if CONFIG_PATH.exists():
        config.update(json.loads(CONFIG_PATH.read_text(encoding="utf-8")))
    if os.getenv("RETRAIN_MIN_LABELS"):
        config["minimum_labels"] = int(os.environ["RETRAIN_MIN_LABELS"])
    if os.getenv("RETRAIN_MIN_PER_CLASS"):
        config["minimum_per_class"] = int(os.environ["RETRAIN_MIN_PER_CLASS"])
    if overrides:
        config.update(overrides)
    return config


def next_available_version(parent, model_dir, registry):
    existing_versions = {
        entry.get("version")
        for entry in registry.get("versions", [])
        if isinstance(entry, dict)
    }
    version = bump_minor_version(parent)
    versions_dir = Path(model_dir) / "versions"
    while (
        version in existing_versions
        or (versions_dir / version).exists()
    ):
        version = bump_minor_version(version)
    return version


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


def _evaluate(model, features, labels):
    probabilities = model.predict_proba(features)[:, 1]
    predictions = (probabilities >= 0.5).astype("int64")
    return {
        "pr_auc": float(average_precision_score(labels, probabilities)),
        "roc_auc": float(roc_auc_score(labels, probabilities)),
        "precision_at_0_5": float(precision_score(labels, predictions, zero_division=0)),
        "recall_at_0_5": float(recall_score(labels, predictions, zero_division=0)),
        "f1_at_0_5": float(f1_score(labels, predictions, zero_division=0)),
        "threshold_metrics": {
            "0.30": _threshold_metrics(labels, probabilities, 0.30),
            "0.60": _threshold_metrics(labels, probabilities, 0.60),
            "0.85": _threshold_metrics(labels, probabilities, 0.85),
        },
    }


def evaluate_gate(active_metrics, candidate_metrics, config):
    reasons = []
    improvements = []
    retrained_modules = config.get("retrained_modules")
    if retrained_modules is None:
        retrained_modules = [
            module
            for module, values in candidate_metrics.items()
            if values.get("retrained")
        ]
    if not retrained_modules:
        return {
            "eligible": False,
            "reasons": ["No module had enough valid labels to train a candidate model."],
            "improvements": [],
        }

    checks = (
        ("original_test", "pr_auc", config["original_pr_auc_drop"]),
        ("shifted", "pr_auc", config["shifted_pr_auc_drop"]),
    )
    fpr_checks = ("original_test", "shifted")
    for module in retrained_modules:
        active = active_metrics[module]
        candidate = candidate_metrics[module]
        for split, metric, tolerance in checks:
            active_value = active[split][metric]
            candidate_value = candidate[split][metric]
            difference = candidate_value - active_value
            if difference < -tolerance:
                reasons.append(
                    f"{module}: {split.replace('_', ' ')} PR-AUC dropped "
                    f"{abs(difference):.3f}, beyond the {tolerance:.3f} limit."
                )
            elif difference > 0:
                improvements.append(
                    f"{module}: {split.replace('_', ' ')} PR-AUC improved by {difference:.3f}."
                )

        for split in fpr_checks:
            for threshold in ("0.30", "0.60"):
                active_value = active[split]["threshold_metrics"][threshold][
                    "false_positive_rate"
                ]
                candidate_value = candidate[split]["threshold_metrics"][threshold][
                    "false_positive_rate"
                ]
                difference = candidate_value - active_value
                if difference > config["fpr_rise"]:
                    reasons.append(
                        f"{module}: false-positive rate at {threshold} rose "
                        f"{difference:.3f} on {split.replace('_', ' ')}, "
                        f"beyond the {config['fpr_rise']:.3f} limit."
                    )
                elif difference < 0:
                    improvements.append(
                        f"{module}: false-positive rate at {threshold} fell "
                        f"{abs(difference):.3f} on {split.replace('_', ' ')}."
                    )

        active_holdout = active.get("admin_holdout")
        candidate_holdout = candidate.get("admin_holdout")
        if active_holdout and candidate_holdout:
            difference = candidate_holdout["pr_auc"] - active_holdout["pr_auc"]
            tolerance = config["admin_holdout_pr_auc_drop"]
            if difference < -tolerance:
                reasons.append(
                    f"{module}: admin-holdout PR-AUC dropped "
                    f"{abs(difference):.3f}, beyond the {tolerance:.3f} limit."
                )
            elif (
                difference > 0
                and active.get("admin_holdout_rows") is not None
                and active["admin_holdout_rows"] < ADMIN_HOLDOUT_EVIDENCE_MIN_ROWS
            ):
                pass
            elif difference > 0:
                improvements.append(
                    f"{module}: admin-holdout PR-AUC improved by {difference:.3f}."
                )

    return {
        "eligible": not reasons,
        "reasons": reasons,
        "improvements": improvements,
    }


def _empty_source_counts():
    return {"fraud": 0, "genuine": 0, "total": 0}


def _count_sources(labels):
    result = {
        "admin": _empty_source_counts(),
        "simulated_demo": _empty_source_counts(),
    }
    for _, row in labels.iterrows():
        source = row["source"]
        if source not in result:
            continue
        group = result[source]
        group["fraud" if int(row["label"]) == 1 else "genuine"] += 1
        group["total"] += 1
    return result


def _read_admin_labels(path, feature_names):
    expected = feature_names + ["label", "source", "decided_on", "ref"]
    if not path.exists():
        return pd.DataFrame(columns=expected)
    labels = pd.read_csv(path)
    if labels.columns.tolist() != expected:
        raise ValueError(f"{path.name} has an unexpected or unsafe column set")
    labels = labels.copy()
    for name in feature_names:
        labels[name] = pd.to_numeric(labels[name], errors="coerce")
    labels["label"] = pd.to_numeric(labels["label"], errors="coerce")
    numeric = labels[feature_names + ["label"]].to_numpy(dtype=float)
    if not np.isfinite(numeric).all() or not labels["label"].isin([0, 1]).all():
        raise ValueError(f"{path.name} contains missing or invalid numeric values")
    if not labels["source"].isin(["admin", "simulated_demo"]).all():
        raise ValueError(f"{path.name} contains an unsupported label source")
    return labels


def _admin_split(labels, feature_names, seed):
    x = labels.loc[:, feature_names]
    y = labels["label"].astype("int64")
    x_train, x_holdout, y_train, y_holdout = train_test_split(
        x,
        y,
        test_size=0.25,
        random_state=seed,
        stratify=y,
    )
    if min(int((y_holdout == 0).sum()), int((y_holdout == 1).sum())) < 4:
        return x, y, None, None, labels
    train_indexes = x_train.index
    return (
        x_train,
        y_train,
        x_holdout,
        y_holdout,
        labels.loc[train_indexes],
    )


def _format_counts(counts):
    return (
        f"admin fraud/genuine {counts['admin']['fraud']}/{counts['admin']['genuine']}; "
        f"simulated demo fraud/genuine "
        f"{counts['simulated_demo']['fraud']}/{counts['simulated_demo']['genuine']}"
    )


def _write_report(
    path,
    version,
    parent,
    admin_sample_weight,
    gate,
    module_reports,
    available_counts,
    labels_used,
):
    lines = [
        f"# Candidate Model Retraining Report: {version}",
        "",
        f"- Parent active version: `{parent}`",
        f"- Candidate version: `{version}`",
        f"- Admin label sample weight: `{admin_sample_weight:g}`",
        f"- Created: `{datetime.now(timezone.utc).isoformat()}`",
        "",
        "## Candidate versus active metrics",
        "",
        "| Module | Split | Model | PR-AUC | ROC-AUC | FPR @ 0.30 | FPR @ 0.60 | Recall @ 0.30 | Recall @ 0.60 |",
        "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for module, report in module_reports.items():
        for split in ("original_test", "shifted", "admin_holdout"):
            active = report["active"].get(split)
            candidate = report["candidate"].get(split)
            if not active or not candidate:
                continue
            split_label = split.replace("_", " ")
            if split == "admin_holdout":
                holdout_rows = report.get("admin_holdout_rows", 0)
                split_label = f"admin holdout (n={holdout_rows})"
                if 0 < holdout_rows < ADMIN_HOLDOUT_EVIDENCE_MIN_ROWS:
                    split_label += "; indicative only (fewer than 20 rows)"
            for model_name, metrics in (("Active", active), ("Candidate", candidate)):
                threshold_30 = metrics["threshold_metrics"]["0.30"]
                threshold_60 = metrics["threshold_metrics"]["0.60"]
                lines.append(
                    f"| {module} | {split_label} | {model_name} "
                    f"| {metrics['pr_auc']:.3f} | {metrics['roc_auc']:.3f} "
                    f"| {threshold_30['false_positive_rate']:.3%} "
                    f"| {threshold_60['false_positive_rate']:.3%} "
                    f"| {threshold_30['recall']:.3f} | {threshold_60['recall']:.3f} |"
                )
    lines.extend(["", "## Labels and module status", ""])
    lines.extend([
        "| Module | Available labels | Labels used for training | Status |",
        "| --- | --- | --- | --- |",
    ])
    for module, report in module_reports.items():
        state = "retrained" if report["retrained"] else "not enough labels; copied active model"
        lines.append(
            f"| {module} | {_format_counts(available_counts[module])} "
            f"| {_format_counts(labels_used[module])} | {state} |"
        )
    lines.extend(["", "## Safety gate", ""])
    lines.append(f"**Eligible to promote:** {'Yes' if gate['eligible'] else 'No'}")
    if gate["reasons"]:
        lines.extend(f"- {reason}" for reason in gate["reasons"])
    if gate["improvements"]:
        lines.extend(["", "Improvements:"])
        lines.extend(f"- {improvement}" for improvement in gate["improvements"])
    if not gate["reasons"] and not gate["improvements"]:
        lines.append("All required metrics remained within the configured safety limits.")
    lines.extend([
        "",
        "## Limitations",
        "",
        "Admin decisions can have selection bias because only reviewed Transactions receive labels. "
        "The number of reviewed labels may be small, and a safety gate cannot establish real-world "
        "fraud accuracy. Admin holdouts below 20 rows are labeled indicative only; the configured "
        "holdout safety check still applies, but a small holdout is not evidence of model quality. "
        "Any simulated demo labels used here are explicitly marked and are only for demonstrating "
        "the training workflow; the original simulated training data remains part of every run.",
        "",
    ])
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def run_retrain(job_id, config):
    settings = load_config(config)
    model_dir = Path(settings.get("model_dir", MODEL_DIR))
    data_dir = Path(settings.get("data_dir", DATA_DIR))
    report_dir = Path(settings.get("report_dir", REPORT_DIR))
    registry = ensure_registry(model_dir)
    parent = registry["active"]
    active_dir = model_dir / "versions" / parent
    active_models, _, active_metadata = load_version_artifacts(
        model_dir,
        parent,
    )

    comparisons = {}
    module_reports = {}
    available_counts = {}
    labels_used = {}
    candidate_models = {}
    trained_modules = []

    for module in train.FEATURES:
        feature_names = train.FEATURES[module]
        main_data = train._load_dataset(data_dir / f"{module}_data.csv", feature_names)
        shifted_data = train._load_dataset(
            data_dir / f"{module}_shifted.csv",
            feature_names,
        )
        x_train, x_test, y_train, y_test = train_test_split(
            main_data.loc[:, feature_names],
            main_data["is_fraud"].astype("int64"),
            test_size=0.20,
            random_state=42,
            stratify=main_data["is_fraud"].astype("int64"),
        )
        shifted_x = shifted_data.loc[:, feature_names]
        shifted_y = shifted_data["is_fraud"].astype("int64")
        active_model = active_models[module]
        active_metrics = {
            "original_test": _evaluate(active_model, x_test, y_test),
            "shifted": _evaluate(active_model, shifted_x, shifted_y),
            "admin_holdout": None,
        }
        admin_holdout_rows = 0

        labels_path = data_dir / f"admin_labels_{module}.csv"
        labels = _read_admin_labels(labels_path, feature_names)
        available_counts[module] = _count_sources(labels)
        label_count = len(labels)
        fraud_count = int((labels["label"] == 1).sum()) if label_count else 0
        genuine_count = int((labels["label"] == 0).sum()) if label_count else 0
        enough_labels = (
            label_count >= int(settings["minimum_labels"])
            and fraud_count >= int(settings["minimum_per_class"])
            and genuine_count >= int(settings["minimum_per_class"])
        )

        if enough_labels:
            admin_x, admin_y, holdout_x, holdout_y, used_labels = _admin_split(
                labels,
                feature_names,
                int(settings["admin_holdout_seed"]),
            )
            if holdout_x is not None:
                admin_holdout_rows = len(holdout_y)
                active_metrics["admin_holdout"] = _evaluate(
                    active_model,
                    holdout_x,
                    holdout_y,
                )

            combined_x = pd.concat([x_train, admin_x], ignore_index=True)
            combined_y = pd.concat([y_train, admin_y], ignore_index=True)
            weights = np.concatenate([
                np.ones(len(x_train), dtype=float),
                np.full(len(admin_x), float(settings["admin_sample_weight"])),
            ])
            candidate_model = CalibratedClassifierCV(
                estimator=train._new_random_forest(),
                method="sigmoid",
                cv=5,
            )
            candidate_model.fit(combined_x, combined_y, sample_weight=weights)
            candidate_models[module] = candidate_model
            candidate_metrics = {
                "original_test": _evaluate(candidate_model, x_test, y_test),
                "shifted": _evaluate(candidate_model, shifted_x, shifted_y),
                "admin_holdout": (
                    _evaluate(candidate_model, holdout_x, holdout_y)
                    if holdout_x is not None
                    else None
                ),
            }
            labels_used[module] = _count_sources(used_labels)
            trained_modules.append(module)
            was_retrained = True
        else:
            candidate_models[module] = active_model
            candidate_metrics = {
                **active_metrics,
                "admin_holdout": None,
            }
            labels_used[module] = {
                "admin": _empty_source_counts(),
                "simulated_demo": _empty_source_counts(),
            }
            was_retrained = False

        comparisons[module] = {
            "retrained": was_retrained,
            "admin_holdout_rows": admin_holdout_rows,
            "admin_holdout_note": (
                "indicative only (fewer than 20 rows)"
                if 0 < admin_holdout_rows < ADMIN_HOLDOUT_EVIDENCE_MIN_ROWS
                else None
            ),
            "active": active_metrics,
            "candidate": candidate_metrics,
        }
        module_reports[module] = comparisons[module]

    gate_config = {
        **settings,
        "retrained_modules": trained_modules,
    }
    gate = evaluate_gate(
        {
            module: {
                **report["active"],
                "admin_holdout_rows": report["admin_holdout_rows"],
            }
            for module, report in comparisons.items()
        },
        {
            module: {
                **report["candidate"],
                "retrained": report["retrained"],
            }
            for module, report in comparisons.items()
        },
        gate_config,
    )

    version = next_available_version(parent, model_dir, registry)
    version_dir = model_dir / "versions" / version
    version_dir.parent.mkdir(parents=True, exist_ok=True)
    version_dir.mkdir(parents=True, exist_ok=False)
    for file_path in active_dir.iterdir():
        if file_path.is_file():
            shutil.copy2(file_path, version_dir / file_path.name)
    for module, model in candidate_models.items():
        if module in trained_modules:
            joblib.dump(model, version_dir / f"{module}_model.joblib")

    trained_at = datetime.now(timezone.utc).isoformat()
    metadata = dict(active_metadata)
    metadata.update({
        "version": version,
        "parent": parent,
        "trained_at": trained_at,
        "features": train.FEATURES,
        "thresholds": train.THRESHOLDS,
        "labels_used": labels_used,
        "admin_sample_weight": float(settings["admin_sample_weight"]),
        "admin_holdout_rows": {
            module: report["admin_holdout_rows"]
            for module, report in module_reports.items()
        },
        "notes": [
            "Original simulated training rows are always included in retraining.",
            f"Exported admin labels use sample weight {float(settings['admin_sample_weight']):g}; "
            "admin holdout rows are not used for fitting.",
            "Simulated demo labels are optional and are kept in a separate MongoDB collection.",
        ],
    })
    for module in train.FEATURES:
        for split_name, metadata_split in (
            ("original_test", "test"),
            ("shifted", "shifted"),
        ):
            measured = comparisons[module]["candidate"][split_name]
            existing = metadata["metrics"][module]["calibrated_rf"].get(
                metadata_split,
                {},
            )
            metadata["metrics"][module]["calibrated_rf"][metadata_split] = {
                **existing,
                **measured,
            }
    (version_dir / "model_meta.json").write_text(
        json.dumps(metadata, indent=2) + "\n",
        encoding="utf-8",
    )

    report_name = f"retrain_{version}.md"
    report_path = report_dir / report_name
    _write_report(
        report_path,
        version,
        parent,
        float(settings["admin_sample_weight"]),
        gate,
        module_reports,
        available_counts,
        labels_used,
    )

    registry = read_registry(model_dir)
    if registry["active"] != parent:
        raise RuntimeError("The active model changed while retraining; candidate was not registered")
    registry["versions"].append({
        "version": version,
        "created_at": trained_at,
        "parent": parent,
        "status": "candidate",
        "metrics": comparisons,
        "gate": gate,
        "labels_used": labels_used,
    })
    write_registry(model_dir, registry)

    return {
        "job_id": job_id,
        "version": version,
        "gate": gate,
        "metrics": comparisons,
        "label_counts": available_counts,
        "labels_used": labels_used,
        "report_path": report_name,
    }


def main():
    parser = argparse.ArgumentParser(description="Train a gated candidate model version")
    parser.add_argument("--job-id", default=str(uuid.uuid4()))
    arguments = parser.parse_args()
    result = run_retrain(arguments.job_id, {})
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
