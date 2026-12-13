import json
import hmac
import logging
import os
import threading
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field


ROOT = Path(__file__).resolve().parent
MODEL_DIR = ROOT / "models"
load_dotenv(ROOT / ".env")
MODULES = ("ato", "scam_receiver", "collusion")
MODULE_LABELS = {
    "ato": "account takeover",
    "scam_receiver": "scam receiver",
    "collusion": "collusion",
}
NEUTRAL_VALUES = {
    "ato": {
        "device_changed": 0,
        "failed_logins_24h": 0,
        "amount_z": 0,
        "is_new_receiver": 0,
    },
    "scam_receiver": {
        "receiver_complaints": 0,
        "receiver_trust": 65,
        "receiver_age_days": 365,
        "amount_z": 0,
    },
    "collusion": {
        "pair_txn_count": 0,
        "both_accounts_new": 0,
        "reciprocal_5star_count": 0,
        "receiver_other_senders_count": 4,
    },
}
logger = logging.getLogger("uvicorn.error")
from registry import (
    ensure_registry,
    load_active_artifacts,
    load_version_artifacts,
    write_registry,
)
from retrain import run_retrain


_model_lock = threading.RLock()
_registry_lock = threading.Lock()
_job_lock = threading.Lock()
_job_state = {
    "state": "idle",
    "job_id": None,
    "started_at": None,
    "finished_at": None,
    "version": None,
    "gate": None,
    "report_path": None,
    "error": None,
    "metrics": None,
    "label_counts": None,
}


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AtoFeatures(StrictInput):
    device_changed: int = Field(strict=True, ge=0, le=1)
    failed_logins_24h: int = Field(strict=True, ge=0)
    amount_z: float = Field(ge=-50, le=50)
    is_new_receiver: int = Field(strict=True, ge=0, le=1)


class ScamReceiverFeatures(StrictInput):
    receiver_complaints: int = Field(strict=True, ge=0)
    receiver_trust: float = Field(ge=0, le=100)
    receiver_age_days: int = Field(strict=True, ge=0)
    amount_z: float = Field(ge=-50, le=50)


class CollusionFeatures(StrictInput):
    pair_txn_count: int = Field(strict=True, ge=0)
    both_accounts_new: int = Field(strict=True, ge=0, le=1)
    reciprocal_5star_count: int = Field(strict=True, ge=0)
    receiver_other_senders_count: int = Field(strict=True, ge=0)


class PredictionInput(StrictInput):
    ato: AtoFeatures | None = None
    scam_receiver: ScamReceiverFeatures | None = None
    collusion: CollusionFeatures | None = None


def load_artifacts(model_dir=MODEL_DIR):
    models, baselines, metadata = load_active_artifacts(model_dir)
    feature_names = metadata.get("features", {})
    if any(module not in feature_names for module in MODULES):
        raise ValueError("model_meta.json must define features for all fraud modules")

    return models, baselines, metadata


def make_model_bundle(model_dir, version=None):
    if version is None:
        models, baselines, metadata = load_artifacts(model_dir)
    else:
        models, baselines, metadata = load_version_artifacts(model_dir, version)
    neutral_risks = {}
    for module in MODULES:
        ordered_features = metadata["features"][module]
        neutral_frame = pd.DataFrame(
            [[NEUTRAL_VALUES[module][name] for name in ordered_features]],
            columns=ordered_features,
        )
        neutral_risks[module] = float(
            models[module].predict_proba(neutral_frame)[0, 1]
        )
    return {
        "models": models,
        "baselines": baselines,
        "metadata": metadata,
        "neutral_risks": neutral_risks,
    }


def install_bundle(app_instance, bundle):
    with _model_lock:
        app_instance.state.models = bundle["models"]
        app_instance.state.baselines = bundle["baselines"]
        app_instance.state.metadata = bundle["metadata"]
        app_instance.state.neutral_risks = bundle["neutral_risks"]


@asynccontextmanager
async def lifespan(app: FastAPI):
    install_bundle(app, make_model_bundle(MODEL_DIR))
    yield


app = FastAPI(title="Fraud Risk AI Service", lifespan=lifespan)


class PromoteInput(BaseModel):
    version: str = Field(pattern=r"^\d+\.\d+\.\d+$")


def require_service_key(x_service_key: str | None = Header(default=None)):
    expected = os.getenv("AI_SERVICE_KEY")
    if not expected:
        raise HTTPException(status_code=503, detail="AI admin endpoints are not configured")
    if not x_service_key or not hmac.compare_digest(x_service_key, expected):
        raise HTTPException(status_code=403, detail="Invalid AI service key")


def _job_runner(job_id):
    try:
        result = run_retrain(job_id, {})
        with _job_lock:
            _job_state.update({
                "state": "done",
                "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "version": result["version"],
                "gate": result["gate"],
                "report_path": result["report_path"],
                "error": None,
                "metrics": result["metrics"],
                "label_counts": result["label_counts"],
            })
    except Exception:
        logger.exception("Model retraining job failed")
        with _job_lock:
            _job_state.update({
                "state": "failed",
                "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "error": "Retraining failed; inspect the AI service logs.",
            })


@app.post("/admin/retrain", dependencies=[Depends(require_service_key)])
def start_retrain():
    with _job_lock:
        if _job_state["state"] == "running":
            raise HTTPException(status_code=409, detail="A retraining job is already running")
        job_id = str(uuid.uuid4())
        started_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        _job_state.update({
            "state": "running",
            "job_id": job_id,
            "started_at": started_at,
            "finished_at": None,
            "version": None,
            "gate": None,
            "report_path": None,
            "error": None,
            "metrics": None,
            "label_counts": None,
        })
        threading.Thread(target=_job_runner, args=(job_id,), daemon=True).start()
    return {"job_id": job_id}


@app.get("/admin/retrain/status", dependencies=[Depends(require_service_key)])
def retrain_status():
    with _job_lock:
        return dict(_job_state)


def _metric_summary(metrics):
    summary = {}
    for module in MODULES:
        module_metrics = metrics.get(module, {})
        if "candidate" in module_metrics:
            summary[module] = {
                "retrained": module_metrics.get("retrained", False),
                "admin_holdout_rows": module_metrics.get("admin_holdout_rows", 0),
                "admin_holdout_note": module_metrics.get("admin_holdout_note"),
                "active": module_metrics.get("active", {}),
                "candidate": module_metrics.get("candidate", {}),
            }
        else:
            rf = module_metrics.get("calibrated_rf", {})
            summary[module] = {
                "test": rf.get("test", {}),
                "shifted": rf.get("shifted", {}),
            }
    return summary


@app.get("/models")
def list_models():
    registry = ensure_registry(MODEL_DIR)
    versions = [
        {
            "version": entry["version"],
            "created_at": entry.get("created_at"),
            "parent": entry.get("parent"),
            "status": entry.get("status"),
            "metrics": _metric_summary(entry.get("metrics", {})),
            "gate": entry.get("gate"),
            "labels_used": entry.get("labels_used", {}),
        }
        for entry in registry["versions"]
    ]
    return {"active": registry["active"], "versions": versions}


@app.post("/admin/promote", dependencies=[Depends(require_service_key)])
def promote_model(payload: PromoteInput, request: Request):
    with _registry_lock:
        registry = ensure_registry(MODEL_DIR)
        candidate = next(
            (entry for entry in registry["versions"] if entry["version"] == payload.version),
            None,
        )
        if not candidate:
            raise HTTPException(status_code=409, detail="Unknown model version")
        if candidate.get("status") != "candidate":
            raise HTTPException(status_code=409, detail="Only candidate versions can be promoted")
        gate = candidate.get("gate") or {}
        if not gate.get("eligible"):
            reasons = "; ".join(gate.get("reasons", [])) or "the safety gate did not pass"
            raise HTTPException(
                status_code=409,
                detail=f"Candidate is not eligible to promote: {reasons}",
            )
        previous_version = registry["active"]
        if candidate.get("parent") != previous_version:
            raise HTTPException(
                status_code=409,
                detail="Candidate was trained from another active version; retrain it first",
            )
        bundle = make_model_bundle(MODEL_DIR, payload.version)
        for entry in registry["versions"]:
            if entry["version"] == previous_version:
                entry["status"] = "archived"
            elif entry["version"] == payload.version:
                entry["status"] = "active"
        registry["active"] = payload.version
        write_registry(MODEL_DIR, registry)
        install_bundle(request.app, bundle)
    return {
        "version": payload.version,
        "previous_version": previous_version,
        "gate": gate,
    }


@app.post("/admin/rollback", dependencies=[Depends(require_service_key)])
def rollback_model(request: Request):
    with _registry_lock:
        registry = ensure_registry(MODEL_DIR)
        previous_version = registry["active"]
        active_entry = next(
            entry for entry in registry["versions"]
            if entry["version"] == previous_version
        )
        target_version = active_entry.get("parent")
        target = next(
            (
                entry for entry in registry["versions"]
                if entry["version"] == target_version
            ),
            None,
        )
        if not target:
            raise HTTPException(status_code=409, detail="No previous model version is available")
        bundle = make_model_bundle(MODEL_DIR, target_version)
        active_entry["status"] = "archived"
        target["status"] = "active"
        registry["active"] = target_version
        write_registry(MODEL_DIR, registry)
        install_bundle(request.app, bundle)
    return {
        "version": target_version,
        "previous_version": previous_version,
    }


@app.get("/health")
def health(request: Request):
    with _model_lock:
        metadata = getattr(request.app.state, "metadata", {})
        models = getattr(request.app.state, "models", {})
    return {
        "status": "ok",
        "model_version": metadata.get("version"),
        "trained_at": metadata.get("trained_at"),
        "modules": [module for module in MODULES if module in models],
        "loaded": len(models) == len(MODULES),
    }


@app.get("/metrics")
def metrics(request: Request):
    with _model_lock:
        metadata = request.app.state.metadata
    return {
        "model_version": metadata.get("version"),
        "trained_at": metadata.get("trained_at"),
        "metrics": metadata.get("metrics", {}),
        "importances": metadata.get("importances", {}),
        "thresholds": metadata.get("thresholds", {}),
        "notes": metadata.get("notes", []),
        "operational_impact": metadata.get("operational_impact"),
    }


def feature_phrase(module, feature, value):
    if module == "ato":
        if feature == "device_changed":
            return "a new device" if value == 1 else "the device history"
        if feature == "failed_logins_24h":
            return f"{value} failed logins"
        if feature == "amount_z":
            return f"an amount z-score of {value:.1f}"
        if feature == "is_new_receiver":
            return "a first-time Receiver" if value == 1 else "a known Receiver"

    if module == "scam_receiver":
        if feature == "receiver_complaints":
            return f"{value} Receiver complaints"
        if feature == "receiver_trust":
            return f"a Receiver trust score of {value:g}"
        if feature == "receiver_age_days":
            return f"a Receiver account age of {value} days"
        if feature == "amount_z":
            return f"an amount z-score of {value:.1f}"

    if module == "collusion":
        if feature == "pair_txn_count":
            return f"{value} recent payments between the accounts"
        if feature == "both_accounts_new":
            return "both accounts being new" if value == 1 else "account age history"
        if feature == "reciprocal_5star_count":
            return f"{value} reciprocal 5-star reviews"
        if feature == "receiver_other_senders_count":
            return f"{value} other Senders paying this Receiver"
    return f"{feature} value {value}"


def explain_risk(module, values, ordered_features, base_risk, occluded_risks):
    if base_risk < 0.30:
        return None

    contributions = []
    for feature, occluded_risk in zip(ordered_features, occluded_risks):
        risk_drop = base_risk - float(occluded_risk)
        if risk_drop >= 0.05:
            contributions.append((risk_drop, feature, values[feature]))
    contributions.sort(key=lambda item: item[0], reverse=True)

    phrases = [
        feature_phrase(module, feature, value)
        for _, feature, value in contributions[:2]
    ]
    if not phrases:
        return None
    if len(phrases) == 1:
        explanation = f"{phrases[0]} raises the risk."
    else:
        explanation = f"{phrases[0]} and {phrases[1]} raise the risk."
    return f"AI model ({MODULE_LABELS[module]}): {explanation}"


@app.post("/predict")
def predict(payload: PredictionInput, request: Request):
    started = time.perf_counter()
    risks = {module: 0.0 for module in MODULES}
    reasons = []
    try:
        with _model_lock:
            models = request.app.state.models
            metadata = request.app.state.metadata
            neutral_risks = request.app.state.neutral_risks
        supplied = payload.model_dump(exclude_none=True)

        for module in MODULES:
            module_input = supplied.get(module)
            if module_input is None:
                continue
            ordered_features = metadata["features"][module]
            values = module_input
            if set(values) != set(ordered_features):
                raise ValueError(f"Metadata features do not match {module} input")
            if values == NEUTRAL_VALUES[module]:
                risks[module] = round(
                    neutral_risks[module],
                    4,
                )
                continue

            model = models[module]
            model_frame = pd.DataFrame(
                [[values[name] for name in ordered_features]],
                columns=ordered_features,
            )
            risk = float(model.predict_proba(model_frame)[0, 1])
            risks[module] = round(risk, 4)
            if risk < 0.30:
                continue

            occlusion_rows = []
            for feature in ordered_features:
                occluded_values = dict(values)
                occluded_values[feature] = NEUTRAL_VALUES[module][feature]
                occlusion_rows.append([
                    occluded_values[name] for name in ordered_features
                ])
            occlusion_frame = pd.DataFrame(
                occlusion_rows,
                columns=ordered_features,
            )
            occluded_risks = model.predict_proba(occlusion_frame)[:, 1]
            reason = explain_risk(
                module,
                values,
                ordered_features,
                risk,
                occluded_risks,
            )
            if reason:
                reasons.append(reason)

        return {
            "risks": risks,
            "reasons": reasons,
            "model_version": metadata.get("version"),
        }
    finally:
        latency_ms = (time.perf_counter() - started) * 1000
        logger.info(json.dumps({
            "event": "prediction",
            "module_risks": risks,
            "latency_ms": round(latency_ms, 2),
        }, sort_keys=True))
