"""Kaoqin worker: HTTP wrapper around the existing 实验表格/*.py scripts.

Design:
- Original scripts live in SCRIPTS_DIR (mounted read-only). Each script accepts
  a config JSON path as sys.argv[1]. We do NOT modify them — we copy them into
  a per-job working directory so the scripts' BASE_DIR picks up the job's
  inputs/outputs locally.
- Each job gets its own directory under WORK_DIR/{job_id}/ containing:
    - kaoqin_config.json         (caller-provided, with input filenames rewritten)
    - raw excel(s) + person excel (uploaded)
    - copies of the 5 scripts
    - output xlsx files produced by the pipeline
    - run.log (stdout/stderr)
- Job state is tracked in-memory and mirrored to Mongo (kaoqin_jobs).
"""

import json
import os
import shutil
import subprocess
import sys
import threading
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel
from pymongo import MongoClient

SCRIPTS_DIR = Path(os.getenv("SCRIPTS_DIR", "/scripts"))
WORK_DIR = Path(os.getenv("WORK_DIR", "/workdir"))
WORK_DIR.mkdir(parents=True, exist_ok=True)

MONGO_URI = os.getenv(
    "MONGO_URI",
    "mongodb://serverMcp:123456@mongo:27017/serverMcp?authSource=admin",
)
MONGO_DB = os.getenv("MONGO_DB", "serverMcp")
JOBS_COL = "kaoqin_jobs"

PIPELINE = [
    "app_june.py",
    "fix_special_rules.py",
    "kaoqin_stats.py",
    "kaoqin_user_stats.py",
    "export_kaoqin_excel.py",
]

_jobs_lock = threading.Lock()
_jobs: Dict[str, Dict[str, Any]] = {}


def _mongo():
    return MongoClient(MONGO_URI)[MONGO_DB]


def _persist(job: Dict[str, Any]) -> None:
    try:
        _mongo()[JOBS_COL].update_one(
            {"job_id": job["job_id"]}, {"$set": job}, upsert=True
        )
    except Exception as e:
        print(f"[warn] persist job failed: {e}", file=sys.stderr)


def _set(job_id: str, **patch) -> None:
    with _jobs_lock:
        job = _jobs.setdefault(job_id, {"job_id": job_id})
        job.update(patch)
        _persist(job)


def _append_log(job_id: str, line: str) -> None:
    with _jobs_lock:
        job = _jobs.setdefault(job_id, {"job_id": job_id, "log": []})
        job.setdefault("log", []).append(line)
        if len(job["log"]) > 2000:
            job["log"] = job["log"][-2000:]


def _job_dir(job_id: str) -> Path:
    d = WORK_DIR / job_id
    d.mkdir(parents=True, exist_ok=True)
    return d


app = FastAPI(title="kaoqin-worker")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {
        "ok": True,
        "scripts_dir": str(SCRIPTS_DIR),
        "scripts_present": [p.name for p in SCRIPTS_DIR.glob("*.py")] if SCRIPTS_DIR.exists() else [],
    }


@app.post("/jobs")
async def create_job(
    config: str = Form(...),
    raw_excels: List[UploadFile] = File(...),
    person_excel: UploadFile = File(...),
    special_people_excel: Optional[UploadFile] = File(None),
):
    """Create a new job: upload files + config, return job_id (not yet running)."""
    try:
        cfg = json.loads(config)
    except Exception as e:
        raise HTTPException(400, f"config is not valid JSON: {e}")

    job_id = datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:6]
    jdir = _job_dir(job_id)

    raw_names: List[str] = []
    for f in raw_excels:
        dst = jdir / f.filename
        dst.write_bytes(await f.read())
        raw_names.append(f.filename)

    person_name = person_excel.filename
    (jdir / person_name).write_bytes(await person_excel.read())

    special_name = ""
    if special_people_excel is not None and special_people_excel.filename:
        special_name = special_people_excel.filename
        (jdir / special_name).write_bytes(await special_people_excel.read())

    cfg["raw_excels"] = raw_names
    cfg["person_excel"] = person_name
    if special_name:
        cfg["special_people_excel"] = special_name

    cfg_path = jdir / "kaoqin_config.json"
    cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")

    for name in PIPELINE:
        src = SCRIPTS_DIR / name
        if not src.exists():
            raise HTTPException(500, f"script missing in SCRIPTS_DIR: {name}")
        shutil.copy2(src, jdir / name)

    _set(
        job_id,
        status="pending",
        created_at=datetime.utcnow().isoformat(),
        config=cfg,
        dir=str(jdir),
        log=[],
    )
    return {"job_id": job_id, "config": cfg}


def _run_pipeline(job_id: str) -> None:
    jdir = _job_dir(job_id)
    cfg_path = jdir / "kaoqin_config.json"
    _set(job_id, status="running", started_at=datetime.utcnow().isoformat())
    log_file = jdir / "run.log"
    with open(log_file, "w", encoding="utf-8") as lf:
        for script in PIPELINE:
            _append_log(job_id, f"===== {script} =====")
            lf.write(f"\n===== {script} =====\n")
            lf.flush()
            proc = subprocess.Popen(
                [sys.executable, script, str(cfg_path)],
                cwd=jdir,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            for line in proc.stdout:  # type: ignore[union-attr]
                line = line.rstrip()
                lf.write(line + "\n")
                lf.flush()
                _append_log(job_id, line)
                _set(job_id, current_script=script)
            code = proc.wait()
            if code != 0:
                _append_log(job_id, f"[ERROR] {script} exit={code}")
                _set(
                    job_id,
                    status="failed",
                    ended_at=datetime.utcnow().isoformat(),
                    error=f"{script} exited with {code}",
                )
                return
    _set(job_id, status="succeeded", ended_at=datetime.utcnow().isoformat())


@app.post("/jobs/{job_id}/run")
def run_job(job_id: str):
    with _jobs_lock:
        job = _jobs.get(job_id)
    if not job:
        raise HTTPException(404, "job not found")
    if job.get("status") == "running":
        return {"ok": True, "already": True}
    t = threading.Thread(target=_run_pipeline, args=(job_id,), daemon=True)
    t.start()
    return {"ok": True}


@app.get("/jobs/{job_id}")
def get_job(job_id: str, tail: int = 200):
    with _jobs_lock:
        job = _jobs.get(job_id)
    if not job:
        # try mongo
        doc = _mongo()[JOBS_COL].find_one({"job_id": job_id})
        if not doc:
            raise HTTPException(404, "job not found")
        doc.pop("_id", None)
        return doc
    out = dict(job)
    if "log" in out and tail > 0:
        out["log"] = out["log"][-tail:]
    return out


@app.get("/jobs")
def list_jobs(limit: int = 50):
    cur = (
        _mongo()[JOBS_COL]
        .find({}, {"log": 0})
        .sort("created_at", -1)
        .limit(limit)
    )
    out = []
    for d in cur:
        d.pop("_id", None)
        out.append(d)
    return {"jobs": out}


@app.get("/jobs/{job_id}/files")
def list_files(job_id: str):
    jdir = _job_dir(job_id)
    files = []
    for p in jdir.iterdir():
        if p.is_file() and (p.suffix in (".xlsx", ".xls", ".json", ".log")):
            files.append({"name": p.name, "size": p.stat().st_size})
    return {"files": files}


@app.get("/jobs/{job_id}/download")
def download(job_id: str, name: str):
    jdir = _job_dir(job_id)
    p = (jdir / name).resolve()
    if not str(p).startswith(str(jdir.resolve())) or not p.exists():
        raise HTTPException(404, "file not found")
    return FileResponse(p, filename=p.name)
