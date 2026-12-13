# Fraud Model Feature Contract

The Node app and AI model must use exactly the feature names defined below.

## Common feature

For a Sender with at least 5 completed sent Transactions, `amount_z` is calculated as:

```text
(amount - Sender's average amount) / max(Sender's standard deviation, 0.5 * average amount, 1)
```

The resulting value is clipped to the range `[-10, 10]` before it is stored or sent to the AI service. Amount context is also stored separately from model inputs as `features.context`: average amount, the current payment-to-average ratio rounded to one decimal place, and the number of completed sent Transactions used as history.
New Transactions save `features.featureVersion = 2`. Training exports skip decisions made on older feature versions so the changed amount definition is not mixed with older values.

If the Sender has fewer than 5 completed sent Transactions, use the existing fixed default:

- `amount_z = 0` if `amount <= 5000`
- `amount_z = 3` if `amount > 5000`

## ATO model features

- `device_changed` (0/1)
- `failed_logins_24h` (int)
- `amount_z` (float)
- `is_new_receiver` (0/1)

## Scam Receiver model features

- `receiver_complaints` (int)
- `receiver_trust` (0-100)
- `receiver_age_days` (int)
- `amount_z` (float)

## Collusion model features

- `pair_txn_count` (transfers between the two accounts, either direction, last 30 days)
- `both_accounts_new` (0/1, both accounts younger than 30 days)
- `reciprocal_5star_count` (int)
- `receiver_other_senders_count` (distinct other senders who paid the receiver in last 30 days)

## Final risk

When the AI service is available, combine rule and AI risk per module:

- If the rule risk is below `0.60`, cap the AI risk at `0.84`.
- Otherwise, use the AI risk without a cap.
- The final risk for a module is the higher of its rule risk and capped-or-uncapped AI risk.
- If an AI module risk is unavailable, use that module's rule risk.

The Transaction's final risk is the highest of the three resulting module risks. This policy means AI alone can send a payment to admin review, but cannot block it; a block requires the rules to reach at least `0.60`.

## Actions

| Final risk | Action |
| --- | --- |
| `< 0.30` | Approve |
| `>= 0.30` and `< 0.60` | OTP (simulated) |
| `>= 0.60` and `< 0.85` | Hold for admin |
| `>= 0.85` | Block |

## Optional AI service contract

When `AI_ENABLED=true`, the Node app sends a `POST` request to
`{AI_SERVICE_URL}/predict`. The request times out after 2 seconds. It sends
the same feature names used by the rule engine:

```json
{
  "ato": {
    "device_changed": 0,
    "failed_logins_24h": 0,
    "amount_z": 0,
    "is_new_receiver": 0
  },
  "scam_receiver": {
    "receiver_complaints": 0,
    "receiver_trust": 50,
    "receiver_age_days": 90,
    "amount_z": 0
  },
  "collusion": {
    "pair_txn_count": 0,
    "both_accounts_new": 0,
    "reciprocal_5star_count": 0,
    "receiver_other_senders_count": 0
  }
}
```

The AI service must return JSON in this shape. Every risk is a number from 0
to 1, and every reason is a plain-English string:

```json
{
  "risks": {
    "ato": 0,
    "scam_receiver": 0,
    "collusion": 0
  },
  "reasons": []
}
```

For each module, the Node app combines the AI and rule risks using the policy
above. If the AI service is disabled, times out, or returns an invalid
response, the Node app uses rule risks and records that AI was unavailable.

The admin learning cycle uses only the ordered module features listed above.
It never uses `features.context`, `fraud_variant`, user identifiers, names,
emails, device identifiers, IP addresses, or time-of-day data as model inputs.
Admin decisions are exported only for `featureVersion >= 2`.
