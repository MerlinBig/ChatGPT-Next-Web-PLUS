"""导出考勤相关三张集合到单个 Excel 文件。"""
import pandas as pd
from pymongo import MongoClient
from pathlib import Path
import json
import sys

BASE_DIR = Path(__file__).resolve().parent
CONFIG_FILE = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else (BASE_DIR / "kaoqin_config.json")

def _load_cfg():
    if CONFIG_FILE.exists():
        return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    return {}

CFG = _load_cfg()

mongo_cfg = CFG.get("mongo", {}) or {}
MONGO_ENABLED = bool(mongo_cfg.get("enabled", False))
MONGO_URI = mongo_cfg.get("uri", "mongodb://serverMcp:123456@localhost:27022/serverMcp?authSource=admin")
MONGO_DB = mongo_cfg.get("db", "serverMcp")
COL_KAOQIN = mongo_cfg.get("col_kaoqin", "kaoqin")
COL_TOTAL = mongo_cfg.get("col_total", "kaoqin-total")
COL_USER = mongo_cfg.get("col_user", "kaoqin-user")

out_cfg = CFG.get("output", {}) or {}
# 从配置读取年份与月份，用于导出文件名模板
TARGET_YEAR = int(CFG.get("year", 2025))
TARGET_MONTH = int(CFG.get("month", 6))
export_tmpl = out_cfg.get("export_excel", "kaoqin_all.xlsx")
OUTPUT_FILE = BASE_DIR / export_tmpl.format(year=TARGET_YEAR, month=f"{TARGET_MONTH:02d}")

COLS = {
    COL_KAOQIN: "考勤原始",
    COL_TOTAL: "部门汇总",
    COL_USER: "人员汇总",
}


def export():
    if not MONGO_ENABLED:
        print("MongoDB 已禁用（mongo.enabled=false），跳过从数据库导出。仅生成空的 说明 页。")
        # 仍生成一个仅含说明的工作簿，避免流程中断
        with pd.ExcelWriter(OUTPUT_FILE, engine="openpyxl") as writer:
            # 写入说明页（基于配置）
            notes = [
                "1、所有时长单位为小时，保留两位小数（例如 1.5 表示 1 小时 30 分）",
            ]
            if CONFIG_FILE.exists():
                try:
                    cfg = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
                    year = cfg.get("year")
                    month = cfg.get("month")
                    rules = cfg.get("special_rules", []) or []
                    legal = cfg.get("legal_holidays", []) or []
                    extra = cfg.get("extra_workdays", []) or []
                    special_file = cfg.get("special_people_excel")
                    idx = 2
                    # 基础规则说明
                    notes.append(f"{idx}、全局规则：8:06 起算迟到，17:30 之前算早退，18:00 起算日常加班")
                    idx += 1
                    if special_file:
                        notes.append(f"{idx}、特殊人群（来自 {special_file}）：8:21 起算迟到，17:45 之前算早退，18:15 起算日常加班")
                        idx += 1
                    if legal:
                        notes.append(f"{idx}、{year}年{month}月 法定放假日：{legal}")
                        idx += 1
                    if extra:
                        notes.append(f"{idx}、{year}年{month}月 调休上班日：{extra}")
                        idx += 1
                    for r in rules:
                        if r.get("type") == "免迟到" and r.get("year") == year and r.get("month") == month:
                            days = r.get("days", [])
                            dept = r.get("department")
                            if dept:
                                notes.append(f"{idx}、{year}年{month}月 {dept} {days} 免迟到")
                            else:
                                notes.append(f"{idx}、{year}年{month}月 {days} 免迟到")
                            idx += 1
                except Exception:
                    pass
            notes_df = pd.DataFrame({"说明": notes})
            notes_df.to_excel(writer, sheet_name="说明", index=False)
        print(f"已生成 Excel: {OUTPUT_FILE}")
        return

    client = MongoClient(MONGO_URI)

    writer_kwargs = {"engine": "openpyxl"}
    if OUTPUT_FILE.exists():
        # 追加模式并替换同名工作表，保留原有其他工作表
        writer_kwargs.update({"mode": "a", "if_sheet_exists": "replace"})
    with pd.ExcelWriter(OUTPUT_FILE, **writer_kwargs) as writer:
        for col, sheet_name in COLS.items():
            data = list(client[MONGO_DB][col].find())
            if not data:
                print(f"集合 {col} 为空，跳过")
                continue
            # 去除 _id 列
            for d in data:
                d.pop("_id", None)
            df = pd.DataFrame(data)
            df.to_excel(writer, sheet_name=sheet_name, index=False)
            print(f"已写入 {sheet_name}，共 {len(df)} 行")

        # 写入说明页（基于配置）
        notes = [
            "1、所有时长单位为小时，保留两位小数（例如 1.5 表示 1 小时 30 分）",
        ]
        # 从配置加载特殊规则并写入
        if CONFIG_FILE.exists():
            try:
                cfg = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
                year = cfg.get("year")
                month = cfg.get("month")
                rules = cfg.get("special_rules", []) or []
                legal = cfg.get("legal_holidays", []) or []
                extra = cfg.get("extra_workdays", []) or []
                special_file = cfg.get("special_people_excel")
                idx = 2
                # 基础规则说明
                notes.append(f"{idx}、全局规则：8:06 起算迟到，17:30 之前算早退，18:00 起算日常加班")
                idx += 1
                if special_file:
                    notes.append(f"{idx}、特殊人群（来自 {special_file}）：8:21 起算迟到，17:45 之前算早退，18:15 起算日常加班")
                    idx += 1
                if legal:
                    notes.append(f"{idx}、{year}年{month}月 法定放假日：{legal}")
                    idx += 1
                if extra:
                    notes.append(f"{idx}、{year}年{month}月 调休上班日：{extra}")
                    idx += 1
                for r in rules:
                    if r.get("type") == "免迟到" and r.get("year") == year and r.get("month") == month:
                        days = r.get("days", [])
                        dept = r.get("department")
                        if dept:
                            notes.append(f"{idx}、{year}年{month}月 {dept} {days} 免迟到")
                        else:
                            notes.append(f"{idx}、{year}年{month}月 {days} 免迟到")
                        idx += 1
            except Exception:
                pass
        notes_df = pd.DataFrame({"说明": notes})
        notes_df.to_excel(writer, sheet_name="说明", index=False)
        print("已写入 说明 页")

    client.close()
    print(f"已生成 Excel: {OUTPUT_FILE}")


if __name__ == "__main__":
    export()
