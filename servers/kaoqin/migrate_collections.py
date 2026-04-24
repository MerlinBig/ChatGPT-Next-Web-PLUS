"""一次性迁移：把 kaoqin_{N} / kaoqin_user_{N} / kaoqin_total_{N}
重命名为 kaoqin_{YYYY}_{MM} / kaoqin_user_{YYYY}_{MM} / kaoqin_total_{YYYY}_{MM}。

规则：月份 1/2/3 归 2026，其余归 2025。
另外把历史遗留的脏集合 kaoqin_{m} / kaoqin-user_{m} / kaoqin-total_{m} 直接删掉。

用法：
  python migrate_collections.py                 # 预演（dry-run）
  python migrate_collections.py --apply         # 真正执行
  python migrate_collections.py --apply --drop-dirty

默认读 MONGO_URI / MONGO_DB 环境变量，也可用 --uri / --db 覆盖。
"""

import argparse
import os
import sys

from pymongo import MongoClient

# (源前缀, 目标前缀) — 老数据用横杠，新规范统一下划线
PREFIX_MAP = [
    ("kaoqin", "kaoqin"),
    ("kaoqin-user", "kaoqin_user"),
    ("kaoqin-total", "kaoqin_total"),
]
YEAR_OF_MONTH = {m: (2026 if m in (1, 2, 3) else 2025) for m in range(1, 13)}
DIRTY_NAMES = [
    "kaoqin_{m}",
    "kaoqin_user_{m}",
    "kaoqin_total_{m}",
    "kaoqin-user_{m}",
    "kaoqin-total_{m}",
]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--uri", default=os.getenv("MONGO_URI"))
    ap.add_argument("--db", default=os.getenv("MONGO_DB", "serverMcp"))
    ap.add_argument("--apply", action="store_true", help="真正执行（默认 dry-run）")
    ap.add_argument("--drop-dirty", action="store_true", help="顺便删除 {m} 字面量脏集合")
    args = ap.parse_args()

    if not args.uri:
        print("ERROR: 需要 --uri 或 MONGO_URI 环境变量", file=sys.stderr)
        return 2

    db = MongoClient(args.uri)[args.db]
    existing = set(db.list_collection_names())

    plan_rename: list[tuple[str, str]] = []
    plan_skip: list[tuple[str, str]] = []
    for src_prefix, dst_prefix in PREFIX_MAP:
        for m in range(1, 13):
            old = f"{src_prefix}_{m}"
            if old not in existing:
                continue
            year = YEAR_OF_MONTH[m]
            new = f"{dst_prefix}_{year}_{m:02d}"
            if new in existing:
                plan_skip.append((old, new))
            else:
                plan_rename.append((old, new))

    plan_drop = [n for n in DIRTY_NAMES if n in existing]

    print(f"连接: {args.db}")
    print(f"现有集合数: {len(existing)}\n")

    print("== 将重命名 ==")
    for old, new in plan_rename:
        print(f"  {old:30s} -> {new}")
    if not plan_rename:
        print("  (无)")

    if plan_skip:
        print("\n== 目标已存在，跳过 ==")
        for old, new in plan_skip:
            print(f"  {old:30s} -> {new}  (目标已存在)")

    if plan_drop:
        print("\n== 脏集合（字面量 {m}）==")
        for n in plan_drop:
            print(f"  {n}  {'将删除' if args.drop_dirty else '(用 --drop-dirty 删)'}")

    if not args.apply:
        print("\n[dry-run] 未实际执行。加 --apply 执行。")
        return 0

    print("\n开始执行...")
    for old, new in plan_rename:
        db[old].rename(new)
        print(f"  renamed  {old} -> {new}")

    if args.drop_dirty:
        for n in plan_drop:
            db.drop_collection(n)
            print(f"  dropped  {n}")

    print("\n完成。当前 kaoqin 相关集合：")
    for n in sorted(db.list_collection_names()):
        if n.startswith("kaoqin"):
            print(f"  {n}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
