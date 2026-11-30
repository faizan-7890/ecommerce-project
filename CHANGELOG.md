# Changelog

All notable changes to this project are documented here.

---

## [Unreleased] — `dev` branch

### Added
- `dev` integration branch consolidating all feature work for staged merges to `main`

---

## [0.4.0] — Railway Cloud Deployment (`feat/railway-setup` → PR #3)

### Added
- `backend-fastapi/railway.toml` — DOCKERFILE builder, `/api/health` healthcheck (120s timeout), `ON_FAILURE` restart (5 retries)
- `frontend/railway.toml` — DOCKERFILE builder, `/` healthcheck (120s timeout), `ON_FAILURE` restart
- `backend-fastapi/.dockerignore` — excludes `.venv/`, `__pycache__/`, `*.pyc`, `*.db`, `.env*`, `.pytest_cache/`
- `frontend/.dockerignore` — excludes `node_modules/`, `.next/`, `out/`, `.env*`, `coverage/`
- `backend-fastapi/tests/test_railway_config.py` — 5 unit tests for database URL normalization, CORS origin parsing, and environment detection
- `docs/12-deployment.md` — full Railway monorepo setup walkthrough

### Changed
- `backend-fastapi/config.py` — `is_production()` now checks `APP_ENV` → `NODE_ENV` → `RAILWAY_ENVIRONMENT`
- `backend-fastapi/database.py` — added `resolve_database_url()` normalizing `mysql://` → `mysql+pymysql://`, `MYSQL_URL` fallback, `connect_timeout` bumped to 5s
- `backend-fastapi/main.py` — added `get_allowed_origins()` for comma-separated CORS origins with trailing-slash stripping and deduplication
- `backend-fastapi/Dockerfile` — CMD uses `sh -c "uvicorn ... --port ${PORT:-8000}"` for Railway's dynamic `$PORT`
- `frontend/Dockerfile` — fixed `apk add --no-cache libc6-compat`, modernized `ENV KEY=VALUE` syntax, added `ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=""`

### Infrastructure (Railway — live)
- MySQL 8 managed service: `SUCCESS` with 500 MB persisted volume
- Backend: `SUCCESS` at https://backend-production-08176555.up.railway.app
- Frontend: `SUCCESS` at https://frontend-production-875cd487.up.railway.app

---

## [0.3.0] — Emails, Admin Split & Frontend Tests (`feat/emails-admin-split-frontend-tests` → PR #2)

### Added
- `backend-fastapi/services/email.py` — async SMTP client with STARTTLS support via `aiosmtplib`
- `backend-fastapi/services/order_notifications.py` — order confirmation, shipped, and refund transactional emails as background tasks
- `backend-fastapi/tests/test_email_service.py` — SMTP send, failure graceful degradation, STARTTLS toggle
- `backend-fastapi/tests/test_order_notifications.py` — trigger conditions for all 3 email types
- `frontend/src/__tests__/OrdersTab.test.tsx` — admin orders tab render and status update interaction
- `frontend/src/__tests__/api.test.ts` — typed API client GET/POST/PUT/DELETE, auth header injection, error handling
- `frontend/src/__tests__/helpers.test.ts` — price formatting, slug generation, date utilities
- `frontend/src/__tests__/motion.test.tsx` — FadeIn, Stagger, EmptyState reduced-motion behavior
- `vitest.config.ts` — Vitest + jsdom + path aliases for frontend tests
- `frontend/package.json` — `npm test` script using `vitest run`
- `.github/workflows/ci.yml` — `npm test` and `npm run build` added to frontend CI job

### Changed
- `frontend/src/app/admin/page.tsx` — slimmed to auth guard + tab switcher; extracted: `OverviewTab`, `ProductsTab`, `CategoriesTab`, `VariantsModal`, `OrdersTab`, `CouponsTab` as individual components
- `backend-fastapi/routers/payments.py` — fires `notify_order_confirmed` background task on payment success; fires `notify_order_refunded` on refund
- `backend-fastapi/routers/orders.py` — fires `notify_order_shipped` first time order status transitions to `SHIPPED`

### Environment variables added
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS`

---

## [0.2.0] — Payment Security & Core Tests (`fix/payment-security-and-tests` → PR #1)

### Fixed
- Payment bypass: mock signature (`mock_valid_signature_veloce_2026`) now only accepted when `is_production() == False` AND no real Razorpay keys configured
- Refund stock restoration: `restore_order_stock()` called on successful refund
- Frozen timestamps: `updated_at` properly updated on order/payment state transitions

### Added
- `backend-fastapi/tests/test_payments.py` — mock order creation, HMAC signature verification, mock-mode boundary conditions, webhook idempotency via `ProcessedWebhookEvent`
- Webhook idempotency table: `ProcessedWebhookEvent` deduplicates by `event_id` to handle Razorpay double-delivery
- Production guard: `POST /api/payments/webhook` returns `HTTP 503` when `RAZORPAY_WEBHOOK_SECRET` is absent in production
- `.github/workflows/ci.yml` — initial CI: `pip install -r requirements-dev.txt` + `python -m pytest` for backend

---

## [0.1.0] — Full-Stack Foundation

### Backend (FastAPI + MySQL rewrite from Express + PostgreSQL)
- SQLAlchemy ORM models: `User`, `Role`, `Product`, `Category`, `ProductVariant`, `Cart`, `CartItem`, `Order`, `OrderItem`, `Payment`, `Refund`, `Coupon`, `Review`, `Wishlist`, `Address`, `ProcessedWebhookEvent`
- Routers: `products`, `categories`, `cart`, `orders`, `payments`, `coupons`, `reviews`, `wishlist`, `addresses`, `users`, `admin`
- `GET /api/products/slug/{slug}` slug-based product endpoint
- `GET /api/health` healthcheck
- `GET /api/admin/export/orders` and `/export/products` CSV export
- Seed script: 8 diverse products with high-res Unsplash images on first boot

### Authentication
- Clerk JWT verification via JWKS public key with 1-hour in-memory cache
- `_jwks_url_from_publishable_key()` derives JWKS URL from `pk_test_`/`pk_live_` key
- `get_current_user()` auto-provisions MySQL user on first login with Clerk API fallback
- `clerkMiddleware` protects `/checkout`, `/profile`, `/orders`, `/wishlist`, `/admin`

### Payments
- Razorpay: `create-order`, `verify` (HMAC-SHA256), `webhook` (idempotent)
- Admin refunds via Razorpay Refunds API + stock restoration
- Mock payment mode for local dev (disabled automatically in production)

### Frontend (Next.js 16.2 + Turbopack)
- **Midnight Gold theme** via custom Tailwind palette
- **Framer Motion system:** `FadeIn`, `GradientMesh`, `MagneticLink`, `Stagger`, `StaggerItem`, `EmptyState` with `useReducedMotion()` support
- Pages: Home, Products, Product Detail, Cart, Checkout, Orders, Order Detail, Profile, Wishlist, Admin, Sign-in/Sign-up, Privacy Policy, Terms
- SEO JSON-LD schema markup on product pages
- MiniCart slide-in drawer with animated badge
- Order status stepper (Placed → Processing → Shipped → Delivered)
- Loading skeletons: `ProductSkeleton`, `CategorySkeleton`
- Admin analytics with Recharts bar/line charts
- Typed API client with auto-attached Clerk Bearer token

---

## [0.0.1] — Initial Scaffold

- Next.js + Express + PostgreSQL/Prisma initial structure
- Stripe payment integration (later replaced with Razorpay)
- Basic product catalog with anime-inspired seed data
