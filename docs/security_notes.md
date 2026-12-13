# Security Notes

## Implemented safeguards

- Passwords are hashed with `bcryptjs`; password hashes are excluded from normal User serialization.
- REST and Socket.io authentication use signed JWTs. Suspended accounts are denied, and admin routes check roles.
- Password changes increment the user's session version, invalidating older JWTs and disconnecting their active sockets.
- Authentication and general API requests have rate limits.
- Helmet security headers are enabled, `X-Powered-By` is disabled, and JSON request bodies are limited to 100kb.
- Zod validates request input. Registration and profile updates reject unknown fields rather than accepting mass assignment.
- `express-mongo-sanitize` removes Mongo-style operator injection from request input.
- CORS allows only the configured `CLIENT_URL`.
- Wallet balance changes use atomic conditional database updates, avoiding multi-document transactions.
- Admin model retraining, promotion and rollback actions are recorded as `ModelEvent` audit entries with the admin identity.
- Socket connections require a valid JWT and database-backed active user; clients cannot choose their room memberships.
- AI administrative endpoints require the shared `AI_SERVICE_KEY` and compare it with a constant-time comparison.
- Transaction, notification, review and complaint access checks bind private reads and writes to the authenticated user or Transaction participants.

## Limitations

- Local development uses HTTP and local secrets; it is not a production deployment.
- Access JWTs are kept in browser `localStorage`, so a successful cross-site scripting flaw could expose them.
- There are no refresh tokens, email verification, or real OTP delivery.
- Rate limiting is process-local and is not distributed across multiple server instances.
- Admin credentials, service keys, JWT secrets and label salts are manually configured in local `.env` files.
- Simulated money, training labels and fraud datasets are not evidence of real-world fraud performance.
- Monitoring, centralized security logs, alerting and a formal incident response process are not included.

## Production hardening to add

- Serve the application only over HTTPS and put authentication credentials in `HttpOnly`, `Secure`, `SameSite` cookies.
- Add short-lived access tokens and a revocable refresh-token flow.
- Deliver OTPs through a vetted provider and never expose the code to browser responses.
- Use a managed secrets manager and rotate secrets, service keys and signing keys.
- Use a shared rate-limit store, structured redacted logs, security monitoring and alerting.
- Add deployment-specific origin allowlists, security headers review, backups and incident response procedures.
- Complete independent security testing and operational review before handling real money or personal data.
