# Simulated AI Training Data Assumptions

## Purpose and scope

These CSV files are a separate, simulated training dataset. They are not demo users or Transactions in MongoDB. The generator writes one dataset for each fraud module and a separate shifted population for evaluation.

The feature names and order match `docs/feature_contract.md` exactly:

| Module | Ordered features |
| --- | --- |
| ATO | `device_changed`, `failed_logins_24h`, `amount_z`, `is_new_receiver` |
| Scam Receiver | `receiver_complaints`, `receiver_trust`, `receiver_age_days`, `amount_z` |
| Collusion | `pair_txn_count`, `both_accounts_new`, `reciprocal_5star_count`, `receiver_other_senders_count` |

`is_fraud` is the label. `fraud_variant` is analysis metadata and is never passed to a model. There is no time-of-day feature.

## Shared dataset settings

- Each main CSV has 12,000 rows; each shifted CSV has 6,000 rows.
- Generated fraud prevalence is exactly 7% before label noise.
- Both main and shifted CSVs have 1% label noise: 0.5% of all rows are randomly selected fraud cases changed to normal, and 0.5% are randomly selected normal cases changed to fraud. This balanced flipping keeps the observed fraud rate near 7%.
- A noisy normal row labelled as fraud is marked `label_noise`; a noisy fraud row labelled normal is marked `none`. The variant column follows the final label.
- Main data uses `numpy.random.default_rng(42)`. Shifted data uses `numpy.random.default_rng(99)`. The same seeds reproduce the CSVs.
- Count and binary features are stored as integers and clipped to 0–100 or 0–1 as appropriate. Trust is clipped to 0–100, age to 0–10,000 days, and `amount_z` to -5–20.
- Each module's fraud variants are assigned with the weights below. Normal cases and fraud cases intentionally overlap; genuine hard negatives and a subtle fraud variant prevent the data from being perfectly separable.

## ATO data

### Normal rows

- `device_changed`: Bernoulli probability 0.05, representing a genuine new phone. Shifted data increases this to 0.10.
- `failed_logins_24h`: Poisson mean 0.03. The initial mean of 0.15 would produce about 14% of rows with at least one failure, not the stated approximately 3%. The final mean is tuned to match that stated rate; shifted data doubles it to 0.06.
- `amount_z`: Normal mean 0 and standard deviation 1.
- 6% of normal rows are hard negatives with `amount_z` drawn from Normal(3.5, 0.8), representing genuine large payments. Shifted data increases this rate to 12%.
- `is_new_receiver`: Bernoulli probability 0.40.

### Fraud variants

| Variant | Share | `device_changed` | `failed_logins_24h` | `amount_z` | `is_new_receiver` |
| --- | ---: | --- | --- | --- | --- |
| `full_takeover` | 50% | Bernoulli 0.9 | Poisson(5) + 2 | Normal(4, 1.3) | Bernoulli 0.9 |
| `quiet_takeover` | 30% | Always 1 | Poisson(0.3) | Normal(3.5, 1.2) | Bernoulli 0.85 |
| `subtle` | 20% | Bernoulli 0.5 | Poisson(2) | Normal(2.2, 1.2) | Bernoulli 0.7 |

The subtle variant has weaker and overlapping signals so recall can be compared separately.

## Scam Receiver data

### Normal rows

- `receiver_complaints`: Poisson mean 0.04. A Poisson mean of 0.15 would yield roughly 14% with one or more complaints, rather than the stated approximately 4%. Mean 0.04 gives about 4% with one or two complaints; shifted data doubles it to 0.08.
- `receiver_trust`: Normal mean 65 and standard deviation 15, clipped to 0–100.
- `receiver_age_days`: 15% are honest new Receivers, uniformly distributed from 0–30 days; the rest are uniformly distributed from 30–700 days. Shifted data raises the new-honest share to 30%.
- `amount_z`: Normal mean 0 and standard deviation 1. Five percent are hard negatives drawn from Normal(3, 1.2); shifted data raises this rate to 10%.

### Fraud variants

| Variant | Share | Complaints | Trust | Age in days | `amount_z` |
| --- | ---: | --- | --- | --- | --- |
| `classic` | 60% | Poisson(3) + 2 | Normal(28, 12) | Uniform 0–45 | Normal(1.5, 1) |
| `new_quiet` | 25% | Poisson(1) + 1 | Normal(42, 12) | Uniform 0–20 | Normal(2.5, 1) |
| `turned_bad` | 15% | Poisson(2) + 1 | Normal(45, 15) | Uniform 60–400 | Normal(1, 1) |

`new_quiet` overlaps with honest new Receivers. `turned_bad` is an older account with less obvious signals.

## Collusion data

### Normal rows

- `pair_txn_count`: Poisson mean 0.8.
- 6% are genuine old friends with `pair_txn_count` drawn from Poisson(5) + 3 and zero reciprocal 5-star Reviews. Shifted data raises this group to 12%.
- `both_accounts_new`: Bernoulli probability 0.08; shifted data raises it to 0.16.
- `reciprocal_5star_count`: Poisson mean 0.1.
- `receiver_other_senders_count`: Poisson mean 4.

### Fraud variants

| Variant | Share | Pair count | Both new | Reciprocal 5-star count | Other Senders |
| --- | ---: | --- | --- | --- | --- |
| `ring` | 60% | Poisson(8) + 4 | Bernoulli 0.85 | Poisson(3) + 1 | Poisson(0.6) |
| `quiet_ring` | 25% | Poisson(4) + 3 | Bernoulli 0.6 | Poisson(1.5) + 1 | Poisson(1.5) |
| `review_only` | 15% | Poisson(2) + 2 | Bernoulli 0.5 | Poisson(2.5) + 1 | Poisson(2) |

`review_only` is the subtle variant. Old friends with many payments but no reciprocal Reviews are a hard-negative group.

## Shifted populations

Shifted data uses seed 99, 6,000 rows per fraud type, the same 7% generated fraud prevalence, and the same balanced 1% label noise as the main files. Each fraud distribution's means or probabilities are moved 25% toward the corresponding normal-population values (the remaining 75% of the original gap is retained). For example, ATO full-takeover `device_changed` moves from 0.90 toward the shifted normal rate 0.10, giving 0.70; its `amount_z` mean moves from 4.0 toward the shifted normal-mixture mean 0.42, giving 3.105. Poisson `failed_logins_24h` means and additive counts are also reduced toward normal; additive counts are rounded after the 25% reduction. Scam Receiver complaint counts, trust, age, and amount values are moved toward the shifted normal means. Collusion pair counts, reciprocal-review counts, other-Sender counts, and the `both_accounts_new` probability are similarly moved toward the shifted normal values. For sampled values transformed directly, the interpolation also reduces their spread; ATO `amount_z` uses the shifted mean with its original standard deviation. Integer-valued features are rounded after weakening.

Genuine hard-negative rates are multiplied by 2.0 relative to the main files: ATO genuine new-device and large-amount cohorts rise from 5% to 10% and 6% to 12%; Scam Receiver honest new-account and large-amount cohorts rise from 15% to 30% and 5% to 10%; Collusion old-friend and both-new cohorts rise from 6% to 12% and 8% to 16%. The normal ATO failed-login mean and normal Scam Receiver complaint mean are also doubled to 0.06 and 0.08. The larger shifted sample reduces metric noise; weaker fraud signals, more suspicious-looking genuine cases, and label noise are intended to make it a harder evaluation population, not to guarantee lower scores.

## Training and evaluation settings

- Each module is trained independently using only its four ordered feature columns. `fraud_variant` is never included in the feature matrix.
- The main data is split 80/20 with stratification and `random_state=42`.
- Baseline: `StandardScaler` followed by balanced `LogisticRegression(max_iter=1000)`.
- Main model: `CalibratedClassifierCV(method="sigmoid", cv=5)` around a `RandomForestClassifier` with 300 trees, maximum depth 8, minimum leaf size 5, `class_weight="balanced_subsample"`, and `random_state=42`.
- The RF training-part cross-validation uses five shuffled stratified folds and average precision (PR-AUC). Feature importance is measured by a separate plain RF with the same tree settings, fitted on the training partition.
- Evaluation includes threshold 0.5 metrics and confusion matrix, PR-AUC, ROC-AUC, app thresholds 0.30, 0.60, and 0.85, shifted data, and RF recall per fraud variant and action threshold.
- Operational false-positive rates use the test split's `fraud_variant == "none"` rows as the normal-row proxy because the files do not retain pre-noise labels. This also includes fraud cases flipped to normal and relabelled `none` by the noise process. The combined estimate for the maximum of the three RF probabilities is calculated as `1 - (1 - fpr_ato) * (1 - fpr_scam_receiver) * (1 - fpr_collusion)` separately at 0.30 and 0.60; it assumes the module scores are independent.
- Sanity warnings are emitted for feature importance above 0.70, PR-AUC above 0.995, a test-to-shifted PR-AUC drop greater than 0.15, or RF shifted PR-AUC exceeding RF test PR-AUC ("shifted set is not harder than test set").

## Limitations

This dataset is simulated. The models learn the patterns and assumptions written into this generator; these metrics show that the training, calibration, evaluation, and reporting pipeline works, but they do not prove performance on real fraud. Real behavior, changing tactics, population differences, and noisy investigations may differ substantially.

The later plan is to collect reviewed labels from real Transactions using the stored admin decisions (`adminDecision.action`), carefully validate those labels, and retrain only after there is enough representative data. Until then, these models are for development and demonstration, not production decisions.
