# Scenario Test Results

Run date: 2026-12-12T17:26:15.775Z

| Scenario | Expected | Actual | Rules risks | AI risks | Result |
| --- | --- | --- | --- | --- | --- |
| S1 Normal payment | approve | Could not register Scenario Sender 1: 429 Too many requests, please try again later | — | — | FAIL |
| S2 New device alone | approve | Cannot read properties of undefined (reading 'email') | — | — | FAIL |
| S3 New Receiver alone | approve | Cannot read properties of undefined (reading 'deviceId') | — | — | FAIL |
| S4 Large amount alone | approve | Could not register Scenario Sender 2: 429 Too many requests, please try again later | — | — | FAIL |
| S5 Account Takeover (ATO), full signal | block | Could not register Scenario Sender 3: 429 Too many requests, please try again later | — | — | FAIL |
| S6 Account Takeover (ATO), partial signal | otp or hold | Could not register Scenario Sender 4: 429 Too many requests, please try again later | — | — | FAIL |
| S7 Scam Receiver | hold or block | Could not register Scenario Sender 5: 429 Too many requests, please try again later | — | — | FAIL |
| S8 New honest Receiver | approve | Could not register Scenario Receiver 6: 429 Too many requests, please try again later | — | — | FAIL |
| S9 Collusion | hold or block | Could not register Scenario Sender 7: 429 Too many requests, please try again later | — | — | FAIL |
| S10 Old friends | approve | Could not register Scenario Sender 8: 429 Too many requests, please try again later | — | — | FAIL |
| S11 OTP verification flow | otp → completed; incorrect code returns attemptsLeft; 3 incorrect codes → blocked | Could not register Scenario Sender 9: 429 Too many requests, please try again later | — | — | FAIL |
| S12 Hard rules | self payment 400; insufficient balance 400; suspended login 403 | Could not register Scenario Sender 10: 429 Too many requests, please try again later | — | — | FAIL |
| S13 Admin approval flow | completed once; second approve 409 | Could not register Scenario Sender 11: 429 Too many requests, please try again later | — | — | FAIL |
| S14 Transaction privacy | third party 403; participant detail contains no otpCode | Could not register Scenario Sender 12: 429 Too many requests, please try again later | — | — | FAIL |
| S15 Subtle Account Takeover (ATO) | Informational: same device, two failed logins, new Receiver, and amount about 2.2x the usual | Could not register Scenario Sender 13: 429 Too many requests, please try again later | — | — | FAIL |
| S16 Subtle Scam Receiver | Informational: Receiver has one upheld Complaint, trust about 45, and is 10 days old | Could not register Scenario Sender 14: 429 Too many requests, please try again later | — | — | FAIL |

**0 of 16 scenarios passed.**

### S1 Normal payment

- Expected: approve
- Actual: Could not register Scenario Sender 1: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 1: 429 Too many requests, please try again later

### S2 New device alone

- Expected: approve
- Actual: Cannot read properties of undefined (reading 'email')
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Cannot read properties of undefined (reading 'email')

### S3 New Receiver alone

- Expected: approve
- Actual: Cannot read properties of undefined (reading 'deviceId')
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Cannot read properties of undefined (reading 'deviceId')

### S4 Large amount alone

- Expected: approve
- Actual: Could not register Scenario Sender 2: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 2: 429 Too many requests, please try again later

### S5 Account Takeover (ATO), full signal

- Expected: block
- Actual: Could not register Scenario Sender 3: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 3: 429 Too many requests, please try again later

### S6 Account Takeover (ATO), partial signal

- Expected: otp or hold
- Actual: Could not register Scenario Sender 4: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 4: 429 Too many requests, please try again later

### S7 Scam Receiver

- Expected: hold or block
- Actual: Could not register Scenario Sender 5: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 5: 429 Too many requests, please try again later

### S8 New honest Receiver

- Expected: approve
- Actual: Could not register Scenario Receiver 6: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Receiver 6: 429 Too many requests, please try again later

### S9 Collusion

- Expected: hold or block
- Actual: Could not register Scenario Sender 7: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 7: 429 Too many requests, please try again later

### S10 Old friends

- Expected: approve
- Actual: Could not register Scenario Sender 8: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 8: 429 Too many requests, please try again later

### S11 OTP verification flow

- Expected: otp → completed; incorrect code returns attemptsLeft; 3 incorrect codes → blocked
- Actual: Could not register Scenario Sender 9: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 9: 429 Too many requests, please try again later

### S12 Hard rules

- Expected: self payment 400; insufficient balance 400; suspended login 403
- Actual: Could not register Scenario Sender 10: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 10: 429 Too many requests, please try again later

### S13 Admin approval flow

- Expected: completed once; second approve 409
- Actual: Could not register Scenario Sender 11: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 11: 429 Too many requests, please try again later

### S14 Transaction privacy

- Expected: third party 403; participant detail contains no otpCode
- Actual: Could not register Scenario Sender 12: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 12: 429 Too many requests, please try again later

### S15 Subtle Account Takeover (ATO)

- Expected: Informational: same device, two failed logins, new Receiver, and amount about 2.2x the usual
- Actual: Could not register Scenario Sender 13: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 13: 429 Too many requests, please try again later

### S16 Subtle Scam Receiver

- Expected: Informational: Receiver has one upheld Complaint, trust about 45, and is 10 days old
- Actual: Could not register Scenario Sender 14: 429 Too many requests, please try again later
- Risk score: —
- Rules risks: —
- AI risks: —
- Reasons: None
- Explanation: Could not register Scenario Sender 14: 429 Too many requests, please try again later
