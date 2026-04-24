import pandas as pd
from pathlib import Path
from datetime import datetime, date as dt_date, time, timedelta
from pymongo import MongoClient
from typing import List, Dict, Any
import json
import sys

"""针对 2025 年 X 月考勤的专用脚本。
步骤：
1. 构造 X 月日期维度（含法定休假字段）。
2. 读取人员-部门名单，过滤旷工/请假员工（如有）。
3. 读取原始打卡表 304.xlsx，将 app_new.py 的聚合逻辑封装为函数，生成员工-日期考勤明细。
4. 与日期维度 × 人员名单做笛卡尔积后左连接考勤明细，补齐缺失字段。
5. 输出到 Excel，并导入 MongoDB（同 app_new.py）。
"""

# ==================== 路径 & 参数（由配置驱动） ====================
BASE_DIR = Path(__file__).resolve().parent
CONFIG_FILE = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else (BASE_DIR / "kaoqin_config.json")


def _load_config() -> Dict:
    if CONFIG_FILE.exists():
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    # 默认回退到 2025-06
    return {
        "year": 2025,
        "month": 6,
        "legal_holidays": [1, 2],
        "raw_excels": ["304.xls"],
        "person_excel": "人员部门.xlsx",
        "name_aliases": {},
        "special_rules": []
    }


CFG = _load_config()
YEAR = int(CFG.get("year", 2025))
MONTH = int(CFG.get("month", 6))

def _to_day_list(values, *, year: int, month: int) -> List[int]:
    if not values:
        return []
    days: List[int] = []
    for v in list(values):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            try:
                days.append(int(v))
            except Exception:
                continue
            continue
        s = str(v).strip()
        if not s:
            continue
        # 兼容 "YYYY-MM-DD" 或 "YYYY/M/D" 或 "M/D" 等写法
        try:
            d = pd.to_datetime(s, errors="raise").date()
            if d.year == int(year) and d.month == int(month):
                days.append(int(d.day))
            continue
        except Exception:
            pass
        try:
            days.append(int(s))
        except Exception:
            continue
    # 去重 + 排序
    return sorted(set(days))


LEGAL_HOLIDAYS: List[int] = _to_day_list(CFG.get("legal_holidays", []), year=YEAR, month=MONTH)
IGNORE_DAYS: List[int] = _to_day_list(CFG.get("ignore_days", []), year=YEAR, month=MONTH)
EXTRA_WORKDAYS: List[int] = _to_day_list(CFG.get("extra_workdays", []), year=YEAR, month=MONTH)

RAW_EXCELS = [BASE_DIR / p for p in CFG.get("raw_excels", [])]
PERSON_EXCEL = BASE_DIR / str(CFG.get("person_excel", "人员部门.xlsx"))
out_cfg = CFG.get("output", {}) or {}
processed_tmpl = out_cfg.get("processed_excel", "processed_304_{year}_{month}.xlsx")
OUTPUT_EXCEL = BASE_DIR / processed_tmpl.format(year=YEAR, month=f"{MONTH:02d}")


def _excel_engine(path: Path):
    suffix = str(path.suffix).lower()
    if suffix in [".xlsx", ".xlsm"]:
        return "openpyxl"
    if suffix == ".xls":
        return "xlrd"
    return None

# 姓名别名（配置 + 人员部门.xlsx/规则）供全局使用
ALIAS_CFG: Dict[str, str] = CFG.get("name_aliases", {}) or {}
ALIAS_EXCEL = {}
try:
    ALIAS_EXCEL = (lambda p: _load_aliases_from_excel(p))(PERSON_EXCEL)
except Exception:
    ALIAS_EXCEL = {}
ALIASES: Dict[str, str] = {**ALIAS_CFG, **(ALIAS_EXCEL or {})}

def _parse_hhmm(value) -> time:
    if value is None:
        return None
    s = str(value).strip()
    if not s:
        return None
    try:
        t = pd.to_datetime(s, errors="raise").time()
        return time(t.hour, t.minute, getattr(t, "second", 0) or 0)
    except Exception:
        pass
    parts = s.split(":")
    if len(parts) < 2:
        return None
    try:
        h = int(parts[0])
        m = int(parts[1])
        sec = int(parts[2]) if len(parts) > 2 else 0
        return time(h, m, sec)
    except Exception:
        return None


def _add_hours(t: time, hours: int = 0, minutes: int = 0) -> time:
    if t is None:
        return None
    base = datetime.combine(dt_date(2000, 1, 1), t)
    base += timedelta(hours=hours, minutes=minutes)
    return base.time()


TIME_RULES = CFG.get("time_rules", []) or []


def _get_time_rule(date_val: dt_date, base_is_special: bool) -> Dict[str, Any]:
    """返回某一天的时间规则：
    - 默认规则：普通 8:06/17:30/18:00；特殊人员 8:21/17:45/18:15
    - 若配置 time_rules 命中日期范围，则覆盖默认规则，并可选择 disable_special_people
    """
    # 全局统一新规则（不区分特殊人员）
    is_special = False
    late_start = time(8, 20)
    workday_end = time(18, 0)
    overtime_start = time(18, 30)
    early_severe_cut = time(17, 30)

    # 配置覆盖（按 first match）
    for r in TIME_RULES:
        try:
            d1 = pd.to_datetime(r.get("from"), errors="raise").date()
            d2 = pd.to_datetime(r.get("to"), errors="raise").date()
        except Exception:
            continue
        if not (d1 <= date_val <= d2):
            continue
        if r.get("disable_special_people") is True:
            is_special = False
        lt = _parse_hhmm(r.get("late_start"))
        wd_end = _parse_hhmm(r.get("workday_end"))
        early_cut = _parse_hhmm(r.get("early_severe_cut"))
        ot_start = _parse_hhmm(r.get("overtime_start"))
        late_start = lt or late_start
        workday_end = wd_end or workday_end
        early_severe_cut = early_cut or _add_hours(workday_end, minutes=-30)
        overtime_start = ot_start or overtime_start
        break

    rule = {
        "is_special": is_special,
        "late_start": late_start,
        "late_1h": _add_hours(late_start, hours=1),
        "workday_end": workday_end,
        "early_severe_cut": early_severe_cut,
        "overtime_start": overtime_start,
    }
    return rule

def _normalize_base_name(name: str) -> str:
    """将名称去除末尾纯数字后缀（如 '陈名1' -> '陈名'），并去除首尾空格。
    若为空返回空串。
    """
    if pd.isna(name):
        return ""
    s = str(name).strip()
    # 去除末尾数字后缀
    import re
    return re.sub(r"\d+$", "", s)

def _load_special_people(path: Path) -> set:
    """从 Excel 读取特殊上班时间人员名单，返回姓名集合"""
    if not path or not path.exists():
        print("未找到特殊人员文件，使用空集合")
        return set()
    
    p = Path(path)
    if not p.exists():
        print(f"警告：特殊人员文件不存在: {p.absolute()}")
    try:
        print(f"正在读取特殊人员文件: {p.name}")
        sheets = pd.read_excel(p, sheet_name=None, dtype=str, engine=_excel_engine(p))
        
        if not sheets:
            print("警告：特殊人员文件不包含任何工作表")
            return set()
            
        print(f"找到 {len(sheets)} 个工作表: {list(sheets.keys())}")
        
        df = None
        if isinstance(sheets, dict) and sheets:
            # 优先找含姓名列的表
            for sheet_name, sdf in sheets.items():
                if not isinstance(sdf, pd.DataFrame) or sdf.empty:
                    print(f"  工作表 '{sheet_name}' 为空或不是数据框，跳过")
                    continue
                    
                print(f"  检查工作表: {sheet_name}, 列名: {list(sdf.columns)}")
                
                # 查找姓名列
                name_col = None
                for c in ["姓名", "名称", "人员姓名"]:
                    if c in sdf.columns:
                        name_col = c
                        break
                
                if name_col:
                    print(f"  在工作表 '{sheet_name}' 中找到姓名列: {name_col}")
                    df = sdf[[name_col]].dropna()
                    df.rename(columns={name_col: "姓名"}, inplace=True)
                    print(f"  找到 {len(df)} 个特殊人员记录")
                    break
                else:
                    print(f"  警告：工作表 '{sheet_name}' 中未找到姓名列，尝试使用第一列")
                    first_col = sdf.columns[0]
                    df = sdf[[first_col]].dropna()
                    df.rename(columns={first_col: "姓名"}, inplace=True)
                    print(f"  使用第一列作为姓名列，找到 {len(df)} 个记录")
                    break
            
            if df is None or df.empty:
                print("警告：所有工作表中都未找到有效的姓名列")
                return set()
                
        # 归一：去数字后缀 -> 别名映射
        names = []
        print("\n特殊人员处理结果:")
        print("----------------")
        
        for x in df["姓名"].astype(str).tolist():
            base = _normalize_base_name(x)
            norm = ALIASES.get(base, base) if ALIASES else str(base)
            names.append(norm)
            print(f"  原始: '{x}' -> 基础名: '{base}' -> 归一化: '{norm}'")
        
        result = set([n for n in names if n])
        print("\n最终特殊人员名单:", ", ".join(f"'{x}'" for x in result) if result else "无")
        print("----------------")
        
        return result
        
    except Exception as e:
        print(f"读取特殊人员文件时出错: {str(e)}")
        import traceback
        traceback.print_exc()
        return set()

SPECIAL_PEOPLE_FILE = CFG.get("special_people_excel")
SPECIAL_PEOPLE: set = _load_special_people(BASE_DIR / str(SPECIAL_PEOPLE_FILE)) if SPECIAL_PEOPLE_FILE else set()
print(f"特殊人员名单加载完成，共 {len(SPECIAL_PEOPLE)} 人: {', '.join(SPECIAL_PEOPLE) if SPECIAL_PEOPLE else '无'}")

# MongoDB 配置（可开关）
mongo_cfg = CFG.get("mongo", {}) or {}
MONGO_ENABLED = bool(mongo_cfg.get("enabled", False))
MONGO_URI = mongo_cfg.get("uri", "mongodb://serverMcp:123456@localhost:27022/serverMcp?authSource=admin")
MONGO_DB = mongo_cfg.get("db", "serverMcp")
MONGO_COL = mongo_cfg.get("col_kaoqin", "kaoqin")

# 人员名单扩展策略（默认不扩展，仅以 人员部门.xlsx 为准）
EXPAND_PERSON_FROM_RAW = bool(CFG.get("expand_person_from_raw", False))

# 部门路径覆盖规则：在所属组织全路径包含某关键字时，强制将部门规范为指定名称
# 例：{"科技委": "科技委", "办公室": "办公室"}
DEPT_PATH_OVERRIDES: Dict[str, str] = CFG.get("dept_path_overrides", {}) or {}

# ==================== 公共函数（来自 app_new.py） ====================

def _str_to_time(t_str: str) -> time:
    """将 HH:MM[:SS] 字符串安全转换为 time 对象。"""
    if pd.isna(t_str):
        return None
    parts = str(t_str).strip().split(":")
    try:
        h, m = int(parts[0]), int(parts[1])
        s = int(parts[2]) if len(parts) > 2 else 0
        return time(hour=h, minute=m, second=s)
    except Exception:
        return None


def _calc_duration(start: time, end: time) -> float:
    """计算两个 time 之间的时长(小时)。若任一为空返回 0。"""
    if not start or not end:
        return 0.0
    dt_start = datetime.combine(dt_date.min, start)
    dt_end = datetime.combine(dt_date.min, end)
    if dt_end < dt_start:
        dt_end += timedelta(days=1)  # 跨午夜
    return round((dt_end - dt_start).total_seconds() / 3600, 2)

def _normalize_base_name(name: str) -> str:
    """将名称去除末尾纯数字后缀（如 '陈名1' -> '陈名'），并去除首尾空格。
    若为空返回空串。
    """
    if pd.isna(name):
        return ""
    s = str(name).strip()
    # 去除末尾数字后缀
    import re
    return re.sub(r"\d+$", "", s)

# ==================== 构造日期维度 ====================

def build_date_df(year: int = None, month: int = None) -> pd.DataFrame:
    if year is None:
        year = YEAR
    if month is None:
        month = MONTH
    start = datetime(year, month, 1)
    end = datetime(year, month, 1) + pd.offsets.MonthEnd(0)  # 月末
    dates = pd.date_range(start, end)
    rows = []
    for d in dates:
        rows.append({
            "年": d.year,
            "月": d.month,
            "日": d.day,
            "星期": (d.weekday() + 1),  # 周一=1
            "工作日": 1 if d.weekday() < 5 and d.day not in LEGAL_HOLIDAYS else 0,
            "周末": 1 if d.weekday() >= 5 else 0,
            "法定休假": 1 if d.day in LEGAL_HOLIDAYS else 0,
        })
    return pd.DataFrame(rows)

# ==================== 读取人员名单与别名规则 ====================

def _load_aliases_from_excel(path: Path) -> Dict[str, str]:
    """尝试从 人员部门.xlsx 的名为“规则”的工作表读取姓名别名，
    需包含列：原名、标准名。若无则返回空。"""
    try:
        sheets = pd.read_excel(path, sheet_name=None, dtype=str, engine=_excel_engine(path))
    except Exception:
        return {}
    if not isinstance(sheets, dict):
        return {}
    for sheet_name, sdf in sheets.items():
        if str(sheet_name).strip() == "规则" and isinstance(sdf, pd.DataFrame):
            cols = {c: c for c in sdf.columns}
            if "原名" in cols and "标准名" in cols:
                sdf = sdf[["原名", "标准名"]].dropna()
                mapping = dict(zip(sdf["原名"].astype(str), sdf["标准名"].astype(str)))
                return mapping
    return {}


def _normalize_name(name: str, aliases: Dict[str, str]) -> str:
    if pd.isna(name):
        return ""
    name = str(name).strip()
    return aliases.get(name, name)

def load_personnel(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise FileNotFoundError(f"未找到人员名单文件: {path}")

    # 读取人员表：优先选择名为“人员部门”的工作表，否则取第一个
    try:
        sheets = pd.read_excel(path, sheet_name=None, dtype=str, engine=_excel_engine(path))
        if isinstance(sheets, dict) and sheets:
            if "人员部门" in sheets:
                df = sheets["人员部门"]
            else:
                # 取第一个表
                first_key = next(iter(sheets.keys()))
                df = sheets[first_key]
        else:
            df = pd.read_excel(path, dtype=str, engine=_excel_engine(path))
    except Exception:
        df = pd.read_excel(path, dtype=str, engine=_excel_engine(path))

    # 标准化列名
    name_col = None
    for c in ["姓名", "人员姓名", "名称"]:
        if c in df.columns:
            name_col = c
            break
    if not name_col:
        raise KeyError("人员名单缺少姓名列")
    df.rename(columns={name_col: "名称"}, inplace=True)

    dept_col = None
    for c in ["部门", "所属组织", "部门名称"]:
        if c in df.columns:
            dept_col = c
            break
    if dept_col and dept_col != "部门":
        df.rename(columns={dept_col: "部门"}, inplace=True)
    if "部门" not in df.columns:
        df["部门"] = ""

    # 名称基础（归一 + 别名），用于后续兜底合并
    df["名称基础"] = df["名称"].apply(_normalize_base_name)
    if ALIASES:
        df["名称基础"] = df["名称基础"].apply(lambda x: _normalize_name(x, ALIASES))

    # 返回处理后的数据框
    return df

def build_attendance_df(raw_path: Path) -> pd.DataFrame:
    if not raw_path.exists():
        raise FileNotFoundError(f"未找到考勤源文件: {raw_path}")
    # 读取所有工作表，防止仅读取首个表漏数（如“办公楼”、“通信楼”）
    sheets = pd.read_excel(raw_path, sheet_name=None, dtype=str, engine=_excel_engine(raw_path))
    if isinstance(sheets, dict) and sheets:
        frames = []
        for sname, sdf in sheets.items():
            if not isinstance(sdf, pd.DataFrame) or sdf.empty:
                continue
            sdf = sdf.copy()
            sdf["源表"] = str(sname)
            frames.append(sdf)
        if not frames:
            raise ValueError(f"{raw_path.name} 所有工作表均为空")
        df = pd.concat(frames, ignore_index=True)
        print(f"载入考勤：{raw_path.name} 共 {len(frames)} 个工作表，合计 {len(df)} 行：{[f.shape[0] for f in frames]}")
    else:
        df = pd.read_excel(raw_path, dtype=str, engine=_excel_engine(raw_path))
        print(f"载入考勤：{raw_path.name} 单表，{len(df)} 行")

    # 列名兼容
    if "姓名" not in df.columns and "人员姓名" in df.columns:
        df.rename(columns={"人员姓名": "姓名"}, inplace=True)

    # 日期 & 时间列
    if "事件时间" not in df.columns:
        raise KeyError("源数据缺少 '事件时间' 列")
    df["日期时间"] = pd.to_datetime(df["事件时间"])
    df["日期"] = df["日期时间"].dt.date
    df["刷脸_time"] = df["日期时间"].dt.time

    # 仅保留所属组织最后一级作为部门（如果有）。同时保留原始全路径以便调试（可选）。
    if "所属组织" in df.columns:
        df["所属组织全路径"] = df["所属组织"].fillna("")
        df["部门"] = df["所属组织全路径"].apply(lambda x: str(x).split("/")[-1])
        # 应用路径覆盖规则：若全路径包含某关键字，则将部门规范为配置值
        if DEPT_PATH_OVERRIDES:
            def _override_dept(row):
                full = str(row.get("所属组织全路径", ""))
                dept = row.get("部门", "")
                for key, target in DEPT_PATH_OVERRIDES.items():
                    if key and key in full:
                        return target
                return dept
            df["部门"] = df.apply(_override_dept, axis=1)
    else:
        df["部门"] = ""

    df["姓名"] = df.get("姓名", "未命名")
    # 先将原始姓名归一为“基础名”（去数字后缀），再应用别名，确保与名册对齐
    alias_cfg: Dict[str, str] = CFG.get("name_aliases", {}) or {}
    alias_excel = _load_aliases_from_excel(PERSON_EXCEL)
    aliases = {**alias_cfg, **alias_excel}
    # 去数字后缀
    df["姓名基础"] = df["姓名"].apply(_normalize_base_name)
    # 应用别名
    if aliases:
        df["姓名基础"] = df["姓名基础"].apply(lambda x: _normalize_name(x, aliases))
    else:
        df["姓名基础"] = df["姓名基础"].astype(str)
        
    # 标记特殊人员
    df["是否特殊人员"] = df["姓名基础"].isin(SPECIAL_PEOPLE)

    # 构造与名册对应的唯一键：名称||部门（部门使用所属组织末级）
    df["名称唯一"] = df["姓名基础"].astype(str) + "||" + df["部门"].astype(str)

    # 星期
    df["星期"] = df["日期时间"].dt.weekday + 1

    agg_rows = []
    for (uniq, date_val), grp in df.groupby(["名称唯一", "日期"]):
        # 名称与部门从组内推断
        base_name = grp["姓名基础"].iloc[0]
        dept_last = grp["部门"].iloc[0]
        raw_name = grp["姓名"].iloc[0]
        row = {
            "名称": base_name,
            "名称唯一": uniq,
            "姓名原始": raw_name,
            "年": date_val.year,
            "月": date_val.month,
            "日": date_val.day,
            "星期": (datetime.combine(date_val, time()).weekday() + 1),
            "部门": dept_last,
        }

        times = grp["刷脸_time"].dropna().tolist()
        entry_time = min(times) if times else None
        exit_time = max(times) if times else None
        row["进门时间"] = entry_time.strftime("%H:%M:%S") if entry_time else ""
        row["出门时间"] = exit_time.strftime("%H:%M:%S") if exit_time else ""

        # 初始化
        row.update({
            "迟到1小时以内": 0,
            "迟到1小时以上": 0,
            "早退半小时以内": 0,
            "早退半小时以上": 0,
            "日常加班时长": 0.0,
            "周末加班时长": 0.0,
            "迟到": 0,
            "工作日加班": 0,
            "非工作日加班": 0,
            "工作日": 0,
            "周末": 0,
            "考勤异常": 0,
        })

        # 为防止兜底阶段跨人复用，同步记录唯一源键（姓名原始||部门||年||月||日）
        row["源键"] = f"{raw_name}||{dept_last}||{date_val.year}||{date_val.month}||{date_val.day}"

        if date_val.day in IGNORE_DAYS:
            agg_rows.append(row)
            continue

        # 工作日判定：周一~周五且非法定休假，或被配置为额外工作日
        is_workday = ((row["星期"] <= 5) and (date_val.day not in LEGAL_HOLIDAYS)) or (date_val.day in EXTRA_WORKDAYS)
        row["工作日"] = 1 if is_workday else 0
        # 周末判定：周六日且不在额外工作日，或法定休假
        row["周末"] = 1 if ((row["星期"] >= 6 and date_val.day not in EXTRA_WORKDAYS) or (date_val.day in LEGAL_HOLIDAYS)) else 0

        base_is_special = base_name in SPECIAL_PEOPLE
        if base_is_special:
            print(f"检测到特殊人员: {base_name}, 原始名称: {raw_name}, 部门: {dept_last}")
            print(f"  打卡记录: {times}")
            print(f"  是否工作日: {is_workday}, 是否周末: row['周末'] == 1")

        if is_workday:
            # 考勤异常：仅一次刷卡Fl
            if len(times) == 1:
                row["考勤异常"] = 1
            rule = _get_time_rule(date_val, base_is_special)
            late_start = rule["late_start"]
            late_1h = rule["late_1h"]
            workday_end = rule["workday_end"]
            early_severe_cut = rule["early_severe_cut"]
            overtime_start = rule["overtime_start"]

            # 迟到
            if entry_time:
                if late_start <= entry_time < late_1h:
                    row["迟到1小时以内"] = 1
                elif late_1h <= entry_time < workday_end:
                    row["迟到1小时以上"] = 1
            # 早退
            if exit_time:
                if early_severe_cut <= exit_time < workday_end:
                    row["早退半小时以内"] = 1
                elif exit_time < early_severe_cut:
                    row["早退半小时以上"] = 1
            # 日常加班（区间算法）
            st = sorted(times)
            pre = [t for t in st if t < overtime_start]
            post = [t for t in st if t >= overtime_start]
            wd_hours = 0.0
            if post:
                idx = 0
                # 若 overtime_start 前没有刷脸，或 post 为奇数个，则先从 overtime_start 到第一条 post
                if (not pre) or (len(post) % 2 == 1):
                    wd_hours += _calc_duration(overtime_start, post[0])
                    idx = 1
                # 其余 post 两两配对
                for i in range(idx, len(post) - 1, 2):
                    wd_hours += _calc_duration(post[i], post[i + 1])
                # 若仍有未成对的最后一条，则补到 24:00
                if (len(post) - idx) % 2 == 1:
                    wd_hours += _calc_duration(post[-1], time(0, 0))
            row["日常加班时长"] = round(wd_hours, 2)
            row["工作日加班"] = 1 if row["日常加班时长"] > 0 else 0
        else:
            # 周末加班时长：两两配对
            st = sorted(times)
            we_hours = 0.0
            for i in range(0, len(st) - 1, 2):
                we_hours += _calc_duration(st[i], st[i + 1])
            row["周末加班时长"] = we_hours
            row["非工作日加班"] = 1 if row["周末加班时长"] > 0 else 0

        # 迟到汇总
        row["迟到"] = 1 if row["迟到1小时以内"] or row["迟到1小时以上"] else 0

        agg_rows.append(row)

    df_out = pd.DataFrame(agg_rows)
    # 同名处理：同部门下，若存在同名（依据“名称”与不同“姓名原始”），除第一位保留原名外，其余统一在名称后追加“1”
    if {"名称", "部门", "姓名原始"}.issubset(df_out.columns):
        base = df_out[["名称", "部门", "姓名原始"]].drop_duplicates()
        # 仅在同名且同部门存在多位时处理
        dup_groups = base.groupby(["名称", "部门"]) ["姓名原始"].nunique()
        need_adjust = set(dup_groups[dup_groups > 1].index)
        if need_adjust:
            # 为稳定起见，按照首次出现顺序确定“第一位”
            order = (
                df_out[["名称", "部门", "姓名原始"]]
                .drop_duplicates()
                .reset_index()
            )
            mapping = {}
            seen_first = set()
            for _, r in order.iterrows():
                key_nd = (r["名称"], r["部门"])  # 名称+部门
                key_full = (r["名称"], r["部门"], r["姓名原始"])  # 决定是否为同名中的第几个
                if key_nd in need_adjust:
                    if key_nd not in seen_first:
                        # 第一位：保持不变
                        mapping[key_full] = r["名称"]
                        seen_first.add(key_nd)
                    else:
                        # 后续：名称+"1"
                        mapping[key_full] = f"{r['名称']}1"
                else:
                    # 不需要调整的组
                    mapping[key_full] = r["名称"]

            def _rename(row):
                k = (row.get("名称", ""), row.get("部门", ""), row.get("姓名原始", ""))
                return mapping.get(k, row.get("名称", ""))

            df_out["名称"] = df_out.apply(_rename, axis=1)

    return df_out

# ==================== 主流程 ====================

def main():
    # 1. 日期维度 & 人员名单
    date_df = build_date_df(YEAR, MONTH)
    person_df = load_personnel(PERSON_EXCEL)

    # 2. 考勤明细先生成
    # 汇总多个考勤文件
    att_dfs = []
    for p in RAW_EXCELS:
        if p.exists():
            att_dfs.append(build_attendance_df(p))
    if not att_dfs:
        raise FileNotFoundError("未找到任何考勤源文件，请检查 kaoqin_config.json 的 raw_excels 配置")
    att_df = pd.concat(att_dfs, ignore_index=True)

    # 扩充人员名单（可选）：将考勤源表中的姓名补充进来（默认关闭）
    if EXPAND_PERSON_FROM_RAW:
        extra_person_df = att_df[['名称', '部门']].drop_duplicates()
        before = len(person_df)
        person_df = pd.concat([person_df, extra_person_df]).drop_duplicates(subset=['名称'], keep='first')
        after = len(person_df)
        print(f"已根据考勤源扩展人员名单：+{after - before} 人，总计 {after} 人")
    else:
        print("未扩展人员名单（严格以 人员部门.xlsx 为准）")

    # 基础表：笛卡尔积
    base_df = person_df.assign(key=1).merge(date_df.assign(key=1), on="key").drop(columns="key")

    # 3. 合并（先按“人名”找，再在冲突时用“部门”区分）
    base_df = base_df.copy()
    # Step 1: 精确合并（先按 名称+年月日 合并，随后仅保留与名册部门一致的记录）
    dept_map_exact = dict(zip(person_df["名称"], person_df["部门"]))
    att_exact = att_df.copy()
    att_exact["__pref"] = att_exact.apply(
        lambda r: 1 if dept_map_exact.get(str(r.get("姓名原始", "")), None) == r.get("部门", None) else 0, axis=1
    )
    merged = base_df.merge(
        att_exact,
        left_on=["名称", "年", "月", "日"],
        right_on=["姓名原始", "年", "月", "日"],
        how="left",
        suffixes=("", "_att"),
    )
    # 将部门不一致的合并结果置空，防止同名不同部门串数
    if "部门_att" in merged.columns:
        dept_mismatch = (merged["部门_att"].notna()) & (merged["部门_att"] != merged["部门"])
        for col in [
            "进门时间_att", "出门时间_att", "迟到1小时以内_att", "迟到1小时以上_att",
            "早退半小时以内_att", "早退半小时以上_att", "日常加班时长_att", "周末加班时长_att",
            "迟到_att", "工作日加班_att", "非工作日加班_att", "考勤异常_att"
        ]:
            if col in merged.columns:
                merged.loc[dept_mismatch, col] = pd.NA

    # 记录已使用的源键，兜底时排除，避免把同一源记录分配给多个人
    used_keys = set()
    if "源键_att" in merged.columns:
        used_keys = set(merged.loc[merged["源键_att"].notna(), "源键_att"].astype(str).tolist())

    # 按你的要求执行“仅当精确人名匹配失败时，才按 基础名+部门 兜底”，同时排除已被别人使用的源键
    need_fill = merged["进门时间"].isna() & merged["出门时间"].isna()
    if need_fill.any():
        # 名册侧需要 名称基础
        base_df_names = person_df[["名称", "名称基础", "部门"]].drop_duplicates()
        merged = merged.merge(base_df_names, on=["名称", "部门"], how="left", suffixes=("", "_base"))

        fb_candidates = att_df[
            ~att_df["源键"].astype(str).isin(used_keys)
        ][[
            "名称", "部门", "年", "月", "日",
            "进门时间", "出门时间", "迟到1小时以内", "迟到1小时以上",
            "早退半小时以内", "早退半小时以上", "日常加班时长", "周末加班时长",
            "迟到", "工作日加班", "非工作日加班", "考勤异常", "星期", "源键"
        ]].drop_duplicates()

        tmp = merged.loc[need_fill, ["名称基础", "部门", "年", "月", "日"]].merge(
            fb_candidates,
            left_on=["名称基础", "部门", "年", "月", "日"],
            right_on=["名称", "部门", "年", "月", "日"],
            how="left",
        )
        # 回填字段
        for col in [
            "进门时间", "出门时间", "迟到1小时以内", "迟到1小时以上",
            "早退半小时以内", "早退半小时以上", "日常加班时长", "周末加班时长",
            "迟到", "工作日加班", "非工作日加班", "考勤异常", "星期"
        ]:
            merged.loc[need_fill, col] = merged.loc[need_fill, col].where(
                ~merged.loc[need_fill, col].isna(), tmp[col].values
            )
        # 更新 used_keys，避免后续同一天同源记录再次被使用（尽管这里只有一次兜底）
        if "源键" in tmp.columns:
            new_used = tmp["源键"].dropna().astype(str).tolist()
            used_keys.update(new_used)

    # 将 *_att 列的数据写回主列（数值+字符串），然后删除 *_att
    copy_cols = [
        "进门时间", "出门时间", "部门",
        "迟到1小时以内", "迟到1小时以上", "早退半小时以内", "早退半小时以上",
        "日常加班时长", "周末加班时长", "迟到", "工作日加班", "非工作日加班", "考勤异常",
    ]
    for col in copy_cols:
        att_col = f"{col}_att"
        if att_col in merged.columns:
            if col in ["部门"]:
                # 优先使用人员名单中的部门；若名单部门为空，再用考勤明细部门进行回填
                cond_need_fill = merged[col].isna() | (merged[col] == "")
                merged[col] = merged[col].where(~cond_need_fill, merged[att_col])
            elif col in ["进门时间", "出门时间"]:
                merged[col] = merged[col].where(merged[att_col].isna() | (merged[att_col] == ""), merged[att_col])
            else:
                merged[col] = merged[col].where(merged[att_col].isna(), merged[att_col])
            merged.drop(columns=att_col, inplace=True)

    # 强制按名册统一部门：优先使用人员名册的部门
    dept_map = dict(zip(person_df["名称"], person_df["部门"]))
    merged["部门"] = merged["名称"].map(dept_map).fillna(merged["部门"])

    # 去除无用维度列副本
    merged.drop(columns=[c for c in ["工作日_att", "周末_att", "星期_att", "部门_att"] if c in merged.columns], inplace=True)

    # 将考勤字段缺失值填充为 0/空串
    numeric_cols = [
        "迟到1小时以内", "迟到1小时以上", "早退半小时以内", "早退半小时以上",
        "日常加班时长", "周末加班时长", "迟到", "工作日加班", "非工作日加班", "工作日", "周末", "考勤异常",
    ]
    str_cols = ["进门时间", "出门时间", "部门"]

    for col in numeric_cols:
        if col not in merged.columns:
            merged[col] = 0
        merged[col] = merged[col].fillna(0)
    for col in str_cols:
        if col not in merged.columns:
            merged[col] = ""
        merged[col] = merged[col].fillna("")

    # -------- 考勤异常判定 --------
    # 条件1：工作日且无进门/出门时间
    cond_no_times = (merged["工作日"] == 1) & (merged["进门时间"] == "") & (merged["出门时间"] == "")
    # 条件2：仅有一次刷脸记录已在 build_attendance_df 中处理
    merged.loc[cond_no_times, "考勤异常"] = 1

    # 4. 输出 & MongoDB
    # 输出前仅保留白名单列，彻底剔除辅助/调试列
    out_df = merged.copy()
    keep_cols = [
        "名称", "部门", "年", "月", "日", "星期", "工作日", "周末", "法定休假",
        "进门时间", "出门时间",
        "迟到1小时以内", "迟到1小时以上", "早退半小时以内", "早退半小时以上",
        "日常加班时长", "周末加班时长", "迟到", "工作日加班", "非工作日加班", "考勤异常",
    ]
    existing = [c for c in keep_cols if c in out_df.columns]
    out_df = out_df[existing]
    # 保存 Excel，若目标文件被占用（例如正被 Excel 打开），自动切换到带时间戳的备份文件名
    try:
        out_df.to_excel(OUTPUT_EXCEL, index=False)
        final_path = OUTPUT_EXCEL
    except PermissionError:
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        fallback = OUTPUT_EXCEL.with_name(OUTPUT_EXCEL.stem + f"_{ts}" + OUTPUT_EXCEL.suffix)
        out_df.to_excel(fallback, index=False)
        final_path = fallback
        print(f"[警告] 目标文件被占用，已改存为: {fallback}")
    print(f"已生成 {final_path}, 共 {len(merged)} 行")

    # MongoDB 输出（可选）
    if MONGO_ENABLED:
        try:
            client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
            # 触发连接
            _ = client.server_info()
            col = client[MONGO_DB][MONGO_COL]
            col.delete_many({})
            if not out_df.empty:
                col.insert_many(out_df.to_dict("records"))
                print(f"已导入 {len(out_df)} 条记录至 MongoDB 集合 {MONGO_COL}")
            client.close()
        except Exception as e:
            print(f"[警告] 写入 MongoDB 失败：{e}（已跳过，不影响 Excel 输出）")
    else:
        print("MongoDB 已禁用（mongo.enabled=false），跳过写入数据库。")

    # 简要调试输出：统计指定关键部门（若配置了覆盖规则中的键）未匹配到打卡的行数
    if DEPT_PATH_OVERRIDES:
        targets = list(set(DEPT_PATH_OVERRIDES.values()))
        for dept in targets:
            miss = ((out_df["部门"] == dept) & (out_df["进门时间"] == "") & (out_df["出门时间"] == "")).sum()
            print(f"[调试] 部门 {dept} 无打卡记录的天数：{miss}")


if __name__ == "__main__":
    main()
