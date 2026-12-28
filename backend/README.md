# FitCheck 3D — Backend API (Node/Express + Postgres)

Day 1 foundation for the Member 2 (Backend, Data & Affiliate Ops) roadmap.

## Setup

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

*(On Windows PowerShell if `npm` scripts are restricted by execution policy, use `npm.cmd`.)*

## Scripts

- `npm run dev` — Start the Express server with `--watch` auto-reload on port `4000`.
- `npm start` — Start the Express server in production mode.
- `npm test` — Run backend unit/API tests (`node --test`).

## Endpoints (Day 1)

- `GET /` — Service metadata and roadmap day status.
- `GET /api/health` — API uptime and PostgreSQL connectivity status.
- `GET /api/v1` — Endpoint index and upcoming roadmap routes.
