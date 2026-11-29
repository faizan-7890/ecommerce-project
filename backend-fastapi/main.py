"""
Veloce E-Commerce Backend — FastAPI + MySQL
Main application entry point.
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
import os
import time

load_dotenv()

from config import is_production
from database import engine, Base, get_db
from routers import products, categories, cart, orders, users, wishlist, reviews, coupons, payments, admin

# Table creation is handled via the lifespan context manager below


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Create database tables and auto-seed default products on startup."""
    try:
        Base.metadata.create_all(bind=engine)
        print("[OK] Database tables created/verified successfully")
        try:
            from seed import seed_data
            seed_data()
        except Exception as se:
            print(f"[WARN] Auto-seeding skipped: {se}")
    except Exception as e:
        print(f"[WARN] Could not initialize database: {e}")
    yield


app = FastAPI(
    title="Veloce E-Commerce API",
    description="Production-grade e-commerce REST API built with FastAPI and MySQL",
    version="2.0.0",
    lifespan=lifespan,
)

def get_allowed_origins() -> list[str]:
    """Parse FRONTEND_URL and optional CORS_ORIGINS without trailing slashes."""
    raw_sources = [os.getenv("FRONTEND_URL", "http://localhost:3000"), os.getenv("CORS_ORIGINS", "")]
    origins: list[str] = []
    for source in raw_sources:
        for item in source.split(","):
            cleaned = item.strip().rstrip("/")
            if cleaned and cleaned not in origins:
                origins.append(cleaned)
    return origins or ["http://localhost:3000"]


# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Security & Performance Middleware
@app.middleware("http")
async def add_security_and_telemetry_headers(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    process_time = time.time() - start_time
    response.headers["X-Process-Time"] = f"{process_time:.4f}s"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


# Global exception handler
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"message": "Internal Server Error" if is_production() else str(exc)},
    )




# ─── Health Check ────────────────────────────────────────────────────────────
@app.get("/")
def root():
    return {"message": "Veloce E-Commerce REST API is running... (FastAPI + MySQL)"}


@app.get("/api/health")
def health_check():
    from sqlalchemy import text
    from database import SessionLocal

    payload = {
        "status": "healthy",
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "framework": "FastAPI",
        "database": "up",
    }

    try:
        db = SessionLocal()
        db.execute(text("SELECT 1"))
        db.close()
        return payload
    except Exception as e:
        payload["status"] = "unhealthy"
        payload["database"] = "down"
        payload["message"] = "MySQL is unavailable"
        return JSONResponse(status_code=503, content=payload)


# ─── Mount Routers ───────────────────────────────────────────────────────────
app.include_router(products.router)
app.include_router(categories.router)
app.include_router(cart.router)
app.include_router(orders.router)
app.include_router(users.router)
app.include_router(wishlist.router)
app.include_router(reviews.router)
app.include_router(coupons.router)
app.include_router(payments.router)
app.include_router(admin.router)





if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
