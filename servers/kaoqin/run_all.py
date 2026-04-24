#!/usr/bin/env python3
"""一键执行考勤处理完整流程（按配置运行）。
按顺序依次运行：
1. app_june.py               生成原始+日期+人员整合明细
2. fix_special_rules.py      免迟到等特殊规则补丁（可配置）
3. kaoqin_stats.py           部门统计（人均排名）
4. kaoqin_user_stats.py      人员统计
5. export_kaoqin_excel.py    导出到 kaoqin_all.xlsx

执行过程中若某一步出错（返回码非 0），脚本立即退出。
"""
import subprocess
import sys
from pathlib import Path
import json

BASE_DIR = Path(__file__).resolve().parent
SCRIPTS = [
    "app_june.py",
    "fix_special_rules.py",
    "kaoqin_stats.py",
    "kaoqin_user_stats.py",
    "export_kaoqin_excel.py",
]

def run_script(script: str, cfg_file: Path):
    print(f"\n===== Running {script} =====")
    proc = subprocess.run([sys.executable, script, str(cfg_file)], cwd=BASE_DIR)
    if proc.returncode != 0:
        print(f"ERROR: {script} exited with code {proc.returncode}. Abort.")
        sys.exit(proc.returncode)


def main():
    # 显示当前配置
    cfg_file = BASE_DIR / "kaoqin_config_3.json"
    if not cfg_file.exists():
        raise FileNotFoundError(f"未找到配置文件: {cfg_file}")
    if cfg_file.exists():
        try:
            cfg = json.loads(cfg_file.read_text(encoding="utf-8"))
            year = cfg.get("year")
            month = cfg.get("month")
            raws = cfg.get("raw_excels", [])
            print(f"使用配置：{year}-{month:02d}，源数据文件：{raws}")
        except Exception as e:
            print(f"读取配置失败：{e}")
    for s in SCRIPTS:
        run_script(s, cfg_file)
    print("\n流程全部完成 ✅")

if __name__ == "__main__":
    main()
