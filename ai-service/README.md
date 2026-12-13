# AI Training Pipeline and Service

Phase 9A generates a separate simulated CSV dataset, trains and evaluates one model per fraud module, and runs a small probability smoke test. Phase 9B serves the existing saved models through FastAPI; starting the service does not retrain them.

Use Python 3.10 or 3.11. From the project root in Git Bash on Windows, run these commands in order to set up or regenerate the training data:

```bash
cd ai-service
python --version
python -m venv venv
source venv/Scripts/activate
python -m pip install -r requirements.txt
python generate_data.py
python train.py
python smoke_test.py
```

`generate_data.py` writes the main and shifted CSV files under `data/`. `train.py` saves calibrated random-forest models, baseline logistic-regression models, and model metadata under `models/`. It writes evaluation metrics and PNG charts under `reports/`. `smoke_test.py` loads the saved calibrated models and prints six sample risks for each fraud module.

The feature names and order match `docs/feature_contract.md`. `fraud_variant` is for analysis only and is not a model input. The data assumptions and limitations are documented in `docs/ai_data_assumptions.md`.

## Run the AI service

From the project root, activate the existing environment and start the API. It loads the calibrated and baseline models plus metadata once at startup.

```bash
cd ai-service
source venv/Scripts/activate
uvicorn app:app --host 127.0.0.1 --port 8000
```

In another terminal, run the API tests:

```bash
cd ai-service
source venv/Scripts/activate
python test_api.py
```

The service provides `/health`, `/metrics`, and `/predict`. It only binds to localhost.

## Human-reviewed retraining

`retrain_config.json` contains the configurable `admin_sample_weight` (current default `1.0`, selected by the weight experiment). Retraining records the weight used in candidate metadata and the report. The fixed safety-gate tolerances in the same file are not changed by the experiment.

To compare label weights `1`, `2`, `3`, and `5` across Random Forest seeds `42`, `43`, and `44`, run:

```powershell
python retrain_experiment.py
```

The experiment uses the current exported label CSVs and original base-data split, trains candidates in memory, evaluates them with the unchanged safety gate, and writes `reports/retrain_experiment.md`. It does not update the model registry or active model. The selected default weight is saved only when its runs pass the gate for every seed and module; otherwise the default is set back to `5`. In the latest run, weights `1` and `2` both passed all checks, so the tie-break selected `1.0` as the current default.

An admin holdout with fewer than 20 rows is labeled **indicative only (fewer than 20 rows)** in retraining output and the admin model page. It is not described as an improvement, and the configured holdout safety check itself remains unchanged.

Copy `.env.example` to `.env` and set `AI_SERVICE_KEY` to the same random value configured as `AI_SERVICE_KEY` in `server/.env`. The key protects only AI administration endpoints; `/predict`, `/health`, and `/models` retain their documented access behavior. Never commit the local `.env`.
