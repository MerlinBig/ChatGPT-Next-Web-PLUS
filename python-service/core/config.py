"""Shared env/config. Reads from process env (populated by docker-compose env_file)."""

import os
from pathlib import Path

SCRIPTS_DIR = Path(os.getenv("SCRIPTS_DIR", "/scripts"))
WORK_DIR = Path(os.getenv("WORK_DIR", "/workdir"))
WORK_DIR.mkdir(parents=True, exist_ok=True)

MONGO_URI = os.getenv(
    "MONGO_URI",
    os.getenv(
        "MONGODB_URL",
        "mongodb://serverMcp:123456@host.docker.internal:27022/serverMcp?authSource=admin",
    ),
)
MONGO_DB = os.getenv("MONGO_DB", "serverMcp")
