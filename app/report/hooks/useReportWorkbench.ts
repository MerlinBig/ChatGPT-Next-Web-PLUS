"use client";

import { useEffect, useMemo, useState } from "react";

export interface ReportTemplateItem {
  _id: string;
  name: string;
  description?: string;
  template: string;
  data?: any;
  createdAt?: string;
  updatedAt?: string;
}

type QuickFillType = "text" | "image" | "table" | "mixed";

export interface ReportOutputItem {
  _id: string;
  templateName?: string;
  outputPath: string;
  outputUrl?: string;
  createdAt?: string;
}

type WorkbenchTabId = string;

interface WorkbenchTabState {
  id: WorkbenchTabId;
  templateId: string;
  name: string;
  description?: string;
  jsonStr: string;
  templatePath: string;
  downloadUrl: string;
  onlyUnfilled: boolean;
  onlyMarked: boolean;
  markedFields: Record<string, boolean>;
  expandOneSection: string;
  expandOneTick: number;
  expandAllTick: number;
  collapseAllTick: number;
  dirty: boolean;
}

export function useReportWorkbench() {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<ReportTemplateItem[]>([]);
  const [tabs, setTabs] = useState<WorkbenchTabState[]>([]);
  const [activeTabId, setActiveTabId] = useState<WorkbenchTabId | null>(null);

  const [alignAllTabs, setAlignAllTabs] = useState(false);

  const [outputsOpen, setOutputsOpen] = useState(false);

  const [newDialog, setNewDialog] = useState(false);
  const [uploadDialog, setUploadDialog] = useState(false);
  const [uploadName, setUploadName] = useState("");
  const [uploading, setUploading] = useState(false);

  const [editDialog, setEditDialog] = useState(false);
  const [editTemplateId, setEditTemplateId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPath, setEditPath] = useState("");

  const [renameDialog, setRenameDialog] = useState(false);
  const [oldPath, setOldPath] = useState("");
  const [newPath, setNewPath] = useState("");

  const [schemaOpen, setSchemaOpen] = useState(false);
  const [rawJsonOpen, setRawJsonOpen] = useState(false);
  const [fieldEditorOpen, setFieldEditorOpen] = useState(false);
  const [fieldEditorDraft, setFieldEditorDraft] = useState<string>("{}");

  const [actionLoading, setActionLoading] = useState<"save" | "saveAs" | "generate" | null>(null);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [saveAsName, setSaveAsName] = useState("");

  const [dtEmptyFile, setDtEmptyFile] = useState<File | null>(null);
  const [dtFilledFile, setDtFilledFile] = useState<File | null>(null);
  const [dtLoading, setDtLoading] = useState(false);
  const [dtDraftBase64, setDtDraftBase64] = useState<string>("");
  const [dtPlaceholders, setDtPlaceholders] = useState<any[]>([]);
  const [dtName, setDtName] = useState<string>("新模板");
  const [dtDesc, setDtDesc] = useState<string>("");

  const [outputs, setOutputs] = useState<ReportOutputItem[]>([]);

  const activeTab = useMemo(() => {
    if (!activeTabId) return null;
    return tabs.find((t) => t.id === activeTabId) || null;
  }, [tabs, activeTabId]);

  const active = useMemo(() => {
    if (!activeTab) return null;
    return items.find((it) => it._id === activeTab.templateId) || null;
  }, [items, activeTab]);

  const jsonStr = activeTab?.jsonStr ?? "{}";
  const templatePath = activeTab?.templatePath ?? "";
  const downloadUrl = activeTab?.downloadUrl ?? "";
  const onlyUnfilled = activeTab?.onlyUnfilled ?? false;
  const onlyMarked = activeTab?.onlyMarked ?? false;
  const markedFields = activeTab?.markedFields ?? {};
  const expandOneSection = activeTab?.expandOneSection ?? "";
  const expandOneTick = activeTab?.expandOneTick ?? 0;
  const expandAllTick = activeTab?.expandAllTick ?? 0;
  const collapseAllTick = activeTab?.collapseAllTick ?? 0;

  const patchActiveTab = (patch: Partial<WorkbenchTabState>) => {
    if (!activeTabId) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              ...patch,
            }
          : t
      )
    );
  };

  const isNil = (v: any) => v === undefined || v === null;
  const isEmptyScalar = (v: any) => isNil(v) || (typeof v === "string" && v.trim() === "");
  const isEmptyStr = (v: any) => typeof v === "string" && v.trim() === "";

  const pickTextValue = (kbVal: any, field: string): string => {
    if (typeof kbVal === "string") return kbVal;
    if (!kbVal) return "";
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
  };

  const pickImagePath = (kbVal: any, label: string): string => {
    if (typeof kbVal === "string") return kbVal;
    if (!kbVal) return "";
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
  };

  const normalizeMixedToReports = (val: any): Array<{ text: Record<string, string>; image: Record<string, Array<{ path: string }>> }> => {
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
        const lbl = String(kv?.key || "").trim();
        if (!lbl) continue;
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
        image[lbl] = arr;
      }
      out.push({ text, image });
    }
    return out;
  };

  const applyQuickFillAcrossTabs = async (sectionKey: string, type: QuickFillType, paramId: string) => {
    if (!sectionKey || !paramId) return;
    const r = await fetch(`/api/report/parameters/${paramId}`);
    const j = await r.json();
    if (!r.ok || !j?.ok) throw new Error(j?.error || "获取参数失败");
    const item = j?.item;
    const kbVal = item?.value;

    setTabs((prev) => {
      return prev.map((t) => {
        try {
          const obj = JSON.parse(t.jsonStr || "{}");
          const next = JSON.parse(JSON.stringify(obj || {}));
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
            if (srcReports.length) {
              if (!Array.isArray(target?.reports) || target.reports.length === 0) {
                target.reports = srcReports;
              } else {
                for (let i = 0; i < srcReports.length; i++) {
                  const src = srcReports[i];
                  if (!target.reports[i]) target.reports[i] = { text: {}, image: {} };
                  const dst = target.reports[i];
                  if (!dst.text || typeof dst.text !== "object") dst.text = {};
                  if (!dst.image || typeof dst.image !== "object") dst.image = {};

                  Object.keys(dst.text).forEach((k: string) => {
                    if (!isEmptyScalar(dst.text[k])) return;
                    const v = String(src.text?.[k] ?? "").trim();
                    if (v) dst.text[k] = v;
                  });
                  if (Object.keys(dst.text).length === 0 && Object.keys(src.text || {}).length) {
                    dst.text = { ...src.text };
                  }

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
            }
          } else if (type === "table") {
            const kbTables: any[] = Array.isArray(kbVal) ? kbVal : Array.isArray((kbVal as any)?.tables) ? (kbVal as any).tables : [];
            if (!Array.isArray(target?.tables)) target.tables = [];
            if (kbTables.length) {
              if (target.tables.length === 0) {
                target.tables = kbTables;
              } else {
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
          }

          next[sectionKey] = target;
          return {
            ...t,
            jsonStr: JSON.stringify(next || {}, null, 2),
            dirty: true,
          };
        } catch {
          return t;
        }
      });
    });
  };

  const setJsonStr = (v: string) => patchActiveTab({ jsonStr: v, dirty: true });
  const setTemplatePath = (v: string) => patchActiveTab({ templatePath: v, dirty: true });
  const setDownloadUrl = (v: string) => patchActiveTab({ downloadUrl: v });
  const setOnlyUnfilled = (v: boolean) => patchActiveTab({ onlyUnfilled: v });
  const setOnlyMarked = (v: boolean) => patchActiveTab({ onlyMarked: v });
  const setMarkedFields = (v: Record<string, boolean>) => patchActiveTab({ markedFields: v, dirty: true });
  const setExpandOneSection = (v: string) => patchActiveTab({ expandOneSection: v });
  const setExpandOneTick = (fn: (t: number) => number) => patchActiveTab({ expandOneTick: fn(expandOneTick) });
  const setExpandAllTick = (fn: (t: number) => number) => patchActiveTab({ expandAllTick: fn(expandAllTick) });
  const setCollapseAllTick = (fn: (t: number) => number) => patchActiveTab({ collapseAllTick: fn(collapseAllTick) });

  const updateTabsData = (opts: { all: boolean }, updater: (obj: any) => any) => {
    setTabs((prev) => {
      return prev.map((t) => {
        if (!opts.all && t.id !== activeTabId) return t;
        try {
          const obj = JSON.parse(t.jsonStr || "{}");
          const nextObj = updater(obj);
          return {
            ...t,
            jsonStr: JSON.stringify(nextObj || {}, null, 2),
            dirty: true,
          };
        } catch {
          return t;
        }
      });
    });
  };

  const applyAlignDateAcrossTabs = (date: string) => {
    const v = String(date ?? "").trim();
    if (!v) return;
    updateTabsData({ all: alignAllTabs }, (obj) => {
      const next = JSON.parse(JSON.stringify(obj || {}));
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
      return next;
    });
  };

  const applyAlignTextAcrossTabs = (key: string, value: string) => {
    const v = String(value ?? "");
    const k = String(key ?? "").trim();
    if (!k) return;
    updateTabsData({ all: alignAllTabs }, (obj) => {
      const next = JSON.parse(JSON.stringify(obj || {}));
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
      return next;
    });
  };

  const applyAlignImageAcrossTabs = (label: string, paths: any[]) => {
    const l = String(label ?? "").trim();
    if (!l) return;
    const normalized = Array.isArray(paths) ? paths.map((x) => ({ ...(x || {}) })) : [];
    updateTabsData({ all: alignAllTabs }, (obj) => {
      const next = JSON.parse(JSON.stringify(obj || {}));
      Object.keys(next || {})
        .filter((secKey) => !String(secKey).startsWith("__"))
        .forEach((secKey) => {
          const sec = next?.[secKey];
          if (!sec || typeof sec !== "object") return;
          if (sec?.image && typeof sec.image === "object" && Object.prototype.hasOwnProperty.call(sec.image, l)) {
            sec.image[l] = normalized.map((x) => ({ ...(x || {}) }));
          }
          if (Array.isArray(sec?.reports)) {
            sec.reports.forEach((r: any) => {
              if (r?.image && typeof r.image === "object" && Object.prototype.hasOwnProperty.call(r.image, l)) {
                r.image[l] = normalized.map((x) => ({ ...(x || {}) }));
              }
            });
          }
        });
      return next;
    });
  };

  useEffect(() => {
    if (!editDialog) {
      if (editTemplateId) setEditTemplateId(null);
      return;
    }
    const current = (editTemplateId ? items.find((x) => x._id === editTemplateId) : null) || active || items[0];
    if (current) {
      setEditName(current.name || "");
      setEditPath(current.template || editPath);
      setFieldEditorDraft(JSON.stringify(current.data || {}, null, 2));
    }
  }, [editDialog, active, items, editPath, editTemplateId]);

  const fetchList = async () => {
    const res = await fetch("/api/report/templates");
    const json = await res.json();
    if (json.ok) setItems(json.items || []);
  };

  const fetchOutputs = async () => {
    try {
      const r = await fetch("/api/report/outputs");
      const j = await r.json();
      if (j.ok) setOutputs(j.items || []);
    } catch {
    }
  };

  useEffect(() => {
    fetchList();
    fetchOutputs();
  }, []);

  useEffect(() => {
    if (tabs.length === 0) {
      setActiveTabId(null);
      return;
    }
    if (activeTabId && tabs.some((t) => t.id === activeTabId)) return;
    setActiveTabId(tabs[0].id);
  }, [tabs, activeTabId]);

  const keyToSection = (key: string): string => {
    const m = (key || "").match(/^(\{?)([^.}]+)\./);
    if (m) return m[2];
    return "header";
  };

  const b64toBlob = (b64: string, mime: string): Blob => {
    const byteCharacters = atob(b64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) byteNumbers[i] = byteCharacters.charCodeAt(i);
    const byteArray = new Uint8Array(byteNumbers);
    return new Blob([byteArray], { type: mime });
  };

  const buildDataSkeleton = (list: any[]): any => {
    const out: any = { __tags: {} };
    const ensureSec = (sec: string) => {
      if (!out[sec]) out[sec] = {};
      return out[sec];
    };
    for (const ph of list) {
      const pure = (ph.key || "").replace(/[{}]/g, "");
      const parts = pure.split(".");
      const sec = parts[0] || ph.section || "header";
      const secObj = ensureSec(sec);
      const type = parts[1] || ph.valueType || "text";
      if (type === "text" || type === "date") {
        if (!secObj[type]) secObj[type] = {};
        const field = parts.slice(2).join(".") || ph.id || `field_${Math.random().toString(36).slice(2, 6)}`;
        secObj[type][field] = "";
      } else if (type === "image") {
        if (!secObj.image) secObj.image = {};
        const label = parts.slice(2).join(".") || "图片";
        if (!Array.isArray(secObj.image[label])) secObj.image[label] = [];
      } else if (type === "table") {
        if (!Array.isArray(secObj.tables)) secObj.tables = [];
        secObj.tables.push({ name: "表1", columns: [], rows: [] });
      } else if (type === "reports") {
        if (!Array.isArray(secObj.reports)) secObj.reports = [];
        secObj.reports.push({ text: {}, image: {} });
      }
    }
    return out;
  };

  const createTabId = () => {
    return `tab_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  };

  const selectItem = (it: ReportTemplateItem) => {
    const templateId = it._id;
    if (!templateId) return;
    const newTabId = createTabId();
    setTabs((prev) => {
      let tags: Record<string, boolean> = {};
      try {
        const obj = (it.data || {}) as any;
        const raw = (obj && typeof obj === "object" && obj.__tags) || {};
        tags = raw && typeof raw === "object" ? raw : {};
      } catch {
        tags = {};
      }

      const sameCount = prev.filter((t) => t.templateId === templateId).length;
      const baseName = it.name || "";
      const displayName = sameCount > 0 ? `${baseName} (${sameCount + 1})` : baseName;

      const tab: WorkbenchTabState = {
        id: newTabId,
        templateId,
        name: displayName,
        description: it.description,
        jsonStr: JSON.stringify(it.data || {}, null, 2),
        templatePath: it.template || "",
        downloadUrl: "",
        onlyUnfilled: false,
        onlyMarked: false,
        markedFields: tags,
        expandOneSection: "",
        expandOneTick: 0,
        expandAllTick: 0,
        collapseAllTick: 0,
        dirty: false,
      };
      return [...prev, tab];
    });
    setActiveTabId(newTabId);
  };

  const closeTab = (tabId: WorkbenchTabId) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tabId);
      const nextTabs = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        const fallback = nextTabs[idx - 1]?.id || nextTabs[idx]?.id || nextTabs[0]?.id || null;
        setActiveTabId(fallback);
      }
      return nextTabs;
    });
  };

  const confirmCloseTab = (tabId: WorkbenchTabId): boolean => {
    const t = tabs.find((x) => x.id === tabId);
    if (!t) return true;
    if (!t.dirty) return true;
    return confirm(`模板“${t.name || "未命名"}”有未保存的修改，确定关闭吗？`);
  };

  const openEditTemplate = (it: ReportTemplateItem) => {
    setEditTemplateId(it?._id || null);
    setEditName(it.name || "");
    setEditPath(it.template || "");
    setEditDialog(true);
  };

  const handleDeleteTemplate = async (it: ReportTemplateItem) => {
    if (!confirm(`确定删除模板 “${it.name}” 吗？该操作将删除数据库记录并移除 MinIO 文件。`)) return;
    try {
      const res = await fetch(`/api/report/templates/${it._id}`, { method: "DELETE" });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "删除失败");
      await fetchList();
      setTabs((prev) => prev.filter((t) => t.templateId !== it._id));
    } catch (e) {
      alert("删除失败: " + (e as any)?.message);
    }
  };

  const handleEditTemplateSave = async () => {
    const targetId = editTemplateId || active?._id;
    if (!targetId) return;
    try {
      const res = await fetch(`/api/report/templates/${targetId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName, template: editPath }),
      });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "保存失败");
      setEditDialog(false);
      setEditTemplateId(null);
      await fetchList();
      setTabs((prev) =>
        prev.map((t) => (t.templateId === targetId ? { ...t, name: editName, templatePath: editPath, dirty: true } : t))
      );
    } catch (e) {
      alert("保存失败: " + (e as any)?.message);
    }
  };

  const handleSave = async () => {
    if (!active) return;
    try {
      setActionLoading("save");
      const obj = JSON.parse(jsonStr || "{}");
      (obj as any).__tags = markedFields || {};
      const body = {
        name: active.name,
        description: active.description || "",
        template: templatePath,
        data: obj,
      };
      await fetch(`/api/report/templates/${active._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      await fetchList();
      patchActiveTab({ dirty: false });
    } catch (e) {
      alert("保存失败: " + (e as any)?.message);
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaveAs = async (nameArg?: string) => {
    try {
      setActionLoading("saveAs");
      const nm = (nameArg || (active?.name || "template") + "-副本").trim();
      let newTemplatePath = templatePath;
      try {
        const newFileName = nm.endsWith(".docx") ? nm : `${nm}.docx`;
        const dupRes = await fetch("/api/report/template-duplicate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: templatePath, newName: newFileName }),
        });
        const dupJ = await dupRes.json();
        if (!dupRes.ok || !dupJ.ok) throw new Error(dupJ?.error || "duplicate failed");
        newTemplatePath = dupJ.path;
      } catch (e: any) {
        throw new Error("复制模板失败: " + (e?.message || ""));
      }
      const obj = JSON.parse(jsonStr || "{}");
      (obj as any).__tags = markedFields || {};
      const body = {
        name: nm,
        description: active?.description || "",
        template: newTemplatePath,
        data: obj,
      };
      const res = await fetch(`/api/report/templates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (j.ok && j.item) {
        await fetchList();
        selectItem(j.item);
        setTabs((prev) =>
          prev.map((t) => (t.id === j.item._id ? { ...t, templatePath: newTemplatePath, dirty: false } : t))
        );
      }
    } catch (e) {
      alert("另存为失败: " + (e as any)?.message);
    } finally {
      setActionLoading(null);
    }
  };

  const handleGenerate = async () => {
    if (!templatePath) return alert("请填写模板路径");
    try {
      setActionLoading("generate");
      const tp = (templatePath || "").trim();
      try {
        const pv = await fetch(`/api/report/template-preview?path=${encodeURIComponent(tp)}`);
        const pj = await pv.json();
        if (!pv.ok || !pj.ok || !pj.url) throw new Error("presign failed");
        const head = await fetch(pj.url, { method: "GET", headers: { Range: "bytes=0-0" } });
        if (!(head.ok || head.status === 206)) {
          alert(
            `模板文件不存在或无法访问:\n${tp}\nHTTP ${head.status}\n(若为403，通常是签名URL策略不允许HEAD/跨域，请重试或检查MinIO策略)`
          );
          setActionLoading(null);
          return;
        }
      } catch {
        alert(`模板路径不可用或无法预签名:\n${tp}`);
        setActionLoading(null);
        return;
      }
      const data = JSON.parse(jsonStr || "{}");
      const res = await fetch("/api/report/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template: tp, data }),
      });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "生成失败");
      setDownloadUrl(j.url);
      try {
        if (j.url) {
          const a = document.createElement("a");
          a.href = j.url;
          a.target = "_blank";
          a.rel = "noopener";
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      } catch {
      }
      await fetchOutputs();
    } catch (e) {
      alert("生成失败: " + (e as any)?.message);
    } finally {
      setActionLoading(null);
    }
  };

  const onUploadNewTemplate = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/report/template-upload", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "上传失败");
      setTemplatePath(j.path);
      const name = file.name.replace(/\.docx$/i, "");
      const create = await fetch("/api/report/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, template: j.path, data: {} }),
      });
      const cj = await create.json();
      if (cj.ok && cj.item) {
        await fetchList();
        selectItem(cj.item);
      }
      setNewDialog(false);
    } catch (e) {
      alert("上传失败: " + (e as any)?.message);
    } finally {
      setUploading(false);
    }
  };

  const handleParsePlaceholderUpload = async (file: File, name: string) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("name", name || file.name.replace(/\.docx$/i, ""));
      fd.append("file", file);
      const res = await fetch("/api/report/template-parse", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "解析失败");
      await fetchList();
      if (j.item) selectItem(j.item);
      setUploadDialog(false);
      setUploadName("");
    } catch (e) {
      alert("解析失败: " + (e as any)?.message);
    } finally {
      setUploading(false);
    }
  };

  const handleImportTemplatePackage = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/report/templates/import", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "导入失败");
      await fetchList();
      if (j.item) selectItem(j.item);
      setUploadDialog(false);
      setUploadName("");
    } catch (e) {
      alert("导入失败: " + (e as any)?.message);
    } finally {
      setUploading(false);
    }
  };

  const handleImportTemplate = async (file: File, name: string) => {
    const lower = (file.name || "").toLowerCase();
    if (lower.endsWith(".zip")) return handleImportTemplatePackage(file);
    return handleParsePlaceholderUpload(file, name);
  };

  const handleFormChange = (next: any) => {
    // Important: when onlyUnfilled/onlyMarked is enabled, the form receives a filtered subset
    // of the full data. We must merge changes back into the full object to avoid losing data.
    const isFilteredMode = !!onlyUnfilled || !!onlyMarked;
    if (!isFilteredMode) {
      setJsonStr(JSON.stringify(next || {}, null, 2));
      return;
    }

    const isPlainObject = (v: any) => {
      return !!v && typeof v === "object" && !Array.isArray(v);
    };

    const deepMerge = (target: any, source: any): any => {
      if (!isPlainObject(target) || !isPlainObject(source)) return source;
      const out: any = { ...target };
      for (const k of Object.keys(source)) {
        const sv = source[k];
        const tv = target[k];
        if (isPlainObject(tv) && isPlainObject(sv)) out[k] = deepMerge(tv, sv);
        else out[k] = sv;
      }
      return out;
    };

    try {
      const full = JSON.parse(jsonStr || "{}");
      const merged = deepMerge(full, next || {});
      setJsonStr(JSON.stringify(merged, null, 2));
    } catch {
      // Fallback: keep behavior but at least don't crash
      setJsonStr(JSON.stringify(next || {}, null, 2));
    }
  };

  const missingBySection = useMemo(() => {
    try {
      const obj = JSON.parse(jsonStr || "{}");
      const out: Record<string, number> = {};
      Object.keys(obj || {}).forEach((secKey) => {
        if (secKey.startsWith("__")) return;
        const sec = obj[secKey];
        if (!sec || typeof sec !== "object") return;
        let cnt = 0;
        const scanObj = (o: any) => {
          Object.values(o || {}).forEach((v) => {
            if (typeof v === "string") cnt += v.trim() === "" ? 1 : 0;
            else if (v && typeof v === "object") scanObj(v);
          });
        };
        if (sec.text) scanObj(sec.text);
        if (sec.date) scanObj(sec.date);
        Object.keys(sec.image || {}).forEach((label) => {
          const arr = sec.image[label] || [];
          if (!arr.length) {
            cnt++;
            return;
          }
          const allEmpty = arr.every((it: any) => (it?.path ?? "").toString().trim() === "");
          if (allEmpty) cnt++;
        });
        (sec.tables || []).forEach((tb: any) => {
          const rows = tb?.rows || [];
          if (rows.length === 0) {
            cnt++;
          } else {
            rows.forEach((row: any) => {
              (tb.columns || []).forEach((c: string) => {
                if ((row?.[c] ?? "").toString().trim() === "") cnt++;
              });
            });
          }
        });
        if (Object.prototype.hasOwnProperty.call(sec, "reports")) {
          const r = sec.reports;
          if (!Array.isArray(r) || r.length === 0) {
            cnt++;
          } else {
            r.forEach((item: any) => {
              const allTextEmpty = (() => {
                const t = item?.text || {};
                const walk = (o: any): boolean => {
                  return Object.values(o || {}).every((v: any) => {
                    if (typeof v === "string") return v.trim() === "";
                    if (v && typeof v === "object") return walk(v);
                    return true;
                  });
                };
                return walk(t);
              })();
              const allImageEmpty = (() => {
                const im = item?.image || {};
                const labels = Object.keys(im);
                if (labels.length === 0) return true;
                return labels.every((lbl) => {
                  const arr = im[lbl] || [];
                  if (!arr.length) return true;
                  return arr.every((it: any) => (it?.path ?? "").toString().trim() === "");
                });
              })();
              if (allTextEmpty && allImageEmpty) cnt++;
            });
          }
        }
        out[secKey] = cnt;
      });
      return out;
    } catch {
      return {} as Record<string, number>;
    }
  }, [jsonStr]);

  const totalMissing = useMemo(() => Object.values(missingBySection).reduce((a, b) => a + b, 0), [missingBySection]);

  const hasMarkedInSection = useMemo(() => {
    return (secKey: string): boolean => {
      if (!onlyMarked) return true;
      try {
        const obj = JSON.parse(jsonStr || "{}");
        const sec = obj?.[secKey];
        if (!sec || typeof sec !== "object") return false;
        if (sec.text && Object.keys(sec.text).some((k) => !!markedFields?.[`${secKey}.text.${k}`])) return true;
        if (sec.date && Object.keys(sec.date).some((k) => !!markedFields?.[`${secKey}.date.${k}`])) return true;
        if (sec.image && Object.keys(sec.image).some((label) => !!markedFields?.[`${secKey}.image.${label}`])) return true;
        if (Array.isArray(sec.tables) && sec.tables.some((_: any, ti: number) => !!markedFields?.[`${secKey}.tables.${ti}`])) return true;
        if (markedFields?.[`${secKey}.reports`]) return true;
        if (Array.isArray(sec.reports)) {
          const anyText = sec.reports.some((r: any) => r?.text && Object.keys(r.text).some((k: string) => !!markedFields?.[`${secKey}.reports.text.${k}`]));
          const anyImg = sec.reports.some(
            (r: any) => r?.image && Object.keys(r.image).some((label: string) => !!markedFields?.[`${secKey}.reports.image.${label}`])
          );
          if (anyText || anyImg) return true;
        }
      } catch {
      }
      return false;
    };
  }, [onlyMarked, jsonStr, markedFields]);

  const handleToggleMark = (key: string) => {
    const prev = markedFields || {};
    const next = { ...prev };
    next[key] = !prev[key];
    setMarkedFields(next);
  };

  const applyRenameField = () => {
    if (!oldPath || !newPath) {
      setRenameDialog(false);
      return;
    }
    try {
      const obj = JSON.parse(jsonStr || "{}");
      const get = (o: any, parts: string[]) => parts.reduce((acc, k) => (acc && typeof acc === "object" ? acc[k] : undefined), o);
      const set = (o: any, parts: string[], value: any) => {
        let cur = o;
        for (let i = 0; i < parts.length - 1; i++) {
          const k = parts[i];
          if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
          cur = cur[k];
        }
        cur[parts[parts.length - 1]] = value;
      };
      const del = (o: any, parts: string[]) => {
        let cur = o;
        for (let i = 0; i < parts.length - 1; i++) {
          const k = parts[i];
          if (!cur[k] || typeof cur[k] !== "object") return;
          cur = cur[k];
        }
        delete cur[parts[parts.length - 1]];
      };

      const op = oldPath.split(".").filter(Boolean);
      const np = newPath.split(".").filter(Boolean);
      const val = get(obj, op);
      if (typeof val === "undefined") throw new Error("旧路径不存在");
      del(obj, op);
      set(obj, np, val);
      setJsonStr(JSON.stringify(obj, null, 2));
      setRenameDialog(false);
      setOldPath("");
      setNewPath("");
    } catch (e) {
      alert("重命名失败: " + (e as any)?.message);
    }
  };

  const filteredFormValue = useMemo(() => {
    try {
      const obj = JSON.parse(jsonStr || "{}");
      if (!onlyUnfilled) return obj;
      const filtered: any = {};
      Object.entries(missingBySection).forEach(([k, c]) => {
        if (c > 0 && obj[k]) filtered[k] = obj[k];
      });
      return filtered;
    } catch {
      return {};
    }
  }, [jsonStr, onlyUnfilled, missingBySection]);

  const handleDualGenerate = async () => {
    if (!dtEmptyFile || !dtFilledFile) return;
    setDtLoading(true);
    try {
      const fd = new FormData();
      fd.append("empty", dtEmptyFile);
      fd.append("filled", dtFilledFile);
      const res = await fetch("/api/report/template-diff", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error || "diff failed");
      setDtDraftBase64(j.draftDocxBase64 || "");
      setDtPlaceholders(j.placeholders || []);
      if (!dtName) setDtName((dtEmptyFile?.name || "新模板").replace(/\.docx$/i, ""));
    } catch (e: any) {
      alert("生成失败: " + (e?.message || e));
    } finally {
      setDtLoading(false);
    }
  };

  const handleDualSave = async () => {
    try {
      if (!dtDraftBase64) {
        alert("请先生成占位符模板");
        return;
      }
      const blob = b64toBlob(dtDraftBase64, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      const fd = new FormData();
      fd.append("file", new File([blob], `${dtName || "template"}.docx`, { type: blob.type }));
      const up = await fetch("/api/report/template-upload", { method: "POST", body: fd });
      const uj = await up.json();
      if (!up.ok || !uj.ok) throw new Error(uj?.error || "upload failed");
      const uploadedTemplatePath = uj.path as string;
      const dataSkeleton = buildDataSkeleton(dtPlaceholders || []);
      const body = { name: dtName, description: dtDesc, template: uploadedTemplatePath, data: dataSkeleton };
      const sv = await fetch("/api/report/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const sj = await sv.json();
      if (!sv.ok || !sj.ok) throw new Error(sj?.error || "save failed");
      await fetchList();
      if (sj.item) selectItem(sj.item);
      setNewDialog(false);
      setDtEmptyFile(null);
      setDtFilledFile(null);
      setDtDraftBase64("");
      setDtPlaceholders([]);
      setDtDesc("");
    } catch (e: any) {
      alert("保存失败: " + (e?.message || e));
    }
  };

  const deleteOutput = async (id: string) => {
    try {
      await fetch(`/api/report/outputs/${id}`, { method: "DELETE" });
    } catch {
    }
    await fetchOutputs();
  };

  return {
    loading,
    setLoading,
    items,
    setItems,
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    closeTab,
    confirmCloseTab,
    alignAllTabs,
    setAlignAllTabs,
    applyAlignDateAcrossTabs,
    applyAlignTextAcrossTabs,
    applyAlignImageAcrossTabs,
    applyQuickFillAcrossTabs,
    active,
    jsonStr,
    setJsonStr,
    templatePath,
    setTemplatePath,
    downloadUrl,
    setDownloadUrl,

    newDialog,
    setNewDialog,
    uploadDialog,
    setUploadDialog,
    uploadName,
    setUploadName,
    uploading,
    setUploading,

    editDialog,
    setEditDialog,
    editName,
    setEditName,
    editPath,
    setEditPath,

    renameDialog,
    setRenameDialog,
    oldPath,
    setOldPath,
    newPath,
    setNewPath,

    schemaOpen,
    setSchemaOpen,
    rawJsonOpen,
    setRawJsonOpen,
    fieldEditorOpen,
    setFieldEditorOpen,
    fieldEditorDraft,
    setFieldEditorDraft,

    actionLoading,
    setActionLoading,
    saveAsOpen,
    setSaveAsOpen,
    saveAsName,
    setSaveAsName,

    expandOneSection,
    setExpandOneSection,

    expandOneTick,
    setExpandOneTick,

    dtEmptyFile,
    setDtEmptyFile,
    dtFilledFile,
    setDtFilledFile,
    dtLoading,
    setDtLoading,
    dtDraftBase64,
    setDtDraftBase64,
    dtPlaceholders,
    setDtPlaceholders,
    dtName,
    setDtName,
    dtDesc,
    setDtDesc,

    outputs,
    setOutputs,
    outputsOpen,
    setOutputsOpen,

    expandAllTick,
    setExpandAllTick,
    collapseAllTick,
    setCollapseAllTick,
    onlyUnfilled,
    setOnlyUnfilled,
    onlyMarked,
    setOnlyMarked,
    markedFields,
    setMarkedFields,

    fetchList,
    fetchOutputs,
    selectItem,
    openEditTemplate,
    handleDeleteTemplate,
    handleEditTemplateSave,
    handleSave,
    handleSaveAs,
    handleGenerate,
    onUploadNewTemplate,
    handleParsePlaceholderUpload,
    handleImportTemplate,
    handleFormChange,
    missingBySection,
    totalMissing,
    hasMarkedInSection,
    handleToggleMark,
    applyRenameField,
    filteredFormValue,
    handleDualGenerate,
    handleDualSave,
    keyToSection,
    deleteOutput,
  };
}
