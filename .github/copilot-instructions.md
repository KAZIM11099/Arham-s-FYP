# Project Instructions

- Stack: React (Vite, JavaScript), custom plain CSS only (no Tailwind), React Router, Axios, and Recharts; Node.js + Express 4 (CommonJS), Mongoose, local MongoDB (no Atlas), JWT, bcryptjs, Zod, helmet, express-rate-limit, express-mongo-sanitize, and cors; Python FastAPI + scikit-learn (later).
- Terminology: use Sender, Receiver, and Transaction. Never use buyer, seller, or order.
- Fraud types: Account Takeover (ATO), Scam Receiver, and Collusion.
- Wallet updates must use atomic conditional updates (`findOneAndUpdate` with `$inc` and a `balance >= amount` condition). Do not use multi-document MongoDB transactions.
- All API responses use the shape `{ success, message, data }`.
- Keep code simple and commented in easy English for a student; use small files and clear names.
- Build only what is asked in each task; do not add extra features.
- Never run git commands.
