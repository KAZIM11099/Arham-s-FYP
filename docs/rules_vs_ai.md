# Rules vs AI Comparison

Run date: 2026-12-13T00:44:55.145Z

This comparison uses simulated shifted CSV data. It is not evidence of real-world fraud accuracy.

Per module sample: 150 labeled fraud rows and 350 labeled normal rows, selected with a fixed seed.

## Metrics by approach

| Module | Approach | Recall @ 0.30 | Recall @ 0.60 | Recall @ 0.85 | FPR @ 0.30 | FPR @ 0.60 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| ato | rules | 74.0% | 34.0% | 9.3% | 5.7% | 0.0% |
| ato | ai | 76.7% | 73.3% | 61.3% | 3.4% | 2.3% |
| ato | combined_max | 84.7% | 73.3% | 61.3% | 7.7% | 2.3% |
| ato | combined_policy | 84.7% | 73.3% | 33.3% | 7.7% | 2.3% |
| scam_receiver | rules | 78.0% | 32.0% | 0.0% | 5.1% | 0.3% |
| scam_receiver | ai | 91.3% | 86.0% | 80.0% | 2.9% | 2.9% |
| scam_receiver | combined_max | 91.3% | 86.0% | 80.0% | 5.4% | 2.9% |
| scam_receiver | combined_policy | 91.3% | 86.0% | 32.0% | 5.4% | 2.9% |
| collusion | rules | 92.0% | 40.0% | 0.0% | 0.6% | 0.0% |
| collusion | ai | 92.0% | 90.0% | 86.7% | 0.0% | 0.0% |
| collusion | combined_max | 93.3% | 90.0% | 86.7% | 0.6% | 0.0% |
| collusion | combined_policy | 93.3% | 90.0% | 40.0% | 0.6% | 0.0% |

## Combined recall by fraud variant

| Module | Fraud variant | Sampled rows | Recall @ 0.50 |
| --- | --- | ---: | ---: |
| ato | full_takeover | 58 | 100.0% |
| ato | quiet_takeover | 44 | 65.9% |
| ato | subtle | 35 | 71.4% |
| scam_receiver | classic | 89 | 100.0% |
| scam_receiver | new_quiet | 30 | 96.7% |
| scam_receiver | turned_bad | 20 | 90.0% |
| collusion | quiet_ring | 39 | 100.0% |
| collusion | review_only | 22 | 77.3% |
| collusion | ring | 79 | 100.0% |

label_noise rows are normal-looking rows whose labels were flipped on purpose, low recall is expected


## Conclusion

Compared with rules-only, AI-only adds recall for ato at 0.30, ato at 0.60, ato at 0.85, scam_receiver at 0.30, scam_receiver at 0.60, scam_receiver at 0.85, collusion at 0.60, collusion at 0.85.
AI-only has more false alarms for ato at 0.60, scam_receiver at 0.60.
At the block threshold, combined_policy recall is lower than combined_max for ato: 61.3% to 33.3%, scam_receiver: 80.0% to 32.0%, collusion: 86.7% to 40.0%.
This is the policy cost: capping AI may reduce block-level recall. The benefit is that AI alone cannot auto-block: a strong AI risk can still send the payment to admin review, while a block requires rule risk of at least 0.60. The tables show false-positive rates and recall for the sampled rows. All results are from simulated data and do not establish real-world fraud performance.

## Collusion rule tuning

| Measurement | Before | After |
| --- | ---: | ---: |
| Collusion rules FPR @ 0.30 | 10.6% | 0.6% |
| Collusion combined-policy recall @ 0.60 | 90.0% | 90.0% |
