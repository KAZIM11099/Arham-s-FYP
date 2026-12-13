# Synthetic Fraud Model Evaluation

Threshold metrics use the app thresholds 0.30 (OTP) and 0.60 (hold). Confusion cells are shown as TN/FP/FN/TP at 0.50.

| Module | Model | Split | Precision@0.5 | Recall@0.5 | F1@0.5 | PR-AUC | ROC-AUC | P@0.30 | R@0.30 | FPR@0.30 | P@0.60 | R@0.60 | FPR@0.60 | TN/FP/FN/TP |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| ato | Baseline LR | test | 0.610 | 0.923 | 0.735 | 0.814 | 0.961 | 0.448 | 0.940 | 0.087 | 0.688 | 0.917 | 0.031 | 2133/99/13/155 |
| ato | Baseline LR | shifted | 0.458 | 0.857 | 0.597 | 0.776 | 0.940 | 0.299 | 0.890 | 0.157 | 0.552 | 0.838 | 0.051 | 5154/426/60/360 |
| ato | Calibrated RF | test | 0.824 | 0.893 | 0.857 | 0.822 | 0.947 | 0.803 | 0.899 | 0.017 | 0.821 | 0.875 | 0.014 | 2200/32/18/150 |
| ato | Calibrated RF | shifted | 0.734 | 0.748 | 0.741 | 0.743 | 0.904 | 0.669 | 0.771 | 0.029 | 0.754 | 0.731 | 0.018 | 5466/114/106/314 |
| scam_receiver | Baseline LR | test | 0.831 | 0.935 | 0.880 | 0.871 | 0.964 | 0.653 | 0.940 | 0.038 | 0.892 | 0.935 | 0.009 | 2200/32/11/157 |
| scam_receiver | Baseline LR | shifted | 0.690 | 0.929 | 0.792 | 0.872 | 0.966 | 0.481 | 0.943 | 0.077 | 0.781 | 0.917 | 0.019 | 5405/175/30/390 |
| scam_receiver | Calibrated RF | test | 0.928 | 0.917 | 0.922 | 0.891 | 0.971 | 0.906 | 0.923 | 0.007 | 0.938 | 0.899 | 0.004 | 2220/12/14/154 |
| scam_receiver | Calibrated RF | shifted | 0.873 | 0.886 | 0.879 | 0.882 | 0.965 | 0.843 | 0.905 | 0.013 | 0.876 | 0.855 | 0.009 | 5526/54/48/372 |
| collusion | Baseline LR | test | 0.822 | 0.935 | 0.875 | 0.879 | 0.968 | 0.619 | 0.946 | 0.044 | 0.906 | 0.923 | 0.007 | 2198/34/11/157 |
| collusion | Baseline LR | shifted | 0.719 | 0.921 | 0.808 | 0.867 | 0.959 | 0.468 | 0.936 | 0.080 | 0.819 | 0.914 | 0.015 | 5429/151/33/387 |
| collusion | Calibrated RF | test | 0.927 | 0.911 | 0.919 | 0.919 | 0.967 | 0.918 | 0.929 | 0.006 | 0.933 | 0.911 | 0.005 | 2220/12/15/153 |
| collusion | Calibrated RF | shifted | 0.915 | 0.898 | 0.906 | 0.863 | 0.959 | 0.900 | 0.919 | 0.008 | 0.917 | 0.893 | 0.006 | 5545/35/43/377 |

## RF Training Cross-Validation

| Module | Mean PR-AUC | Std PR-AUC |
| --- | ---: | ---: |
| ato | 0.861 | 0.018 |
| scam_receiver | 0.869 | 0.036 |
| collusion | 0.857 | 0.020 |

## RF Recall by Fraud Variant at 0.5

| Module | Split | Variant | Rows | Recall |
| --- | --- | --- | ---: | ---: |
| ato | test | full_takeover | 83 | 1.000 |
| ato | test | label_noise | 10 | 0.100 |
| ato | test | quiet_takeover | 48 | 0.917 |
| ato | test | subtle | 27 | 0.815 |
| ato | shifted | full_takeover | 180 | 1.000 |
| ato | shifted | label_noise | 30 | 0.000 |
| ato | shifted | quiet_takeover | 121 | 0.587 |
| ato | shifted | subtle | 89 | 0.708 |
| scam_receiver | test | classic | 101 | 1.000 |
| scam_receiver | test | label_noise | 10 | 0.000 |
| scam_receiver | test | new_quiet | 39 | 0.949 |
| scam_receiver | test | turned_bad | 18 | 0.889 |
| scam_receiver | shifted | classic | 252 | 1.000 |
| scam_receiver | shifted | label_noise | 30 | 0.000 |
| scam_receiver | shifted | new_quiet | 91 | 0.868 |
| scam_receiver | shifted | turned_bad | 47 | 0.872 |
| collusion | test | label_noise | 9 | 0.000 |
| collusion | test | quiet_ring | 39 | 1.000 |
| collusion | test | review_only | 27 | 0.778 |
| collusion | test | ring | 93 | 1.000 |
| collusion | shifted | label_noise | 30 | 0.000 |
| collusion | shifted | quiet_ring | 113 | 1.000 |
| collusion | shifted | review_only | 59 | 0.780 |
| collusion | shifted | ring | 218 | 1.000 |

## RF Fraud Recall at Action Thresholds

| Module | Split | Recall@0.30 (OTP) | Recall@0.60 (hold) | Recall@0.85 (block) |
| --- | --- | ---: | ---: | ---: |
| ato | test | 0.899 | 0.875 | 0.810 |
| ato | shifted | 0.771 | 0.731 | 0.617 |
| scam_receiver | test | 0.923 | 0.899 | 0.851 |
| scam_receiver | shifted | 0.905 | 0.855 | 0.781 |
| collusion | test | 0.929 | 0.911 | 0.899 |
| collusion | shifted | 0.919 | 0.893 | 0.860 |

## Operational Impact

False-positive rates use test-split rows with `fraud_variant == 'none'` as the normal-row proxy; pre-noise labels are not stored. The combined estimates assume independence between the three model scores.

| Module | Normal rows | FPR@0.30 (OTP or higher) | FPR@0.60 (hold or higher) |
| --- | ---: | ---: | ---: |
| ato | 2232 | 1.658% | 1.434% |
| scam_receiver | 2232 | 0.717% | 0.448% |
| collusion | 2232 | 0.627% | 0.493% |
| All three (independence estimate) | N/A | 2.975% | 2.359% |

## Sanity Warnings

No sanity warnings.
