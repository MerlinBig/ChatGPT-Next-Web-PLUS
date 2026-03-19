"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import JSZip from "jszip";
import ImageBrowseDialog, { BrowseFileItem } from "./ImageBrowseDialog";

type Props = {
  value: any;
  onChange: (next: any) => void;
  alignAllTabs?: boolean;
  applyAlignDateAcrossTabs?: (date: string) => void;
  applyAlignTextAcrossTabs?: (key: string, value: string) => void;
  applyAlignImageAcrossTabs?: (label: string, paths: any[]) => void;
  applyQuickFillAcrossTabs?: (sectionKey: string, type: "text" | "image" | "table" | "mixed", paramId: string) => Promise<void> | void;
  expandAllTick?: number;
  collapseAllTick?: number;
  expandSection?: string;
  expandSectionTick?: number;
  markedOnly?: boolean;
  markedFields?: Record<string, boolean>;
  onToggleMark?: (key: string) => void;
};

export default function DataFillForm({
  value,
  onChange,
  alignAllTabs,
  applyAlignDateAcrossTabs,
  applyAlignTextAcrossTabs,
  applyAlignImageAcrossTabs,
  applyQuickFillAcrossTabs,
  expandAllTick,
  collapseAllTick,
  expandSection,
  expandSectionTick,
  markedOnly,
  markedFields,
  onToggleMark,
}: Props) {
  const [data, setData] = useState<any>(value || {});
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const emptyCls = (v: any) => (String(v ?? '').trim() === '' ? 'border-red-300 bg-red-50/30 focus-visible:ring-red-300' : '');

  // 快捷填充（从知识库参数按(type,name)匹配并回填）
  const [quickLoadingSec, setQuickLoadingSec] = useState<string>("");

  const [quickOpen, setQuickOpen] = useState(false);
  const [quickSecKey, setQuickSecKey] = useState<string>("");
  const [quickType, setQuickType] = useState<"text" | "image" | "table" | "mixed">("text");
  const [quickTypeOptions, setQuickTypeOptions] = useState<Array<"text" | "image" | "table" | "mixed">>(["text"]);
  const [quickList, setQuickList] = useState<Array<{ _id: string; name: string; description?: string }>>([]);
  const [quickListLoading, setQuickListLoading] = useState(false);
  const [quickSelectedId, setQuickSelectedId] = useState<string>("");
  const [quickMatchHints, setQuickMatchHints] = useState<string[]>([]);
  const [autoConfirmId, setAutoConfirmId] = useState<string>("");
  const [quickTarget, setQuickTarget] = useState<
    | null
    | { kind: "text" | "date"; secKey: string; key: string }
    | { kind: "image"; secKey: string; label: string; idx: number }
    | { kind: "reportText"; secKey: string; reportIndex: number; key: string }
    | { kind: "reportImage"; secKey: string; reportIndex: number; label: string; idx: number }
  >(null);

  const [alignDate, setAlignDate] = useState<string>("");

  const [alignFocus, setAlignFocus] = useState<
    | { kind: "text"; key: string }
    | { kind: "image"; label: string }
    | null
  >(null);

  const [imgBrowseOpen, setImgBrowseOpen] = useState(false);
  const [imgBrowseCtx, setImgBrowseCtx] = useState<
    | null
    | { kind: "image"; secKey: string; label: string }
    | { kind: "report-image"; secKey: string; reportIndex: number; label: string }
  >(null);

  // 已移除尺寸设置（统一按宽度自适应）

  useEffect(() => {
    setData(value || {});
  }, [value]);

  function applyAlignDate() {
    const v = String(alignDate ?? "").trim();
    if (!v) return;
    if (alignAllTabs && applyAlignDateAcrossTabs) {
      applyAlignDateAcrossTabs(v);
      return;
    }
    const next = JSON.parse(JSON.stringify(data));
    Object.keys(next || {})
      .filter((k) => !String(k).startsWith("__"))
      .forEach((secKey) => {
        const sec = next?.[secKey];
        if (!sec || typeof sec !== "object") return;
        if (!sec.date || typeof sec.date !== "object") return;
        Object.keys(sec.date).forEach((dk) => {
          sec.date[dk] = v;
        });
      });
    setData(next);
    onChange(next);
  }

  async function confirmQuickFill(opts?: { secKey?: string; type?: "text" | "image" | "table" | "mixed"; id?: string; target?: typeof quickTarget }) {
    const secKey = String(opts?.secKey ?? quickSecKey ?? "");
    const type = (opts?.type ?? quickType) as any;
    const id = String(opts?.id ?? quickSelectedId ?? "");
    const target = (opts?.target ?? quickTarget) as any;
    if (!secKey || !id) return;
    if (quickLoadingSec) return;
    try {
      if (target) {
        await runQuickFillSingleFromParam(target as any, type, id);
      } else {
        await runQuickFillFromParam(secKey, type, id);
      }
      setQuickOpen(false);
    } finally {
      // runQuickFill* handles alerts / loading state
    }
  }

  useEffect(() => {
    if (!quickOpen) return;
    if (!autoConfirmId) return;
    if (quickListLoading) return;
    if (quickLoadingSec) return;
    // Run the exact same path as the confirm button (explicit id for robustness).
    void confirmQuickFill({ id: autoConfirmId });
    setAutoConfirmId("");
  }, [autoConfirmId, quickOpen, quickListLoading, quickLoadingSec]);

  function normName(s: any) {
    return String(s ?? "").trim().toLowerCase();
  }

  function hintVariants(h: string) {
    const raw = String(h || "").trim();
    if (!raw) return [] as string[];
    const v1 = raw;
    const v2 = raw.replace(/[-_]+/g, "/");
    const v3 = raw.replace(/[-_\s]+/g, "");
    return Array.from(new Set([v1, v2, v3].map(normName).filter(Boolean)));
  }

  function stripExt(name: string) {
    const s = String(name || "");
    const i = s.lastIndexOf(".");
    if (i <= 0) return s;
    return s.slice(0, i);
  }

  function pathSegs(p: string) {
    return String(p || "")
      .replace(/\\/g, "/")
      .split("/")
      .map((x) => x.trim())
      .filter(Boolean);
  }

  function imagePresetTokens(name: string) {
    const segs = pathSegs(name);
    const last = segs[segs.length - 1] || "";
    const lastNoExt = stripExt(last);
    const lastFolder = segs.length > 1 ? segs[segs.length - 2] : "";
    return Array.from(new Set([name, last, lastNoExt, lastFolder].map((x) => normName(x)).filter(Boolean)));
  }

  function findBestMatchesByName(list: Array<{ _id: string; name: string }>, hintRaw: string) {
    const hints = hintVariants(hintRaw);
    if (!hints.length) return [] as Array<{ _id: string; name: string; score: number }>;
    const scored = list
      .map((x) => {
        const n = normName(x.name);
        const tokens = imagePresetTokens(x.name);
        const isFile = String((x as any)?._id || "").startsWith("img_file_") || /\.[a-z0-9]{2,5}$/i.test(String(x.name || ""));
        let score = 0;
        const eq3 = hints.some((hint) => n === hint || tokens.some((t) => t === hint));
        const inc2 = hints.some((hint) => (n && (n.includes(hint) || hint.includes(n))) || tokens.some((t) => t.includes(hint) || hint.includes(t)));
        const strip1 = hints.some((hint) => {
          const nn = n.replace(/\s+/g, "");
          const hh = hint.replace(/\s+/g, "");
          return (nn && hh && (nn.includes(hh) || hh.includes(nn))) || tokens.some((t) => {
            const tt = t.replace(/\s+/g, "");
            return tt && hh && (tt.includes(hh) || hh.includes(tt));
          });
        });
        if (eq3) score = 3;
        else if (inc2) score = 2;
        else if (strip1) score = 1;

        // Tie-break helper: prefer file over folder when same score.
        const kindRank = isFile ? 1 : 0;
        return { ...x, score };
      })
      .filter((x) => x.score > 0)
      .sort((a: any, b: any) => {
        const sa = Number(a.score || 0);
        const sb = Number(b.score || 0);
        if (sb !== sa) return sb - sa;
        const af = String(a?._id || "").startsWith("img_file_") ? 1 : 0;
        const bf = String(b?._id || "").startsWith("img_file_") ? 1 : 0;
        if (bf !== af) return bf - af;
        return String(a.name || "").localeCompare(String(b.name || ""));
      });
    if (!scored.length) return [];
    const top = scored[0].score;
    return scored.filter((x) => x.score === top);
  }

  function computeSectionMatchHints(sec: any, secKey: string) {
    const out: string[] = [];
    const title = String(sec?.title ?? "").trim();
    if (title) out.push(title);
    // text/date keys
    Object.keys(sec?.text || {}).forEach((k) => out.push(String(k)));
    Object.keys(sec?.date || {}).forEach((k) => out.push(String(k)));
    // image labels
    Object.keys(sec?.image || {}).forEach((k) => out.push(String(k)));
    // table names
    (sec?.tables || []).forEach((tb: any) => {
      const nm = String(tb?.name || "").trim();
      if (nm) out.push(nm);
    });
    // mixed/reports keys
    if (Array.isArray(sec?.reports)) {
      sec.reports.forEach((r: any) => {
        Object.keys(r?.text || {}).forEach((k) => out.push(String(k)));
        Object.keys(r?.image || {}).forEach((k) => out.push(String(k)));
      });
    }
    // Always include secKey as last resort
    out.push(String(secKey));
    // uniq + non-empty
    return Array.from(new Set(out.map((x) => String(x || "").trim()).filter(Boolean)));
  }

  function getFocusedHintForSection(secKey: string) {
    if (!alignFocus) return "";
    if (alignFocus.kind === "text") return alignFocus.key;
    if (alignFocus.kind === "image") return alignFocus.label;
    // Other focus kinds are not part of the match hints.
    return "";
  }

  function getMatchHintFromTarget(t: NonNullable<typeof quickTarget>) {
    switch (t.kind) {
      case "text":
      case "date":
        return t.key;
      case "image":
        return t.label;
      case "reportText":
        return t.key;
      case "reportImage":
        return t.label;
      default:
        return "";
    }
  }

  async function smartQuickFillForField(target:
    | { kind: "text" | "date"; secKey: string; key: string }
    | { kind: "image"; secKey: string; label: string; idx: number }
    | { kind: "reportText"; secKey: string; reportIndex: number; key: string }
    | { kind: "reportImage"; secKey: string; reportIndex: number; label: string; idx: number }
  ) {
    const secKey = target.secKey;
    const t: "text" | "image" | "mixed" =
      target.kind === "image" ? "image" : target.kind === "text" || target.kind === "date" ? "text" : "mixed";
    const desiredName = (() => {
      switch (target.kind) {
        case "text":
        case "date":
          return target.key;
        case "reportText":
          return target.key;
        case "image":
          return target.label;
        case "reportImage":
          return target.label;
        default:
          return "";
      }
    })();

    // If no meaningful field name, fallback to dialog.
    if (!normName(desiredName)) {
      openQuickFillDialogForField(target as any);
      return;
    }

    setQuickLoadingSec(secKey);
    try {
      const r = await fetch(`/api/report/parameters?type=${encodeURIComponent(t)}`);
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.error || "获取参数列表失败");
      const items = Array.isArray(j?.items) ? j.items : [];
      const list = items
        .map((it: any) => ({ _id: String(it?._id || ""), name: String(it?.name || ""), description: it?.description ? String(it.description) : "" }))
        .filter((x: any) => x._id && x.name);

      const hits = list.filter((x: any) => normName(x.name) === normName(desiredName));
      if (hits.length === 1) {
        await runQuickFillSingleFromParam(target as any, t, hits[0]._id);
        return;
      }

      // No match or ambiguous: open dialog and let user choose.
      setQuickSecKey(secKey);
      setQuickTypeOptions([t]);
      setQuickType(t);
      setQuickSelectedId("");
      setQuickTarget(target as any);
      setQuickOpen(true);
    } catch (e: any) {
      // Fallback to dialog on any error.
      setQuickSecKey(secKey);
      setQuickTypeOptions([t]);
      setQuickType(t);
      setQuickSelectedId("");
      setQuickTarget(target as any);
      setQuickOpen(true);
      alert(e?.message || "快捷填充失败");
    } finally {
      setQuickLoadingSec("");
    }
  }

  function applyAlignText(key: string, value: string) {
    const v = String(value ?? "");
    const k = String(key ?? "").trim();
    if (!k) return;
    if (alignAllTabs && applyAlignTextAcrossTabs) {
      applyAlignTextAcrossTabs(k, v);
      return;
    }
    const next = JSON.parse(JSON.stringify(data));
    Object.keys(next || {})
      .filter((secKey) => !String(secKey).startsWith("__"))
      .forEach((secKey) => {
        const sec = next?.[secKey];
        if (!sec || typeof sec !== "object") return;
        if (sec?.text && typeof sec.text === "object" && Object.prototype.hasOwnProperty.call(sec.text, k)) {
          sec.text[k] = v;
        }
        if (Array.isArray(sec?.reports)) {
          sec.reports.forEach((r: any) => {
            if (r?.text && typeof r.text === "object" && Object.prototype.hasOwnProperty.call(r.text, k)) {
              r.text[k] = v;
            }
          });
        }
      });
    setData(next);
    onChange(next);
  }

  function applyAlignImage(label: string, paths: any[]) {
    const lbl = String(label ?? "").trim();
    if (!lbl) return;
    if (!Array.isArray(paths)) return;
    const normalized: Array<{ path: string }> = (paths || [])
      .map((x: any) => {
        const p = typeof x === "string" ? x : String(x?.path ?? "");
        return { path: String(p || "").trim() };
      })
      .filter((x) => x.path);
    if (alignAllTabs && applyAlignImageAcrossTabs) {
      applyAlignImageAcrossTabs(lbl, paths);
      return;
    }
    const next = JSON.parse(JSON.stringify(data));
    Object.keys(next || {})
      .filter((secKey) => !String(secKey).startsWith("__"))
      .forEach((secKey) => {
        const sec = next?.[secKey];
        if (!sec || typeof sec !== "object") return;
        if (sec?.image && typeof sec.image === "object" && Object.prototype.hasOwnProperty.call(sec.image, lbl)) {
          sec.image[lbl] = normalized.map((x: any) => ({ ...(x || {}) }));
        }
        if (Array.isArray(sec?.reports)) {
          sec.reports.forEach((r: any) => {
            if (r?.image && typeof r.image === "object" && Object.prototype.hasOwnProperty.call(r.image, lbl)) {
              r.image[lbl] = normalized.map((x: any) => ({ ...(x || {}) }));
            }
          });
        }
      });
    setData(next);
    onChange(next);
  }

  // 全部展开/收起
  useEffect(() => {
    if (!expandAllTick) return;
    const next: Record<string, boolean> = {};
    Object.keys(data || {}).forEach(k => next[k] = false);
    setCollapsed(next);
  }, [expandAllTick]);
  useEffect(() => {
    if (!collapseAllTick) return;
    const next: Record<string, boolean> = {};
    Object.keys(data || {}).forEach(k => next[k] = true);
    setCollapsed(next);
  }, [collapseAllTick]);

  // 单个章节展开
  useEffect(() => {
    if (!expandSectionTick || !expandSection) return;
    setCollapsed(s => ({ ...s, [expandSection]: false }));
  }, [expandSectionTick, expandSection]);

  function update(path: string[], val: any) {
    const next = JSON.parse(JSON.stringify(data));
    let cur = next;
    for (let i = 0; i < path.length - 1; i++) {
      const k = path[i];
      if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
      cur = cur[k];
    }
    cur[path[path.length - 1]] = val;
    setData(next);
    onChange(next);
  }

  async function uploadImage(file: File): Promise<string> {
    const fd = new FormData();
    fd.append("images", file);
    const res = await fetch("/api/report/images", { method: "POST", body: fd });
    const json = await res.json();
    if (!json.ok || !json.items?.length) throw new Error(json.error || "上传失败");
    return json.items[0].presignedUrl || json.items[0].path;
  }

  async function uploadAndGetKey(file: File): Promise<string> {
    const fd = new FormData();
    fd.append("images", file);
    const res = await fetch("/api/report/images", { method: "POST", body: fd });
    const json = await res.json();
    if (!json.ok || !json.items?.length) throw new Error(json.error || "上传失败");
    return String(json.items[0].objectName || "");
  }

  async function renderPdfToImages(pdf: File): Promise<File[]> {
    const fd = new FormData();
    fd.set("file", pdf, pdf.name || "input.pdf");
    const r = await fetch(`/api/report/pdf/render-images?dpi=150&image_format=png`, { method: "POST", body: fd });
    if (!r.ok) {
      let detail = "";
      try { detail = await r.text(); } catch {}
      throw new Error(`PDF 转图片失败: ${pdf.name} (${r.status}) ${detail}`);
    }
    const zipBuf = await r.arrayBuffer();
    const zip = await JSZip.loadAsync(zipBuf);
    const entries = Object.keys(zip.files)
      .map((k) => zip.files[k])
      .filter((z) => !z.dir);
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const images: File[] = [];
    for (const entry of entries) {
      const blob = await entry.async("blob");
      const fname = `${pdf.name.replace(/\.pdf$/i, "")}-${entry.name.replace(/\//g, "_")}`;
      images.push(new File([blob], fname, { type: blob.type || "image/png" }));
    }
    return images;
  }

  async function handleUploadToImageSlot(opts:
    | { kind: "image"; secKey: string; label: string; idx: number; file: File }
    | { kind: "report-image"; secKey: string; reportIndex: number; label: string; idx: number; file: File }
  ) {
    const f = opts.file;
    const nameLower = String(f?.name || "").toLowerCase();
    const typeLower = String((f as any)?.type || "").toLowerCase();
    const isPdf = typeLower === "application/pdf" || nameLower.endsWith(".pdf");

    // Always persist the original PDF for preview/browse
    if (isPdf) {
      try { await uploadAndGetKey(f); } catch {}
    }

    const next = JSON.parse(JSON.stringify(data));
    const setPathAt = (pathKey: string) => {
      if (opts.kind === "image") {
        if (!Array.isArray(next[opts.secKey].image[opts.label])) next[opts.secKey].image[opts.label] = [];
        while (next[opts.secKey].image[opts.label].length <= opts.idx) next[opts.secKey].image[opts.label].push({ path: "" });
        next[opts.secKey].image[opts.label][opts.idx] = { ...(next[opts.secKey].image[opts.label][opts.idx] || {}), path: pathKey };
      } else {
        const i = opts.reportIndex;
        if (!Array.isArray(next[opts.secKey].reports[i].image[opts.label])) next[opts.secKey].reports[i].image[opts.label] = [];
        while (next[opts.secKey].reports[i].image[opts.label].length <= opts.idx) next[opts.secKey].reports[i].image[opts.label].push({ path: "" });
        next[opts.secKey].reports[i].image[opts.label][opts.idx] = { ...(next[opts.secKey].reports[i].image[opts.label][opts.idx] || {}), path: pathKey };
      }
    };
    const appendPaths = (paths: string[]) => {
      if (!paths.length) return;
      if (opts.kind === "image") {
        if (!Array.isArray(next[opts.secKey].image[opts.label])) next[opts.secKey].image[opts.label] = [];
        paths.forEach((p) => next[opts.secKey].image[opts.label].push({ path: p }));
      } else {
        const i = opts.reportIndex;
        if (!Array.isArray(next[opts.secKey].reports[i].image[opts.label])) next[opts.secKey].reports[i].image[opts.label] = [];
        paths.forEach((p) => next[opts.secKey].reports[i].image[opts.label].push({ path: p }));
      }
    };

    if (!isPdf) {
      const url = await uploadImage(f);
      const key = fileBaseName(f, url);
      setPathAt(key);
      setData(next);
      onChange(next);
      return;
    }

    const images = await renderPdfToImages(f);
    const uploadedKeys: string[] = [];
    for (const img of images) {
      const url = await uploadImage(img);
      uploadedKeys.push(fileBaseName(img, url));
    }
    if (uploadedKeys.length) {
      setPathAt(uploadedKeys[0]);
      appendPaths(uploadedKeys.slice(1));
    }
    setData(next);
    onChange(next);
  }

  const openBrowseForLabel = (ctx: NonNullable<typeof imgBrowseCtx>) => {
    setImgBrowseCtx(ctx);
    setImgBrowseOpen(true);
  };

  const applyPickedBrowseImages = (items: BrowseFileItem[]) => {
    if (!imgBrowseCtx) return;
    const next = JSON.parse(JSON.stringify(data));
    const picked = (items || [])
      .filter((it) => {
        const lower = String(it?.name || "").toLowerCase();
        return lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp") || lower.endsWith(".gif") || lower.endsWith(".bmp");
      })
      .map((it) => String(it.objectName || "").trim())
      .filter(Boolean);
    if (picked.length === 0) return;

    if (imgBrowseCtx.kind === "image") {
      if (!Array.isArray(next[imgBrowseCtx.secKey].image[imgBrowseCtx.label])) next[imgBrowseCtx.secKey].image[imgBrowseCtx.label] = [];
      picked.forEach((p) => next[imgBrowseCtx.secKey].image[imgBrowseCtx.label].push({ path: p }));
    } else {
      const i = imgBrowseCtx.reportIndex;
      if (!Array.isArray(next[imgBrowseCtx.secKey].reports[i].image[imgBrowseCtx.label])) next[imgBrowseCtx.secKey].reports[i].image[imgBrowseCtx.label] = [];
      picked.forEach((p) => next[imgBrowseCtx.secKey].reports[i].image[imgBrowseCtx.label].push({ path: p }));
    }

    setData(next);
    onChange(next);
  };

  const fileBaseName = (file: File | null, url?: string) => {
    // 优先使用 MinIO 返回URL中的对象名
    try { if (url) { const u = decodeURIComponent(url); const p = u.split('?')[0]; const seg = p.split('/').pop() || ''; if (seg) return seg; } } catch {}
    // 退化为本地文件名
    if (file?.name) return file.name;
    return '';
  };

  function isEmptyStr(v: any) {
    return typeof v === "string" && v.trim() === "";
  }

  function isNil(v: any) {
    return v === undefined || v === null;
  }

  function isEmptyScalar(v: any) {
    return isNil(v) || (typeof v === "string" && v.trim() === "");
  }

  function pickTextValue(kbVal: any, field: string): string {
    if (typeof kbVal === "string") return kbVal;
    if (!kbVal) return "";
    // Common shapes:
    // 1) [{key, value}] array
    // 2) { fieldName: value } object
    // 3) nested { text: [{key,value}] }
    const tryArray = (arr: any[]): string => {
      const hit = arr.find((x) => String(x?.key || "").trim() === field);
      if (hit && typeof hit.value === "string") return hit.value;
      return "";
    };

    if (Array.isArray(kbVal)) {
      const v = tryArray(kbVal);
      return typeof v === "string" ? v : "";
    }
    if (typeof kbVal === "object") {
      if (typeof (kbVal as any)[field] === "string") return String((kbVal as any)[field]);
      if (Array.isArray((kbVal as any).text)) {
        const v = tryArray((kbVal as any).text);
        return typeof v === "string" ? v : "";
      }
    }
    return "";
  }

  function normalizeMixedToReports(val: any): Array<{ text: Record<string, string>; image: Record<string, Array<{ path: string }>> }> {
    if (!Array.isArray(val)) return [];
    const out: Array<{ text: Record<string, string>; image: Record<string, Array<{ path: string }>> }> = [];
    for (const it of val) {
      const text: Record<string, string> = {};
      const image: Record<string, Array<{ path: string }>> = {};
      const tArr = Array.isArray((it as any)?.text) ? (it as any).text : [];
      for (const kv of tArr) {
        const k = String(kv?.key || "").trim();
        const v = String(kv?.value ?? "").trim();
        if (k) text[k] = v;
      }
      const iArr = Array.isArray((it as any)?.image) ? (it as any).image : [];
      for (const kv of iArr) {
        const label = String(kv?.key || "").trim();
        if (!label) continue;
        const vv = kv?.value;
        const arr: Array<{ path: string }> = [];
        if (Array.isArray(vv)) {
          for (const x of vv) {
            const p = String(x?.path || "").trim();
            if (p) arr.push({ path: p });
          }
        } else if (vv && typeof vv === "object") {
          const p = String((vv as any)?.path || "").trim();
          if (p) arr.push({ path: p });
        } else if (typeof vv === "string") {
          const p = vv.trim();
          if (p) arr.push({ path: p });
        }
        image[label] = arr;
      }
      out.push({ text, image });
    }
    return out;
  }

  function pickImagePath(kbVal: any, label: string): string {
    if (typeof kbVal === "string") return kbVal;
    if (!kbVal) return "";

    const want = normName(label);
    const normToken = (s: string) => normName(stripExt(String(s || "")));
    const bestFromEntries = (entries: Array<{ key: string; objectName: string }>) => {
      if (!entries.length) return "";
      if (!want) return fileBaseName(null, entries[0].objectName);
      const hits = entries.filter((e) => {
        const segs = pathSegs(e.key);
        const base = segs[segs.length - 1] || e.key;
        const baseNoExt = stripExt(base);
        const folder = segs.length > 1 ? segs[segs.length - 2] : "";
        const tokens = [base, baseNoExt, folder].map(normToken);
        return tokens.some((t) => t && (t === want || t.includes(want) || want.includes(t)));
      });
      const pick = hits[0] || entries[0];
      return fileBaseName(null, pick.objectName);
    };

    // Common shapes:
    // 1) [{path}] array
    // 2) {path}
    // 3) [{key, value:[{path}]}] KV array
    // 4) { [label]: string|{path}|[{path}] }
    const pickFromAny = (v: any): string => {
      if (typeof v === "string") return v;
      if (Array.isArray(v)) {
        const first = v.find((x: any) => x?.path) || v[0];
        const p = String(first?.path || "").trim();
        return p;
      }
      if (v && typeof v === "object") {
        const p = String(v?.path || "").trim();
        return p;
      }
      return "";
    };

    if (Array.isArray(kbVal)) {
      // New image preset shape: [{key: relPath, value:[{path: objectName}]}]
      const maybeKvShape = kbVal.every((x: any) => x && typeof x === "object" && typeof x.key === "string" && x.value !== undefined);
      if (maybeKvShape) {
        const entries: Array<{ key: string; objectName: string }> = kbVal
          .map((x: any) => ({ key: String(x.key || ""), objectName: String(x?.value?.[0]?.path || x?.value?.path || x?.path || "") }))
          .filter((x) => x.key && x.objectName);
        return bestFromEntries(entries);
      }

      // Fallback: KV array? (legacy)
      const kv = kbVal.find((x: any) => String(x?.key || "").trim() === label);
      if (kv) return pickFromAny(kv?.value);
      return pickFromAny(kbVal);
    }
    if (typeof kbVal === "object") {
      if ((kbVal as any)[label] !== undefined) return pickFromAny((kbVal as any)[label]);
      if (Array.isArray((kbVal as any).image)) {
        const kv = (kbVal as any).image.find((x: any) => String(x?.key || "").trim() === label);
        if (kv) return pickFromAny(kv?.value);
      }
      return pickFromAny(kbVal);
    }
    return "";
  }

  async function runQuickFillFromParam(sectionKey: string, type: "text" | "image" | "table" | "mixed", paramId: string) {
    if (!sectionKey || !paramId) return;
    setQuickLoadingSec(sectionKey);
    try {
      if (alignAllTabs && applyQuickFillAcrossTabs) {
        await applyQuickFillAcrossTabs(sectionKey, type, paramId);
        return;
      }
      const r = await fetch(`/api/report/parameters/${paramId}`);
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.error || "获取参数失败");
      const item = j?.item;
      const kbVal = item?.value;

      const next = JSON.parse(JSON.stringify(data));
      const target = next[sectionKey] || {};

      if (type === "text") {
        Object.keys(target?.text || {}).forEach((k) => {
          if (!isEmptyScalar(target.text[k])) return;
          const v = pickTextValue(kbVal, k).trim();
          if (v) target.text[k] = v;
        });
        Object.keys(target?.date || {}).forEach((k) => {
          if (!isEmptyScalar(target.date[k])) return;
          const v = pickTextValue(kbVal, k).trim();
          if (v) target.date[k] = v;
        });
      } else if (type === "image") {
        Object.keys(target?.image || {}).forEach((label) => {
          const arr = target.image[label] || [];
          const isEmpty = !Array.isArray(arr) || arr.length === 0 || arr.every((it: any) => isEmptyStr(String(it?.path || "")));
          if (!isEmpty) return;
          const path = pickImagePath(kbVal, label).trim();
          if (path) target.image[label] = [{ path }];
        });
      } else if (type === "mixed") {
        const srcReports = normalizeMixedToReports(kbVal);
        if (!srcReports.length) {
          // nothing
        } else if (!Array.isArray(target?.reports) || target.reports.length === 0) {
          target.reports = srcReports;
        } else {
          for (let i = 0; i < srcReports.length; i++) {
            const src = srcReports[i];
            if (!target.reports[i]) target.reports[i] = { text: {}, image: {} };
            const dst = target.reports[i];
            if (!dst.text || typeof dst.text !== "object") dst.text = {};
            if (!dst.image || typeof dst.image !== "object") dst.image = {};

            // text: fill only empty
            Object.keys(dst.text).forEach((k: string) => {
              if (!isEmptyScalar(dst.text[k])) return;
              const v = String(src.text?.[k] ?? "").trim();
              if (v) dst.text[k] = v;
            });
            // if dst has no keys, adopt src keys
            if (Object.keys(dst.text).length === 0 && Object.keys(src.text || {}).length) {
              dst.text = { ...src.text };
            }

            // image: fill only when empty
            Object.keys(dst.image).forEach((label: string) => {
              const cur = dst.image[label];
              const empty = !Array.isArray(cur) || cur.length === 0 || cur.every((x: any) => isEmptyScalar(String(x?.path || "")));
              if (!empty) return;
              const srcArr = Array.isArray(src.image?.[label]) ? src.image[label] : [];
              if (srcArr.length) dst.image[label] = srcArr.map((x) => ({ ...(x || {}) }));
            });
            if (Object.keys(dst.image).length === 0 && Object.keys(src.image || {}).length) {
              const img: any = {};
              Object.keys(src.image || {}).forEach((label) => {
                img[label] = (src.image[label] || []).map((x: any) => ({ ...(x || {}) }));
              });
              dst.image = img;
            }
          }
        }
      } else if (type === "table") {
        const kbTables: any[] = Array.isArray(kbVal) ? kbVal : Array.isArray(kbVal?.tables) ? kbVal.tables : [];
        if (!Array.isArray(target?.tables)) target.tables = [];
        if (!kbTables.length) {
          // nothing
        } else if (target.tables.length === 0) {
          // If section has no tables at all, adopt directly.
          target.tables = kbTables;
        } else {
          // Fill existing tables by matching name, without overwriting non-empty cells.
          for (const tb of target.tables) {
            const nm = String(tb?.name || "").trim();
            if (!nm) continue;
            const src = kbTables.find((x: any) => String(x?.name || "").trim() === nm);
            if (!src) continue;

            if (!Array.isArray(tb.columns) || tb.columns.length === 0) {
              tb.columns = Array.isArray(src?.columns) ? src.columns : [];
            } else if (Array.isArray(src?.columns)) {
              const set = new Set<string>(tb.columns.map((c: any) => String(c)));
              for (const c of src.columns) {
                const cc = String(c);
                if (!set.has(cc)) tb.columns.push(cc);
              }
            }

            if (!Array.isArray(tb.rows)) tb.rows = [];
            const srcRows: any[] = Array.isArray(src?.rows) ? src.rows : [];
            for (let i = 0; i < srcRows.length; i++) {
              const srcRow = srcRows[i] || {};
              if (!tb.rows[i]) tb.rows[i] = {};
              const dstRow = tb.rows[i];
              const cols: string[] = Array.isArray(tb.columns) ? tb.columns : [];
              const effectiveCols = cols.length ? cols : Object.keys(srcRow);
              for (const c of effectiveCols) {
                const cur = dstRow?.[c];
                if (!isEmptyScalar(cur)) continue;
                const v = srcRow?.[c];
                if (isEmptyScalar(v)) continue;
                dstRow[c] = String(v);
              }
            }
          }
        }
      }

      next[sectionKey] = target;
      setData(next);
      onChange(next);
    } catch (e: any) {
      alert(e?.message || "快捷填充失败");
    } finally {
      setQuickLoadingSec("");
    }
  }

  function openQuickFillDialog(secKey: string) {
    const sec = data?.[secKey] || {};
    const opts: Array<"text" | "image" | "table" | "mixed"> = [];
    if (sec?.text || sec?.date) opts.push("text");
    if (sec?.image) opts.push("image");
    if (Array.isArray(sec?.tables)) opts.push("table");
    if (Object.prototype.hasOwnProperty.call(sec || {}, "reports")) opts.push("mixed");
    const uniq = Array.from(new Set(opts));
    const initial = (uniq[0] || "text") as any;
    setQuickSecKey(secKey);
    setQuickTypeOptions(uniq.length ? uniq : ["text"]);
    setQuickType(initial);
    setQuickSelectedId("");
    setQuickTarget(null);
    const focused = String(getFocusedHintForSection(secKey) || "").trim();
    setQuickMatchHints(focused ? [focused] : computeSectionMatchHints(sec, secKey));
    setQuickOpen(true);
  }

  function openQuickFillDialogForField(target:
    | { kind: "text" | "date"; secKey: string; key: string }
    | { kind: "image"; secKey: string; label: string; idx: number }
    | { kind: "reportText"; secKey: string; reportIndex: number; key: string }
    | { kind: "reportImage"; secKey: string; reportIndex: number; label: string; idx: number }
  ) {
    const secKey = target.secKey;
    const t: "text" | "image" | "mixed" =
      target.kind === "image" ? "image" : target.kind === "text" || target.kind === "date" ? "text" : "mixed";
    setQuickSecKey(secKey);
    setQuickTypeOptions([t]);
    setQuickType(t);
    setQuickSelectedId("");
    setQuickTarget(target as any);
    setQuickMatchHints([getMatchHintFromTarget(target as any)].filter(Boolean));
    setQuickOpen(true);
  }

  async function runQuickFillSingleFromParam(tgt: NonNullable<typeof quickTarget>, type: "text" | "image" | "table" | "mixed", paramId: string) {
    const sectionKey = tgt.secKey;
    if (!sectionKey || !paramId) return;
    setQuickLoadingSec(sectionKey);
    try {
      const r = await fetch(`/api/report/parameters/${paramId}`);
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.error || "获取参数失败");
      const item = j?.item;
      const kbVal = item?.value;

      const next = JSON.parse(JSON.stringify(data));
      const sec = next?.[sectionKey] || {};

      if (tgt.kind === "text") {
        if (!sec?.text) sec.text = {};
        const cur = String(sec.text?.[tgt.key] ?? "");
        if (cur.trim() !== "" && !confirm(`字段“${tgt.key}”已有内容，是否覆盖？`)) return;
        const v = pickTextValue(kbVal, tgt.key).trim();
        if (v) sec.text[tgt.key] = v;
      } else if (tgt.kind === "date") {
        if (!sec?.date) sec.date = {};
        const cur = String(sec.date?.[tgt.key] ?? "");
        if (cur.trim() !== "" && !confirm(`字段“${tgt.key}”已有内容，是否覆盖？`)) return;
        const v = pickTextValue(kbVal, tgt.key).trim();
        if (v) sec.date[tgt.key] = v;
      } else if (tgt.kind === "image") {
        if (!sec?.image) sec.image = {};
        if (!Array.isArray(sec.image[tgt.label])) sec.image[tgt.label] = [];
        while (sec.image[tgt.label].length <= tgt.idx) sec.image[tgt.label].push({ path: "" });
        const cur = String(sec.image[tgt.label][tgt.idx]?.path ?? "");
        if (cur.trim() !== "" && !confirm(`图片“${tgt.label}”已有内容，是否覆盖？`)) return;
        const path = pickImagePath(kbVal, tgt.label).trim();
        if (path) sec.image[tgt.label][tgt.idx] = { ...(sec.image[tgt.label][tgt.idx] || {}), path };
      } else if (tgt.kind === "reportText" || tgt.kind === "reportImage") {
        if (!Array.isArray(sec?.reports)) sec.reports = [];
        while (sec.reports.length <= tgt.reportIndex) sec.reports.push({ text: {}, image: {} });
        const dst = sec.reports[tgt.reportIndex];
        const srcReports = normalizeMixedToReports(kbVal);
        const src = srcReports[tgt.reportIndex];
        if (!src) return;

        if (tgt.kind === "reportText") {
          if (!dst.text || typeof dst.text !== "object") dst.text = {};
          const cur = String(dst.text?.[tgt.key] ?? "");
          if (cur.trim() !== "" && !confirm(`字段“${tgt.key}”已有内容，是否覆盖？`)) return;
          const v = String(src.text?.[tgt.key] ?? "").trim();
          if (v) dst.text[tgt.key] = v;
        } else {
          if (!dst.image || typeof dst.image !== "object") dst.image = {};
          if (!Array.isArray(dst.image[tgt.label])) dst.image[tgt.label] = [];
          while (dst.image[tgt.label].length <= tgt.idx) dst.image[tgt.label].push({ path: "" });
          const cur = String(dst.image[tgt.label][tgt.idx]?.path ?? "");
          if (cur.trim() !== "" && !confirm(`图片“${tgt.label}”已有内容，是否覆盖？`)) return;
          const srcArr = Array.isArray(src.image?.[tgt.label]) ? src.image[tgt.label] : [];
          const p = String(srcArr?.[0]?.path ?? "").trim();
          if (p) dst.image[tgt.label][tgt.idx] = { ...(dst.image[tgt.label][tgt.idx] || {}), path: p };
        }
      }

      next[sectionKey] = sec;
      setData(next);
      onChange(next);
    } catch (e: any) {
      alert(e?.message || "快捷填充失败");
    } finally {
      setQuickLoadingSec("");
    }
  }

  useEffect(() => {
    if (!quickOpen) return;
    let cancelled = false;
    const run = async () => {
      setQuickListLoading(true);
      try {
        const r = await fetch(`/api/report/parameters?type=${encodeURIComponent(quickType)}`);
        const j = await r.json();
        const items = Array.isArray(j?.items) ? j.items : [];
        const list = items
          .map((it: any) => ({ _id: String(it?._id || ""), name: String(it?.name || ""), description: it?.description ? String(it.description) : "" }))
          .filter((x: any) => x._id && x.name);
        if (!cancelled) {
          setQuickList(list);

          const candidates = (quickMatchHints || [])
            .flatMap((h) => findBestMatchesByName(list as any, h) as any)
            .map((x: any) => ({ _id: x._id, name: x.name, score: x.score ?? 0 }));
          // Choose top score across all hints.
          candidates.sort((a: any, b: any) => b.score - a.score || a.name.localeCompare(b.name));
          const topScore = candidates[0]?.score ?? 0;
          const top = candidates.filter((x: any) => x.score === topScore);

          // If unique best match, auto execute.
          if (topScore > 0 && top.length === 1) {
            const id = top[0]._id;
            if (cancelled) return;
            // Per UX: keep dialog logic, auto-select it first, then run the SAME confirm path.
            setQuickSelectedId(id);
            setAutoConfirmId(id);
            return;
          }
          // Otherwise, preselect first best candidate if any.
          if (topScore > 0 && top.length > 0) {
            setQuickSelectedId(top[0]._id);
          }
        }
      } catch {
        if (!cancelled) {
          setQuickList([]);
          setQuickSelectedId("");
        }
      } finally {
        if (!cancelled) setQuickListLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [quickOpen, quickType, quickMatchHints, quickSecKey, quickTarget]);

  function computeSectionMissing(sec: any): boolean {
    let cnt = 0;
    const scan = (o:any)=>{ Object.values(o||{}).forEach((v:any)=>{ if (typeof v==='string') cnt += v.trim()===''?1:0; else if (v && typeof v==='object') scan(v); }); };
    if (sec?.text) scan(sec.text);
    if (sec?.date) scan(sec.date);
    Object.keys(sec?.image||{}).forEach(label=>{ const arr=sec.image[label]||[]; if (!arr.length || arr.every((it:any)=>String(it?.path||'').trim()==='')) cnt++; });
    (sec?.tables||[]).forEach((tb:any)=>{ const rows=tb?.rows||[]; if(rows.length===0) cnt++; else rows.forEach((row:any)=> (tb.columns||[]).forEach((c:string)=>{ if (String(row?.[c]??'').trim()==='') cnt++; })); });
    if (Object.prototype.hasOwnProperty.call(sec||{}, 'reports')){
      const r = sec.reports; if (!Array.isArray(r) || r.length===0) cnt++; else r.forEach((it:any)=>{
        const walk=(o:any):boolean=>Object.values(o||{}).every((v:any)=> typeof v==='string'? v.trim()==='': (v&&typeof v==='object'? walk(v): true));
        const allTextEmpty = walk(it?.text||{});
        const allImageEmpty = (()=>{ const im=it?.image||{}; const labels=Object.keys(im); if(labels.length===0) return true; return labels.every(lbl=>{ const arr=im[lbl]||[]; if(!arr.length) return true; return arr.every((x:any)=> String(x?.path||'').trim()==='');}); })();
        if (allTextEmpty && allImageEmpty) cnt++;
      });
    }
    return cnt>0;
  }

  function renderSection(secKey: string, sec: any) {
    const isCollapsed = !!collapsed[secKey];
    const sectionMissing = computeSectionMissing(sec);
    // 当只看标记项开启时，若本章节下无任何被标记的内容，则整章隐藏
    const hasMarkedInSection = (() => {
      if (!markedOnly) return true;
      // text
      if (sec?.text && Object.keys(sec.text).some((k)=> !!markedFields?.[`${secKey}.text.${k}`])) return true;
      // date
      if (sec?.date && Object.keys(sec.date).some((k)=> !!markedFields?.[`${secKey}.date.${k}`])) return true;
      // image (label-level)
      if (sec?.image && Object.keys(sec.image).some((label)=> !!markedFields?.[`${secKey}.image.${label}`])) return true;
      // tables (table index level)
      if (Array.isArray(sec?.tables) && sec.tables.some((_:any, ti:number)=> !!markedFields?.[`${secKey}.tables.${ti}`])) return true;
      // reports overall or inner
      if (markedFields?.[`${secKey}.reports`]) return true;
      if (Array.isArray(sec?.reports)) {
        const anyText = sec.reports.some((r:any)=> r?.text && Object.keys(r.text).some((k:string)=> !!markedFields?.[`${secKey}.reports.text.${k}`]));
        const anyImg = sec.reports.some((r:any)=> r?.image && Object.keys(r.image).some((label:string)=> !!markedFields?.[`${secKey}.reports.image.${label}`]));
        if (anyText || anyImg) return true;
      }
      return false;
    })();
    if (!hasMarkedInSection) return null;
    return (
      <div key={secKey} id={`sec-${secKey}`} className={`border rounded-lg ${sectionMissing? 'border-red-200 ': ''}`}>
        <div className="flex items-center justify-between px-3 rounded-tl-lg rounded-tr-lg py-2 bg-gray-50">
          <div className="font-medium text-sm">
            <span className="text-gray-500 mr-2">[{secKey}]</span>
            {sec.title || secKey}
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              className="bg-slate-800 text-white hover:bg-slate-900 h-7 px-2 text-xs"
              onClick={() => openQuickFillDialog(secKey)}
              disabled={quickLoadingSec === secKey}
            >
              {quickLoadingSec === secKey ? "填充中..." : "快捷填充"}
            </Button>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={()=>setCollapsed(s=>({ ...s, [secKey]: !isCollapsed }))}>{isCollapsed?"展开":"收起"}</Button>
          </div>
        </div>
        {!isCollapsed && (
          <div className="p-3 space-y-3">
            {sec.text && (
              <div className="space-y-2">
                <div className="text-xs text-gray-600">文本</div>
                {Object.keys(sec.text)
                  .filter((k)=>{
                    if (!markedOnly) return true;
                    const key = `${secKey}.text.${k}`;
                    return !!markedFields?.[key];
                  })
                  .map((k) => (
                  <div key={k} className="grid grid-cols-[160px_1fr] items-center gap-2">
                    <div className="text-sm text-gray-600 truncate flex items-center gap-1" title={k}>
                      <button
                        type="button"
                        className={`h-4 w-4 rounded ${markedFields?.[`${secKey}.text.${k}`]? 'text-yellow-500':'text-gray-300'} hover:text-yellow-500`}
                        onClick={()=> onToggleMark && onToggleMark(`${secKey}.text.${k}`)}
                        aria-label="收藏/标记"
                        title="收藏/标记为必填提示"
                      >★</button>
                      <span className="truncate">{k}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        className={emptyCls(sec.text[k])}
                        value={sec.text[k] ?? ""}
                        onFocus={() => setAlignFocus({ kind: "text", key: k })}
                        onBlur={() => setAlignFocus((cur) => (cur && cur.kind === "text" && cur.key === k ? null : cur))}
                        onChange={(e) => {
                          const next = JSON.parse(JSON.stringify(data));
                          next[secKey].text[k] = e.target.value;
                          setData(next);
                          onChange(next);
                        }}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs whitespace-nowrap"
                        onClick={() => void smartQuickFillForField({ kind: "text", secKey, key: k })}
                      >
                        填充
                      </Button>
                      {alignFocus?.kind === "text" && alignFocus.key === k && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs whitespace-nowrap"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => applyAlignText(k, sec.text[k] ?? "")}
                          disabled={String(sec.text[k] ?? "").trim() === ""}
                        >
                          对齐数据
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {sec.date && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-gray-600">日期</div>
                  <div className="flex items-center gap-2">
                    <Input
                      className="h-7 w-[180px] text-xs"
                      value={alignDate}
                      onChange={(e) => setAlignDate(e.target.value)}
                      placeholder="YYYY年M月D日"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={applyAlignDate}
                      disabled={String(alignDate ?? "").trim() === ""}
                    >
                      日期对齐
                    </Button>
                  </div>
                </div>
                {Object.keys(sec.date)
                  .filter((k)=>{
                    if (!markedOnly) return true;
                    const key = `${secKey}.date.${k}`;
                    return !!markedFields?.[key];
                  })
                  .map((k) => (
                  <div key={k} className="grid grid-cols-[160px_1fr] items-center gap-2">
                    <div className="text-sm text-gray-600 truncate flex items-center gap-1" title={k}>
                      <button
                        type="button"
                        className={`h-4 w-4 rounded ${markedFields?.[`${secKey}.date.${k}`]? 'text-yellow-500':'text-gray-300'} hover:text-yellow-500`}
                        onClick={()=> onToggleMark && onToggleMark(`${secKey}.date.${k}`)}
                        aria-label="收藏/标记"
                        title="收藏/标记为必填提示"
                      >★</button>
                      <span className="truncate">{k}</span>
                    </div>
                    <Input
                      className={emptyCls(sec.date[k])}
                      value={sec.date[k] ?? ""}
                      onChange={(e) => {
                        const next = JSON.parse(JSON.stringify(data));
                        next[secKey].date[k] = e.target.value;
                        setData(next);
                        onChange(next);
                      }}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs whitespace-nowrap"
                      onClick={() => void smartQuickFillForField({ kind: "date", secKey, key: k })}
                    >
                      填充
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {sec.image && (
              <div className={`space-y-3 ${Object.keys(sec.image||{}).every(k=> (sec.image[k]||[]).length===0)? 'border border-red-200 rounded p-2': ''}`}>
                <div className="text-xs text-gray-600">图片</div>
                {Object.keys(sec.image)
                  .filter(label => !markedOnly || !!markedFields?.[`${secKey}.image.${label}`])
                  .map((label) => (
                  <div key={label} className="space-y-2">
                    <div className="text-sm text-gray-600 flex items-center gap-1">
                      <button
                        type="button"
                        className={`h-4 w-4 rounded ${markedFields?.[`${secKey}.image.${label}`]? 'text-yellow-500':'text-gray-300'} hover:text-yellow-500`}
                        onClick={()=> onToggleMark && onToggleMark(`${secKey}.image.${label}`)}
                        aria-label="收藏/标记"
                        title="收藏/标记为必填提示"
                      >★</button>
                      <span>{label}</span>
                    </div>
                    {(sec.image[label] as any[]).map((it, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <Input
                            className={emptyCls(it?.path)}
                            placeholder="图片路径或URL"
                            value={it?.path ?? ""}
                            onFocus={() => setAlignFocus({ kind: "image", label })}
                            onBlur={() => setAlignFocus((cur) => (cur && cur.kind === "image" && cur.label === label ? null : cur))}
                            onChange={(e)=>{
                              const next = JSON.parse(JSON.stringify(data));
                              next[secKey].image[label][idx] = { ...(next[secKey].image[label][idx]||{}), path: e.target.value };
                              setData(next); onChange(next);
                            }}
                            onBlurCapture={(e)=>{
                              const name = fileBaseName(null, (e.target as any)?.value);
                              if (name && name !== (e.target as any)?.value) {
                                const next = JSON.parse(JSON.stringify(data));
                                next[secKey].image[label][idx] = { ...(next[secKey].image[label][idx]||{}), path: name };
                                setData(next); onChange(next);
                              }
                            }}
                          />
                          {alignFocus?.kind === "image" && alignFocus.label === label && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs whitespace-nowrap"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => applyAlignImage(label, sec.image[label] || [])}
                              disabled={!Array.isArray(sec.image[label]) || (sec.image[label] || []).every((x:any)=> String(x?.path||'').trim()==='')}
                            >
                              对齐数据
                            </Button>
                          )}
                        </div>
                        {/* 隐藏文件选择器，使用按钮触发 click */}
                        <input id={`imgfile-${secKey}-${label}-${idx}`} type="file" className="hidden" accept="image/*,.pdf" onChange={async (e)=>{
                            const inputEl = e.currentTarget as HTMLInputElement;
                            const f = inputEl.files?.[0] || null;
                            if (!f) return;
                            try {
                              await handleUploadToImageSlot({ kind: "image", secKey, label, idx, file: f });
                            } finally { try { inputEl.value = ''; } catch {} }
                          }} />
                        <Button size="sm" variant="outline" className="whitespace-nowrap min-w-[44px] h-7 px-2 text-xs" onClick={()=>{
                          const el = document.getElementById(`imgfile-${secKey}-${label}-${idx}`) as HTMLInputElement | null;
                          el?.click();
                        }}>上传</Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="whitespace-nowrap min-w-[44px] h-7 px-2 text-xs"
                          onClick={() => void smartQuickFillForField({ kind: "image", secKey, label, idx })}
                        >
                          填充
                        </Button>
                        {/* 尺寸功能已移除，统一宽度自适应 */}
                        <Button size="sm" variant="ghost" className="text-red-600" onClick={()=>{
                          const next = JSON.parse(JSON.stringify(data));
                          next[secKey].image[label].splice(idx,1);
                          setData(next); onChange(next);
                        }}>删除</Button>
                      </div>
                    ))}
                    <div className="flex items-center gap-2">
                    <Button size="sm" onClick={()=>{
                      const next = JSON.parse(JSON.stringify(data));
                      if (!Array.isArray(next[secKey].image[label])) next[secKey].image[label] = [];
                      next[secKey].image[label].push({ path: "" });
                      setData(next);
                      onChange(next);
                    }} className="bg-blue-600 hover:bg-blue-700">添加图片</Button>
                    <Button size="sm" variant="outline" className="whitespace-nowrap h-7 px-2 text-xs" onClick={()=> openBrowseForLabel({ kind: "image", secKey, label })}>浏览</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {Array.isArray(sec.reports) && (!markedOnly || !!markedFields?.[`${secKey}.reports`]) && (
              <div className={`space-y-3 ${sec.reports.length===0? 'border border-red-200 rounded p-2': ''}`}>
                <div className="text-xs text-gray-600 flex items-center gap-2">
                  <span>复合文本</span>
                  <button
                    type="button"
                    className={`h-4 w-4 rounded ${markedFields?.[`${secKey}.reports`]? 'text-yellow-500':'text-gray-300'} hover:text-yellow-500`}
                    onClick={()=> onToggleMark && onToggleMark(`${secKey}.reports`)}
                    aria-label="收藏/标记"
                    title="收藏/标记为必填提示"
                  >★</button>
                </div>
                {sec.reports.map((r: any, i: number) => (
                  <div key={i} className="rounded border p-2 space-y-2 bg-gray-50">
                    {r.text && Object.keys(r.text)
                      .filter((k)=>{
                        if (!markedOnly) return true;
                        const key = `${secKey}.reports.text.${k}`;
                        return !!markedFields?.[key];
                      })
                      .map(k => (
                      <div key={k} className="grid grid-cols-[160px_1fr] items-center gap-2">
                        <div className="text-sm text-gray-600 truncate flex items-center gap-1" title={k}>
                          <button
                            type="button"
                            className={`h-4 w-4 rounded ${markedFields?.[`${secKey}.reports.text.${k}`]? 'text-yellow-500':'text-gray-300'} hover:text-yellow-500`}
                            onClick={()=> onToggleMark && onToggleMark(`${secKey}.reports.text.${k}`)}
                            aria-label="收藏/标记"
                            title="收藏/标记为必填提示"
                          >★</button>
                          <span className="truncate">{k}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Input
                            value={r.text[k] ?? ""}
                            onFocus={() => setAlignFocus({ kind: "text", key: k })}
                            onBlur={() => setAlignFocus((cur) => (cur && cur.kind === "text" && cur.key === k ? null : cur))}
                            onChange={e=>{
                              const next = JSON.parse(JSON.stringify(data));
                              next[secKey].reports[i].text[k] = e.target.value;
                              setData(next); onChange(next);
                            }}
                          />
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs whitespace-nowrap"
                            onClick={() => void smartQuickFillForField({ kind: "reportText", secKey, reportIndex: i, key: k })}
                          >
                            填充
                          </Button>
                          {alignFocus?.kind === "text" && alignFocus.key === k && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs whitespace-nowrap"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => applyAlignText(k, r.text[k] ?? "")}
                              disabled={String(r.text[k] ?? "").trim() === ""}
                            >
                              对齐数据
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                    {r.image && Object.keys(r.image).map(label => (
                      <div key={label} className="space-y-2">
                        <div className="text-sm text-gray-600 flex items-center gap-1">
                          <button
                            type="button"
                            className={`h-4 w-4 rounded ${markedFields?.[`${secKey}.reports.image.${label}`]? 'text-yellow-500':'text-gray-300'} hover:text-yellow-500`}
                            onClick={()=> onToggleMark && onToggleMark(`${secKey}.reports.image.${label}`)}
                            aria-label="收藏/标记"
                            title="收藏/标记为必填提示"
                          >★</button>
                          <span>{label}</span>
                        </div>
                        {(r.image[label]||[]).map((it:any, idx:number) => (
                          <div key={idx} className="flex items-center gap-2">
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <Input
                                className={emptyCls(it?.path)}
                                value={it?.path ?? ""}
                                placeholder="图片路径或URL"
                                onFocus={() => setAlignFocus({ kind: "image", label })}
                                onBlur={() => setAlignFocus((cur) => (cur && cur.kind === "image" && cur.label === label ? null : cur))}
                                onChange={e=>{
                                  const next = JSON.parse(JSON.stringify(data));
                                  next[secKey].reports[i].image[label][idx] = { ...(next[secKey].reports[i].image[label][idx]||{}), path: e.target.value };
                                  setData(next); onChange(next);
                                }}
                                onBlurCapture={(e)=>{
                                  const name = fileBaseName(null, (e.target as any)?.value);
                                  if (name && name !== (e.target as any)?.value) {
                                    const next = JSON.parse(JSON.stringify(data));
                                    next[secKey].reports[i].image[label][idx] = { ...(next[secKey].reports[i].image[label][idx]||{}), path: name };
                                    setData(next); onChange(next);
                                  }
                                }}
                              />
                              {alignFocus?.kind === "image" && alignFocus.label === label && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs whitespace-nowrap"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => applyAlignImage(label, r.image[label] || [])}
                                  disabled={!Array.isArray(r.image[label]) || (r.image[label] || []).every((x:any)=> String(x?.path||'').trim()==='')}
                                >
                                  对齐数据
                                </Button>
                              )}
                            </div>
                            {/* 隐藏文件选择器并通过按钮触发 */}
                            <input id={`imgfile-r-${secKey}-${i}-${label}-${idx}`} type="file" accept="image/*,.pdf" className="hidden" onChange={async (e)=>{
                                const inputEl = e.currentTarget as HTMLInputElement;
                                const f = inputEl.files?.[0] || null; if(!f) return;
                                try {
                                  await handleUploadToImageSlot({ kind: "report-image", secKey, reportIndex: i, label, idx, file: f });
                                } finally { try { inputEl.value = ''; } catch {} }
                              }} />
                            <Button size="sm" variant="outline" className="whitespace-nowrap min-w-[44px] h-7 px-2 text-xs" onClick={()=>{
                              (document.getElementById(`imgfile-r-${secKey}-${i}-${label}-${idx}`) as HTMLInputElement | null)?.click();
                            }}>上传</Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="whitespace-nowrap min-w-[44px] h-7 px-2 text-xs"
                              onClick={() => void smartQuickFillForField({ kind: "reportImage", secKey, reportIndex: i, label, idx })}
                            >
                              填充
                            </Button>
                            {/* 尺寸功能已移除，统一宽度自适应 */}
                            <Button size="sm" variant="ghost" className="text-red-600" onClick={()=>{
                              const next = JSON.parse(JSON.stringify(data));
                              next[secKey].reports[i].image[label].splice(idx,1);
                              setData(next); onChange(next);
                            }}>删除</Button>
                          </div>
                        ))}
                        <div className="flex items-center gap-2">
                        <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={()=>{
                          const next = JSON.parse(JSON.stringify(data));
                          if (!Array.isArray(next[secKey].reports[i].image[label])) next[secKey].reports[i].image[label] = [];
                          next[secKey].reports[i].image[label].push({ path: "" });
                          setData(next); onChange(next);
                        }}>添加图片</Button>
                        <Button size="sm" variant="outline" className="whitespace-nowrap h-7 px-2 text-xs" onClick={()=> openBrowseForLabel({ kind: "report-image", secKey, reportIndex: i, label })}>浏览</Button>
                        </div>
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <Button size="sm" variant="destructive" onClick={()=>{
                        const next = JSON.parse(JSON.stringify(data));
                        next[secKey].reports.splice(i,1);
                        setData(next); onChange(next);
                      }}>删除此项</Button>
                    </div>
                  </div>
                ))}
                <Button size="sm" onClick={() => {
                  const next = JSON.parse(JSON.stringify(data));
                  if (!Array.isArray(next[secKey].reports)) next[secKey].reports = [];
                  const tpl = next[secKey].reports[0];
                  if (tpl && typeof tpl === 'object') {
                    const newItem: any = { text: {}, image: {} };
                    if (tpl.text && typeof tpl.text === 'object') {
                      Object.keys(tpl.text).forEach((k:string)=> newItem.text[k] = "");
                    }
                    if (tpl.image && typeof tpl.image === 'object') {
                      Object.keys(tpl.image).forEach((label:string)=> newItem.image[label] = []);
                    }
                    next[secKey].reports.push(newItem);
                  } else {
                    next[secKey].reports.push({ text: {}, image: {} });
                  }
                  setData(next); onChange(next);
                }} className="bg-blue-600 hover:bg-blue-700">新增一条 report</Button>
              </div>
            )}
            {Array.isArray(sec.tables) && (
              <div className="space-y-3">
                {sec.tables
                  .map((tb: any, ti: number) => ({ tb, ti }))
                  .filter(({ti}: {ti: number}) => !markedOnly || !!markedFields?.[`${secKey}.tables.${ti}`])
                  .map(({tb, ti}: {tb: any; ti: number}) => (
                  <div key={ti} className={`border rounded p-2 space-y-2 ${(!tb?.rows || tb.rows.length===0)? 'border-red-200': ''}`}>
                    <div className="font-medium flex items-center gap-1">
                      <button
                        type="button"
                        className={`h-4 w-4 rounded ${markedFields?.[`${secKey}.tables.${ti}`]? 'text-yellow-500':'text-gray-300'} hover:text-yellow-500`}
                        onClick={()=> onToggleMark && onToggleMark(`${secKey}.tables.${ti}`)}
                        aria-label="收藏/标记"
                        title="收藏/标记为必填提示"
                      >★</button>
                      <span>{tb.name || `表${ti+1}`}</span>
                    </div>
                    <div className="space-y-2">
                      {(tb.rows||[]).map((row: any, ri: number) => (
                        <div key={ri} className="grid" style={{gridTemplateColumns:`repeat(${(tb.columns||[]).length}, minmax(0,1fr))`, gap: "6px"}}>
                          {(tb.columns||[]).map((col: string) => (
                            <Input key={col} className={emptyCls(row[col])} value={row[col] ?? ""} onChange={e=>{
                              const next = JSON.parse(JSON.stringify(data));
                              next[secKey].tables[ti].rows[ri][col] = e.target.value;
                              setData(next); onChange(next);
                            }} placeholder={col} />
                          ))}
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={()=>{
                        const next = JSON.parse(JSON.stringify(data));
                        const row: any = {};
                        (tb.columns||[]).forEach((c:string)=>row[c]="");
                        next[secKey].tables[ti].rows.push(row);
                        setData(next); onChange(next);
                      }} className="bg-blue-600 hover:bg-blue-700">新增一行</Button>
                      <Button size="sm" variant="outline" onClick={()=>{
                        const next = JSON.parse(JSON.stringify(data));
                        next[secKey].tables[ti].rows.pop();
                        setData(next); onChange(next);
                      }}>删除最后一行</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {Object.keys(data)
        .filter((k) => !k.startsWith("__"))
        .map((secKey) => renderSection(secKey, data[secKey]))}

      <Dialog open={quickOpen} onOpenChange={setQuickOpen}>
        <DialogContent className="max-w-[720px] w-full overflow-hidden max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>快捷填充 - {quickSecKey ? (data?.[quickSecKey]?.title ?? quickSecKey) : ""}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3 flex-1 min-h-0">
            <div className="grid grid-cols-[120px_1fr] items-center gap-2">
              <div className="text-sm text-gray-600">类型</div>
              <select
                className="border rounded-lg px-2.5 py-2 text-sm bg-white w-full"
                value={quickType}
                onChange={(e) => {
                  setAutoConfirmId("");
                  setQuickType(e.target.value as any);
                }}
                disabled={quickTypeOptions.length <= 1}
              >
                {quickTypeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-sm text-gray-600">请选择一个知识库条目（单选）</div>
            <div className="border rounded-lg flex-1 min-h-0 overflow-y-scroll">
              {quickListLoading && <div className="p-3 text-sm text-gray-500">加载中...</div>}
              {!quickListLoading && quickList.length === 0 && <div className="p-3 text-sm text-gray-500">暂无条目</div>}
              {!quickListLoading && quickList.length > 0 && (
                <div className="divide-y">
                  {quickList.map((it) => (
                    <label key={it._id} className="flex items-start gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50">
                      <input
                        type="radio"
                        name="quick-fill-pick"
                        checked={quickSelectedId === it._id}
                        onChange={() => {
                          setAutoConfirmId("");
                          setQuickSelectedId(it._id);
                        }}
                      />
                      <div className="min-w-0">
                        <div className="text-gray-900 truncate" title={it.name}>
                          {it.name}
                        </div>
                        {!!it.description && (
                          <div className="text-xs text-gray-500 line-clamp-2" title={it.description}>
                            {it.description}
                          </div>
                        )}
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="sticky bottom-0 bg-white pt-3">
            <DialogFooter className="shrink-0">
              <Button variant="outline" onClick={() => setQuickOpen(false)} disabled={quickLoadingSec === quickSecKey}>
                取消
              </Button>
              <Button
                className="bg-slate-800 text-white hover:bg-slate-900"
                onClick={() => void confirmQuickFill()}
                disabled={!quickSecKey || !quickSelectedId || quickListLoading || quickLoadingSec === quickSecKey}
              >
                确认填充
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <ImageBrowseDialog
        open={imgBrowseOpen}
        onOpenChange={(v) => {
          setImgBrowseOpen(v);
          if (!v) setImgBrowseCtx(null);
        }}
        onPickImages={applyPickedBrowseImages}
        title="浏览图片目录（可预览 PDF）"
      />
      {/* 尺寸弹窗已移除 */}
    </div>
  );
}
