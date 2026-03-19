"use client";
import React, { useMemo, useState } from "react";

type PlaceholderItem = {
  id: string;
  key: string;
  valueType: "text" | "date" | "image" | "reports" | "table";
  context?: { around?: string };
  section?: string; // header | appendixX-Y
  tableIndex?: number;
  tableCols?: string[];
  imageLabel?: string;
  multi?: boolean;
};

export default function TemplateDiffWizard() {
  const [emptyFile, setEmptyFile] = useState<File | null>(null);
  const [filledFile, setFilledFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [draftBase64, setDraftBase64] = useState<string>("");
  const [placeholders, setPlaceholders] = useState<PlaceholderItem[]>([]);
  const [name, setName] = useState<string>("新建模板");
  const [desc, setDesc] = useState<string>("");

  const canGen = !!emptyFile && !!filledFile;

  const handleGenerate = async () => {
    if (!emptyFile || !filledFile) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("empty", emptyFile);
      fd.append("filled", filledFile);
      const res = await fetch("/api/report/template-diff", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "diff failed");
      setDraftBase64(j.draftDocxBase64 || "");
      const list = (j.placeholders || []) as PlaceholderItem[];
      setPlaceholders(list);
    } catch (e: any) {
      alert("生成失败: " + (e?.message || e));
    } finally { setLoading(false); }
  };

  const handleSave = async () => {
    try {
      if (!draftBase64) { alert("请先生成占位符模板"); return; }
      // 1) 上传 docx 到模板存储
      const blob = b64toBlob(draftBase64, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      const fd = new FormData();
      fd.append("file", new File([blob], `${name || "template"}.docx`, { type: blob.type }));
      const up = await fetch("/api/report/template-upload", { method: "POST", body: fd });
      const uj = await up.json();
      if (!up.ok || !uj.ok) throw new Error(uj?.error || "upload failed");
      const templatePath = uj.path as string;
      // 2) 由 placeholders 生成 data 骨架
      const dataSkeleton = buildDataSkeleton(placeholders);
      // 3) 保存为模板条目
      const body = { name, description: desc, template: templatePath, data: dataSkeleton };
      const sv = await fetch("/api/report/templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const sj = await sv.json();
      if (!sv.ok || !sj.ok) throw new Error(sj?.error || "save failed");
      alert("保存成功");
    } catch (e: any) {
      alert("保存失败: " + (e?.message || e));
    }
  };

  return (
    <div className="p-4 space-y-4">
      <div className="text-lg font-semibold">双模板创建向导</div>
      <div className="grid grid-cols-[1fr_1fr] gap-4">
        <div className="border rounded p-3 space-y-2">
          <div className="font-medium">空模板</div>
          <input type="file" accept=".docx" onChange={e=> setEmptyFile(e.target.files?.[0] || null)} />
          {emptyFile && <div className="text-xs text-gray-500">{emptyFile.name}</div>}
        </div>
        <div className="border rounded p-3 space-y-2">
          <div className="font-medium">已填模板</div>
          <input type="file" accept=".docx" onChange={e=> setFilledFile(e.target.files?.[0] || null)} />
          {filledFile && <div className="text-xs text-gray-500">{filledFile.name}</div>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded disabled:opacity-50" disabled={!canGen || loading} onClick={handleGenerate}>
          {loading? "生成中..." : "生成占位符模板"}
        </button>
        {draftBase64 && (
          <a className="text-blue-600 underline" href={`data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${draftBase64}`} download={`${name || "template"}-占位符版.docx`}>下载占位符版</a>
        )}
      </div>
      <div className="border rounded p-3">
        <div className="font-medium mb-2">占位符列表（可编辑）</div>
        {placeholders.length===0 && <div className="text-sm text-gray-500">尚无数据</div>}
        {placeholders.length>0 && (
          <div className="space-y-2">
            {placeholders.map((ph, i)=> (
              <div key={ph.id || i} className="grid grid-cols-[140px_120px_1fr] items-center gap-2">
                <select className="border rounded px-2 py-1 text-sm" value={ph.valueType} onChange={e=> updatePH(i,{ valueType: e.target.value as any })}>
                  <option value="text">text</option>
                  <option value="date">date</option>
                  <option value="image">image</option>
                  <option value="table">table</option>
                  <option value="reports">reports</option>
                </select>
                <input className="border rounded px-2 py-1 text-sm" value={ph.section || keyToSection(ph.key)} onChange={e=> updatePH(i,{ section: e.target.value })} placeholder="header 或 appendix3-1" />
                <input className="border rounded px-2 py-1 text-sm" value={ph.key} onChange={e=> updatePH(i,{ key: e.target.value })} />
                {ph.context?.around && <div className="col-span-3 text-xs text-gray-500 truncate">上下文：{ph.context.around}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-[1fr_1fr] gap-2">
        <input className="border rounded px-2 py-1" placeholder="模板名称" value={name} onChange={e=> setName(e.target.value)} />
        <input className="border rounded px-2 py-1" placeholder="模板描述" value={desc} onChange={e=> setDesc(e.target.value)} />
      </div>
      <div>
        <button className="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded" onClick={handleSave}>保存为模板</button>
      </div>
    </div>
  );

  function updatePH(index: number, patch: Partial<PlaceholderItem>) {
    setPlaceholders(list => list.map((x, i)=> i===index? { ...x, ...patch }: x));
  }
}

function b64toBlob(b64: string, mime: string): Blob {
  const byteCharacters = atob(b64);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) byteNumbers[i] = byteCharacters.charCodeAt(i);
  const byteArray = new Uint8Array(byteNumbers);
  return new Blob([byteArray], { type: mime });
}

function keyToSection(key: string): string {
  const m = key.match(/^(\{?)([^.}]+)\./); // {header.text.xxx}
  if (m) return m[2];
  return "header";
}

function buildDataSkeleton(list: PlaceholderItem[]): any {
  const out: any = { __tags: {} };
  const ensureSec = (sec: string) => { if (!out[sec]) out[sec] = {}; return out[sec]; };
  for (const ph of list) {
    // 标准键通常是 {section.text.xxx}
    const pure = ph.key.replace(/[{}]/g, "");
    const parts = pure.split(".");
    const sec = parts[0] || ph.section || "header";
    const secObj = ensureSec(sec);
    const type = parts[1] as PlaceholderItem["valueType"] || ph.valueType || "text";
    if (type === "text" || type === "date") {
      if (!secObj[type]) secObj[type] = {};
      const field = parts.slice(2).join(".") || ph.id || `field_${Math.random().toString(36).slice(2,6)}`;
      secObj[type][field] = "";
    } else if (type === "image") {
      if (!secObj.image) secObj.image = {};
      const label = parts.slice(2).join(".") || "图片";
      if (!Array.isArray(secObj.image[label])) secObj.image[label] = [];
    } else if (type === "table") {
      if (!Array.isArray(secObj.table)) secObj.table = [];
      // 最简单：创建一个空表结构，用户后续在UI进一步编辑
      secObj.table.push({ name: "表1", columns: [], rows: [] });
    } else if (type === "reports") {
      if (!Array.isArray(secObj.reports)) secObj.reports = [];
      secObj.reports.push({ text: {}, image: {} });
    }
  }
  return out;
}
