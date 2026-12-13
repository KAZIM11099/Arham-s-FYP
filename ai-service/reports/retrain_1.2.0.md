# Candidate Model Retraining Report: 1.2.0

- Parent active version: `1.0.0`
- Candidate version: `1.2.0`
- Admin label sample weight: `1`
- Created: `2026-12-12T23:49:23.797613+00:00`

## Candidate versus active metrics

| Module | Split | Model | PR-AUC | ROC-AUC | FPR @ 0.30 | FPR @ 0.60 | Recall @ 0.30 | Recall @ 0.60 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ato | original test | Active | 0.822 | 0.947 | 1.658% | 1.434% | 0.899 | 0.875 |
| ato | original test | Candidate | 0.823 | 0.948 | 1.658% | 1.434% | 0.899 | 0.881 |
| ato | shifted | Active | 0.743 | 0.904 | 2.867% | 1.792% | 0.771 | 0.731 |
| ato | shifted | Candidate | 0.739 | 0.904 | 2.903% | 1.792% | 0.776 | 0.733 |
| ato | admin holdout (n=15); indicative only (fewer than 20 rows) | Active | 1.000 | 1.000 | 0.000% | 0.000% | 0.875 | 0.875 |
| ato | admin holdout (n=15); indicative only (fewer than 20 rows) | Candidate | 1.000 | 1.000 | 0.000% | 0.000% | 1.000 | 0.875 |
| scam_receiver | original test | Active | 0.891 | 0.971 | 0.717% | 0.448% | 0.923 | 0.899 |
| scam_receiver | original test | Candidate | 0.897 | 0.971 | 0.717% | 0.493% | 0.923 | 0.911 |
| scam_receiver | shifted | Active | 0.882 | 0.965 | 1.272% | 0.914% | 0.905 | 0.855 |
| scam_receiver | shifted | Candidate | 0.885 | 0.966 | 1.290% | 0.932% | 0.912 | 0.860 |
| scam_receiver | admin holdout (n=15); indicative only (fewer than 20 rows) | Active | 1.000 | 1.000 | 0.000% | 0.000% | 1.000 | 1.000 |
| scam_receiver | admin holdout (n=15); indicative only (fewer than 20 rows) | Candidate | 1.000 | 1.000 | 0.000% | 0.000% | 1.000 | 1.000 |
| collusion | original test | Active | 0.919 | 0.967 | 0.627% | 0.493% | 0.929 | 0.911 |
| collusion | original test | Candidate | 0.918 | 0.967 | 0.627% | 0.493% | 0.929 | 0.911 |
| collusion | shifted | Active | 0.863 | 0.959 | 0.771% | 0.609% | 0.919 | 0.893 |
| collusion | shifted | Candidate | 0.856 | 0.959 | 0.771% | 0.627% | 0.914 | 0.898 |
| collusion | admin holdout (n=15); indicative only (fewer than 20 rows) | Active | 1.000 | 1.000 | 0.000% | 0.000% | 1.000 | 1.000 |
| collusion | admin holdout (n=15); indicative only (fewer than 20 rows) | Candidate | 1.000 | 1.000 | 0.000% | 0.000% | 1.000 | 1.000 |

## Labels and module status

| Module | Available labels | Labels used for training | Status |
| --- | --- | --- | --- |
| ato | admin fraud/genuine 0/0; simulated demo fraud/genuine 30/30 | admin fraud/genuine 0/0; simulated demo fraud/genuine 22/23 | retrained |
| scam_receiver | admin fraud/genuine 0/0; simulated demo fraud/genuine 30/30 | admin fraud/genuine 0/0; simulated demo fraud/genuine 22/23 | retrained |
| collusion | admin fraud/genuine 0/0; simulated demo fraud/genuine 30/30 | admin fraud/genuine 0/0; simulated demo fraud/genuine 22/23 | retrained |

## Safety gate

**Eligible to promote:** Yes

Improvements:
- ato: original test PR-AUC improved by 0.001.
- scam_receiver: original test PR-AUC improved by 0.005.
- scam_receiver: shifted PR-AUC improved by 0.003.

## Limitations

Admin decisions can have selection bias because only reviewed Transactions receive labels. The number of reviewed labels may be small, and a safety gate cannot establish real-world fraud accuracy. Admin holdouts below 20 rows are labeled indicative only; the configured holdout safety check still applies, but a small holdout is not evidence of model quality. Any simulated demo labels used here are explicitly marked and are only for demonstrating the training workflow; the original simulated training data remains part of every run.
