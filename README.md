# P2P Trust Platform

This project is a simulated-money P2P platform where Senders make Transactions to Receivers and every Transaction is checked for fraud risk. It combines a React client, an Express API with local MongoDB, and a FastAPI service that provides the fraud model.

## Architecture

```text
React client (5173) -> Express API (5000) <-> local MongoDB
                              |
                              +-------------> FastAPI AI service (8000)
```

## Prerequisites

- Windows 10/11 with Git Bash
- Node.js 20.19+ or 22.12+
- Python 3.10 or 3.11
- Local MongoDB Community Server, installed as the `MongoDB` Windows service
- Git Bash (used as a terminal only; this project setup does not require Git commands)

## Windows setup

### 1. Configure the environment files

In Git Bash, from the project root:

```bash
cp server/.env.example server/.env
cp ai-service/.env.example ai-service/.env
```

Edit both files. Set a random `JWT_SECRET` of at least 32 characters in `server/.env`. Generate one random service key, then put the same value in `server/.env` and `ai-service/.env` as `AI_SERVICE_KEY`. Set a random `LABEL_SALT`; set `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the local administrator. Do not copy real keys into `.env.example` or share `.env` files.

For example, generate random values in Git Bash with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

### 2. Start the MongoDB Windows service

Open an elevated Git Bash window and run:

```bash
net start MongoDB
```

The server connects to the local database `fyp_trust_platform` at `127.0.0.1:27017`.

### 3. Install and start the AI service

```bash
cd ai-service
python --version
python -m venv venv
source venv/Scripts/activate
python -m pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000
```

Keep this terminal open. The API docs are at `http://127.0.0.1:8000/docs`.

### 4. Install and start the Express server

In a second Git Bash terminal:

```bash
cd server
npm install
npm run seed:admin
npm run dev
```

Keep this terminal open. The health endpoint is `http://localhost:5000/api/health`.

### 5. Install and start the React client

In a third Git Bash terminal:

```bash
cd client
npm install
npm run dev
```

Open the Vite URL printed in the terminal, normally `http://localhost:5173`.

Start services in this order: **MongoDB, AI service, Express server, then React client**. The client can work with AI disabled, but fraud predictions will use the rule checks only.

## Ports

| Service | Port | Local URL |
| --- | ---: | --- |
| React + Vite | 5173 | `http://localhost:5173` |
| Express | 5000 | `http://localhost:5000/api/health` |
| FastAPI | 8000 | `http://127.0.0.1:8000/health` |
| MongoDB | 27017 | `mongodb://127.0.0.1:27017/fyp_trust_platform` |

## Environment variables

Names and purposes only; values belong in ignored local `.env` files.

### `server/.env`

| Name | Meaning |
| --- | --- |
| `PORT` | Express listening port |
| `MONGO_URI` | Local MongoDB connection string |
| `JWT_SECRET` | Secret used to sign and verify API and Socket.io JWTs |
| `CLIENT_URL` | The single allowed browser origin for CORS |
| `AI_SERVICE_URL` | Base URL of the FastAPI service |
| `AI_SERVICE_KEY` | Shared server-to-AI administrative API key |
| `LABEL_SALT` | Salt used to pseudonymize exported transaction label references |
| `RETRAIN_MIN_LABELS` | Minimum labels required to retrain a fraud module |
| `RETRAIN_MIN_PER_CLASS` | Minimum genuine and fraud labels required per module |
| `OTP_DEMO` | Whether simulated OTP codes may be returned for local demonstration |
| `AI_ENABLED` | Enables AI risk scoring when set to `true` |
| `RATE_LIMIT_MAX` | General API requests allowed per rate-limit window |
| `RATE_LIMIT_WINDOW_MINUTES` | General API rate-limit window |
| `RATE_LIMIT_AUTH_MAX` | Authentication requests allowed per rate-limit window |
| `ADMIN_EMAIL` | Email used by the local administrator seed command |
| `ADMIN_PASSWORD` | Password used by the local administrator seed command |

### `ai-service/.env`

| Name | Meaning |
| --- | --- |
| `AI_SERVICE_KEY` | Shared key required by AI administrative endpoints |
| `RETRAIN_MIN_LABELS` | Minimum labels used by the training workflow |
| `RETRAIN_MIN_PER_CLASS` | Minimum labels of each class used by the training workflow |

The client uses the Vite development proxy and does not receive the AI service key.

## Seeding and demo accounts

From `server/`:

```bash
npm run seed:admin
npm run seed:demo
npm run seed:clean
```

The admin created by `seed:admin` uses the `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `server/.env`. Demo accounts use the password `Demo12345`:

| Demo persona | Name | Email |
| --- | --- | --- |
| Normal Sender | Ayesha Malik | `ayesha.malik@seed.test` |
| Account Takeover (ATO) victim | Bilal Ahmed | `bilal.ahmed@seed.test` |
| Scam Receiver | Sana Tariq | `sana.tariq@seed.test` |
| Collusion account | Hamza Ali | `hamza.ali@seed.test` |
| Collusion account | Hira Shah | `hira.shah@seed.test` |

`seed:clean` removes only the `@seed.test` demo data, not the admin.

## Tests and checks

Run commands from the indicated directory.

### Server (`cd server`)

| Command | What it checks |
| --- | --- |
| `npm run test:all` | Runs the server test scripts in order and stops at the first failure; excludes live scenarios and comparison |
| `npm run test:labels` | Admin-decision labels, feature validation, CSV privacy and stable references |
| `npm run test:fraud` | Fraud rules, risk response, OTP and safe behavior on rule errors |
| `npm run test:trust` | Trust score calculations and history |
| `npm run test:reviews` | Review and complaint validation, reciprocal reviews and trust impact |
| `npm run test:admin` | Admin authorization, decisions, wallet safety, statistics and model routes |
| `npm run test:concurrency` | Concurrent wallet transfers and balance invariants |
| `npm run test:sockets` | Socket authentication, private notifications and admin events |
| `npm run test:security` | HTTP/JWT hardening, authorization, privacy, rate limits, payload validation and AI key checks |
| `npm run test:scenarios` | Full simulated Sender/Receiver fraud and Transaction behavior scenarios |
| `npm run compare:ai` | Compares rules, AI and the combined policy on simulated shifted data |
| `npm run simulate:labels` | Creates deterministic demo-only training labels |
| `npm run simulate:labels:clean` | Removes demo-only training labels |

`test:security` uses a temporary MongoDB database and starts the Express app in its own process. It checks the AI service on port 8000 when reachable and clearly skips those service checks if it is unavailable.

### AI service (`cd ai-service`)

```bash
source venv/Scripts/activate
python -m pytest
```

This runs API, registry, retraining and experiment tests.

### Client (`cd client`)

```bash
npm run lint
npm run build
```

## Rate limits for local testing and demos

The committed `.env.example` values are the safer starting point. Local `server/.env` files are sometimes configured with relaxed limits (`RATE_LIMIT_AUTH_MAX` and `RATE_LIMIT_MAX`) to support repeated test runs. Before a live demo, lower those two values in `server/.env` (for example, authentication to 10 requests and general traffic to 100 requests per window), then restart the server. Do not commit the relaxed local values.

## Troubleshooting

- **429 responses during tests:** local test scripts use a temporary app with an elevated general limit; if running a manual test repeatedly, increase `RATE_LIMIT_AUTH_MAX` or `RATE_LIMIT_MAX` only in local `server/.env`, then restart the server. Lower them again before a demo.
- **Port already in use:** close the process already using 5000, 5173 or 8000, or update the matching local service configuration and proxy. Keep the ports in sync.
- **AI shows “Not connected”:** check that Uvicorn is running on port 8000, check `AI_SERVICE_URL`, and confirm `AI_ENABLED=true` if AI scoring is expected. Confirm `AI_SERVICE_KEY` matches in the server and AI `.env` files for admin retraining.
- **MongoDB not running:** run `net start MongoDB` in an elevated terminal and check that `MONGO_URI` points to `127.0.0.1:27017`.
- **Python not found:** install Python 3.10 or 3.11, enable the PATH option in the installer, reopen Git Bash, and check `python --version`.

## Project structure

```text
client/       React, Vite, pages, components and custom CSS
server/       Express API, MongoDB models, authentication and services
ai-service/   FastAPI prediction service, datasets and model lifecycle
docs/         Feature contract, testing, security and model lifecycle docs
.github/      Copilot project instructions
```

## Known limitations

- Training and evaluation data are simulated and do not establish real-world accuracy.
- OTP delivery is simulated; there is no real message or email delivery.
- Wallet funds are simulated; there is no real bank integration.
- JWTs are stored in browser `localStorage`.
- There is no email verification.
- Local development does not use HTTPS.
