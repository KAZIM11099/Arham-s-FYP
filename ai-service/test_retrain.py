import json
import shutil
import time
from pathlib import Path
from threading import Event

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sklearn.ensemble import RandomForestClassifier

import app as app_module
import retrain as retrain_module
import train
from registry import (
    ARTIFACT_NAMES,
    ensure_registry,
    read_registry,
    write_registry,
)


ROOT = Path(__file__).resolve().parent
SOURCE_MODELS = ROOT / "models"
SOURCE_DATA = ROOT / "data"


def make_model_dir(path):
    path.mkdir(parents=True, exist_ok=True)
    for name in ARTIFACT_NAMES:
        shutil.copy2(SOURCE_MODELS / name, path / name)
    return path


def metrics(pr_auc=0.8, fpr_30=0.05, fpr_60=0.02, recall_30=0.7, recall_60=0.4):
    return {
        "pr_auc": pr_auc,
        "threshold_metrics": {
            "0.30": {
                "false_positive_rate": fpr_30,
                "recall": recall_30,
            },
            "0.60": {
                "false_positive_rate": fpr_60,
                "recall": recall_60,
            },
        },
    }


def gate_module(active=None, candidate=None):
    active = active or {
        "original_test": metrics(),
        "shifted": metrics(),
        "admin_holdout": None,
    }
    candidate = candidate or {
        "original_test": metrics(),
        "shifted": metrics(),
        "admin_holdout": None,
        "retrained": True,
    }
    return {"ato": active}, {"ato": candidate}


def test_safety_gate_equal_metrics_and_pr_auc_drop():
    active, candidate = gate_module()
    config = {
        "original_pr_auc_drop": 0.01,
        "shifted_pr_auc_drop": 0.015,
        "fpr_rise": 0.01,
        "admin_holdout_pr_auc_drop": 0,
    }
    assert retrain_module.evaluate_gate(active, candidate, config)["eligible"] is True

    candidate["ato"]["original_test"]["pr_auc"] = 0.78
    result = retrain_module.evaluate_gate(active, candidate, config)
    assert result["eligible"] is False
    assert any("original test PR-AUC dropped" in reason for reason in result["reasons"])


def test_safety_gate_rejects_false_positive_rise_and_holdout_drop():
    active, candidate = gate_module()
    config = {
        "original_pr_auc_drop": 0.01,
        "shifted_pr_auc_drop": 0.015,
        "fpr_rise": 0.01,
        "admin_holdout_pr_auc_drop": 0,
    }
    candidate["ato"]["original_test"]["threshold_metrics"]["0.30"]["false_positive_rate"] = 0.07
    result = retrain_module.evaluate_gate(active, candidate, config)
    assert result["eligible"] is False
    assert any("false-positive rate at 0.30 rose" in reason for reason in result["reasons"])

    active, candidate = gate_module()
    active["ato"]["admin_holdout"] = metrics(pr_auc=0.9)
    candidate["ato"]["admin_holdout"] = metrics(pr_auc=0.89)
    result = retrain_module.evaluate_gate(active, candidate, config)
    assert result["eligible"] is False
    assert any("admin-holdout PR-AUC dropped" in reason for reason in result["reasons"])


def test_registry_migration_copies_initial_models_without_deleting_originals(tmp_path):
    model_dir = make_model_dir(tmp_path / "models")
    original_before = {
        name: (model_dir / name).read_bytes()
        for name in ARTIFACT_NAMES
    }
    registry = ensure_registry(model_dir)
    assert registry["active"] == "1.0.0"
    for name in ARTIFACT_NAMES:
        assert (model_dir / "versions" / "1.0.0" / name).is_file()
        assert (model_dir / name).read_bytes() == original_before[name]


def test_version_bump():
    assert retrain_module.bump_minor_version("1.0.0") == "1.1.0"
    assert retrain_module.bump_minor_version("2.7.9") == "2.8.0"


def test_next_version_skips_existing_candidates(tmp_path):
    versions = tmp_path / "versions"
    (versions / "1.1.0").mkdir(parents=True)
    registry = {"versions": [{"version": "1.1.0"}]}

    assert retrain_module.next_available_version("1.0.0", tmp_path, registry) == "1.2.0"


def test_small_holdout_is_not_reported_as_an_improvement_but_still_gates():
    active, candidate = gate_module()
    active["ato"]["admin_holdout"] = metrics(pr_auc=0.8)
    active["ato"]["admin_holdout_rows"] = 8
    candidate["ato"]["admin_holdout"] = metrics(pr_auc=0.9)
    config = {
        "original_pr_auc_drop": 0.01,
        "shifted_pr_auc_drop": 0.015,
        "fpr_rise": 0.01,
        "admin_holdout_pr_auc_drop": 0,
    }

    result = retrain_module.evaluate_gate(active, candidate, config)
    assert result["eligible"] is True
    assert not any("admin-holdout PR-AUC improved" in item for item in result["improvements"])

    candidate["ato"]["admin_holdout"] = metrics(pr_auc=0.7)
    result = retrain_module.evaluate_gate(active, candidate, config)
    assert result["eligible"] is False
    assert any("admin-holdout PR-AUC dropped" in reason for reason in result["reasons"])


def test_model_summary_exposes_small_holdout_note():
    summary = app_module._metric_summary({
        "ato": {
            "retrained": True,
            "admin_holdout_rows": 8,
            "admin_holdout_note": "indicative only (fewer than 20 rows)",
            "active": {},
            "candidate": {},
        },
    })

    assert summary["ato"]["admin_holdout_rows"] == 8
    assert summary["ato"]["admin_holdout_note"] == "indicative only (fewer than 20 rows)"


def test_retrain_uses_base_data_and_keeps_active_version(tmp_path, monkeypatch):
    model_dir = make_model_dir(tmp_path / "models")
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    reports_dir = tmp_path / "reports"
    for module, feature_names in train.FEATURES.items():
        main_data = pd.read_csv(SOURCE_DATA / f"{module}_data.csv")
        shifted_data = pd.read_csv(SOURCE_DATA / f"{module}_shifted.csv")
        main_sample = pd.concat([
            main_data[main_data.is_fraud == 0].sample(n=80, random_state=42),
            main_data[main_data.is_fraud == 1].sample(n=20, random_state=42),
        ]).sample(frac=1, random_state=42)
        shifted_sample = pd.concat([
            shifted_data[shifted_data.is_fraud == 0].sample(n=40, random_state=42),
            shifted_data[shifted_data.is_fraud == 1].sample(n=10, random_state=42),
        ]).sample(frac=1, random_state=42)
        main_sample.to_csv(data_dir / f"{module}_data.csv", index=False)
        shifted_sample.to_csv(data_dir / f"{module}_shifted.csv", index=False)

    feature_names = train.FEATURES["ato"]
    admin_rows = []
    for label in (0, 1):
        for index in range(18):
            admin_rows.append({
                "device_changed": int(label == 1 and index % 2 == 0),
                "failed_logins_24h": int(label + index),
                "amount_z": float(label * 2 + index / 10),
                "is_new_receiver": int(label == 1),
                "label": label,
                "source": "admin" if index % 2 == 0 else "simulated_demo",
                "decided_on": "2026-12-01",
                "ref": f"safe{label}{index}",
            })
    pd.DataFrame(admin_rows).to_csv(data_dir / "admin_labels_ato.csv", index=False)

    def small_forest():
        return RandomForestClassifier(
            n_estimators=12,
            max_depth=3,
            min_samples_leaf=2,
            class_weight="balanced_subsample",
            random_state=42,
            n_jobs=1,
        )

    monkeypatch.setattr(retrain_module.train, "_new_random_forest", small_forest)
    initial_registry = ensure_registry(model_dir)
    result = retrain_module.run_retrain("tiny-test", {
        "model_dir": model_dir,
        "data_dir": data_dir,
        "report_dir": reports_dir,
        "minimum_labels": 6,
        "minimum_per_class": 2,
        "admin_sample_weight": 2.5,
    })

    registry = read_registry(model_dir)
    assert initial_registry["active"] == "1.0.0"
    assert registry["active"] == "1.0.0"
    assert result["version"] == "1.1.0"
    assert result["metrics"]["ato"]["retrained"] is True
    assert result["metrics"]["scam_receiver"]["retrained"] is False
    assert result["metrics"]["collusion"]["retrained"] is False
    assert result["metrics"]["ato"]["admin_holdout_rows"] == 9
    assert result["metrics"]["ato"]["admin_holdout_note"] == "indicative only (fewer than 20 rows)"
    assert result["label_counts"]["ato"]["admin"]["total"] == 18
    assert result["labels_used"]["ato"]["admin"]["total"] < 18
    assert result["labels_used"]["ato"]["admin"]["total"] + result["labels_used"]["ato"]["simulated_demo"]["total"] == 27
    assert (reports_dir / "retrain_1.1.0.md").is_file()
    assert (model_dir / "versions" / "1.1.0" / "ato_model.joblib").is_file()
    metadata = json.loads(
        (model_dir / "versions" / "1.1.0" / "model_meta.json").read_text(encoding="utf-8")
    )
    assert metadata["admin_sample_weight"] == 2.5
    report = (reports_dir / "retrain_1.1.0.md").read_text(encoding="utf-8")
    assert "Admin label sample weight: `2.5`" in report
    assert "indicative only (fewer than 20 rows)" in report


def test_admin_model_endpoints_and_promotion_rollback(tmp_path, monkeypatch):
    model_dir = make_model_dir(tmp_path / "models")
    registry = ensure_registry(model_dir)
    candidate_dir = model_dir / "versions" / "1.1.0"
    shutil.copytree(model_dir / "versions" / "1.0.0", candidate_dir)
    metadata = json.loads((candidate_dir / "model_meta.json").read_text(encoding="utf-8"))
    metadata["version"] = "1.1.0"
    metadata["parent"] = "1.0.0"
    (candidate_dir / "model_meta.json").write_text(json.dumps(metadata), encoding="utf-8")
    registry["versions"].append({
        "version": "1.1.0",
        "created_at": "2026-12-01T00:00:00Z",
        "parent": "1.0.0",
        "status": "candidate",
        "metrics": {},
        "gate": {"eligible": False, "reasons": ["Test safety failure"], "improvements": []},
        "labels_used": {},
    })
    write_registry(model_dir, registry)

    monkeypatch.setattr(app_module, "MODEL_DIR", model_dir)
    monkeypatch.setenv("AI_SERVICE_KEY", "test-service-key")
    with TestClient(app_module.app) as client:
        assert client.get(
            "/admin/retrain/status",
            headers={"X-Service-Key": "wrong"},
        ).status_code == 403
        response = client.post(
            "/admin/promote",
            headers={"X-Service-Key": "test-service-key"},
            json={"version": "9.9.9"},
        )
        assert response.status_code == 409
        assert response.json()["detail"] == "Unknown model version"

        response = client.post(
            "/admin/promote",
            headers={"X-Service-Key": "test-service-key"},
            json={"version": "1.1.0"},
        )
        assert response.status_code == 409
        assert "Test safety failure" in response.json()["detail"]

        candidate = next(item for item in registry["versions"] if item["version"] == "1.1.0")
        candidate["gate"] = {"eligible": True, "reasons": [], "improvements": []}
        write_registry(model_dir, registry)
        promoted = client.post(
            "/admin/promote",
            headers={"X-Service-Key": "test-service-key"},
            json={"version": "1.1.0"},
        )
        assert promoted.status_code == 200
        assert promoted.json()["version"] == "1.1.0"
        assert client.get("/health").json()["model_version"] == "1.1.0"

        rolled_back = client.post(
            "/admin/rollback",
            headers={"X-Service-Key": "test-service-key"},
        )
        assert rolled_back.status_code == 200
        assert rolled_back.json()["version"] == "1.0.0"
        assert client.get("/health").json()["model_version"] == "1.0.0"

    monkeypatch.delenv("AI_SERVICE_KEY")
    with TestClient(app_module.app) as client:
        missing_key = client.get("/admin/retrain/status")
        assert missing_key.status_code == 503


def test_retrain_job_runs_in_background_and_rejects_a_second_job(tmp_path, monkeypatch):
    model_dir = make_model_dir(tmp_path / "models")
    monkeypatch.setattr(app_module, "MODEL_DIR", model_dir)
    started = Event()
    release = Event()

    def fake_retrain(job_id, _config):
        started.set()
        release.wait(timeout=3)
        return {
            "version": "1.1.0",
            "gate": {"eligible": True, "reasons": [], "improvements": []},
            "report_path": "retrain_1.1.0.md",
            "metrics": {
                "ato": {
                    "admin_holdout_rows": 8,
                    "admin_holdout_note": "indicative only (fewer than 20 rows)",
                },
            },
            "label_counts": {},
        }

    monkeypatch.setattr(app_module, "run_retrain", fake_retrain)
    monkeypatch.setenv("AI_SERVICE_KEY", "job-test-key")
    with TestClient(app_module.app) as client:
        headers = {"X-Service-Key": "job-test-key"}
        first = client.post("/admin/retrain", headers=headers)
        assert first.status_code == 200
        assert started.wait(timeout=2)
        second = client.post("/admin/retrain", headers=headers)
        assert second.status_code == 409
        release.set()
        deadline = time.time() + 2
        status = {}
        while time.time() < deadline:
            status = client.get("/admin/retrain/status", headers=headers).json()
            if status["state"] == "done":
                break
            time.sleep(0.02)
        assert status["state"] == "done"
        assert status["report_path"] == "retrain_1.1.0.md"
        assert status["metrics"]["ato"]["admin_holdout_note"] == (
            "indicative only (fewer than 20 rows)"
        )
