# 12. Deployment Guide

## 12.1 Target Deployment Architecture
- **Option A (Containerized Single-Host / AWS EC2)**: Launch via `docker-compose -f docker-compose.prod.yml up -d --build`.
- **Option B (Railway Monorepo — Recommended)**:
  Deploy three services in one Railway project:
  1. **MySQL** (Railway Managed Database plugin)
  2. **Backend (`backend-fastapi`)** — Root Directory: `backend-fastapi` (uses [`backend-fastapi/railway.toml`](../backend-fastapi/railway.toml))
  3. **Frontend (`frontend`)** — Root Directory: `frontend` (uses [`frontend/railway.toml`](../frontend/railway.toml))

---

## 12.2 Railway Setup Walkthrough

### 1. Provision MySQL
1. In your Railway project, click **+ New → Database → Add MySQL**.
2. Wait for the `MySQL` service to become healthy.

### 2. Deploy Backend (`backend-fastapi`)
1. Click **+ New → GitHub Repo → `faizan-7890/ecommerce-project`**.
2. Open **Settings → Source → Root Directory** and set `backend-fastapi`.
3. Railway automatically reads `backend-fastapi/railway.toml` (`Dockerfile`, healthcheck `/api/health`, dynamic `$PORT`).
4. Set **Variables**:
   - `APP_ENV=production`
   - `DATABASE_URL=${{MySQL.MYSQL_URL}}` (`database.py` automatically converts `mysql://` to `mysql+pymysql://`)
   - `FRONTEND_URL=https://${{frontend.RAILWAY_PUBLIC_DOMAIN}}` *(after generating the frontend public domain; optional `CORS_ORIGINS` for extra comma-separated origins)*
   - `CLERK_SECRET_KEY=sk_live_...`
   - `CLERK_PUBLISHABLE_KEY=pk_live_...`
   - `RAZORPAY_KEY_ID=rzp_live_...`
   - `RAZORPAY_KEY_SECRET=...`
   - `RAZORPAY_WEBHOOK_SECRET=...`
   - Optional SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS`
5. Under **Settings → Networking**, click **Generate Domain**.

### 3. Deploy Frontend (`frontend`)
1. Click **+ New → GitHub Repo → `faizan-7890/ecommerce-project`**.
2. Open **Settings → Source → Root Directory** and set `frontend`.
3. Railway automatically reads `frontend/railway.toml` (`Dockerfile`, healthcheck `/`).
4. Set **Variables** *(required at Docker build time via `ARG` in `frontend/Dockerfile`)*:
   - `NEXT_PUBLIC_API_URL=https://${{backend.RAILWAY_PUBLIC_DOMAIN}}/api`
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_...`
   - `CLERK_SECRET_KEY=sk_live_...`
5. Under **Settings → Networking**, click **Generate Domain**, then redeploy `backend-fastapi` if needed so `FRONTEND_URL` resolves to the new domain.
