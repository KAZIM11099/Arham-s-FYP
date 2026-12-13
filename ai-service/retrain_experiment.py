import argparse
import json
import os
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.model_selection import train_test_split

import retrain
import train
from registry import MODEL_DIR, load_version_artifacts, read_registry


ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
CONFIG_PATH = ROOT / "retrain_config.json"
REPORT_PATH = ROOT / "reports" / "retrain_experiment.md"
WEIGHTS = (1.0, 2.0, 3.0, 5.0)
SEEDS = (42, 43, 44)
THRESHOLDS = ("0.30", "0.60")


def _holdout_note(row_count):
    if 0 < row_count < retrain.ADMIN_HOLDOUT_EVIDENCE_MIN_ROWS:
        return "indicative only (fewer than 20 rows)"
    return None


def _candidate_model(seed):
    estimator = train._new_random_forest()
    estimator.set_params(random_state=seed, n_jobs=1)
    return CalibratedClassifierCV(estimator=estimator, method="sigmoid", cv=5)


def _write_default_weight(config_path, weight):
    config_path = Path(config_path)
    config = json.loads(config_path.read_text(encoding="utf-8"))
    config["admin_sample_weight"] = float(weight)
    config_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=config_path.parent,
        prefix="retrain-config-",
        suffix=".tmp",
        delete=False,
    ) as temporary:
        temporary.write(json.dumps(config, indent=2) + "\n")
        temporary_path = Path(temporary.name)
    os.replace(temporary_path, config_path)


def _select_best_weight(pass_counts):
    return min(pass_counts, key=lambda weight: (-pass_counts[weight], weight))


def _apply_default_weight(config_path, best_weight, passed_runs, run_count):
    if passed_runs != run_count:
        _write_default_weight(config_path, 5.0)
        return False
    _write_default_weight(config_path, best_weight)
    return True


def _mean(values):
    return float(np.mean(values)) if values else 0.0


def _format_delta(value):
    return f"{value:+.4f}"


def _format_fpr_delta(value):
    return f"{value * 100:+.3f} pp"


def _summarize(weight, module, records):
    original_changes = [
        row["candidate"]["original_test"]["pr_auc"]
        - row["active"]["original_test"]["pr_auc"]
        for row in records
    ]
    shifted_changes = [
        row["candidate"]["shifted"]["pr_auc"]
        - row["active"]["shifted"]["pr_auc"]
        for row in records
    ]
    fpr_changes = [
        row["candidate"][split]["threshold_metrics"][threshold]["false_positive_rate"]
        - row["active"][split]["threshold_metrics"][threshold]["false_positive_rate"]
        for row in records
        for split in ("original_test", "shifted")
        for threshold in THRESHOLDS
    ]
    return {
        "weight": weight,
        "module": module,
        "original_mean": _mean(original_changes),
        "original_worst": min(original_changes) if original_changes else 0.0,
        "shifted_mean": _mean(shifted_changes),
        "shifted_worst": min(shifted_changes) if shifted_changes else 0.0,
        "mean_fpr_change": _mean(fpr_changes),
    }


def _format_report(
    rows,
    pass_counts,
    holdout_counts,
    run_count,
    best_weight,
    default_weight,
    used_default,
):
    lines = [
        "# In-memory Retraining Weight Experiment",
        "",
        "The experiment loaded the active model read-only and trained candidates in memory. "
        "It did not write to the model registry, active models, or version folders.",
        "",
        "## Per-weight and per-module metric changes",
        "",
        "All changes are candidate minus active. Worst-case PR-AUC is the smallest change "
        "across the three seeds. Mean FPR change averages both thresholds on the original "
        "and shifted sets across seeds; positive values are increases.",
        "",
        "| Admin sample weight | Module | Original-test PR-AUC mean delta | Original-test worst delta | Shifted PR-AUC mean delta | Shifted worst delta | Mean FPR change |",
        "| ---: | --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for row in rows:
        lines.append(
            f"| {row['weight']:g} | {row['module']} "
            f"| {_format_delta(row['original_mean'])} "
            f"| {_format_delta(row['original_worst'])} "
            f"| {_format_delta(row['shifted_mean'])} "
            f"| {_format_delta(row['shifted_worst'])} "
            f"| {_format_fpr_delta(row['mean_fpr_change'])} |"
        )
    lines.extend([
        "",
        "## Safety-gate pass fraction",
        "",
        "| Admin sample weight | Passing seed/module runs | Pass fraction |",
        "| ---: | ---: | ---: |",
    ])
    for weight in WEIGHTS:
        count = pass_counts[weight]
        lines.append(
            f"| {weight:g} | {count}/{run_count} | {count / run_count:.1%} |"
        )
    lines.extend([
        "",
        "## Admin holdout sizes",
        "",
        "| Module | Holdout rows | Interpretation |",
        "| --- | ---: | --- |",
    ])
    for module, row_count in holdout_counts.items():
        interpretation = _holdout_note(row_count) or "Meets the 20-row evidence minimum."
        lines.append(f"| {module} | {row_count} | {interpretation} |")
    lines.extend([
        "",
        f"- Best observed pass-rate weight (ties favor the smaller weight): `{best_weight:g}`",
        f"- Configured default before this experiment: `{default_weight:g}`",
        (
            f"- Default updated to `{best_weight:g}` because all seed/module runs passed."
            if used_default
            else f"- No weight passed all {run_count} seed/module runs; keeping the default at `5`."
        ),
        "",
        "## Limitations",
        "",
        "The label set is small and may be biased toward reviewed cases. Differences between "
        "weights are partly random noise from the forest, even with fixed seeds. Admin holdouts "
        "with fewer than 20 rows are indicative only, and the configured gate still applies "
        "unchanged. The safety-gate tolerances were not loosened.",
        "",
    ])
    return "\n".join(lines)


def run_experiment(
    model_dir=MODEL_DIR,
    data_dir=DATA_DIR,
    config_path=CONFIG_PATH,
    report_path=REPORT_PATH,
    config_overrides=None,
):
    settings = retrain.load_config(config_overrides)
    registry = read_registry(model_dir)
    active_models, _, _ = load_version_artifacts(model_dir, registry["active"])
    data_dir = Path(data_dir)
    per_run = {}
    label_counts = {}
    holdout_counts = {}

    for module, feature_names in train.FEATURES.items():
        base = train._load_dataset(data_dir / f"{module}_data.csv", feature_names)
        shifted = train._load_dataset(
            data_dir / f"{module}_shifted.csv",
            feature_names,
        )
        x_train, x_test, y_train, y_test = train_test_split(
            base.loc[:, feature_names],
            base["is_fraud"].astype("int64"),
            test_size=0.20,
            random_state=42,
            stratify=base["is_fraud"].astype("int64"),
        )
        shifted_x = shifted.loc[:, feature_names]
        shifted_y = shifted["is_fraud"].astype("int64")
        active_metrics = {
            "original_test": retrain._evaluate(
                active_models[module],
                x_test,
                y_test,
            ),
            "shifted": retrain._evaluate(
                active_models[module],
                shifted_x,
                shifted_y,
            ),
            "admin_holdout": None,
        }

        labels_path = data_dir / f"admin_labels_{module}.csv"
        labels = retrain._read_admin_labels(labels_path, feature_names)
        label_counts[module] = retrain._count_sources(labels)
        fraud_count = int((labels["label"] == 1).sum()) if len(labels) else 0
        genuine_count = int((labels["label"] == 0).sum()) if len(labels) else 0
        enough_labels = (
            len(labels) >= int(settings["minimum_labels"])
            and fraud_count >= int(settings["minimum_per_class"])
            and genuine_count >= int(settings["minimum_per_class"])
        )
        if enough_labels:
            admin_x, admin_y, holdout_x, holdout_y, _ = retrain._admin_split(
                labels,
                feature_names,
                int(settings["admin_holdout_seed"]),
            )
            holdout_rows = len(holdout_y) if holdout_y is not None else 0
            if holdout_x is not None:
                active_metrics["admin_holdout"] = retrain._evaluate(
                    active_models[module],
                    holdout_x,
                    holdout_y,
                )
        else:
            admin_x = labels.loc[:, feature_names]
            admin_y = labels["label"].astype("int64")
            holdout_x = None
            holdout_y = None
            holdout_rows = 0
        active_metrics["admin_holdout_rows"] = holdout_rows
        holdout_counts[module] = holdout_rows

        for weight in WEIGHTS:
            for seed in SEEDS:
                if enough_labels:
                    combined_x = pd.concat([x_train, admin_x], ignore_index=True)
                    combined_y = pd.concat([y_train, admin_y], ignore_index=True)
                    sample_weights = np.concatenate([
                        np.ones(len(x_train), dtype=float),
                        np.full(len(admin_x), weight, dtype=float),
                    ])
                    candidate = _candidate_model(seed)
                    candidate.fit(combined_x, combined_y, sample_weight=sample_weights)
                    candidate_metrics = {
                        "original_test": retrain._evaluate(candidate, x_test, y_test),
                        "shifted": retrain._evaluate(candidate, shifted_x, shifted_y),
                        "admin_holdout": (
                            retrain._evaluate(candidate, holdout_x, holdout_y)
                            if holdout_x is not None
                            else None
                        ),
                        "retrained": True,
                    }
                    gate_config = {
                        **settings,
                        "retrained_modules": [module],
                    }
                else:
                    candidate_metrics = {
                        **active_metrics,
                        "retrained": False,
                    }
                    gate_config = {
                        **settings,
                        "retrained_modules": [],
                    }

                gate = retrain.evaluate_gate(
                    {module: active_metrics},
                    {module: candidate_metrics},
                    gate_config,
                )
                per_run[(weight, module, seed)] = {
                    "active": active_metrics,
                    "candidate": candidate_metrics,
                    "gate": gate,
                }

    summary_rows = []
    pass_counts = {weight: 0 for weight in WEIGHTS}
    for weight in WEIGHTS:
        for module in train.FEATURES:
            records = [
                per_run[(weight, module, seed)]
                for seed in SEEDS
            ]
            summary_rows.append(_summarize(weight, module, records))
            pass_counts[weight] += sum(record["gate"]["eligible"] for record in records)

    run_count = len(SEEDS) * len(train.FEATURES)
    best_weight = _select_best_weight(pass_counts)
    default_weight = float(settings["admin_sample_weight"])
    configured_default = default_weight
    used_default = _apply_default_weight(
        config_path,
        best_weight,
        pass_counts[best_weight],
        run_count,
    )
    if used_default:
        default_weight = best_weight
    else:
        default_weight = 5.0

    report = _format_report(
        summary_rows,
        pass_counts,
        holdout_counts,
        run_count,
        best_weight,
        configured_default,
        used_default,
    )
    report_path = Path(report_path)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(report, encoding="utf-8")
    print(report)
    return {
        "best_weight": best_weight,
        "pass_counts": pass_counts,
        "run_count": run_count,
        "default_weight": default_weight,
        "default_updated": used_default,
        "summary": summary_rows,
        "label_counts": label_counts,
        "holdout_counts": holdout_counts,
        "report_path": report_path,
    }


def main():
    parser = argparse.ArgumentParser(
        description="Compare admin label weights without changing active models or registry"
    )
    parser.add_argument("--model-dir", type=Path, default=MODEL_DIR)
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR)
    parser.add_argument("--config-path", type=Path, default=CONFIG_PATH)
    parser.add_argument("--report-path", type=Path, default=REPORT_PATH)
    args = parser.parse_args()
    run_experiment(
        model_dir=args.model_dir,
        data_dir=args.data_dir,
        config_path=args.config_path,
        report_path=args.report_path,
    )


if __name__ == "__main__":
    main()
