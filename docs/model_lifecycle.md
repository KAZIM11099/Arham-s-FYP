# Human-Reviewed AI Model Lifecycle

## In simple terms

The active model keeps scoring every new Transaction while a separate candidate is trained. Training never switches the active model. An admin reviews the candidate metrics and safety gate, then must explicitly choose **Promote**. Previous versions remain available so an admin can roll back.

## What becomes a label

Only Transactions with `features.featureVersion >= 2` and complete numeric module features can be exported. The feature columns use the exact names and order in [feature_contract.md](./feature_contract.md). `amount_z` is clipped to `[-10, 10]` at export.

- Approving a held Transaction labels it genuine (`0`) for ATO, Scam Receiver, and Collusion.
- Rejecting with ATO, Scam Receiver, or Collusion labels fraud (`1`) only for the chosen module.
- Rejecting with **Not sure**, or without a fraud type, uses the highest module risk as fraud only when that risk is at least `0.60`. Otherwise the row is excluded.
- Older feature versions, incomplete feature objects, and non-numeric feature values are excluded.

The CSV contains only that module's features, `label`, `source`, `decided_on`, and a short salted hash reference. It contains no account IDs, emails, names, device IDs, IP addresses, or time-of-day data. The original Transaction ID is never written to the CSV.

Simulated demo labels live in the separate `TrainingLabel` collection. They do not create or alter users, Transactions, balances, or Trust Scores. They are excluded from exports unless an admin explicitly selects the demo-only option. The deterministic demo generator replaces old demo rows and uses seed `777`.

## Candidate training and safety gate

Every training run includes the original simulated training partition using the same stratified 80/20 split and seed as the initial training. Exported label rows are added to that base set with the configurable `admin_sample_weight` (default `5`); base rows have weight `1`. The selected weight is recorded in candidate metadata and the retraining report. A module with too few valid labels is copied from the active version and reported as **not enough labels**.

When there are enough admin labels for a stratified holdout with at least four examples of each class, 25% are held aside for evaluation and are not used in fitting.
If a module's holdout has fewer than 20 rows, its metrics are labeled **indicative only (fewer than 20 rows)**, not evidence of model quality. The existing safety-gate holdout check still applies, but this small holdout is not reported as an improvement in the gate summary.

## Weight experiment

Run `python retrain_experiment.py` from `ai-service` to compare label weights `1`, `2`, `3`, and `5` across Random Forest seeds `42`, `43`, and `44`. It reads the active version and the CSV label files but trains candidates in memory; it does not change the active model or model registry. The report is saved as `reports/retrain_experiment.md`.

The experiment reports mean and worst-seed PR-AUC changes, mean FPR changes, and the fraction of seed/module checks that pass the existing gate. The best observed weight is the one with the highest pass rate, with ties going to the smaller weight. It becomes the default only if all three seeds pass for all three modules. If no weight passes all nine checks, the default is kept at `5`. In the latest experiment, weights `1` and `2` both passed all nine checks, so the tie-break selected `1.0`; that is the current default. The gate tolerances are not adjusted by the experiment.

A candidate is eligible only when every module that was retrained meets all of these checks:

- Original test PR-AUC drops by no more than `0.01`.
- Shifted-set PR-AUC drops by no more than `0.015`.
- FPR at `0.30` and `0.60` rises by no more than `0.01` on both original and shifted data.
- If an admin holdout exists, its PR-AUC is not below the active model's.

The tolerances are in `ai-service/retrain_config.json`. They are safety limits, not guarantees of real-world accuracy. An ineligible candidate cannot be promoted. Even an eligible candidate requires an explicit admin confirmation.

## Versions, promotion, and rollback

The first registry setup copies the existing model artifacts into `models/versions/1.0.0` and leaves the original files in place. Retraining creates a new minor version and never overwrites an existing version folder. The registry marks it as a candidate.

Promotion atomically changes the registry's active version and reloads the three active models under a lock. `/predict` continues to work with the old model during training and uses the new model after promotion. **Rollback to previous version** changes the registry and reloads that prior version. Retraining, promotion, and rollback are recorded in the server's `ModelEvent` audit collection with the admin ID.

Candidate comparison and limitations are saved as `ai-service/reports/retrain_<version>.md`; the admin page shows the current gate, version history, and recent audit events.

## Limitations

Admin labels are subject to selection bias: only reviewed Transactions receive human labels. Small label counts can be unrepresentative, and a passing gate only checks the specified test sets and tolerances. Simulated demo labels mirror documented assumptions and demonstrate the workflow; they are not real user behavior. All training and evaluation data in this project is simulated, so results show that the learning loop works, not real-world accuracy.
