import json
import logging
import os
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import joblib


ROOT = Path(__file__).resolve().parent
MODEL_DIR = ROOT / "models"
MODULES = ("ato", "scam_receiver", "collusion")
ARTIFACT_NAMES = tuple(
    name
    for module in MODULES
    for name in (f"{module}_model.joblib", f"{module}_baseline_lr.joblib")
) + ("model_meta.json",)
logger = logging.getLogger("uvicorn.error")


def _read_metadata(path):
    return json.loads(path.read_text(encoding="utf-8"))


def read_registry(model_dir=MODEL_DIR):
    registry_path = Path(model_dir) / "registry.json"
    registry = json.loads(registry_path.read_text(encoding="utf-8"))
    versions = {
        entry.get("version"): entry
        for entry in registry.get("versions", [])
        if isinstance(entry, dict)
    }
    if registry.get("active") not in versions:
        raise ValueError("Model registry active version is missing")
    return registry


def write_registry(model_dir, registry):
    registry_path = Path(model_dir) / "registry.json"
    registry_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=registry_path.parent,
        prefix="registry-",
        suffix=".tmp",
        delete=False,
    ) as temporary:
        temporary.write(json.dumps(registry, indent=2) + "\n")
        temporary_path = Path(temporary.name)
    os.replace(temporary_path, registry_path)


def ensure_registry(model_dir=MODEL_DIR):
    model_dir = Path(model_dir)
    registry_path = model_dir / "registry.json"
    if registry_path.exists():
        return read_registry(model_dir)

    original_metadata = _read_metadata(model_dir / "model_meta.json")
    version = original_metadata.get("version") or "1.0.0"
    version_dir = model_dir / "versions" / version
    if version_dir.exists():
        missing = [name for name in ARTIFACT_NAMES if not (version_dir / name).is_file()]
        if missing:
            raise FileExistsError(
                f"Version folder {version} already exists but is incomplete"
            )
        metadata = _read_metadata(version_dir / "model_meta.json")
    else:
        version_dir.mkdir(parents=True, exist_ok=False)
        for name in ARTIFACT_NAMES:
            source = model_dir / name
            if not source.is_file():
                raise FileNotFoundError(f"Required initial model artifact is missing: {name}")
            shutil.copy2(source, version_dir / name)
        metadata = original_metadata

    created_at = metadata.get("trained_at") or datetime.now(timezone.utc).isoformat()
    registry = {
        "active": version,
        "versions": [{
            "version": version,
            "created_at": created_at,
            "parent": None,
            "status": "active",
            "metrics": metadata.get("metrics", {}),
            "gate": None,
            "labels_used": {},
        }],
    }
    write_registry(model_dir, registry)
    return registry


def _set_single_threaded(models):
    for model in models.values():
        for calibrated_model in getattr(model, "calibrated_classifiers_", []):
            estimator = getattr(calibrated_model, "estimator", None)
            if estimator is not None and hasattr(estimator, "n_jobs"):
                estimator.n_jobs = 1


def load_version_artifacts(model_dir, version):
    version_dir = Path(model_dir) / "versions" / version
    metadata = _read_metadata(version_dir / "model_meta.json")
    if any(module not in metadata.get("features", {}) for module in MODULES):
        raise ValueError("Version metadata must define features for all fraud modules")
    models = {
        module: joblib.load(version_dir / f"{module}_model.joblib")
        for module in MODULES
    }
    baselines = {
        module: joblib.load(version_dir / f"{module}_baseline_lr.joblib")
        for module in MODULES
    }
    _set_single_threaded(models)
    return models, baselines, metadata


def load_legacy_artifacts(model_dir=MODEL_DIR):
    model_dir = Path(model_dir)
    metadata = _read_metadata(model_dir / "model_meta.json")
    models = {
        module: joblib.load(model_dir / f"{module}_model.joblib")
        for module in MODULES
    }
    baselines = {
        module: joblib.load(model_dir / f"{module}_baseline_lr.joblib")
        for module in MODULES
    }
    _set_single_threaded(models)
    return models, baselines, metadata


def load_active_artifacts(model_dir=MODEL_DIR):
    try:
        registry = ensure_registry(model_dir)
        return load_version_artifacts(model_dir, registry["active"])
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
        logger.warning("Model registry could not be loaded; using legacy artifacts: %s", error)
        return load_legacy_artifacts(model_dir)


def bump_minor_version(version):
    parts = version.split(".")
    if len(parts) != 3 or not all(part.isdigit() for part in parts):
        raise ValueError(f"Invalid semantic model version: {version}")
    major, minor, _patch = (int(part) for part in parts)
    return f"{major}.{minor + 1}.0"
