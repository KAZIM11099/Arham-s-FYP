# Scenario Test Results

Run date: 2026-12-13T00:38:49.127Z

| Scenario | Expected | Actual | Rules risks | AI risks | AI cap | AI-alone decision | Result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 Normal payment | approve | approve | ato=0.000, scam_receiver=0.000, collusion=0.000 | ato=0.006, scam_receiver=0.006, collusion=0.004 | — | — | PASS |
| S2 New device alone | approve | approve | ato=0.250, scam_receiver=0.000, collusion=0.000 | ato=0.005, scam_receiver=0.007, collusion=0.011 | — | — | PASS |
| S3 New Receiver alone | approve | approve | ato=0.000, scam_receiver=0.000, collusion=0.000 | ato=0.006, scam_receiver=0.006, collusion=0.004 | — | — | PASS |
| S4 Large amount alone | approve | approve | ato=0.000, scam_receiver=0.000, collusion=0.000 | ato=0.005, scam_receiver=0.013, collusion=0.004 | — | — | PASS |
| S5 Account Takeover (ATO), full signal | block | block | ato=1.000, scam_receiver=0.000, collusion=0.000 | ato=0.896, scam_receiver=0.008, collusion=0.004 | — | — | PASS |
| S6 Account Takeover (ATO), partial signal | otp or hold | hold | ato=0.550, scam_receiver=0.000, collusion=0.200 | ato=0.850, scam_receiver=0.008, collusion=0.005 | — | — | PASS |
| S7 Scam Receiver | hold or block | block | ato=0.000, scam_receiver=0.850, collusion=0.000 | ato=0.006, scam_receiver=0.911, collusion=0.016 | — | — | PASS |
| S8 New honest Receiver | approve | approve | ato=0.000, scam_receiver=0.000, collusion=0.000 | ato=0.006, scam_receiver=0.007, collusion=0.004 | — | — | PASS |
| S9 Collusion | hold or block | hold | ato=0.000, scam_receiver=0.000, collusion=0.490 | ato=0.009, scam_receiver=0.006, collusion=0.920 | — | — | PASS |
| S10 Old friends | approve | approve | ato=0.000, scam_receiver=0.000, collusion=0.200 | ato=0.009, scam_receiver=0.006, collusion=0.004 | — | — | PASS |
| S11 OTP verification flow | otp → completed; incorrect code returns attemptsLeft; 3 incorrect codes → blocked | otp → completed; wrong code → 2 attempts left; 3 wrong codes → blocked | — | — | — | — | PASS |
| S12 Hard rules | self payment 400; insufficient balance 400; suspended login 403 | self payment 400; insufficient balance 400; suspended login 403 | — | — | — | — | PASS |
| S13 Admin approval flow | completed once; second approve 409 | completed once; second approve 409 | — | — | — | — | PASS |
| S14 Transaction privacy | third party 403; participant detail contains no otpCode | third party 403; participant detail contains no otpCode | — | — | — | — | PASS |
| S15 Subtle Account Takeover (ATO) | Informational: same device, two failed logins, new Receiver, and amount about 2.2x the usual | hold | ato=0.000, scam_receiver=0.000, collusion=0.000 | ato=0.887, scam_receiver=0.005, collusion=0.004 | Yes | block | INFO |
| S16 Subtle Scam Receiver | Informational: Receiver has one upheld Complaint, trust about 45, and is 10 days old | otp | ato=0.000, scam_receiver=0.300, collusion=0.000 | ato=0.006, scam_receiver=0.268, collusion=0.004 | No | approve | INFO |

**16 of 16 scenarios passed.**
