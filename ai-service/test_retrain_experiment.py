import json

import retrain_experiment as experiment
import pytest


def _metric(pr_auc, fpr_30, fpr_60):
    return {
        "pr_auc": pr_auc,
        "threshold_metrics": {
            "0.30": {"false_positive_rate": fpr_30},
            "0.60": {"false_positive_rate": fpr_60},
        },
    }


def _record(original_delta, shifted_delta, fpr_deltas):
    active = {
        "original_test": _metric(0.8, 0.1, 0.05),
        "shifted": _metric(0.7, 0.2, 0.1),
    }
    candidate = {
        "original_test": _metric(0.8 + original_delta, 0.1 + fpr_deltas[0], 0.05 + fpr_deltas[1]),
        "shifted": _metric(0.7 + shifted_delta, 0.2 + fpr_deltas[2], 0.1 + fpr_deltas[3]),
    }
    return {"active": active, "candidate": candidate}


def test_experiment_summary_reports_mean_worst_and_average_fpr_delta():
    rows = [
        _record(0.01, -0.02, (0.01, 0.03, 0.05, 0.07)),
        _record(-0.03, 0.0, (0.0, 0.0, 0.0, 0.0)),
    ]

    summary = experiment._summarize(1.0, "ato", rows)

    assert summary["original_mean"] == pytest.approx(-0.01)
    assert summary["original_worst"] == pytest.approx(-0.03)
    assert summary["shifted_mean"] == pytest.approx(-0.01)
    assert summary["shifted_worst"] == pytest.approx(-0.02)
    assert summary["mean_fpr_change"] == pytest.approx(0.02)


def test_experiment_selects_smallest_weight_on_tie():
    assert experiment._select_best_weight({
        1.0: 7,
        2.0: 8,
        3.0: 8,
        5.0: 6,
    }) == 2.0


def test_default_weight_changes_only_when_every_run_passes(tmp_path):
    config_path = tmp_path / "retrain_config.json"
    original = {
        "admin_sample_weight": 5.0,
        "original_pr_auc_drop": 0.01,
        "fpr_rise": 0.01,
    }
    config_path.write_text(json.dumps(original), encoding="utf-8")

    updated = experiment._apply_default_weight(config_path, 2.0, 8, 9)
    assert updated is False
    assert json.loads(config_path.read_text(encoding="utf-8")) == original

    updated = experiment._apply_default_weight(config_path, 2.0, 9, 9)
    saved = json.loads(config_path.read_text(encoding="utf-8"))
    assert updated is True
    assert saved["admin_sample_weight"] == 2.0
    assert saved["original_pr_auc_drop"] == 0.01
    assert saved["fpr_rise"] == 0.01

    updated = experiment._apply_default_weight(config_path, 3.0, 8, 9)
    saved = json.loads(config_path.read_text(encoding="utf-8"))
    assert updated is False
    assert saved["admin_sample_weight"] == 5.0
