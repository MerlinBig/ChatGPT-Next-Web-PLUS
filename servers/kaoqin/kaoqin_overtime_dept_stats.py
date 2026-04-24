"""仅加班（按部门）统计脚本

- 只从 MongoDB 读取考勤明细集合（配置见 kaoqin_config.json）
- 仅统计“加班相关”字段（沿用 kaoqin_stats.py 的口径）
- 仅输出有加班的部门（加班次数合计>0 或 加班时长合计>0）
- 输出 Excel 表格
"""

from __future__ import annotations

from pathlib import Path
import json
import re
from datetime import datetime

import pandas as pd
from pymongo import MongoClient


BASE_DIR = Path(__file__).resolve().parent
CONFIG_FILE = BASE_DIR / "kaoqin_config.json"


def _load_cfg() -> dict:
    if CONFIG_FILE.exists():
        return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    return {}


CFG = _load_cfg()
TARGET_YEAR = int(CFG.get("year", 2025))
TARGET_MONTH_START = int(CFG.get("month_start", 7))
TARGET_MONTH_END = int(CFG.get("month_end", 12))

mongo_cfg = CFG.get("mongo", {}) or {}
MONGO_ENABLED = bool(mongo_cfg.get("enabled", False))
MONGO_URI = mongo_cfg.get(
    "uri", "mongodb://serverMcp:123456@localhost:27022/serverMcp?authSource=admin"
)
MONGO_DB = mongo_cfg.get("db", "serverMcp")
SRC_COL = mongo_cfg.get("col_kaoqin", "kaoqin")
SRC_COL_TMPL = mongo_cfg.get("col_kaoqin_tmpl", "")

out_cfg = CFG.get("output", {}) or {}
export_tmpl = out_cfg.get("export_excel", "kaoqin_all_{year}_{month}.xlsx")
DEFAULT_OUTPUT = BASE_DIR / export_tmpl.format(year=TARGET_YEAR, month=f"{TARGET_MONTH_END:02d}")


def load_dataframe() -> pd.DataFrame:
    if not MONGO_ENABLED:
        raise RuntimeError(
            "MongoDB 已禁用（mongo.enabled=false）。该脚本按你的要求仅查数据库，请先开启 Mongo。"
        )
    client = MongoClient(MONGO_URI)
    df = pd.DataFrame(list(client[MONGO_DB][SRC_COL].find()))
    client.close()
    if df.empty:
        raise ValueError(f"MongoDB 集合 {SRC_COL} 为空，请先生成数据")
    return df


def load_dataframe_for_month_range(year: int, month_start: int, month_end: int) -> pd.DataFrame:
    if not MONGO_ENABLED:
        raise RuntimeError(
            "MongoDB 已禁用（mongo.enabled=false）。该脚本按你的要求仅查数据库，请先开启 Mongo。"
        )

    month_start, month_end = int(month_start), int(month_end)
    if month_start > month_end:
        month_start, month_end = month_end, month_start

    client = MongoClient(MONGO_URI)
    db = client[MONGO_DB]
    existing = set(db.list_collection_names())

    cols_to_read = []
    if SRC_COL_TMPL:
        for mo in range(month_start, month_end + 1):
            # 同时提供 month(补零) 与 m(不补零) 两种变量，兼容 kaoqin_07 和 kaoqin_7
            col_name = SRC_COL_TMPL.format(year=year, month=f"{mo:02d}", m=str(mo))
            cols_to_read.append(col_name)
            # 若模板里使用了 {month}（补零），但实际库里是不补零，也额外尝试一次
            if "{month}" in SRC_COL_TMPL and str(mo) != f"{mo:02d}":
                cols_to_read.append(SRC_COL_TMPL.format(year=year, month=str(mo), m=str(mo)))
    else:
        m = re.match(r"^(.*?)(?:_|-)(\d{1,2})$", str(SRC_COL).strip())
        if m:
            prefix = m.group(1)
            sep = "_" if "_" in str(SRC_COL) else "-"
            for mo in range(month_start, month_end + 1):
                cols_to_read.append(f"{prefix}{sep}{mo:02d}")
                cols_to_read.append(f"{prefix}{sep}{mo}")
        else:
            cols_to_read = [SRC_COL]

    # 去重 + 保留顺序
    seen = set()
    cols_to_read = [c for c in cols_to_read if not (c in seen or seen.add(c))]

    cols_to_read = [c for c in cols_to_read if c in existing]
    if not cols_to_read:
        cols_to_read = [SRC_COL]

    print(f"[信息] 本次统计将读取 MongoDB 集合：{cols_to_read}")

    frames = []
    for col in cols_to_read:
        data = list(db[col].find())
        if data:
            frames.append(pd.DataFrame(data))

    client.close()

    if not frames:
        raise ValueError(f"MongoDB 集合 {cols_to_read} 均为空，请先生成数据")
    return pd.concat(frames, ignore_index=True)


def overtime_dept_stats(df: pd.DataFrame, year: int, month_start: int, month_end: int) -> pd.DataFrame:
    if "年" not in df.columns or "月" not in df.columns:
        raise KeyError("源数据缺少 '年' 或 '月' 列，请确认集合内容")

    df = df.copy()
    df["年"] = pd.to_numeric(df["年"], errors="coerce")
    df["月"] = pd.to_numeric(df["月"], errors="coerce")
    month_start, month_end = int(month_start), int(month_end)
    if month_start > month_end:
        month_start, month_end = month_end, month_start
    df = df[(df["年"] == year) & (df["月"] >= month_start) & (df["月"] <= month_end)]

    if df.empty:
        return pd.DataFrame(
            columns=[
                "月份范围",
                "部门",
                "人员数",
                "工作日加班次数",
                "非工作日加班次数",
                "加班次数合计",
                "累计加班时长",
                "人均加班次数",
                "人均加班时长",
                "加班次数排名",
                "加班时长排名",
                "人均加班次数排名",
                "人均加班时长排名",
            ]
        )

    required = [
        "部门",
        "名称",
        "工作日",
        "周末",
        "日常加班时长",
        "周末加班时长",
    ]
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise KeyError(f"源数据缺少必要列: {missing}")

    if "工作日加班" not in df.columns:
        df["工作日加班"] = ((df["工作日"] == 1) & (df["日常加班时长"] > 0)).astype(int)
    if "非工作日加班" not in df.columns:
        df["非工作日加班"] = ((df["周末"] == 1) & (df["周末加班时长"] > 0)).astype(int)
    df["工作日加班次数"] = pd.to_numeric(df["工作日加班"], errors="coerce").fillna(0)
    df["非工作日加班次数"] = pd.to_numeric(df["非工作日加班"], errors="coerce").fillna(0)
    df["加班总时长"] = df["日常加班时长"] + df["周末加班时长"]

    dept_grp = df.groupby("部门")
    people = dept_grp["名称"].nunique()

    totals = pd.DataFrame(
        {
            "工作日加班次数": dept_grp["工作日加班次数"].sum(),
            "非工作日加班次数": dept_grp["非工作日加班次数"].sum(),
            "加班次数合计": dept_grp["工作日加班次数"].sum() + dept_grp["非工作日加班次数"].sum(),
            "累计加班时长": dept_grp["加班总时长"].sum(),
            "人员数": people,
        }
    ).reset_index()

    totals["月份范围"] = f"{month_start:02d}-{month_end:02d}"
    totals["人均加班次数"] = (
        totals["加班次数合计"] / totals["人员数"].replace(0, pd.NA)
    ).fillna(0)
    totals["人均加班时长"] = (
        totals["累计加班时长"] / totals["人员数"].replace(0, pd.NA)
    ).fillna(0)

    # 排名：值越大排名越靠前（与 kaoqin_stats.py 一致的方向）
    totals["加班次数排名"] = totals["加班次数合计"].rank(ascending=False, method="min").astype(int)
    totals["加班时长排名"] = totals["累计加班时长"].rank(ascending=False, method="min").astype(int)
    totals["人均加班次数排名"] = totals["人均加班次数"].rank(ascending=False, method="min").astype(int)
    totals["人均加班时长排名"] = totals["人均加班时长"].rank(ascending=False, method="min").astype(int)

    # 仅输出有加班的部门
    totals = totals[(totals["加班次数合计"] > 0) | (totals["累计加班时长"] > 0)]

    # 排序：先按累计加班时长降序，再按加班次数合计降序
    totals = totals.sort_values(by=["累计加班时长", "加班次数合计"], ascending=[False, False])

    # 格式化
    totals["累计加班时长"] = totals["累计加班时长"].astype(float).round(2)
    totals["人均加班时长"] = totals["人均加班时长"].astype(float).round(2)
    totals["人均加班次数"] = totals["人均加班次数"].astype(float).round(2)

    # 列顺序
    totals = totals[
        [
            "月份范围",
            "部门",
            "人员数",
            "工作日加班次数",
            "非工作日加班次数",
            "加班次数合计",
            "累计加班时长",
            "人均加班次数",
            "人均加班时长",
            "加班次数排名",
            "加班时长排名",
            "人均加班次数排名",
            "人均加班时长排名",
        ]
    ]
    return totals


def save_excel(df: pd.DataFrame, out_path: Path) -> Path:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with pd.ExcelWriter(out_path, engine="openpyxl") as writer:
            df.to_excel(writer, sheet_name="仅加班部门汇总", index=False)
        return out_path
    except PermissionError:
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        fallback = out_path.with_name(out_path.stem + f"_{ts}" + out_path.suffix)
        with pd.ExcelWriter(fallback, engine="openpyxl") as writer:
            df.to_excel(writer, sheet_name="仅加班部门汇总", index=False)
        return fallback


def main():
    df = load_dataframe_for_month_range(TARGET_YEAR, TARGET_MONTH_START, TARGET_MONTH_END)
    out_df = overtime_dept_stats(df, TARGET_YEAR, TARGET_MONTH_START, TARGET_MONTH_END)

    # 输出文件名：在默认导出文件旁边再生成一个更明确的名字
    out_path = DEFAULT_OUTPUT.with_name(
        DEFAULT_OUTPUT.stem
        + f"_{TARGET_MONTH_START:02d}-{TARGET_MONTH_END:02d}"
        + "_仅加班部门汇总"
        + DEFAULT_OUTPUT.suffix
    )
    final_path = save_excel(out_df, out_path)
    if final_path != out_path:
        print(f"[警告] 目标文件被占用，已改存为: {final_path}")
    print(f"已生成: {final_path} （共 {len(out_df)} 行）")


if __name__ == "__main__":
    main()
