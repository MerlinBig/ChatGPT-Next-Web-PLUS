"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as mammoth from "mammoth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type PlaceholderValueType = "text" | "image" | "table" | "reports";

type ApplyMode = "replace" | "after" | "newline";

type KBParamType = "text" | "table" | "image" | "mixed";

type KBParamItem = {
  _id: string;
  type: KBParamType;
  name: string;
  description?: string;
};

type PlaceholderItem = {
  key: string;
  valueType: PlaceholderValueType;
  section?: string;
};

export default function PlaceholderEditor({
  embedded,
  mode,
  templateId,
  onSaved,
}: {
  embedded?: boolean;
  mode?: "create" | "edit";
  templateId?: string | null;
  onSaved?: () => void;
}) {
  const isEdit = mode === "edit" && !!templateId;
  const [file, setFile] = useState<File | null>(null);
  const [docxBase64, setDocxBase64] = useState<string>("");
  const [html, setHtml] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [loadingTemplate, setLoadingTemplate] = useState(false);

  const [valueType, setValueType] = useState<PlaceholderValueType>("text");
  const [section, setSection] = useState<string>("header");
  const [fieldPath, setFieldPath] = useState<string>("text.字段名");

  const [placeholders, setPlaceholders] = useState<PlaceholderItem[]>([]);
  const [tplName, setTplName] = useState<string>("新模板");
  const [tplDesc, setTplDesc] = useState<string>("");

  const [previewZoom, setPreviewZoom] = useState<number>(100);
  const [selectedImgIndex, setSelectedImgIndex] = useState<number | null>(null);

  const previewRef = useRef<HTMLDivElement | null>(null);

  const [kbParams, setKbParams] = useState<KBParamItem[]>([]);
  const [kbLoading, setKbLoading] = useState(false);
  const [kbSelectedId, setKbSelectedId] = useState<string>("");

  const currentKey = useMemo(() => {
    const raw = `${section}.${fieldPath}`.replace(/\s+/g, "").replace(/^\.+/, "");
    return raw;
  }, [section, fieldPath]);

  const canApply = !!docxBase64 && !!currentKey;

  useEffect(() => {
    if (!isEdit) return;
    let cancelled = false;

    const run = async () => {
      setLoadingTemplate(true);
      try {
        const r = await fetch(`/api/report/templates/${templateId}/editor-data`);
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j?.error || "load failed");

        if (!cancelled) {
          setTplName(String(j?.item?.name || ""));
          setTplDesc(String(j?.item?.description || ""));
          setPlaceholders(Array.isArray(j?.item?.placeholders) ? j.item.placeholders : []);
        }

        const url = String(j?.url || "");
        if (url) {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`download failed: ${res.status}`);
          const ab = await res.arrayBuffer();
          const b64 = arrayBufferToBase64(ab);
          if (!cancelled) {
            setDocxBase64(b64);
          }
          const blob = new Blob([ab], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
          await renderDocxToHtml(new File([blob], "template.docx", { type: blob.type }));
        }
      } catch (e: any) {
        if (!cancelled) alert("加载模板失败: " + (e?.message || ""));
      } finally {
        if (!cancelled) setLoadingTemplate(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [isEdit, templateId]);

  async function renderDocxToHtml(docxFile: File) {
    const ab = await docxFile.arrayBuffer();
    const res = await mammoth.convertToHtml({ arrayBuffer: ab });
    const raw = res.value || "";
    // Highlight placeholder tokens in preview.
    const enhanced = raw
      .replace(/\$\{[^}]+\}/g, (m) => `<span class=\"ph-token\">${m}</span>`)
      .replace(/\{[^}]+\}/g, (m) => `<span class=\"ph-token\">${m}</span>`);

    // Make images selectable by injecting an index and a selected state.
    let imgCursor = 0;
    const withImgIndex = enhanced.replace(/<img\b([^>]*?)\/>/g, (full, attrs) => {
      const idx = imgCursor++;
      const isSelected = selectedImgIndex === idx;
      const extra = ` data-ph-img-idx=\"${idx}\" class=\"ph-img${isSelected ? " ph-img-selected" : ""}\"`;
      if (/\bdata-ph-img-idx=/.test(attrs)) return full;
      if (/\bclass=/.test(attrs)) {
        return `<img${attrs.replace(/\bclass=\"([^\"]*)\"/, (_m: string, c: string) => ` class=\"${c} ph-img${isSelected ? " ph-img-selected" : ""}\"`)} data-ph-img-idx=\"${idx}\" />`;
      }
      return `<img${attrs}${extra} />`;
    });

    setHtml(withImgIndex);
  }

  async function handleUploadAndPreview(nextFile?: File | null) {
    const target = nextFile ?? file;
    if (!target) return;
    setLoading(true);
    try {
      setSelectedImgIndex(null);
      const ab = await target.arrayBuffer();
      const b64 = arrayBufferToBase64(ab);
      setDocxBase64(b64);
      await renderDocxToHtml(target);
      setTplName(target.name.replace(/\.docx$/i, ""));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      alert("预览失败: " + msg);
    } finally {
      setLoading(false);
    }
  }

  function getSelectedText() {
    const sel = window.getSelection();
    const text = sel?.toString() || "";
    return text.trim();
  }

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setKbLoading(true);
      try {
        const r = await fetch("/api/report/parameters");
        const j = await r.json();
        const list = Array.isArray(j?.items) ? (j.items as any[]) : [];
        const next: KBParamItem[] = list
          .map((it) => ({
            _id: String(it?._id || ""),
            type: String(it?.type || "text") as KBParamType,
            name: String(it?.name || ""),
            description: it?.description ? String(it.description) : "",
          }))
          .filter((x) => x._id && x.name);
        if (!cancelled) setKbParams(next);
      } catch {
        if (!cancelled) setKbParams([]);
      } finally {
        if (!cancelled) setKbLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleApplyPlaceholder(mode: ApplyMode = "replace") {
    const findText = getSelectedText();
    if (!docxBase64) {
      alert("请先上传并预览 docx");
      return;
    }
    if (!currentKey) {
      alert("请填写 key");
      return;
    }

    if (!findText && selectedImgIndex === null) {
      alert("请先在预览区域选中一段文本或点击一张图片");
      return;
    }

    setLoading(true);
    try {
      const docxBlob = base64ToBlob(docxBase64, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      const fd = new FormData();
      fd.append("file", new File([docxBlob], "draft.docx", { type: docxBlob.type }));
      if (findText) fd.append("findText", findText);
      if (!findText && selectedImgIndex !== null) fd.append("imgIndex", String(selectedImgIndex));
      fd.append("key", currentKey);
      fd.append("applyMode", mode);

      const res = await fetch("/api/report/placeholder-editor/apply", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "apply failed");

      const nextB64 = String(j.docxBase64 || "");
      setDocxBase64(nextB64);

      const nextBlob = base64ToBlob(nextB64, docxBlob.type);
      await renderDocxToHtml(new File([nextBlob], "draft.docx", { type: nextBlob.type }));

      setPlaceholders((prev) => {
        const next = [...prev];
        next.push({ key: currentKey, valueType, section });
        return next;
      });

      window.getSelection()?.removeAllRanges();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      alert("应用失败: " + msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveTemplate() {
    if (!docxBase64) {
      alert("请先上传并生成 docx");
      return;
    }
    setLoading(true);
    try {
      const blob = base64ToBlob(docxBase64, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      const fd = new FormData();
      fd.append("name", tplName);
      fd.append("description", tplDesc);
      fd.append("placeholders", JSON.stringify(placeholders));
      fd.append("file", new File([blob], `${tplName || "template"}.docx`, { type: blob.type }));

      const endpoint = isEdit ? `/api/report/templates/${templateId}/placeholder-editor-save` : "/api/report/placeholder-editor/save";
      const res = await fetch(endpoint, { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "save failed");

      alert(isEdit ? "保存成功" : "保存成功");
      onSaved?.();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      alert("保存失败: " + msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={embedded ? "flex flex-col h-full gap-3 bg-slate-50/60" : "flex flex-col h-full gap-3 bg-gray-50 p-3"}>
      <style>{`
        .docx-preview {
          font-family: ui-serif, Georgia, Cambria, "Times New Roman", Times, serif;
          font-size: 14px;
          line-height: 1.75;
          color: #111827;
        }
        .docx-preview p { margin: 0.25rem 0; }
        .docx-preview h1, .docx-preview h2, .docx-preview h3 { font-weight: 700; margin: 0.75rem 0 0.25rem; }
        .docx-preview table { width: 100%; border-collapse: collapse; margin: 0.75rem 0; }
        .docx-preview td, .docx-preview th { border: 1px solid #e5e7eb; padding: 6px 8px; vertical-align: top; }
        .docx-preview tr:nth-child(even) td { background: #fafafa; }
        .docx-preview ul, .docx-preview ol { padding-left: 1.5rem; margin: 0.5rem 0; }
        .docx-preview img { max-width: 100%; height: auto; }
        .docx-preview .ph-img { outline: 2px solid transparent; outline-offset: 2px; cursor: pointer; }
        .docx-preview .ph-img:hover { outline-color: #93c5fd; }
        .docx-preview .ph-img-selected { outline-color: #2563eb; }
        .docx-preview .ph-token {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
          font-size: 12px;
          background: #fff7ed;
          border: 1px solid #fdba74;
          color: #9a3412;
          padding: 0.05rem 0.35rem;
          border-radius: 6px;
          white-space: nowrap;
        }
      `}</style>

      <div className={embedded ? "bg-white border rounded-xl px-4 py-3 flex items-center justify-between" : "bg-white border rounded p-3 flex items-center justify-between"}>
        {!embedded && <div className="text-lg font-semibold">在线占位标注</div>}
        {embedded && (
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">模板信息</div>
            <div className="text-[12px] text-slate-500 truncate">上传模板并标注占位符，保存后可在工作台直接使用</div>
          </div>
        )}
        <div className="flex items-center gap-2">
          <Input className="w-[220px]" placeholder="模板名称" value={tplName} onChange={(e) => setTplName(e.target.value)} />
          <Input className="w-[320px]" placeholder="描述" value={tplDesc} onChange={(e) => setTplDesc(e.target.value)} />
          <Button className="bg-green-600 hover:bg-green-700" onClick={handleSaveTemplate} disabled={loading || loadingTemplate}>
            {loading ? "保存中..." : isEdit ? "保存修改" : "保存为模板"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-[380px_1fr] gap-3 flex-1 min-h-0">
        <div className="bg-white border rounded-xl p-3 flex flex-col gap-3 min-h-0 shadow-sm">
          <div className="space-y-2">
            <div className="text-sm font-medium text-slate-900">模板文件</div>
            <div className="flex items-center gap-2">
              <input
                id="ph-docx"
                type="file"
                accept=".doc,.docx"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setFile(f);
                  void handleUploadAndPreview(f);
                }}
              />
              <Button
                type="button"
                variant="outline"
                className="h-9 px-3 border-slate-200 text-slate-700 hover:bg-slate-50"
                onClick={() => {
                  const el = document.getElementById("ph-docx") as HTMLInputElement | null;
                  el?.click();
                }}
                disabled={loading || loadingTemplate}
              >
                选择 docx
              </Button>
              <div className="flex-1 min-w-0 text-xs text-slate-500 truncate" title={file?.name || ""}>
                {file ? file.name : "未选择文件"}
              </div>
            </div>
            {docxBase64 && (
              <a
                className="text-blue-600 underline text-xs"
                href={`data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${docxBase64}`}
                download={`${tplName || "template"}.docx`}
              >
                下载当前 docx
              </a>
            )}
          </div>

          <div className="h-px bg-slate-100" />

          <div className="space-y-2">
            <div className="text-sm font-medium text-slate-900">占位符配置</div>
            <div className="grid grid-cols-[92px_1fr] gap-2 items-center">
              <div className="text-xs text-slate-500">预设</div>
              <select
                className="border rounded-lg px-2.5 py-2 text-sm bg-white"
                value={kbSelectedId}
                onChange={(e) => {
                  const id = e.target.value;
                  setKbSelectedId(id);
                  const picked = kbParams.find((x) => x._id === id) || null;
                  if (!picked) return;

                  const mappedType: PlaceholderValueType = picked.type === "mixed" ? "reports" : (picked.type as any);
                  setValueType(mappedType);
                  setFieldPath(`${mappedType}.${picked.name}`);
                }}
              >
                <option value="">{kbLoading ? "加载中..." : "选择知识库参数（可自动填充）"}</option>
                {kbParams.map((it) => (
                  <option key={it._id} value={it._id}>
                    {it.type}:{it.name}
                  </option>
                ))}
              </select>

              <div className="text-xs text-slate-500">类型</div>
              <select
                className="border rounded-lg px-2.5 py-2 text-sm bg-white"
                value={valueType}
                onChange={(e) => setValueType(e.target.value as any)}
              >
                <option value="text">text</option>
                <option value="image">image</option>
                <option value="table">table</option>
                <option value="reports">reports</option>
              </select>

              <div className="text-xs text-slate-500">section</div>
              <Input value={section} onChange={(e) => setSection(e.target.value)} placeholder="header / appendix3-1" />

              <div className="text-xs text-slate-500">path</div>
              <Input value={fieldPath} onChange={(e) => setFieldPath(e.target.value)} placeholder="text.授权代表姓名 / image.营业执照" />
            </div>

            <div className="text-xs text-slate-500">
              当前 key：<span className="font-mono text-slate-700">{`{${currentKey}}`}</span>
            </div>

            <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => void handleApplyPlaceholder("replace")} disabled={!canApply || loading || loadingTemplate}>
              替换为占位符
            </Button>
          </div>

          <div className="h-px bg-slate-100" />

          <div className="flex-1 min-h-0 overflow-auto">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-sm font-medium text-slate-900">已创建占位符</div>
              <div className="text-xs text-slate-500">{placeholders.length} 项</div>
            </div>
            {placeholders.length === 0 && <div className="text-sm text-slate-500">暂无</div>}
            {placeholders.length > 0 && (
              <div className="space-y-2">
                {placeholders.map((p, idx) => (
                  <div key={idx} className="border rounded-lg p-2 text-sm bg-slate-50/50">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-mono text-slate-900 truncate" title={`{${p.key}}`}>
                        {`{${p.key}}`}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <span className="px-1.5 py-0.5 rounded bg-white border text-[11px] text-slate-600">{p.valueType}</span>
                        <span className="px-1.5 py-0.5 rounded bg-white border text-[11px] text-slate-600">{p.section || "-"}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border rounded-xl p-3 min-h-0 flex flex-col shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="text-sm font-medium text-slate-900">预览</div>
            <div className="flex items-center gap-3">
              <div className="text-xs text-slate-500">选中文本或点击图片后应用占位符</div>
              <div className="flex items-center gap-2">
                <div className="text-xs text-slate-500">缩放</div>
                <select
                  className="border rounded-lg px-2 py-1 text-xs bg-white"
                  value={previewZoom}
                  onChange={(e) => setPreviewZoom(Number(e.target.value))}
                >
                  <option value={80}>80%</option>
                  <option value={90}>90%</option>
                  <option value={100}>100%</option>
                  <option value={110}>110%</option>
                  <option value={125}>125%</option>
                  <option value={150}>150%</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 relative">
            <div
              ref={previewRef}
              className="h-full overflow-auto border rounded-lg p-3 docx-preview bg-white"
              style={{ fontSize: `${14 * (previewZoom / 100)}px` }}
              onClick={(e) => {
                const t = e.target as HTMLElement | null;
                const img = t?.closest?.("img[data-ph-img-idx]") as HTMLImageElement | null;
                if (img) {
                  const idx = Number(img.getAttribute("data-ph-img-idx"));
                  if (Number.isFinite(idx)) {
                    setSelectedImgIndex(idx);
                    window.getSelection()?.removeAllRanges();
                  }
                }
              }}
              onMouseUp={() => {
                const sel = window.getSelection();
                if (sel?.toString()?.trim()) {
                  setSelectedImgIndex(null);
                }
              }}
              dangerouslySetInnerHTML={{ __html: html || "<div class='text-gray-500'>请先上传 doc/docx 并预览</div>" }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBlob(base64: string, contentType: string): Blob {
  const byteCharacters = atob(base64);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) byteNumbers[i] = byteCharacters.charCodeAt(i);
  const byteArray = new Uint8Array(byteNumbers);
  return new Blob([byteArray], { type: contentType });
}
