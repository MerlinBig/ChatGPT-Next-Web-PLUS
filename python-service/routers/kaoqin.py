"""Kaoqin router: HTTP wrapper around 实验表格/*.py scripts.

Each job gets its own dir under WORK_DIR/{job_id}/ with the config JSON, uploaded
excels, copies of the pipeline scripts, and their output xlsx files. Job state
lives in-memory and is mirrored to Mongo (kaoqin_jobs).
"""

import json
import shutil
import subprocess
import sys
import threading
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from core.config import SCRIPTS_DIR, WORK_DIR
from core.mongo import mongo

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

router = APIRouter()


def _persist(job: Dict[str, Any]) -> None:
    try:
        mongo()[JOBS_COL].update_one(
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


@router.get("/health")
def health():
    return {
        "ok": True,
        "scripts_dir": str(SCRIPTS_DIR),
        "scripts_present": [p.name for p in SCRIPTS_DIR.glob("*.py")]
        if SCRIPTS_DIR.exists()
        else [],
    }


@router.post("/jobs")
async def create_job(
    config: str = Form(...),
    raw_excels: List[UploadFile] = File(...),
    person_excel: UploadFile = File(...),
    special_people_excel: Optional[UploadFile] = File(None),
):
    try:
        cfg = json.loads(config)
    except Exception as e:
        raise HTTPException(400, f"config is not valid JSON: {e}")

    job_id = datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:6]
    jdir = _job_dir(job_id)

    raw_names: List[str] = []
    for f in raw_excels:
        (jdir / f.filename).write_bytes(await f.read())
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


@router.post("/jobs/{job_id}/run")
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


@router.get("/jobs/{job_id}")
def get_job(job_id: str, tail: int = 200):
    with _jobs_lock:
        job = _jobs.get(job_id)
    if not job:
        doc = mongo()[JOBS_COL].find_one({"job_id": job_id})
        if not doc:
            raise HTTPException(404, "job not found")
        doc.pop("_id", None)
        return doc
    out = dict(job)
    if "log" in out and tail > 0:
        out["log"] = out["log"][-tail:]
    return out


@router.get("/jobs")
def list_jobs(limit: int = 50):
    cur = (
        mongo()[JOBS_COL]
        .find({}, {"log": 0})
        .sort("created_at", -1)
        .limit(limit)
    )
    out = []
    for d in cur:
        d.pop("_id", None)
        out.append(d)
    return {"jobs": out}


@router.get("/jobs/{job_id}/files")
def list_files(job_id: str):
    jdir = _job_dir(job_id)
    files = []
    for p in jdir.iterdir():
        if p.is_file() and (p.suffix in (".xlsx", ".xls", ".json", ".log")):
            files.append({"name": p.name, "size": p.stat().st_size})
    return {"files": files}


@router.get("/jobs/{job_id}/download")
def download(job_id: str, name: str):
    jdir = _job_dir(job_id)
    p = (jdir / name).resolve()
    if not str(p).startswith(str(jdir.resolve())) or not p.exists():
        raise HTTPException(404, "file not found")
    return FileResponse(p, filename=p.name)


@router.get("/export")
def export_by_month(year: int, month: int):
    """按年月现场从 Mongo 生成并下载 kaoqin_all_{YYYY}_{MM}.xlsx。

    调用 export_kaoqin_excel.py（只读三张集合：kaoqin_{YYYY}_{MM} /
    kaoqin_total_{YYYY}_{MM} / kaoqin_user_{YYYY}_{MM}），所以无需原始
    Excel、无需历史任务存在，只要 Mongo 里有数据即可。
    """
    from core.config import MONGO_URI, MONGO_DB

    mm = f"{month:02d}"
    fname = f"kaoqin_all_{year}_{mm}.xlsx"

    edir = WORK_DIR / "_exports" / f"{year}_{mm}"
    edir.mkdir(parents=True, exist_ok=True)

    cfg = {
        "year": year,
        "month": month,
        "output": {"export_excel": "kaoqin_all_{year}_{month}.xlsx"},
        "mongo": {
            "enabled": True,
            "uri": MONGO_URI,
            "db": MONGO_DB,
            "col_kaoqin": f"kaoqin_{year}_{mm}",
            "col_total": f"kaoqin_total_{year}_{mm}",
            "col_user": f"kaoqin_user_{year}_{mm}",
        },
    }
    cfg_path = edir / "kaoqin_config.json"
    cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")

    script_src = SCRIPTS_DIR / "export_kaoqin_excel.py"
    if not script_src.exists():
        raise HTTPException(500, "export_kaoqin_excel.py not in SCRIPTS_DIR")
    shutil.copy2(script_src, edir / "export_kaoqin_excel.py")

    proc = subprocess.run(
        [sys.executable, "export_kaoqin_excel.py", str(cfg_path)],
        cwd=edir,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise HTTPException(
            500,
            f"export failed (exit {proc.returncode}): {proc.stderr or proc.stdout}",
        )

    p = edir / fname
    if not p.exists():
        raise HTTPException(500, f"expected output missing: {fname}\n{proc.stdout}")
    return FileResponse(p, filename=fname)
