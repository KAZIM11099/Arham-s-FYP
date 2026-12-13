# Scenario Test Results

Run date: 2026-12-11T22:24:25.454Z

| Scenario | Expected | Actual | Result |
| --- | --- | --- | --- |
| S1 Normal payment | approve | approve | PASS |
| S2 New device alone | approve | approve | PASS |
| S3 New Receiver alone | approve | approve | PASS |
| S4 Large amount alone | approve | approve | PASS |
| S5 Account Takeover (ATO), full signal | block | block | PASS |
| S6 Account Takeover (ATO), partial signal | otp or hold | otp | PASS |
| S7 Scam Receiver | hold or block | block | PASS |
| S8 New honest Receiver | approve | approve | PASS |
| S9 Collusion | hold or block | block | PASS |
| S10 Old friends | approve | approve | PASS |
| S11 OTP verification flow | otp → completed; incorrect code returns attemptsLeft; 3 incorrect codes → blocked | otp → completed; wrong code → 2 attempts left; 3 wrong codes → blocked | PASS |
| S12 Hard rules | self payment 400; insufficient balance 400; suspended login 403 | self payment 400; insufficient balance 400; suspended login 403 | PASS |
| S13 Admin approval flow | completed once; second approve 409 | completed once; second approve 409 | PASS |
| S14 Transaction privacy | third party 403; participant detail contains no otpCode | third party 403; participant detail contains no otpCode | PASS |

**14 of 14 scenarios passed.**
