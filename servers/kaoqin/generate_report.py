#!/usr/bin/env python3
"""自动生成考勤总结报告（Word 文档）。
步骤：
1. 读取 Mongo 集合 kaoqin-total（部门统计）和 kaoqin-user（人员统计）。
2. 调用大语言模型(OpenAI gpt-3.5 或 gpt-4) 让其根据聚合数据生成自然语言总结。
3. 使用 python-docx 将总结写入 `attendance_report.docx`。

※ 使用前请设置环境变量 OPENAI_API_KEY。
"""
import os
import json
from pathlib import Path
from datetime import datetime
from typing import List, Dict, Any

import pandas as pd
from pymongo import MongoClient
from docx import Document
from openai import OpenAI

MONGO_URI = "mongodb://serverMcp:123456@localhost:27022/serverMcp?authSource=admin"
MONGO_DB = "serverMcp"
COL_DEPT = "kaoqin-total"
# 不再使用个人集合
data_only_total = True

OUTPUT_DOCX = Path(__file__).with_name("attendance_report.docx")
MODEL_NAME = "qwen3-32b"  # 如有 gpt-4 权限可替换

PROMPT_TEMPLATE = """
你是一名 HR 数据分析师，请根据下列 JSON 数据撰写一份 2025 年 6 月考勤总结报告：
### 部门统计 (dept_stats)
{dept_json}

要求：
1. 先整体概述：本月总体迟到、早退、加班情况，以及与上月/日常对比（若无对比数据可只给出本月数字）。
2. 按部门点评：挑选迟到/早退/加班排名前三的部门，简要说明原因及建议。
3. 点名表扬/批评：根据人员统计，列出加班时长 Top3 及迟到次数 Top3 做出评价。
4. 给出可执行建议 3 条。
内容富有洞察力，语气正式，中文撰写。"""

def load_data() -> pd.DataFrame:
    client = MongoClient(MONGO_URI)
    df_dept = pd.DataFrame(list(client[MONGO_DB][COL_DEPT].find()))
    client.close()
    if df_dept.empty:
        raise ValueError("kaoqin-total 集合为空，请先跑完前置脚本。")
    return df_dept


def call_llm(dept_df: pd.DataFrame) -> str:
    client = OpenAI(api_key="sk-be984f8040f14c32befd5f440e3a5918", base_url="https://dashscope.aliyuncs.com/compatible-mode/v1")

    # 只取关键信息压缩传入
    # 去除 _id 列避免 ObjectId 无法序列化
    dept_json = dept_df.drop(columns=["_id"], errors="ignore").sort_values("相对部门迟到排名").head(10).to_dict("records")
    prompt = PROMPT_TEMPLATE.format(
        dept_json=json.dumps(dept_json, ensure_ascii=False, indent=2),
    )

    resp = client.chat.completions.create(
        model=MODEL_NAME,
        messages=[{"role": "user", "content": prompt}],
        temperature=0.3,
        extra_body={"enable_thinking": False},
    )
    return resp.choices[0].message.content.strip()


import re

def _add_paragraph_with_bold(doc: Document, text: str):
    """Add paragraph parsing **bold** markdown into runs."""
    p = doc.add_paragraph()
    pos = 0
    for m in re.finditer(r"\*\*(.*?)\*\*", text):
        if m.start() > pos:
            p.add_run(text[pos:m.start()])
        run = p.add_run(m.group(1))
        run.bold = True
        pos = m.end()
    if pos < len(text):
        p.add_run(text[pos:])


def _add_table(doc: Document, table_lines: list[str]):
    """Convert markdown table lines to docx table."""
    # Remove separator row like |---|
    clean_lines = [ln for ln in table_lines if not re.match(r"\|[-: ]+\|", ln)]
    rows = [ln.strip().strip("|").split("|") for ln in clean_lines]
    if not rows:
        return
    table = doc.add_table(rows=len(rows), cols=len(rows[0]))
    table.style = "Table Grid"
    for i, row_cells in enumerate(rows):
        for j, cell_text in enumerate(row_cells):
            table.cell(i, j).text = cell_text.strip()


def build_doc(content: str):
    doc = Document()
    doc.add_heading("2025年6月考勤总结报告", level=1)
    time_para = doc.add_paragraph(f"生成时间：{datetime.now():%Y-%m-%d %H:%M}")
    time_para.runs[0].italic = True

    lines = content.split("\n")
    table_buf: list[str] = []
    for line in lines:
        if line.strip().startswith("|"):
            table_buf.append(line)
            continue
        # flush table buffer if exists
        if table_buf:
            _add_table(doc, table_buf)
            table_buf = []
        if line.startswith("### "):
            doc.add_heading(line[4:].strip(), level=3)
        elif line.startswith("## "):
            doc.add_heading(line[3:].strip(), level=2)
        elif line.startswith("# "):
            doc.add_heading(line[2:].strip(), level=2)
        elif line.strip():
            _add_paragraph_with_bold(doc, line.strip())
        else:
            doc.add_paragraph("")
    # flush remaining table
    if table_buf:
        _add_table(doc, table_buf)
    doc.save(OUTPUT_DOCX)
    print(f"已生成 {OUTPUT_DOCX}")


def main():
    dept_df = load_data()
    summary = call_llm(dept_df)
    build_doc(summary)


if __name__ == "__main__":
    main()
