import { NextRequest, NextResponse } from "next/server";
import { putObjectRaw } from "@/app/lib/minio-client";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import PizZip from "pizzip";

// 解析已带占位符的模板（单括号 {字段} 或 ${字段}），生成符合 data.json 的 JSON，并将模板存入 MinIO
// form-data: name(text), file(docx)
export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json({ ok: false, error: "expect multipart/form-data" }, { status: 400 });
    }

    const form = await req.formData();
    const name = String(form.get("name") || "").trim() || `template-${Date.now()}`;
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "missing file" }, { status: 400 });
    }
    const ab = await file.arrayBuffer();
    const buf = Buffer.from(ab);

    // 1) 先上传到 MinIO 目标路径
    const safeName = file.name.replace(/[\\/:*?"<>|]/g, "-");
    const objectKey = `mcpServer/report_template/${safeName}`;
    await putObjectRaw(objectKey, buf, file.type || "application/vnd.openxmlformats-officedocument.wordprocessingml.document");

    // 2) 尝试解析 docx，抽取占位符
    // 简易实现：解包并读取 word/document.xml，提取 {key} 或 ${key}
    let placeholderKeys: Set<string> = new Set();
    let reportLoops: Array<{ section: string; content: string }> = [];
    let tableRowLoops: Array<{ section: string; index: number; content: string }> = [];
    const tableColumnLabels = new Set<string>();
    try {
      const zip = new PizZip(buf);
      const xml = zip.file("word/document.xml")?.asText() || "";
      // {字段} 或 ${字段}
      const re = /\$?\{\s*([\u4e00-\u9fa5\w\-\./]+)\s*\}/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(xml))) {
        const key = (m[1] || "").trim();
        if (key) placeholderKeys.add(key);
      }

      // 捕获 {#appendixX-Y.reports} ... {/appendixX-Y.reports} 循环块（章节名为单段，如 appendix3-6）
      const loopRe = /\{#\s*([\w\-]+\.reports)\s*\}([\s\S]*?)\{\/\s*\1\s*\}/g;
      let lm: RegExpExecArray | null;
      while ((lm = loopRe.exec(xml))) {
        reportLoops.push({ section: lm[1].replace(/\.reports$/, ''), content: lm[2] || '' });
      }

      // 捕获表格行循环：{#appendix3-1.table[0].rows} ... {/appendix3-1.table[0].rows}
      const tableLoopRe = /\{#\s*([\w\-]+)\.table\[(\d+)\]\.rows\s*\}([\s\S]*?)\{\/\s*\1\.table\[\2\]\.rows\s*\}/g;
      let tlm: RegExpExecArray | null;
      while ((tlm = tableLoopRe.exec(xml))) {
        const section = tlm[1];
        const idx = parseInt(tlm[2], 10);
        const content = tlm[3] || '';
        tableRowLoops.push({ section, index: idx, content });
        // 抽取该循环里的列名占位，记录到全局以便后续跳过顶层键
        const colRe = /\{\s*([^\{\}\.]+)\s*\}/g;
        let cm: RegExpExecArray | null;
        while ((cm = colRe.exec(content))) {
          const label = (cm[1]||'').trim();
          if (label) tableColumnLabels.add(label);
        }
      }
    } catch (e) {
      // 忽略解析错误，只创建空 JSON
    }

    // 3) 将 keys 映射为 data.json 风格结构（按节归类）
    type Section = {
      title: string;
      text?: Record<string, any>;
      date?: Record<string, string>;
      image?: Record<string, { path: string; size?: any }[]>;
      tables?: any[];
      reports?: Array<{ text?: Record<string, string>; image?: Record<string, { path: string; size?: any }[]> }>;
    };

    const sections: Record<string, Section> = {};

    const ensureSection = (name: string): Section => {
      if (!sections[name]) sections[name] = { title: name };
      return sections[name];
    };

    const setNestedText = (obj: Record<string, any>, pathParts: string[]) => {
      // 把 a.b.c -> obj[a][b] = "" 形式
      const last = pathParts[pathParts.length - 1];
      let cur: any = obj;
      for (let i = 0; i < pathParts.length - 1; i++) {
        const k = pathParts[i];
        if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
        cur = cur[k];
      }
      cur[last] = "";
    };

    const normalize = (k: string) => k.replace(/^\/+/, "");
    const isDateKey = (k: string) => /(?:^|\.)((日期)|(时间))$/.test(k);

    // 先根据循环显式创建章节，避免仅有 loops 而没有显式占位时丢失章节（如 appendix3-1 只有 table 行循环）
    for (const lp of reportLoops) {
      ensureSection(lp.section);
    }
    for (const tl of tableRowLoops) {
      ensureSection(tl.section);
    }

    // 从每个 reports 循环的内部占位收集 in-loop keys，用于后续跳过根级 text/image/date
    const inLoopKeys = new Set<string>();
    for (const lp of reportLoops) {
      const tRe = /\{\s*(text|date)\.([\u4e00-\u9fa5\w\-\.]+)\s*\}/g;
      let mt: RegExpExecArray | null;
      while ((mt = tRe.exec(lp.content))) {
        inLoopKeys.add(`${mt[1]}.${mt[2]}`);
      }
      const iRe = /\{#\s*image\.([^}]+)\s*\}[\s\S]*?\{\/\s*image\.\1\s*\}/g;
      let mi: RegExpExecArray | null;
      while ((mi = iRe.exec(lp.content))) {
        inLoopKeys.add(`image.${(mi[1]||'').trim()}`);
      }
    }

    for (const raw of placeholderKeys) {
      const key = normalize(raw);
      const parts = key.split(".");
      if (parts.length === 0) continue;
      const sectionName = parts[0];
      // 如果是表格列名（如“序号/资格性审查项目/位置页码”）的独立占位，跳过
      if (parts.length === 1 && tableColumnLabels.has(sectionName)) {
        continue;
      }
      // 全局 root 的 text/image/date 直接忽略；以及在 reports 循环内出现的 text/image/date 由 reports 原型处理
      if (sectionName === 'text' || sectionName === 'image' || sectionName === 'date') {
        continue;
      }
      const rest = parts.slice(1);

      // 分类：text/date/image/reports
      const idxText = rest.indexOf("text");
      const idxDate = rest.indexOf("date");
      const idxImage = rest.indexOf("image");
      const idxReports = rest.indexOf("reports");

      if (idxText >= 0) {
        const fieldPath = rest.slice(idxText + 1);
        if (fieldPath.length) {
          const sec = ensureSection(sectionName);
          sec.text = sec.text || {};
          setNestedText(sec.text, fieldPath);
        }
        continue;
      }

      if (idxDate >= 0 || isDateKey(key)) {
        // 如果明确为 date 或者 key 末尾命中“日期/时间”
        const sec = ensureSection(sectionName);
        sec.date = sec.date || {};
        const fieldPath = idxDate >= 0 ? rest.slice(idxDate + 1) : rest;
        const field = fieldPath.length ? fieldPath.join(".") : "日期";
        sec.date[field] = "";
        continue;
      }

      if (idxImage >= 0) {
        const sec = ensureSection(sectionName);
        sec.image = sec.image || {};
        const imageLabel = rest.slice(idxImage + 1).join(".");
        if (imageLabel) sec.image[imageLabel] = [];
        continue;
      }

      if (idxReports >= 0) {
        // 初始化 reports 为空数组，具体项由用户后续填充
        const sec = ensureSection(sectionName);
        sec.reports = sec.reports || [];
        continue;
      }

      // 默认作为 text 放入（兼容未显式声明类型的占位）
      if (rest.length) {
        const sec = ensureSection(sectionName);
        sec.text = sec.text || {};
        setNestedText(sec.text, rest);
      } else {
        // 只有一个 section 名称的占位，跳过
      }
    }

    // 头部与章节标题：优先使用映射表，否则用章节名
    const titleMap: Record<string, string> = {
      header: "封面信息",
      "appendix3-1": "附件3-1 资格证明文件索引表",
      "appendix3-2": "附件3-2 营业执照等",
      "appendix3-3": "附件3-3 法定代表人资格证明书",
      "appendix3-4": "附件3-4 法定代表人授权书",
      "appendix3-5": "附件3-5 近三年项目情况",
      "appendix3-6": "附件3-6 纳税证明材料",
      "appendix3-7": "附件3-7 缴纳社会保障金证明材料",
      "appendix3-8": "附件3-8 财务报表",
      "appendix3-9": "附件3-9 诚信声明",
      "appendix3-10": "附件3-10 信用记录",
    };

    // Known table columns for appendix3-1
    const tableCols = ["序号", "资格性审查项目", "位置页码"];

    // Post-process per section
    Object.entries(sections).forEach(([secName, sec]) => {
      sec.title = titleMap[secName] || sec.title || secName;

      // reports 原型生成
      if (reportLoops.length) {
        const loopsOfThis = reportLoops.filter(lp => lp.section === secName);
        if (loopsOfThis.length) {
          // 只创建原型当 reports 为空或未定义
          if (!sec.reports || sec.reports.length === 0) {
            const item: any = {};
            // 聚合该章节所有循环块中的占位
            for (const lp of loopsOfThis) {
              const innerTextRe = /\{\s*(text|date)\.([\u4e00-\u9fa5\w\-\.]+)\s*\}/g;
              let tm: RegExpExecArray | null;
              while ((tm = innerTextRe.exec(lp.content))) {
                const kind = tm[1];
                const field = (tm[2] || '').trim();
                if (!field) continue;
                if (kind === 'text') {
                  item.text = item.text || {};
                  item.text[field] = "";
                } else if (kind === 'date') {
                  item.text = item.text || {}; // 可扩展到 item.date
                  item.text[field] = "";
                }
              }
              const innerImgLoop = /\{#\s*image\.([^}]+)\s*\}[\s\S]*?\{\/\s*image\.\1\s*\}/g;
              let im: RegExpExecArray | null;
              while ((im = innerImgLoop.exec(lp.content))) {
                const label = (im[1] || '').trim();
                if (label) {
                  item.image = item.image || {};
                  item.image[label] = [];
                }
              }
            }
            if (item.text || item.image) {
              sec.reports = [];
              sec.reports.push(item);
            }
          }
        }
      }

      // appendix3-1 tables：若模板中存在行循环，依据占位符提取列名；否则提供默认骨架
      if (secName === "appendix3-1") {
        const loops = tableRowLoops.filter(t => t.section === secName);
        if (loops.length) {
          const nameByIndex: Record<number,string> = { 0: "一般资格性审查内容", 1: "特定资格性审查内容" };
          sec.tables = loops
            .sort((a,b)=>a.index-b.index)
            .map(lp => {
              const colSet: string[] = [];
              const colRe = /\{\s*([^\{\}\.]+)\s*\}/g; // 表格行内使用的纯中文列名占位
              let cm: RegExpExecArray | null;
              while ((cm = colRe.exec(lp.content))) {
                const label = (cm[1]||'').trim();
                if (label && !colSet.includes(label)) colSet.push(label);
              }
              const columns = colSet.length? colSet : tableCols;
              return { name: nameByIndex[lp.index] || `表${lp.index+1}`, columns, rows: [] };
            });
        } else if (!sec.tables) {
          sec.tables = [
            { name: "一般资格性审查内容", columns: tableCols, rows: [] },
            { name: "特定资格性审查内容", columns: tableCols, rows: [] },
          ];
        }
      }
    });

    const data: any = {};
    const order = [
      "header",
      "appendix3-1",
      "appendix3-2",
      "appendix3-3",
      "appendix3-4",
      "appendix3-5",
      "appendix3-6",
      "appendix3-7",
      "appendix3-8",
      "appendix3-9",
      "appendix3-10",
    ];
    // First add in the preferred order
    for (const key of order) {
      if (sections[key]) data[key] = sections[key];
    }
    // Then append any remaining sections (stable alphabetical)
    const remaining = Object.keys(sections).filter(k => !order.includes(k)).sort();
    for (const k of remaining) data[k] = sections[k];

    // 4) 保存到 report_template 集合
    const col = await getCollection<any>("report_template");
    const now = new Date();

    // best-effort placeholders list (scheme-2 export)
    const placeholders = Array.from(placeholderKeys || []).map((k) => ({ key: k, valueType: "text", section: k.split(".")[0] }));

    const doc = {
      name,
      template: objectKey,
      data,
      placeholders,
      description: "auto-parsed",
      createdAt: now,
      updatedAt: now,
    };
    const r = await col.insertOne(doc as any);

    return NextResponse.json({ ok: true, item: { _id: r.insertedId, ...doc } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "parse error" }, { status: 500 });
  }
}
