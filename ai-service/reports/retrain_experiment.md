# In-memory Retraining Weight Experiment

The experiment loaded the active model read-only and trained candidates in memory. It did not write to the model registry, active models, or version folders.

## Per-weight and per-module metric changes

All changes are candidate minus active. Worst-case PR-AUC is the smallest change across the three seeds. Mean FPR change averages both thresholds on the original and shifted sets across seeds; positive values are increases.

| Admin sample weight | Module | Original-test PR-AUC mean delta | Original-test worst delta | Shifted PR-AUC mean delta | Shifted worst delta | Mean FPR change |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | ato | -0.0005 | -0.0015 | -0.0047 | -0.0048 | +0.000 pp |
| 1 | scam_receiver | +0.0018 | -0.0017 | +0.0013 | -0.0041 | +0.019 pp |
| 1 | collusion | -0.0007 | -0.0013 | -0.0056 | -0.0077 | +0.001 pp |
| 2 | ato | -0.0021 | -0.0028 | -0.0025 | -0.0042 | +0.021 pp |
| 2 | scam_receiver | +0.0008 | +0.0004 | -0.0015 | -0.0036 | +0.013 pp |
| 2 | collusion | -0.0032 | -0.0040 | -0.0051 | -0.0071 | +0.001 pp |
| 3 | ato | -0.0016 | -0.0030 | -0.0039 | -0.0057 | +0.002 pp |
| 3 | scam_receiver | +0.0015 | -0.0001 | -0.0049 | -0.0097 | +0.013 pp |
| 3 | collusion | -0.0070 | -0.0115 | -0.0049 | -0.0065 | +0.005 pp |
| 5 | ato | -0.0020 | -0.0027 | -0.0077 | -0.0080 | +0.004 pp |
| 5 | scam_receiver | -0.0007 | -0.0035 | +0.0005 | -0.0034 | +0.021 pp |
| 5 | collusion | -0.0112 | -0.0142 | -0.0069 | -0.0085 | +0.008 pp |

## Safety-gate pass fraction

| Admin sample weight | Passing seed/module runs | Pass fraction |
| ---: | ---: | ---: |
| 1 | 9/9 | 100.0% |
| 2 | 9/9 | 100.0% |
| 3 | 8/9 | 88.9% |
| 5 | 7/9 | 77.8% |

## Admin holdout sizes

| Module | Holdout rows | Interpretation |
| --- | ---: | --- |
| ato | 15 | indicative only (fewer than 20 rows) |
| scam_receiver | 15 | indicative only (fewer than 20 rows) |
| collusion | 15 | indicative only (fewer than 20 rows) |

- Best observed pass-rate weight (ties favor the smaller weight): `1`
- Configured default before this experiment: `5`
- Default updated to `1` because all seed/module runs passed.

## Limitations

The label set is small and may be biased toward reviewed cases. Differences between weights are partly random noise from the forest, even with fixed seeds. Admin holdouts with fewer than 20 rows are indicative only, and the configured gate still applies unchanged. The safety-gate tolerances were not loosened.
