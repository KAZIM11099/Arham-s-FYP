# Testing Guide

Run server commands from the `server` folder. The database must be running locally and configured through `server/.env`.

## 0. Start the local AI service

The model files are already trained. Do not run training again to start the API. In the first terminal, from the project root:

```bash
cd ai-service
source venv/Scripts/activate
uvicorn app:app --host 127.0.0.1 --port 8000
```

In another terminal, test the service:

```bash
cd ai-service
source venv/Scripts/activate
python test_api.py
```

The server's `AI_ENABLED` setting is `true` in `server/.env`; keep the AI terminal running before starting the Node server.

## 1. Unit and integration test scripts

These scripts create temporary test data, run assertions against server services/routes, and remove their temporary data:

```powershell
npm run test:concurrency
npm run test:trust
npm run test:reviews
npm run test:fraud
npm run test:admin
npm run test:sockets
npm run test:labels
```

These scripts force `AI_ENABLED=false` in their own process, so they do not depend on the AI service. `test:sockets` starts the app and authenticated Socket.IO server against a temporary local database, checks user/admin event isolation and suspension disconnects, then cleans up.
`test:labels` uses a temporary database and temporary CSV folder to verify admin labels, feature-version filtering, safe CSV columns, and deterministic references.

Run all unit-style and integration checks in sequence with `npm run test:all`; it stops at the first failing command and excludes live scenarios and comparison. `npm run test:security` starts an isolated app/database and checks headers, JWT rejection, strict validation, rate limiting, IDOR protection, response privacy and AI-service key handling.
The security test checks the AI service on port 8000 when available; otherwise it prints a clear skip for those external checks.

The server creates the HTTP listener and Socket.IO endpoint together. For manual checks, run the usual `npm run dev`; the client development server proxies both `/api` requests and `/socket.io` WebSocket traffic to port 5000.
The fraud tests also verify the AI-alone cap and rule-agreement policy: AI risk below rule agreement is capped at `0.84`, while rule risk of `0.60` or higher can agree with a block. The decision thresholds remain `0.30`, `0.60`, and `0.85`.

The simulated training labels are stored separately from Transactions and never change balances or trust scores:

```powershell
npm run simulate:labels
npm run simulate:labels:clean
```

`simulate:labels` replaces existing demo rows and creates 30 fraud and 30 genuine examples per module with seed 777. The clean command removes only simulated demo labels.

## 2. Human-reviewed model lifecycle

The admin AI page requires the AI service and server to share `AI_SERVICE_KEY`; keep this value private and never put it in the client. `LABEL_SALT` is required for hashed export references. Set `RETRAIN_MIN_LABELS` and `RETRAIN_MIN_PER_CLASS` in both service environment files.

From `ai-service`, run the prediction and lifecycle tests with:

```powershell
.\venv\Scripts\python.exe -m pytest
```

An admin starts retraining from **AI Model**. The active model continues scoring while a candidate trains. The original simulated training data is always included. Admin labels use the configurable `admin_sample_weight` (current default `1.0`); simulated demo labels are included only after selecting the demo-only option. A candidate is never promoted automatically: the safety gate must pass and an admin must explicitly confirm promotion. Promotion keeps the prior version for rollback.

Candidate reports are written to `ai-service/reports/retrain_<version>.md`; the API exposes only the report name.

## 3. Rules-vs-AI comparison

With the AI service running, run from the `server` folder:

```bash
npm run compare:ai
```

It reads the seeded sample from each shifted CSV, calls `/predict`, and writes the comparison to `docs/rules_vs_ai.md`. It does not need the web server or MongoDB.
The report compares rules, AI, the uncapped maximum, and the capped policy. The capped policy can reduce block-level recall but prevents AI alone from blocking a payment.

## 4. HTTP scenario test

With MongoDB, the AI service, and the Node server running, run:

```powershell
cd server
npm run test:scenarios
```

The scenario runner uses the live API at `http://localhost:5000/api`, plus the local MongoDB for historical setup and cleanup. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `server/.env` to run the admin checks and detect AI mode. Results go to `docs/scenario_results_rules_ai.md` when AI is enabled and reachable, otherwise to `docs/scenario_results_rules.md`; the older `docs/scenario_results.md` is left untouched. If authentication requests receive HTTP 429, set `RATE_LIMIT_AUTH_MAX=500` in `server/.env` and restart the server before rerunning.
S13 creates its held Transaction directly and tests admin approval and duplicate approval; S15 and S16 report the AI cap and the decision the AI risk alone would imply.

## 5. Manual demo

Start the server, load the repeatable demo data, and start the client in another terminal:

```powershell
cd server
npm run seed:demo
npm run dev
```

```powershell
cd client
npm run dev
```

Open the Vite URL shown in the client terminal. Demo users share password `Demo12345`. The seed command prints a normal Sender, the Account Takeover (ATO) victim, the Scam Receiver, and a Collusion account login to try. Run `npm run seed:demo` again to replace the prior seed data, or run `npm run seed:clean` to remove only demo users and their related records.
