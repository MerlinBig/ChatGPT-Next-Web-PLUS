import pandas as pd
from pathlib import Path
from datetime import datetime
from pymongo import MongoClient
import json
import sys

"""补丁脚本：在运行完 app_june.py 之后，
对考勤结果 (processed_304_{YEAR}_{MONTH:02d}.xlsx / Mongo 集合 kaoqin) 应用可配置的特殊规则。
规则来源：kaoqin_config.json -> special_rules，其中支持：
  {"type": "免迟到", "year": 2025, "month": 7, "days": [25,26,27], "department": "人力资源处"(可选)}
运行后：
• 覆盖保存 Excel (processed_304_{YEAR}_{MONTH:02d}.xlsx)
• 覆盖更新 MongoDB 集合 kaoqin
"""

BASE_DIR = Path(__file__).resolve().parent
CONFIG_FILE = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else (BASE_DIR / "kaoqin_config.json")

def _load_config():
    if CONFIG_FILE.exists():
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"year": 2025, "month": 6, "special_rules": []}

CFG = _load_config()
YEAR = int(CFG.get("year", 2025))
MONTH = int(CFG.get("month", 6))
out_cfg = CFG.get("output", {}) or {}
processed_tmpl = out_cfg.get("processed_excel", "processed_304_{year}_{month}.xlsx")
EXCEL_FILE = BASE_DIR / processed_tmpl.format(year=YEAR, month=f"{MONTH:02d}")


def _excel_engine(path: Path):
    suffix = str(path.suffix).lower()
    if suffix in [".xlsx", ".xlsm"]:
        return "openpyxl"
    if suffix == ".xls":
        return "xlrd"
    return None

mongo_cfg = CFG.get("mongo", {}) or {}
MONGO_ENABLED = bool(mongo_cfg.get("enabled", False))
MONGO_URI = mongo_cfg.get("uri", "mongodb://serverMcp:123456@localhost:27022/serverMcp?authSource=admin")
MONGO_DB = mongo_cfg.get("db", "serverMcp")
COL_NAME = mongo_cfg.get("col_kaoqin", "kaoqin")


def apply_rules(df: pd.DataFrame) -> pd.DataFrame:
    # 日期列确保为数字
    df["年"] = pd.to_numeric(df["年"], errors="coerce")
    df["月"] = pd.to_numeric(df["月"], errors="coerce")
    df["日"] = pd.to_numeric(df["日"], errors="coerce")

    rules = CFG.get("special_rules", []) or []
    for r in rules:
        if r.get("type") != "免迟到":
            continue
        ry = int(r.get("year", YEAR))
        rm = int(r.get("month", MONTH))
        if ry != YEAR or rm != MONTH:
            continue
        days = r.get("days", [])
        dept = r.get("department")
        cond = (df["年"] == ry) & (df["月"] == rm) & (df["日"].isin(days))
        if dept:
            cond &= (df["部门"] == dept)
        if cond.any():
            df.loc[cond, ["迟到1小时以内", "迟到1小时以上"]] = 0

    # 重新计算 迟到 列
    df["迟到"] = ((df["迟到1小时以内"] > 0) | (df["迟到1小时以上"] > 0)).astype(int)
    return df


def main():
    if not EXCEL_FILE.exists():
        raise FileNotFoundError(f"未找到 {EXCEL_FILE}，请先运行 app_june.py")

    df = pd.read_excel(EXCEL_FILE, engine=_excel_engine(EXCEL_FILE))
    df = apply_rules(df)

    # 覆盖保存 Excel
    df.to_excel(EXCEL_FILE, index=False)
    print("已应用特殊规则并覆盖保存 Excel")

    # 同步覆盖 MongoDB（可选）
    if MONGO_ENABLED:
        try:
            client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
            _ = client.server_info()
            col = client[MONGO_DB][COL_NAME]
            col.delete_many({})
            if not df.empty:
                col.insert_many(df.to_dict("records"))
            client.close()
            print(f"已将 {len(df)} 条记录写回 Mongo 集合 {COL_NAME}")
        except Exception as e:
            print(f"[警告] 写入 MongoDB 失败：{e}（已跳过，不影响 Excel 输出）")
    else:
        print("MongoDB 已禁用（mongo.enabled=false），跳过写入数据库。")


if __name__ == "__main__":
    main()
