# Candidate Model Retraining Report: 1.3.0

- Parent active version: `1.0.0`
- Candidate version: `1.3.0`
- Admin label sample weight: `1`
- Created: `2026-12-13T16:04:33.106153+00:00`

## Candidate versus active metrics

| Module | Split | Model | PR-AUC | ROC-AUC | FPR @ 0.30 | FPR @ 0.60 | Recall @ 0.30 | Recall @ 0.60 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ato | original test | Active | 0.822 | 0.947 | 1.658% | 1.434% | 0.899 | 0.875 |
| ato | original test | Candidate | 0.822 | 0.947 | 1.658% | 1.434% | 0.899 | 0.875 |
| ato | shifted | Active | 0.743 | 0.904 | 2.867% | 1.792% | 0.771 | 0.731 |
| ato | shifted | Candidate | 0.743 | 0.904 | 2.867% | 1.792% | 0.771 | 0.731 |
| scam_receiver | original test | Active | 0.891 | 0.971 | 0.717% | 0.448% | 0.923 | 0.899 |
| scam_receiver | original test | Candidate | 0.891 | 0.971 | 0.717% | 0.448% | 0.923 | 0.899 |
| scam_receiver | shifted | Active | 0.882 | 0.965 | 1.272% | 0.914% | 0.905 | 0.855 |
| scam_receiver | shifted | Candidate | 0.882 | 0.965 | 1.272% | 0.914% | 0.905 | 0.855 |
| collusion | original test | Active | 0.919 | 0.967 | 0.627% | 0.493% | 0.929 | 0.911 |
| collusion | original test | Candidate | 0.919 | 0.967 | 0.627% | 0.493% | 0.929 | 0.911 |
| collusion | shifted | Active | 0.863 | 0.959 | 0.771% | 0.609% | 0.919 | 0.893 |
| collusion | shifted | Candidate | 0.863 | 0.959 | 0.771% | 0.609% | 0.919 | 0.893 |

## Labels and module status

| Module | Available labels | Labels used for training | Status |
| --- | --- | --- | --- |
| ato | admin fraud/genuine 0/0; simulated demo fraud/genuine 0/0 | admin fraud/genuine 0/0; simulated demo fraud/genuine 0/0 | not enough labels; copied active model |
| scam_receiver | admin fraud/genuine 0/0; simulated demo fraud/genuine 0/0 | admin fraud/genuine 0/0; simulated demo fraud/genuine 0/0 | not enough labels; copied active model |
| collusion | admin fraud/genuine 0/0; simulated demo fraud/genuine 0/0 | admin fraud/genuine 0/0; simulated demo fraud/genuine 0/0 | not enough labels; copied active model |

## Safety gate

**Eligible to promote:** No
- No module had enough valid labels to train a candidate model.

## Limitations

Admin decisions can have selection bias because only reviewed Transactions receive labels. The number of reviewed labels may be small, and a safety gate cannot establish real-world fraud accuracy. Admin holdouts below 20 rows are labeled indicative only; the configured holdout safety check still applies, but a small holdout is not evidence of model quality. Any simulated demo labels used here are explicitly marked and are only for demonstrating the training workflow; the original simulated training data remains part of every run.
