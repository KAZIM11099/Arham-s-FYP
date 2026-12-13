# Candidate Model Retraining Report: 1.1.0

- Parent active version: `1.0.0`
- Candidate version: `1.1.0`
- Created: `2026-12-12T23:09:14.987737+00:00`

## Candidate versus active metrics

| Module | Split | Model | PR-AUC | ROC-AUC | FPR @ 0.30 | FPR @ 0.60 | Recall @ 0.30 | Recall @ 0.60 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ato | original test | Active | 0.822 | 0.947 | 1.658% | 1.434% | 0.899 | 0.875 |
| ato | original test | Candidate | 0.820 | 0.947 | 1.658% | 1.434% | 0.899 | 0.881 |
| ato | shifted | Active | 0.743 | 0.904 | 2.867% | 1.792% | 0.771 | 0.731 |
| ato | shifted | Candidate | 0.736 | 0.906 | 2.832% | 1.846% | 0.771 | 0.738 |
| ato | admin holdout | Active | 1.000 | 1.000 | 0.000% | 0.000% | 0.875 | 0.875 |
| ato | admin holdout | Candidate | 1.000 | 1.000 | 0.000% | 0.000% | 0.875 | 0.875 |
| scam_receiver | original test | Active | 0.891 | 0.971 | 0.717% | 0.448% | 0.923 | 0.899 |
| scam_receiver | original test | Candidate | 0.893 | 0.972 | 0.717% | 0.493% | 0.923 | 0.917 |
| scam_receiver | shifted | Active | 0.882 | 0.965 | 1.272% | 0.914% | 0.905 | 0.855 |
| scam_receiver | shifted | Candidate | 0.884 | 0.965 | 1.308% | 0.914% | 0.905 | 0.864 |
| scam_receiver | admin holdout | Active | 1.000 | 1.000 | 0.000% | 0.000% | 1.000 | 1.000 |
| scam_receiver | admin holdout | Candidate | 1.000 | 1.000 | 0.000% | 0.000% | 1.000 | 1.000 |
| collusion | original test | Active | 0.919 | 0.967 | 0.627% | 0.493% | 0.929 | 0.911 |
| collusion | original test | Candidate | 0.905 | 0.966 | 0.627% | 0.538% | 0.923 | 0.911 |
| collusion | shifted | Active | 0.863 | 0.959 | 0.771% | 0.609% | 0.919 | 0.893 |
| collusion | shifted | Candidate | 0.857 | 0.959 | 0.771% | 0.627% | 0.912 | 0.898 |
| collusion | admin holdout | Active | 1.000 | 1.000 | 0.000% | 0.000% | 1.000 | 1.000 |
| collusion | admin holdout | Candidate | 1.000 | 1.000 | 0.000% | 0.000% | 1.000 | 1.000 |

## Labels and module status

| Module | Available labels | Labels used for training | Status |
| --- | --- | --- | --- |
| ato | admin fraud/genuine 0/0; simulated demo fraud/genuine 30/30 | admin fraud/genuine 0/0; simulated demo fraud/genuine 22/23 | retrained |
| scam_receiver | admin fraud/genuine 0/0; simulated demo fraud/genuine 30/30 | admin fraud/genuine 0/0; simulated demo fraud/genuine 22/23 | retrained |
| collusion | admin fraud/genuine 0/0; simulated demo fraud/genuine 30/30 | admin fraud/genuine 0/0; simulated demo fraud/genuine 22/23 | retrained |

## Safety gate

**Eligible to promote:** No
- collusion: original test PR-AUC dropped 0.014, beyond the 0.010 limit.

Improvements:
- ato: false-positive rate at 0.30 fell 0.000 on shifted.
- scam_receiver: original test PR-AUC improved by 0.002.
- scam_receiver: shifted PR-AUC improved by 0.003.

## Limitations

Admin decisions can have selection bias because only reviewed Transactions receive labels. The number of reviewed labels may be small, and a safety gate cannot establish real-world fraud accuracy. Any simulated demo labels used here are explicitly marked and are only for demonstrating the training workflow; the original simulated training data remains part of every retraining run.
