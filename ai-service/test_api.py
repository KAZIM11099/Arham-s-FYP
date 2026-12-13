import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import app as app_module
from registry import ARTIFACT_NAMES


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    source_dir = Path(__file__).resolve().parent / "models"
    model_dir = tmp_path_factory.mktemp("api-models")
    for name in ARTIFACT_NAMES:
        shutil.copy2(source_dir / name, model_dir / name)
    original_model_dir = app_module.MODEL_DIR
    app_module.MODEL_DIR = model_dir
    try:
        with TestClient(app_module.app) as test_client:
            yield test_client
    finally:
        app_module.MODEL_DIR = original_model_dir


def normal_input():
    return {
        "ato": {
            "device_changed": 0,
            "failed_logins_24h": 0,
            "amount_z": 0.0,
            "is_new_receiver": 0,
        },
        "scam_receiver": {
            "receiver_complaints": 0,
            "receiver_trust": 65.0,
            "receiver_age_days": 365,
            "amount_z": 0.0,
        },
        "collusion": {
            "pair_txn_count": 0,
            "both_accounts_new": 0,
            "reciprocal_5star_count": 0,
            "receiver_other_senders_count": 4,
        },
    }


def test_health_and_metrics(client):
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"
    assert health.json()["loaded"] is True
    assert set(health.json()["modules"]) == {"ato", "scam_receiver", "collusion"}

    metrics = client.get("/metrics")
    assert metrics.status_code == 200
    assert set(metrics.json()["metrics"]) == {"ato", "scam_receiver", "collusion"}
    assert set(metrics.json()["importances"]) == {"ato", "scam_receiver", "collusion"}


def test_normal_input_has_low_risk_and_no_reasons(client):
    response = client.post("/predict", json=normal_input())
    assert response.status_code == 200
    result = response.json()
    assert all(0 <= risk < 0.30 for risk in result["risks"].values())
    assert result["reasons"] == []


def test_strong_fraud_input_has_high_risk_and_reasons(client):
    payload = normal_input()
    payload["ato"] = {
        "device_changed": 1,
        "failed_logins_24h": 7,
        "amount_z": 6.0,
        "is_new_receiver": 1,
    }
    payload["scam_receiver"] = {
        "receiver_complaints": 5,
        "receiver_trust": 20.0,
        "receiver_age_days": 5,
        "amount_z": 4.0,
    }
    payload["collusion"] = {
        "pair_txn_count": 12,
        "both_accounts_new": 1,
        "reciprocal_5star_count": 5,
        "receiver_other_senders_count": 0,
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 200
    result = response.json()
    assert all(risk >= 0.60 for risk in result["risks"].values())
    assert all(0 <= risk <= 1 for risk in result["risks"].values())
    assert all(risk == round(risk, 4) for risk in result["risks"].values())
    assert len(result["reasons"]) == 3
    assert all(reason.startswith("AI model (") for reason in result["reasons"])


def test_missing_feature_returns_422(client):
    payload = normal_input()
    del payload["ato"]["device_changed"]
    response = client.post("/predict", json=payload)
    assert response.status_code == 422


def test_out_of_range_value_returns_422(client):
    payload = normal_input()
    payload["scam_receiver"]["receiver_trust"] = 101
    response = client.post("/predict", json=payload)
    assert response.status_code == 422


def test_partial_request_skips_missing_modules(client):
    response = client.post("/predict", json={
        "ato": {
            "device_changed": 0,
            "failed_logins_24h": 0,
            "amount_z": 0.0,
            "is_new_receiver": 0,
        },
    })
    assert response.status_code == 200
    risks = response.json()["risks"]
    assert risks["scam_receiver"] == 0
    assert risks["collusion"] == 0
    assert 0 <= risks["ato"] <= 1


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__]))
