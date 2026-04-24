"""Shared Python service — hosts multiple FastAPI routers under one process.

Add a new sub-service by dropping a router module into routers/ and mounting it
below with a dedicated prefix. The container shares the main project's .env, so
any env var available to Next.js is also visible here.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers import kaoqin

app = FastAPI(title="python-service")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"ok": True, "services": ["kaoqin"]}


app.include_router(kaoqin.router, prefix="/kaoqin", tags=["kaoqin"])
