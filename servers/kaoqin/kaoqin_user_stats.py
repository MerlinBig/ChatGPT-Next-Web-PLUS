"""人员月度考勤统计脚本
优先从 MongoDB 的 kaoqin 集合读取；若配置 mongo.enabled=false，则从已处理 Excel 读取。
统计字段：名称、部门、月份、迟到/早退/加班/考勤异常等总数。
"""
from typing import List, Dict, Any

import pandas as pd
from pymongo import MongoClient
from pathlib import Path
import json
import sys

BASE_DIR = Path(__file__).resolve().parent
CONFIG_FILE = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else (BASE_DIR / "kaoqin_config.json")

def _load_cfg():
    if CONFIG_FILE.exists():
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}

CFG = _load_cfg()
TARGET_YEAR = int(CFG.get("year", 2025))
TARGET_MONTH = int(CFG.get("month", 6))

mongo_cfg = CFG.get("mongo", {}) or {}
MONGO_ENABLED = bool(mongo_cfg.get("enabled", False))
MONGO_URI = mongo_cfg.get("uri", "mongodb://serverMcp:123456@localhost:27022/serverMcp?authSource=admin")
MONGO_DB = mongo_cfg.get("db", "serverMcp")
SRC_COL = mongo_cfg.get("col_kaoqin", "kaoqin")
DST_COL = mongo_cfg.get("col_user", "kaoqin-user")

out_cfg = CFG.get("output", {}) or {}
processed_tmpl = out_cfg.get("processed_excel", "processed_304_{year}_{month}.xlsx")
PROCESSED_EXCEL = BASE_DIR / processed_tmpl.format(year=TARGET_YEAR, month=f"{TARGET_MONTH:02d}")


def _excel_engine(path: Path):
    suffix = str(path.suffix).lower()
    if suffix in [".xlsx", ".xlsm"]:
        return "openpyxl"
    if suffix == ".xls":
        return "xlrd"
    return None


def load_dataframe() -> pd.DataFrame:
    if MONGO_ENABLED:
        client = MongoClient(MONGO_URI)
        df = pd.DataFrame(list(client[MONGO_DB][SRC_COL].find()))
        client.close()
        if df.empty:
            raise ValueError("kaoqin 集合为空，请先生成数据")
        return df
    # fallback: 从 Excel 读取
    if not PROCESSED_EXCEL.exists():
        raise FileNotFoundError(f"未找到 {PROCESSED_EXCEL}，请先运行 app_june.py")
    return pd.read_excel(PROCESSED_EXCEL, engine=_excel_engine(PROCESSED_EXCEL))


def user_stats(df: pd.DataFrame, month: int) -> List[Dict[str, Any]]:
    # 过滤月份
    if "月" not in df.columns:
        raise KeyError("源数据缺少 '月' 列")
    df["月"] = pd.to_numeric(df["月"], errors="coerce")
    df = df[df["月"] == month]

    # 辅助列
    df["迟到次数"] = df["迟到1小时以内"] + df["迟到1小时以上"]
    df["早退次数"] = df["早退半小时以内"] + df["早退半小时以上"]
    if "工作日加班" not in df.columns:
        df["工作日加班"] = ((df["工作日"] == 1) & (df["日常加班时长"] > 0)).astype(int)
    if "非工作日加班" not in df.columns:
        df["非工作日加班"] = ((df["周末"] == 1) & (df["周末加班时长"] > 0)).astype(int)
    df["工作日加班次数"] = pd.to_numeric(df["工作日加班"], errors="coerce").fillna(0)
    df["非工作日加班次数"] = pd.to_numeric(df["非工作日加班"], errors="coerce").fillna(0)
    df["加班总时长"] = df["日常加班时长"] + df["周末加班时长"]

    grp = df.groupby(["名称", "部门"])
    docs = []
    for (name, dept), g in grp:
        late_within1 = g["迟到1小时以内"].sum()
        late_over1 = g["迟到1小时以上"].sum()
        late_total = g["迟到次数"].sum()

        early_within = g["早退半小时以内"].sum()
        early_over = g["早退半小时以上"].sum()
        early_total = g["早退次数"].sum()

        wk_ot_cnt = g["工作日加班次数"].sum()
        we_ot_cnt = g["非工作日加班次数"].sum()
        ot_total_cnt = wk_ot_cnt + we_ot_cnt
        ot_total_hours = g["加班总时长"].sum()

        anomaly_total = g.get("考勤异常", pd.Series(dtype=int)).sum()

        doc = {
            "名称": name,
            "部门": dept,
            "月份": month,
            "迟到总数": int(late_total),
            "迟到1小时以内总数": int(late_within1),
            "迟到1小时以上总数": int(late_over1),
            "早退总数": int(early_total),
            "早退半小时以内总数": int(early_within),
            "早退半小时以上总数": int(early_over),
            "加班总数": int(ot_total_cnt),
            "工作日加班总数": int(wk_ot_cnt),
            "非工作日加班总数": int(we_ot_cnt),
            "加班总时长": round(float(ot_total_hours), 2),
            "考勤异常总数": int(anomaly_total),
        }
        docs.append(doc)
    return docs


def save_to_mongo(docs: List[Dict[str, Any]]):
    if not MONGO_ENABLED:
        print("MongoDB 已禁用（mongo.enabled=false），人员统计不写入数据库。")
        return
    client = MongoClient(MONGO_URI)
    col = client[MONGO_DB][DST_COL]
    col.delete_many({})
    cleaned = [{k: (v.item() if hasattr(v, "item") else v) for k, v in d.items()} for d in docs]
    if cleaned:
        col.insert_many(cleaned)
    client.close()


def main():
    df = load_dataframe()
    # 仅统计指定年+月
    if "年" in df.columns:
        df["年"] = pd.to_numeric(df["年"], errors="coerce")
        df = df[df["年"] == TARGET_YEAR]
    docs = user_stats(df, TARGET_MONTH)
    save_to_mongo(docs)
    if MONGO_ENABLED:
        print(f"已写入 {len(docs)} 条人员统计至集合 {DST_COL}")
    else:
        print(f"人员统计完成（本次未写入 MongoDB）。记录数：{len(docs)}")


if __name__ == "__main__":
    main()
