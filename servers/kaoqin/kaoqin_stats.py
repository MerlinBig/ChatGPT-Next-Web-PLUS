"""部门考勤统计脚本
优先从 MongoDB 读取 kaoqin 集合；若配置 mongo.enabled=false，则从已处理 Excel 读取。
按部门生成迟到/早退/加班统计（基于人均排名）。
"""
from pathlib import Path
from typing import List, Dict, Any

import pandas as pd
from pymongo import MongoClient
import json
import sys

BASE_DIR = Path(__file__).resolve().parent
CONFIG_FILE = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else (BASE_DIR / "kaoqin_config.json")

def _load_config():
    if CONFIG_FILE.exists():
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"year": 2025, "month": 6}

CFG = _load_config()
TARGET_YEAR = int(CFG.get("year", 2025))
TARGET_MONTH = int(CFG.get("month", 6))

# 配置：Mongo 与输出
mongo_cfg = CFG.get("mongo", {}) or {}
MONGO_ENABLED = bool(mongo_cfg.get("enabled", False))
MONGO_URI = mongo_cfg.get("uri", "mongodb://serverMcp:123456@localhost:27022/serverMcp?authSource=admin")
MONGO_DB = mongo_cfg.get("db", "serverMcp")
SRC_COL = mongo_cfg.get("col_kaoqin", "kaoqin")
DST_COL = mongo_cfg.get("col_total", "kaoqin-total")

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
            raise ValueError("kaoqin 集合为空，先运行数据生成脚本。")
        return df
    # fallback: 从 Excel 读取
    if not PROCESSED_EXCEL.exists():
        raise FileNotFoundError(f"未找到 {PROCESSED_EXCEL}，请先运行 app_june.py")
    return pd.read_excel(PROCESSED_EXCEL, engine=_excel_engine(PROCESSED_EXCEL))


def department_stats(df: pd.DataFrame, month: int) -> List[Dict[str, Any]]:
    # 计算各部门聚合字段
    results = []

    # 方便统计：构造辅助列
    df["迟到次数"] = df["迟到1小时以内"] + df["迟到1小时以上"]
    df["早退次数"] = df["早退半小时以内"] + df["早退半小时以上"]
    if "工作日加班" not in df.columns:
        df["工作日加班"] = ((df["工作日"] == 1) & (df["日常加班时长"] > 0)).astype(int)
    if "非工作日加班" not in df.columns:
        df["非工作日加班"] = ((df["周末"] == 1) & (df["周末加班时长"] > 0)).astype(int)
    df["工作日加班次数"] = pd.to_numeric(df["工作日加班"], errors="coerce").fillna(0)
    df["非工作日加班次数"] = pd.to_numeric(df["非工作日加班"], errors="coerce").fillna(0)
    df["加班总时长"] = df["日常加班时长"] + df["周末加班时长"]

    # 部门粒度聚合
    dept_grp = df.groupby("部门")
    person_counts = dept_grp["名称"].nunique()

    # 先整体聚合 -> 再转成人均指标供排名使用
    totals = pd.DataFrame({
        "迟到合计": dept_grp["迟到次数"].sum(),
        "早退合计": dept_grp["早退次数"].sum(),
        "加班次数合计": dept_grp["工作日加班次数"].sum() + dept_grp["非工作日加班次数"].sum(),
        "加班时长合计": dept_grp["加班总时长"].sum(),
        "人员数": person_counts,
    })
    # 避免除零
    for col in ["迟到合计", "早退合计", "加班次数合计", "加班时长合计", "人员数"]:
        if col not in totals:
            totals[col] = 0
    totals["人均迟到"] = (totals["迟到合计"] / totals["人员数"].replace(0, pd.NA)).fillna(0)
    totals["人均早退"] = (totals["早退合计"] / totals["人员数"].replace(0, pd.NA)).fillna(0)
    totals["人均加班次数"] = (totals["加班次数合计"] / totals["人员数"].replace(0, pd.NA)).fillna(0)
    totals["人均加班时长"] = (totals["加班时长合计"] / totals["人员数"].replace(0, pd.NA)).fillna(0)

    # 排名：按人均指标，值越大越靠前
    dept_metrics = pd.DataFrame({
        "迟到排名": totals["人均迟到"].rank(ascending=False, method="min").astype(int),
        "早退排名": totals["人均早退"].rank(ascending=False, method="min").astype(int),
        "加班次数排名": totals["人均加班次数"].rank(ascending=False, method="min").astype(int),
        "加班时长排名": totals["人均加班时长"].rank(ascending=False, method="min").astype(int),
    })

    for dept, grp in dept_grp:
        people = person_counts[dept]
        late_within1 = grp["迟到1小时以内"].sum()
        late_over1 = grp["迟到1小时以上"].sum()
        late_total = grp["迟到次数"].sum()

        early_within = grp["早退半小时以内"].sum()
        early_over = grp["早退半小时以上"].sum()
        early_total = grp["早退次数"].sum()

        wk_ot_cnt = grp["工作日加班次数"].sum()
        we_ot_cnt = grp["非工作日加班次数"].sum()
        ot_total_cnt = wk_ot_cnt + we_ot_cnt

        ot_total_hours = grp["加班总时长"].sum()

        # 顶级 3 个人
        late_person_top3 = {k: int(v) for k, v in grp.groupby("名称")["迟到次数"].sum().sort_values(ascending=False).head(3).to_dict().items()}
        early_person_top3 = {k: int(v) for k, v in grp.groupby("名称")["早退次数"].sum().sort_values(ascending=False).head(3).to_dict().items()}
        # 部门加班前三人
        ot_cnt_person_top3 = {k: int(v) for k, v in (
            grp.groupby("名称")[["工作日加班次数", "非工作日加班次数"]].sum().sum(axis=1)
            ).sort_values(ascending=False).head(3).to_dict().items()}
        ot_hours_person_top3 = {k: round(float(v), 2) for k, v in grp.groupby("名称")["加班总时长"].sum().sort_values(ascending=False).head(3).to_dict().items()}

        result = {
            "月份": month,
            "部门": dept,
            "人员数": people,
            # 迟到
            "迟到1小时以内": int(late_within1),
            "迟到1小时以上": int(late_over1),
            "迟到次数合计": int(late_total),
            "人均迟到数": round(late_total / people, 2) if people else 0,
            "部门迟到严重前三": late_person_top3,
            "相对部门迟到排名": int(dept_metrics.loc[dept, "迟到排名"]),
            # 早退
            "早退半小时以内": int(early_within),
            "早退半小时以上": int(early_over),
            "早退次数合计": int(early_total),
            "人均早退数": round(early_total / people, 2) if people else 0,
            "部门早退严重前三": early_person_top3,
            "相对部门早退排名": int(dept_metrics.loc[dept, "早退排名"]),
            # 加班
            "工作日加班次数": int(wk_ot_cnt),
            "非工作日加班次数": int(we_ot_cnt),
            "人均加班数": round(ot_total_cnt / people, 2) if people else 0,
            "相对部门加班次数排名": int(dept_metrics.loc[dept, "加班次数排名"]),
            "累计加班时长": round(float(ot_total_hours), 2),
            "人均加班时长": round(float(ot_total_hours) / people, 2) if people else 0,
            "相对部门加班时长排名": int(dept_metrics.loc[dept, "加班时长排名"]),
            # 加班前三人
            "部门加班次数前三": ot_cnt_person_top3,
            "部门加班时长前三": ot_hours_person_top3,
        }
        results.append(result)

    return results


def save_to_mongo(docs: List[Dict[str, Any]]):
    if not MONGO_ENABLED:
        print("MongoDB 已禁用（mongo.enabled=false），统计结果不写入数据库。")
        return
    client = MongoClient(MONGO_URI)
    col = client[MONGO_DB][DST_COL]
    col.delete_many({})
    # 转换 numpy 类型为 Python 原生类型，去除 _id
    cleaned = []
    for d in docs:
        d = {k: (v.item() if hasattr(v, 'item') else v) for k, v in d.items()}
        d.pop('_id', None)
        cleaned.append(d)
    if cleaned:
        col.insert_many(cleaned)
    client.close()


def main():
    df = load_dataframe()
    # 仅统计指定年+月
    if "月" not in df.columns or "年" not in df.columns:
        raise KeyError("源数据缺少 '年' 或 '月' 列，请确认数据格式")
    df["年"] = pd.to_numeric(df["年"], errors="coerce")
    df["月"] = pd.to_numeric(df["月"], errors="coerce")
    df = df[(df["年"] == TARGET_YEAR) & (df["月"] == TARGET_MONTH)]

    stats_docs = department_stats(df, TARGET_MONTH)
    save_to_mongo(stats_docs)
    print(f"已写入 {len(stats_docs)} 条部门统计至集合 {DST_COL}")


if __name__ == "__main__":
    main()
