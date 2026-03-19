"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, Plus, RefreshCcw, Save, Trash2, Upload } from "lucide-react";
import ReportImagesManagerPanel from "./ReportImagesManagerPanel";

type ParamType = "text" | "table" | "image" | "mixed";

type ParamItem = {
  _id: string;
  type: ParamType;
  name: string;
  description?: string;
  value?: any;
  createdAt?: string;
  updatedAt?: string;
};

type KVTextItem = { key: string; value: string };
type ImageItem = { path: string };
type KVImageItem = { key: string; value: ImageItem[] };
type TableValue = { name?: string; columns: string[]; rows: Array<Record<string, string>> };

type MixedBlock = { text?: KVTextItem[]; tables?: TableValue[]; image?: KVImageItem[] };
type MixedDraftItem = MixedBlock & { _k: string };

const TYPE_LABEL: Record<ParamType, string> = {
  text: "文字",
  table: "表格",
  image: "图片",
  mixed: "混合",
};

export default function KnowledgeBaseDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [type, setType] = useState<ParamType>("text");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<ParamItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedItems, setSelectedItems] = useState<Record<string, ParamItem>>({});
  const [importing, setImporting] = useState(false);

  const active = useMemo(() => items.find((x) => x._id === activeId) || null, [items, activeId]);

  const [draftName, setDraftName] = useState("");
  const [draftDesc, setDraftDesc] = useState("");

  const [draftTextItems, setDraftTextItems] = useState<KVTextItem[]>([]);
  const [draftTables, setDraftTables] = useState<TableValue[]>([]);
  const [draftImageItems, setDraftImageItems] = useState<KVImageItem[]>([]);
  const [draftMixed, setDraftMixed] = useState<MixedDraftItem[]>([]);

  const newMixedDraftItem = (): MixedDraftItem => ({ _k: `${Date.now()}_${Math.random().toString(16).slice(2)}` });

  const normalizeText = (v: any): KVTextItem[] => {
    if (Array.isArray(v)) {
      return v
        .map((it: any) => ({ key: String(it?.key || ""), value: String(it?.value ?? "") }))
        .filter((x: KVTextItem) => x.key || x.value);
    }
    if (v && typeof v === "object") {
      return Object.keys(v).map((k: string) => ({ key: k, value: String((v as any)[k] ?? "") }));
    }
    return [];
  };

  const selectedList = useMemo(() => {
    const m = selectedItems || {};
    return Object.keys(m)
      .map((k) => m[k])
      .filter(Boolean);
  }, [selectedItems]);

  const onExportSelected = () => {
    const picked = selectedList;
    if (!picked || picked.length === 0) {
      alert("请先勾选要导出的条目");
      return;
    }

    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      items: picked.map((it) => ({
        type: it.type,
        name: it.name,
        description: it.description || "",
        value: it.value,
      })),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `report-parameters_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const clearSelected = () => {
    setSelectedItems({});
  };

  const selectAllCurrentList = () => {
    setSelectedItems((s) => {
      const next: Record<string, ParamItem> = { ...(s || {}) };
      (items || []).forEach((it) => {
        next[it._id] = it;
      });
      return next;
    });
  };

  const onBulkDelete = async () => {
    const picked = (selectedList || []).filter((x) => x && x._id !== "__new__");
    if (!picked || picked.length === 0) {
      alert("请先勾选要删除的条目");
      return;
    }
    if (!confirm(`确定批量删除所选 ${picked.length} 条吗？`)) return;

    setSaving(true);
    try {
      for (const it of picked) {
        const r = await fetch(`/api/report/parameters/${it._id}`, { method: "DELETE" });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j?.error || "delete failed");
      }

      setSelectedItems((s) => {
        const next: Record<string, ParamItem> = { ...(s || {}) };
        picked.forEach((it) => {
          delete next[it._id];
        });
        return next;
      });

      if (activeId && picked.some((x) => x._id === activeId)) {
        setActiveId(null);
        setDraftName("");
        setDraftDesc("");
        setDraftTextItems([]);
        setDraftTables([]);
        setDraftImageItems([]);
        setDraftMixed([]);
      }

      await fetchList();
    } catch (e: any) {
      alert("批量删除失败: " + (e?.message || ""));
    } finally {
      setSaving(false);
    }
  };

  const onImportJsonFile = async (file: File) => {
    try {
      setImporting(true);
      const text = await file.text();
      const j = JSON.parse(text);
      const arr = Array.isArray(j?.items) ? j.items : Array.isArray(j) ? j : [];
      if (!Array.isArray(arr) || arr.length === 0) {
        alert("导入失败：JSON 中没有 items");
        return;
      }

      const preview = arr
        .slice(0, 30)
        .map((x: any) => `${String(x?.type || "").trim()}:${String(x?.name || "").trim()}`)
        .filter(Boolean)
        .join("\n");

      if (!confirm(`将导入 ${arr.length} 条参数预设（存在则更新，不存在则新建）。\n\n前 30 条预览：\n${preview}`)) {
        return;
      }

      const r = await fetch(`/api/report/parameters/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: arr }),
      });
      const jr = await r.json();
      if (!r.ok || !jr?.ok) throw new Error(jr?.error || "import failed");

      alert(`导入完成：共 ${jr.total} 条，新增 ${jr.inserted}，更新 ${jr.updated}`);
      clearSelected();
      await fetchList();
    } catch (e: any) {
      alert("导入失败: " + (e?.message || ""));
    } finally {
      setImporting(false);
    }
  };

  const normalizeTables = (v: any): TableValue[] => {
    if (!Array.isArray(v)) return [];
    return v
      .map((tb: any) => {
        const columns = Array.isArray(tb?.columns) ? tb.columns.map((c: any) => String(c)) : [];
        const rows = Array.isArray(tb?.rows)
          ? tb.rows.map((r: any) => {
              const out: Record<string, string> = {};
              columns.forEach((c: string) => (out[c] = String(r?.[c] ?? "")));
              return out;
            })
          : [];
        return { name: tb?.name ? String(tb.name) : "", columns, rows } as TableValue;
      })
      .filter((tb: TableValue) => tb.columns.length > 0 || tb.rows.length > 0 || (tb.name || "").trim());
  };

  const normalizeImages = (v: any): KVImageItem[] => {
    if (Array.isArray(v)) {
      return v
        .map((it: any) => ({
          key: String(it?.key || ""),
          value: Array.isArray(it?.value) ? it.value.map((x: any) => ({ path: String(x?.path || "") })).filter((x: any) => x.path) : [],
        }))
        .filter((x: KVImageItem) => x.key || (x.value && x.value.length));
    }
    if (v && typeof v === "object") {
      return Object.keys(v).map((k: string) => ({
        key: k,
        value: Array.isArray((v as any)[k]) ? (v as any)[k].map((x: any) => ({ path: String(x?.path || "") })).filter((x: any) => x.path) : [],
      }));
    }
    return [];
  };

  const normalizeMixed = (v: any): MixedDraftItem[] => {
    if (!Array.isArray(v)) return [];
    return v
      .map((b) => {
        if (!b || typeof b !== "object") return null;
        const out: MixedDraftItem = { _k: `${Date.now()}_${Math.random().toString(16).slice(2)}` };
        if (Object.prototype.hasOwnProperty.call(b, "text")) out.text = normalizeText((b as any).text);
        if (Object.prototype.hasOwnProperty.call(b, "tables")) out.tables = normalizeTables((b as any).tables);
        if (Object.prototype.hasOwnProperty.call(b, "image")) out.image = normalizeImages((b as any).image);
        if (!out.text && !out.tables && !out.image) return null;
        return out;
      })
      .filter(Boolean) as MixedDraftItem[];
  };

  const fetchList = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set("type", type);
      const r = await fetch(`/api/report/parameters?${qs.toString()}`);
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j?.error || "load failed");
      setItems(Array.isArray(j.items) ? j.items : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setType("text");
    setItems([]);
    setActiveId(null);
    setDraftName("");
    setDraftDesc("");
    setDraftTextItems([]);
    setDraftTables([]);
    setDraftImageItems([]);
    setDraftMixed([]);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (type === "image") return;
    fetchList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, type]);

  useEffect(() => {
    if (!open) return;
    if (type === "image") return;
    if (activeId === "__new__") return;
    const list = (items || []).filter((x) => x && x._id && x._id !== "__new__");
    if (list.length === 0) {
      if (activeId) setActiveId(null);
      return;
    }
    const stillExists = !!activeId && list.some((x) => x._id === activeId);
    if (!stillExists) {
      setActiveId(list[0]._id);
    }
  }, [open, type, items, activeId]);

  useEffect(() => {
    if (!open) return;
    if (type === "image") return;
    if (!active) return;
    setDraftName(active.name || "");
    setDraftDesc(active.description || "");
    if (type === "text") {
      setDraftTextItems(normalizeText(active.value));
      setDraftTables([]);
      setDraftImageItems([]);
      setDraftMixed([]);
    } else if (type === "table") {
      setDraftTables(normalizeTables(active.value));
      setDraftTextItems([]);
      setDraftImageItems([]);
      setDraftMixed([]);
    } else {
      setDraftMixed(normalizeMixed(active.value));
      setDraftTextItems([]);
      setDraftTables([]);
      setDraftImageItems([]);
    }
  }, [open, activeId, type]);

  const onCreate = () => {
    setActiveId("__new__");
    const now = new Date();
    const y = String(now.getFullYear());
    const mo = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const base = `${TYPE_LABEL[type]}_${y}${mo}${d}_${hh}${mm}`;
    const defaultName = makeUniqueName(base);
    setItems((s) => {
      const rest = (s || []).filter((it) => it._id !== "__new__");
      const draft: ParamItem = {
        _id: "__new__",
        type,
        name: defaultName,
        description: "",
        value: null,
      };
      return [draft, ...rest];
    });
    setDraftName(defaultName);
    setDraftDesc("");
    if (type === "text") {
      setDraftTextItems([{ key: "", value: "" }]);
    } else if (type === "table") {
      setDraftTables([{ name: "", columns: ["列1"], rows: [{ "列1": "" }] }]);
    } else if (type === "image") {
      setDraftImageItems([{ key: "", value: [] }]);
    } else {
      setDraftMixed([newMixedDraftItem()]);
    }
  };

  const onSave = async (): Promise<boolean> => {
    const name = draftName.trim();
    if (!name) {
      alert("请输入名称");
      return false;
    }

    const dup = (items || []).some((it) => it._id !== "__new__" && it._id !== activeId && it.type === type && String(it.name || "") === name);
    if (dup) {
      alert("名称重复：当前分类下已存在同名条目，请换一个名称");
      return false;
    }

    let value: any;
    if (type === "text") {
      value = (draftTextItems || [])
        .map((x: KVTextItem) => ({ key: String(x.key || "").trim(), value: String(x.value ?? "") }))
        .filter((x: KVTextItem) => x.key);
    } else if (type === "table") {
      value = (draftTables || [])
        .map((tb: TableValue) => {
      
          const columns = (tb.columns || []).map((c: string) => String(c || "").trim()).filter(Boolean);
          const rows = Array.isArray(tb.rows)
            ? tb.rows.map((r: Record<string, string>) => {
                const out: Record<string, string> = {};
                columns.forEach((c) => (out[c] = String(r?.[c] ?? "")));
                return out;
              })
            : [];
          return { name: tb.name ? String(tb.name) : "", columns, rows };
        })
        .filter((tb: TableValue) => tb.columns.length > 0);
    } else if (type === "image") {
      value = (draftImageItems || [])
        .map((x: KVImageItem) => ({
          key: String(x.key || "").trim(),
          value: Array.isArray(x.value) ? x.value.map((it: ImageItem) => ({ path: String(it?.path || "") })).filter((it: ImageItem) => it.path) : [],
        }))
        .filter((x: KVImageItem) => x.key);
    } else {
      value = (draftMixed || [])
        .map((b: MixedDraftItem) => {
          const out: any = {};
          if (b?.text) out.text = normalizeText(b.text);
          if (b?.tables) out.tables = normalizeTables(b.tables);
          if (b?.image) out.image = normalizeImages(b.image);
          return out;
        })
        .filter((x: any) => x && (Object.prototype.hasOwnProperty.call(x, "text") || Object.prototype.hasOwnProperty.call(x, "tables") || Object.prototype.hasOwnProperty.call(x, "image")));
    }

    setSaving(true);
    try {
      const payload = { type, name, description: draftDesc, value };

      if (activeId === "__new__" || !activeId) {
        const r = await fetch("/api/report/parameters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j?.error || "create failed");
        const newId = String(j?.id || j?.item?._id || "");
        setItems((s) => (s || []).filter((it: ParamItem) => it._id !== "__new__"));
        setSelectedItems((s) => {
          const next: Record<string, ParamItem> = { ...(s || {}) };
          delete next["__new__"];
          return next;
        });
        if (newId) setActiveId(newId);
        await fetchList();
      } else {
        const r = await fetch(`/api/report/parameters/${activeId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j?.error || "update failed");
        await fetchList();
      }
      return true;
    } catch (e: any) {
      alert("保存失败: " + (e?.message || ""));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const onNewClick = async () => {
    if (saving || importing || loading) return;

    // 先保存当前正在编辑的条目（无论是新草稿还是已有条目）
    if (activeId) {
      const saved = await onSave();
      if (!saved) return;
    }

    // 再创建一条新条目（直接入库），名称拼随机后缀，避免每次都一样
    const now = new Date();
    const y = String(now.getFullYear());
    const mo = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const rand = Math.random().toString(16).slice(2, 6);
    const base = `${TYPE_LABEL[type]}_${y}${mo}${d}_${hh}${mm}_${rand}`;
    const name = makeUniqueName(base);

    const emptyValue =
      type === "text"
        ? [{ key: "", value: "" }]
        : type === "table"
          ? [{ name: "", columns: ["列1"], rows: [{ "列1": "" }] }]
          : type === "image"
            ? [{ key: "", value: [] }]
            : [newMixedDraftItem()].map((b) => {
                const out: any = {};
                // mixed 初始为空结构，用户可按数组项1定义结构
                return out;
              });

    setSaving(true);
    try {
      const r = await fetch("/api/report/parameters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, name, description: "", value: emptyValue }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j?.error || "create failed");
      const newId = String(j?.id || j?.item?._id || "");
      await fetchList();
      if (newId) setActiveId(newId);
    } catch (e: any) {
      alert("新建失败: " + (e?.message || ""));
    } finally {
      setSaving(false);
    }
  };

  function makeUniqueName(base: string) {
    const exists = (nm: string) => (items || []).some((it) => it._id !== "__new__" && it.type === type && String(it.name || "") === nm);
    if (!exists(base)) return base;
    for (let i = 2; i < 2000; i += 1) {
      const nm = `${base}(${i})`;
      if (!exists(nm)) return nm;
    }
    return `${base}_${Date.now()}`;
  }

  const onDelete = async () => {
    if (!activeId || activeId === "__new__") return;
    if (!confirm("确定删除该条目吗？")) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/report/parameters/${activeId}`, { method: "DELETE" });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j?.error || "delete failed");
      setActiveId(null);
      setDraftName("");
      setDraftDesc("");
      setDraftTextItems([]);
      setDraftTables([]);
      setDraftImageItems([]);
      setDraftMixed([]);
      setSelectedItems((s) => {
        const next: Record<string, ParamItem> = { ...(s || {}) };
        delete next[activeId];
        return next;
      });
      await fetchList();
    } catch (e: any) {
      alert("删除失败: " + (e?.message || ""));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[1200px] w-[92vw] h-[82vh] overflow-hidden flex flex-col gap-2 p-5">
        <DialogHeader className="gap-1">
          <DialogTitle>参数预设</DialogTitle>
        </DialogHeader>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {(Object.keys(TYPE_LABEL) as ParamType[]).map((t) => (
              <Button
                key={t}
                size="sm"
                variant={t === type ? "default" : "outline"}
                className={t === type ? "bg-blue-600 hover:bg-blue-700 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"}
                onClick={() => {
                  setType(t);
                  setActiveId(null);
                  setDraftName("");
                  setDraftDesc("");
                  setDraftTextItems([]);
                  setDraftTables([]);
                  setDraftImageItems([]);
                  setDraftMixed([]);
                }}
              >
                {TYPE_LABEL[t]}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2">
              <Button variant="outline" className="border-slate-200 text-slate-700 hover:bg-slate-50" onClick={fetchList} disabled={loading}>
                <RefreshCcw className="size-4 mr-2" />
                刷新
              </Button>
              <Button
                variant="outline"
                className="border-slate-200 text-slate-700 hover:bg-slate-50"
                onClick={() => document.getElementById("kb_param_import")?.click()}
                disabled={type === "image" || loading || saving || importing}
                title="导入 JSON 合集（存在则更新，不存在则新建）"
              >
                <Upload className="size-4 mr-2" />
                导入
              </Button>
              <input
                id="kb_param_import"
                type="file"
                accept="application/json"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  (e.target as any).value = "";
                  if (f) onImportJsonFile(f);
                }}
              />
            </div>

            <div className="h-7 w-px bg-slate-200" />

            <div className="flex items-center gap-2">
              <div className="text-xs text-slate-500 px-1">已选 {selectedList.length}</div>
              <Button
                size="sm"
                variant="outline"
                className="border-slate-200 text-slate-700 hover:bg-slate-50"
                onClick={selectAllCurrentList}
                disabled={loading || saving || importing || (items || []).length === 0}
                title="全选当前列表"
              >
                全选
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-slate-200 text-slate-700 hover:bg-slate-50"
                onClick={clearSelected}
                disabled={loading || saving || importing || selectedList.length === 0}
                title="清空已选"
              >
                清空
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-slate-200 text-slate-700 hover:bg-slate-50"
                onClick={onExportSelected}
                disabled={type === "image" || loading || saving || importing || selectedList.length === 0}
                title={selectedList.length === 0 ? "请先在左侧勾选条目" : "导出所选条目为 JSON"}
              >
                <Download className="size-4 mr-2" />
                导出
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-red-200 text-red-700 hover:bg-red-50"
                onClick={onBulkDelete}
                disabled={type === "image" || loading || saving || importing || selectedList.length === 0}
                title={selectedList.length === 0 ? "请先勾选条目" : "批量删除所选条目"}
              >
                <Trash2 className="size-4 mr-2" />
                删除
              </Button>
            </div>

            <div className="h-7 w-px bg-slate-200" />

            <Button className="bg-blue-600 hover:bg-blue-700 text-white" onClick={onNewClick} disabled={type === "image"}>
              <Plus className="size-4 mr-2" />
              新建
            </Button>
          </div>
        </div>

        {type === "image" ? (
          <div className="flex-1 min-h-0 bg-white border rounded-xl p-3 overflow-auto">
            <ReportImagesManagerPanel />
          </div>
        ) : (
          <div className="grid grid-cols-[360px_1fr] gap-3 flex-1 min-h-0">
            <div className="bg-white border rounded-xl p-3 min-h-0 flex flex-col">
              <div className="text-sm font-medium text-slate-900 mb-2">条目列表</div>
              <div className="flex-1 min-h-0 overflow-auto">
                {items.length === 0 && <div className="text-sm text-slate-500">暂无数据</div>}
                {items.length > 0 && (
                  <div className="space-y-2">
                    {items.map((it) => (
                      <div
                        key={it._id}
                        className={
                          "w-full border rounded-lg p-2 transition " + (it._id === activeId ? "border-blue-300 bg-blue-50/60" : "border-slate-200")
                        }
                      >
                        <div className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={!!selectedItems[it._id]}
                            disabled={it._id === "__new__"}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSelectedItems((s) => {
                                const next: Record<string, ParamItem> = { ...(s || {}) };
                                if (checked) next[it._id] = it;
                                else delete next[it._id];
                                return next;
                              });
                            }}
                            style={{ marginTop: 4 }}
                          />
                          <button className="flex-1 text-left" onClick={() => setActiveId(it._id)}>
                            <div className="font-medium text-slate-900 truncate" title={it.name}>
                              {it._id === "__new__" ? (draftName || it.name) : it.name}
                            </div>
                            <div className="text-xs text-slate-500 truncate" title={it.description || ""}>
                              {it.description || ""}
                            </div>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white border rounded-xl p-3 min-h-0 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="text-sm font-medium text-slate-900">编辑</div>
                <div className="text-xs text-slate-500">与主 JSON 一致的参照物数据结构</div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">名称</div>
                  <Input
                    value={draftName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setDraftName(v);
                      if (activeId === "__new__") {
                        setItems((s) => (s || []).map((it) => (it._id === "__new__" ? { ...it, name: v || it.name } : it)));
                      }
                    }}
                    placeholder="例如：项目名称/营业执照/投标清单"
                  />
                </div>
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">描述</div>
                  <Input value={draftDesc} onChange={(e) => setDraftDesc(e.target.value)} placeholder="用于 AI 填写时的提示" />
                </div>
              </div>

              <div className="space-y-1 mt-2 flex-1 min-h-0 overflow-auto">
                <div className="text-xs text-slate-500">值</div>

              {type === "text" && (
                <div className="flex-1 min-h-0 overflow-auto border rounded-lg p-2 space-y-2">
                  {(draftTextItems || []).map((it, idx) => (
                    <div key={idx} className="grid grid-cols-[180px_1fr_auto] gap-2 items-center">
                      <Input
                        value={it.key}
                        onChange={(e) => setDraftTextItems((s) => (s || []).map((x, i) => (i === idx ? { ...x, key: e.target.value } : x)))}
                        placeholder="key"
                      />
                      <Input
                        value={it.value}
                        onChange={(e) => setDraftTextItems((s) => (s || []).map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))}
                        placeholder="value"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-red-200 text-red-700 hover:bg-red-50"
                        onClick={() => setDraftTextItems((s) => (s || []).filter((_, i) => i !== idx))}
                      >
                        删除
                      </Button>
                    </div>
                  ))}
                  <Button
                    size="sm"
                    className="bg-blue-600 hover:bg-blue-700"
                    onClick={() => setDraftTextItems((s) => [...(s || []), { key: "", value: "" }])}
                  >
                    <Plus className="size-4 mr-2" />
                    添加一行
                  </Button>
                </div>
              )}

              {type === "table" && (
                <div className="flex-1 min-h-0 overflow-auto border rounded-lg p-2 space-y-2">
                  {(draftTables || []).map((tb: TableValue, ti: number) => (
                    <div key={ti} className="border rounded-lg p-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Input
                          value={tb.name || ""}
                          onChange={(e) => setDraftTables((s) => (s || []).map((x, i) => (i === ti ? { ...x, name: e.target.value } : x)))}
                          placeholder={`表${ti + 1} 名称（可选）`}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-red-200 text-red-700 hover:bg-red-50"
                          onClick={() => setDraftTables((s) => (s || []).filter((_, i) => i !== ti))}
                        >
                          删除表
                        </Button>
                      </div>

                      <div className="space-y-2">
                        <div className="text-xs text-slate-500">列</div>
                        {(tb.columns || []).map((c: string, ci: number) => (
                          <div key={ci} className="grid grid-cols-[1fr_auto] gap-2 items-center">
                            <Input
                              value={c}
                              onChange={(e) => {
                                const nv = e.target.value;
                                setDraftTables((s) =>
                                  (s || []).map((x, i) => {
                                    if (i !== ti) return x;
                                    const old = String(x.columns?.[ci] ?? "");
                                    const cols = [...(x.columns || [])];
                                    cols[ci] = nv;
                                    const rows = (x.rows || []).map((r: Record<string, string>) => {
                                      const out: Record<string, string> = { ...r };
                                      if (old && old !== nv) {
                                        out[nv] = String(out[old] ?? "");
                                        delete out[old];
                                      }
                                      return out;
                                    });
                                    return { ...x, columns: cols, rows };
                                  })
                                );
                              }}
                              placeholder={`列${ci + 1}`}
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-slate-200 text-slate-700 hover:bg-slate-50"
                              onClick={() => {
                                setDraftTables((s) =>
                                  (s || []).map((x, i) => {
                                    if (i !== ti) return x;
                                    const col = String(x.columns?.[ci] ?? "");
                                    const cols = (x.columns || []).filter((_: any, k: number) => k !== ci);
                                    const rows = (x.rows || []).map((r: Record<string, string>) => {
                                      const out: Record<string, string> = { ...r };
                                      if (col) delete out[col];
                                      return out;
                                    });
                                    return { ...x, columns: cols, rows };
                                  })
                                );
                              }}
                            >
                              删除列
                            </Button>
                          </div>
                        ))}
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-slate-200 text-slate-700 hover:bg-slate-50"
                          onClick={() => {
                            setDraftTables((s) =>
                              (s || []).map((x, i) => {
                                if (i !== ti) return x;
                                const cols = [...(x.columns || []), `列${(x.columns || []).length + 1}`];
                                const rows = (x.rows || []).map((r: Record<string, string>) => ({ ...r, [cols[cols.length - 1]]: "" }));
                                return { ...x, columns: cols, rows };
                              })
                            );
                          }}
                        >
                          <Plus className="size-4 mr-2" />
                          添加列
                        </Button>
                      </div>

                      <div className="space-y-2">
                        <div className="text-xs text-slate-500">行</div>
                        {(tb.rows || []).map((row: Record<string, string>, ri: number) => (
                          <div
                            key={ri}
                            className="grid"
                            style={{ gridTemplateColumns: `repeat(${(tb.columns || []).length}, minmax(0,1fr))`, gap: "6px" }}
                          >
                            {(tb.columns || []).map((col: string) => (
                              <Input
                                key={col}
                                value={row?.[col] ?? ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDraftTables((s) =>
                                    (s || []).map((x, i) => {
                                      if (i !== ti) return x;
                                      const rows = [...(x.rows || [])];
                                      rows[ri] = { ...(rows[ri] || {}) };
                                      rows[ri][col] = val;
                                      return { ...x, rows };
                                    })
                                  );
                                }}
                                placeholder={col}
                              />
                            ))}
                          </div>
                        ))}
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            className="bg-blue-600 hover:bg-blue-700"
                            onClick={() => {
                              setDraftTables((s) =>
                                (s || []).map((x, i) => {
                                  if (i !== ti) return x;
                                  const row: Record<string, string> = {};
                                  (x.columns || []).forEach((c) => (row[c] = ""));
                                  return { ...x, rows: [...(x.rows || []), row] };
                                })
                              );
                            }}
                          >
                            新增一行
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-slate-200 text-slate-700 hover:bg-slate-50"
                            onClick={() => {
                              setDraftTables((s) =>
                                (s || []).map((x, i) => {
                                  if (i !== ti) return x;
                                  const rows = [...(x.rows || [])];
                                  rows.pop();
                                  return { ...x, rows };
                                })
                              );
                            }}
                            disabled={(tb.rows || []).length === 0}
                          >
                            删除最后一行
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}

                  <Button
                    size="sm"
                    className="bg-blue-600 hover:bg-blue-700"
                    onClick={() => setDraftTables((s) => [...(s || []), { name: "", columns: ["列1"], rows: [{ "列1": "" }] }])}
                  >
                    <Plus className="size-4 mr-2" />
                    添加一张表
                  </Button>
                </div>
              )}

              {type === "mixed" && (
                <div className="flex-1 min-h-0 overflow-auto border rounded-lg p-2 space-y-2">
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-slate-200 text-slate-700 hover:bg-slate-50"
                      onClick={() =>
                        setDraftMixed((s) => {
                          const base = (s || [])[0] as any;
                          const ni: any = newMixedDraftItem();

                          if (base?.text) {
                            ni.text = (base.text || []).map((r: any) => ({ key: String(r?.key ?? ""), value: "" }));
                            if ((ni.text || []).length === 0) ni.text = [{ key: "", value: "" }];
                          }

                          if (base?.image) {
                            ni.image = (base.image || []).map((r: any) => ({ key: String(r?.key ?? ""), value: [] }));
                            if ((ni.image || []).length === 0) ni.image = [{ key: "", value: [] }];
                          }

                          if (base?.tables) {
                            ni.tables = (base.tables || []).map((t: any) => {
                              const cols = Array.isArray(t?.columns) && t.columns.length ? t.columns.map((c: any) => String(c ?? "")) : ["列1"];
                              const rowCount = Array.isArray(t?.rows) && t.rows.length ? t.rows.length : 1;
                              const rows = Array.from({ length: rowCount }).map(() => {
                                const r: Record<string, string> = {};
                                cols.forEach((c: string) => (r[c] = ""));
                                return r;
                              });
                              return { name: String(t?.name ?? ""), columns: cols, rows };
                            });
                            if ((ni.tables || []).length === 0) ni.tables = [{ name: "", columns: ["列1"], rows: [{ "列1": "" }] }];
                          }

                          return [...(s || []), ni as MixedDraftItem];
                        })
                      }
                    >
                      <Plus className="size-4 mr-2" />
                      新增一项
                    </Button>
                  </div>
                  {(draftMixed || []).length === 0 && <div className="text-sm text-slate-500">暂无混合内容</div>}
                  {(draftMixed || []).map((b, bi) => (
                    <div key={(b as any)?._k || bi} className="border rounded-lg p-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-medium text-slate-900">数组项 {bi + 1}</div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-red-200 text-red-700 hover:bg-red-50"
                          onClick={() => setDraftMixed((s) => (s || []).filter((_, i) => i !== bi))}
                        >
                          删除该项
                        </Button>
                      </div>

                      {bi === 0 ? (
                        <div className="flex items-center gap-2 flex-wrap">
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-slate-200 text-slate-700 hover:bg-slate-50"
                            onClick={() =>
                              setDraftMixed((s) =>
                                (s || []).map((x) => {
                                  const xx: any = x as any;
                                  if (xx?.text) return x;
                                  return { ...xx, text: [{ key: "", value: "" }] } as MixedDraftItem;
                                })
                              )
                            }
                          >
                            + 文字段
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-slate-200 text-slate-700 hover:bg-slate-50"
                            onClick={() =>
                              setDraftMixed((s) =>
                                (s || []).map((x) => {
                                  const xx: any = x as any;
                                  if (xx?.tables) return x;
                                  return { ...xx, tables: [{ name: "", columns: ["列1"], rows: [{ "列1": "" }] }] } as MixedDraftItem;
                                })
                              )
                            }
                          >
                            + 表格段
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-slate-200 text-slate-700 hover:bg-slate-50"
                            onClick={() =>
                              setDraftMixed((s) =>
                                (s || []).map((x) => {
                                  const xx: any = x as any;
                                  if (xx?.image) return x;
                                  return { ...xx, image: [{ key: "", value: [] }] } as MixedDraftItem;
                                })
                              )
                            }
                          >
                            + 图片段
                          </Button>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500">结构由数组项 1 决定</div>
                      )}

                      {(b as any).text && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs text-slate-500">文字</div>
                            {bi === 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-red-200 text-red-700 hover:bg-red-50"
                                onClick={() =>
                                  setDraftMixed((s) =>
                                    (s || []).map((x) => {
                                      const xx: any = x as any;
                                      const { text, ...rest } = xx || {};
                                      return { ...rest } as MixedDraftItem;
                                    })
                                  )
                                }
                              >
                                删除文字段
                              </Button>
                            )}
                          </div>
                          {((b as any).text || []).map((it: any, idx: number) => (
                            <div key={idx} className="grid grid-cols-[180px_1fr_auto] gap-2 items-center">
                              <Input
                                value={it.key}
                                disabled={bi !== 0}
                                onChange={(e) =>
                                  setDraftMixed((s) =>
                                    (s || []).map((x, i) => {
                                      if (bi !== 0 && i !== bi) return x;
                                      if (bi === 0 && i !== 0 && !(x as any)?.text) return x;
                                      const xx: any = x as any;
                                      if (!xx?.text) return x;
                                      const text = (xx.text || []).map((t: any, ti: number) => (ti === idx ? { ...t, key: e.target.value } : t));
                                      return { ...xx, text } as MixedDraftItem;
                                    })
                                  )
                                }
                                placeholder="key"
                              />
                              <Input
                                value={it.value}
                                onChange={(e) =>
                                  setDraftMixed((s) =>
                                    (s || []).map((x, i) => {
                                      if (i !== bi) return x;
                                      const xx: any = x as any;
                                      if (!xx?.text) return x;
                                      const text = (xx.text || []).map((t: any, ti: number) => (ti === idx ? { ...t, value: e.target.value } : t));
                                      return { ...xx, text } as MixedDraftItem;
                                    })
                                  )
                                }
                                placeholder="value"
                              />
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-red-200 text-red-700 hover:bg-red-50"
                                disabled={bi !== 0}
                                onClick={() =>
                                  setDraftMixed((s) =>
                                    (s || []).map((x, i) => {
                                      if (bi !== 0 && i !== bi) return x;
                                      if (bi === 0 && i !== 0 && !(x as any)?.text) return x;
                                      const xx: any = x as any;
                                      if (!xx?.text) return x;
                                      const text = (xx.text || []).filter((_: any, ti: number) => ti !== idx);
                                      return { ...xx, text } as MixedDraftItem;
                                    })
                                  )
                                }
                              >
                                删除
                              </Button>
                            </div>
                          ))}
                          <Button
                            size="sm"
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={bi !== 0}
                            onClick={() =>
                              setDraftMixed((s) =>
                                (s || []).map((x, i) => {
                                  if (bi !== 0 && i !== bi) return x;
                                  if (bi === 0 && i !== 0 && !(x as any)?.text) return x;
                                  const xx: any = x as any;
                                  if (!xx?.text) return x;
                                  const text = [...(xx.text || []), { key: "", value: "" }];
                                  return { ...xx, text } as MixedDraftItem;
                                })
                              )
                            }
                          >
                            <Plus className="size-4 mr-2" />
                            添加一行
                          </Button>
                        </div>
                      )}

                      {(b as any).image && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs text-slate-500">图片</div>
                            {bi === 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-red-200 text-red-700 hover:bg-red-50"
                                onClick={() =>
                                  setDraftMixed((s) =>
                                    (s || []).map((x) => {
                                      const xx: any = x as any;
                                      const { image, ...rest } = xx || {};
                                      return { ...rest } as MixedDraftItem;
                                    })
                                  )
                                }
                              >
                                删除图片段
                              </Button>
                            )}
                          </div>
                          {((b as any).image || []).map((row: any, ri: number) => (
                            <div key={ri} className="border rounded-lg p-2 space-y-2">
                              <div className="grid grid-cols-[180px_1fr_auto] gap-2 items-center">
                                <Input
                                  value={row.key}
                                  disabled={bi !== 0}
                                  onChange={(e) =>
                                    setDraftMixed((s) =>
                                      (s || []).map((x, i) => {
                                        if (bi !== 0 && i !== bi) return x;
                                        if (bi === 0 && i !== 0 && !(x as any)?.image) return x;
                                        const xx: any = x as any;
                                        if (!xx?.image) return x;
                                        const image = (xx.image || []).map((r: any, rj: number) => (rj === ri ? { ...r, key: e.target.value } : r));
                                        return { ...xx, image } as MixedDraftItem;
                                      })
                                    )
                                  }
                                  placeholder="key"
                                />
                                <div
                                  className="text-xs text-slate-500 truncate"
                                  title={(row.value || []).map((x: ImageItem) => x.path).join(", ")}
                                >
                                  {(row.value || []).length} 张
                                </div>
                                <div className="flex items-center gap-2 justify-end">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="border-slate-200 text-slate-700 hover:bg-slate-50"
                                    disabled
                                  >
                                    自动预设
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="border-red-200 text-red-700 hover:bg-red-50"
                                    disabled={bi !== 0}
                                    onClick={() =>
                                      setDraftMixed((s) =>
                                        (s || []).map((x, i) => {
                                          if (bi !== 0 && i !== bi) return x;
                                          if (bi === 0 && i !== 0 && !(x as any)?.image) return x;
                                          const xx: any = x as any;
                                          if (!xx?.image) return x;
                                          const image = (xx.image || []).filter((_: any, rj: number) => rj !== ri);
                                          return { ...xx, image } as MixedDraftItem;
                                        })
                                      )
                                    }
                                  >
                                    删除
                                  </Button>
                                </div>
                              </div>
                              {(row.value || []).length > 0 && (
                                <div className="text-[11px] text-slate-500 max-h-[90px] overflow-auto border rounded p-2 bg-slate-50/50">
                                  {(row.value || []).map((x: ImageItem, i: number) => (
                                    <div key={i} className="truncate" title={x.path}>
                                      {x.path}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                          <Button
                            size="sm"
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={bi !== 0}
                            onClick={() =>
                              setDraftMixed((s) =>
                                (s || []).map((x, i) => {
                                  if (bi !== 0 && i !== bi) return x;
                                  if (bi === 0 && i !== 0 && !(x as any)?.image) return x;
                                  const xx: any = x as any;
                                  if (!xx?.image) return x;
                                  const image = [...(xx.image || []), { key: "", value: [] }];
                                  return { ...xx, image } as MixedDraftItem;
                                })
                              )
                            }
                          >
                            <Plus className="size-4 mr-2" />
                            添加一行
                          </Button>
                        </div>
                      )}

                      {(b as any).tables && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs text-slate-500">表格</div>
                            {bi === 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-red-200 text-red-700 hover:bg-red-50"
                                onClick={() =>
                                  setDraftMixed((s) =>
                                    (s || []).map((x) => {
                                      const xx: any = x as any;
                                      const { tables, ...rest } = xx || {};
                                      return { ...rest } as MixedDraftItem;
                                    })
                                  )
                                }
                              >
                                删除表格段
                              </Button>
                            )}
                          </div>
                          {((b as any).tables || []).map((tb: any, ti: number) => (
                            <div key={ti} className="border rounded-lg p-2 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <Input
                                  value={tb.name || ""}
                                  disabled={bi !== 0}
                                  onChange={(e) =>
                                    setDraftMixed((s) =>
                                      (s || []).map((x, i) => {
                                        if (bi !== 0 && i !== bi) return x;
                                        if (bi === 0 && i !== 0 && !(x as any)?.tables) return x;
                                        const xx: any = x as any;
                                        if (!xx?.tables) return x;
                                        const tables = (xx.tables || []).map((t: any, tj: number) => (tj === ti ? { ...t, name: e.target.value } : t));
                                        return { ...xx, tables } as MixedDraftItem;
                                      })
                                    )
                                  }
                                  placeholder={`表${ti + 1} 名称（可选）`}
                                />
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="border-red-200 text-red-700 hover:bg-red-50"
                                  disabled={bi !== 0}
                                  onClick={() =>
                                    setDraftMixed((s) =>
                                      (s || []).map((x, i) => {
                                        if (bi !== 0 && i !== bi) return x;
                                        if (bi === 0 && i !== 0 && !(x as any)?.tables) return x;
                                        const xx: any = x as any;
                                        if (!xx?.tables) return x;
                                        const tables = (xx.tables || []).filter((_: any, tj: number) => tj !== ti);
                                        return { ...xx, tables } as MixedDraftItem;
                                      })
                                    )
                                  }
                                >
                                  删除表
                                </Button>
                              </div>

                              <div className="space-y-2">
                                <div className="text-xs text-slate-500">列</div>
                                {(tb.columns || []).map((c: string, ci: number) => (
                                  <div key={ci} className="grid grid-cols-[1fr_auto] gap-2 items-center">
                                    <Input
                                      value={c}
                                      disabled={bi !== 0}
                                      onChange={(e) => {
                                        const nv = e.target.value;
                                        setDraftMixed((s) =>
                                          (s || []).map((x, i) => {
                                            if (bi !== 0 && i !== bi) return x;
                                            if (bi === 0 && i !== 0 && !(x as any)?.tables) return x;
                                            const xx: any = x as any;
                                            if (!xx?.tables) return x;
                                            const tables = (xx.tables || []).map((t: any, tj: number) => {
                                              if (tj !== ti) return t;
                                              const old = String(t.columns?.[ci] ?? "");
                                              const cols = [...(t.columns || [])];
                                              cols[ci] = nv;
                                              const rows = (t.rows || []).map((r: Record<string, string>) => {
                                                const out: Record<string, string> = { ...r };
                                                if (old && old !== nv) {
                                                  out[nv] = String(out[old] ?? "");
                                                  delete out[old];
                                                }
                                                return out;
                                              });
                                              return { ...t, columns: cols, rows };
                                            });
                                            return { ...xx, tables } as MixedDraftItem;
                                          })
                                        );
                                      }}
                                      placeholder={`列${ci + 1}`}
                                    />
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="border-slate-200 text-slate-700 hover:bg-slate-50"
                                      disabled={bi !== 0}
                                      onClick={() => {
                                        setDraftMixed((s) =>
                                          (s || []).map((x, i) => {
                                            if (bi !== 0 && i !== bi) return x;
                                            if (bi === 0 && i !== 0 && !(x as any)?.tables) return x;
                                            const xx: any = x as any;
                                            if (!xx?.tables) return x;
                                            const tables = (xx.tables || []).map((t: any, tj: number) => {
                                              if (tj !== ti) return t;
                                              const col = String(t.columns?.[ci] ?? "");
                                              const cols = (t.columns || []).filter((_: any, k: number) => k !== ci);
                                              const rows = (t.rows || []).map((r: Record<string, string>) => {
                                                const out: Record<string, string> = { ...r };
                                                if (col) delete out[col];
                                                return out;
                                              });
                                              return { ...t, columns: cols, rows };
                                            });
                                            return { ...xx, tables } as MixedDraftItem;
                                          })
                                        );
                                      }}
                                    >
                                      删除列
                                    </Button>
                                  </div>
                                ))}
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="border-slate-200 text-slate-700 hover:bg-slate-50"
                                  disabled={bi !== 0}
                                  onClick={() =>
                                    setDraftMixed((s) =>
                                      (s || []).map((x, i) => {
                                        if (bi !== 0 && i !== bi) return x;
                                        if (bi === 0 && i !== 0 && !(x as any)?.tables) return x;
                                        const xx: any = x as any;
                                        if (!xx?.tables) return x;
                                        const tables = (xx.tables || []).map((t: any, tj: number) => {
                                          if (tj !== ti) return t;
                                          const cols = [...(t.columns || []), `列${(t.columns || []).length + 1}`];
                                          const rows = (t.rows || []).map((r: any) => ({ ...r, [cols[cols.length - 1]]: "" }));
                                          return { ...t, columns: cols, rows };
                                        });
                                        return { ...xx, tables } as MixedDraftItem;
                                      })
                                    )
                                  }
                                >
                                  <Plus className="size-4 mr-2" />
                                  添加列
                                </Button>
                              </div>

                              <div className="space-y-2">
                                <div className="text-xs text-slate-500">行</div>
                                {(tb.rows || []).map((row: Record<string, string>, ri: number) => (
                                  <div
                                    key={ri}
                                    className="grid"
                                    style={{ gridTemplateColumns: `repeat(${(tb.columns || []).length}, minmax(0,1fr))`, gap: "6px" }}
                                  >
                                    {(tb.columns || []).map((col: string) => (
                                      <Input
                                        key={col}
                                        value={row?.[col] ?? ""}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setDraftMixed((s) =>
                                            (s || []).map((x, i) => {
                                              if (i !== bi) return x;
                                              const xx: any = x as any;
                                              if (!xx?.tables) return x;
                                              const tables = (xx.tables || []).map((t: any, tj: number) => {
                                                if (tj !== ti) return t;
                                                const rows = [...(t.rows || [])];
                                                rows[ri] = { ...(rows[ri] || {}) };
                                                rows[ri][col] = val;
                                                return { ...t, rows };
                                              });
                                              return { ...xx, tables } as MixedDraftItem;
                                            })
                                          );
                                        }}
                                        placeholder={col}
                                      />
                                    ))}
                                  </div>
                                ))}
                                <div className="flex items-center gap-2">
                                  <Button
                                    size="sm"
                                    className="bg-blue-600 hover:bg-blue-700"
                                    disabled={bi !== 0}
                                    onClick={() =>
                                      setDraftMixed((s) =>
                                        (s || []).map((x, i) => {
                                          if (bi !== 0 && i !== bi) return x;
                                          if (bi === 0 && i !== 0 && !(x as any)?.tables) return x;
                                          const xx: any = x as any;
                                          if (!xx?.tables) return x;
                                          const tables = (xx.tables || []).map((t: any, tj: number) => {
                                            if (tj !== ti) return t;
                                            const row: Record<string, string> = {};
                                            (t.columns || []).forEach((c: string) => (row[c] = ""));
                                            return { ...t, rows: [...(t.rows || []), row] };
                                          });
                                          return { ...xx, tables } as MixedDraftItem;
                                        })
                                      )
                                    }
                                  >
                                    新增一行
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="border-slate-200 text-slate-700 hover:bg-slate-50"
                                    disabled={bi !== 0 || (tb.rows || []).length === 0}
                                    onClick={() =>
                                      setDraftMixed((s) =>
                                        (s || []).map((x, i) => {
                                          if (bi !== 0 && i !== bi) return x;
                                          if (bi === 0 && i !== 0 && !(x as any)?.tables) return x;
                                          const xx: any = x as any;
                                          if (!xx?.tables) return x;
                                          const tables = (xx.tables || []).map((t: any, tj: number) => {
                                            if (tj !== ti) return t;
                                            const rows = [...(t.rows || [])];
                                            rows.pop();
                                            return { ...t, rows };
                                          });
                                          return { ...xx, tables } as MixedDraftItem;
                                        })
                                      )
                                    }
                                  >
                                    删除最后一行
                                  </Button>
                                </div>
                              </div>
                            </div>
                          ))}
                          <Button
                            size="sm"
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={bi !== 0}
                            onClick={() =>
                              setDraftMixed((s) =>
                                (s || []).map((x, i) => {
                                  if (bi !== 0 && i !== bi) return x;
                                  if (bi === 0 && i !== 0 && !(x as any)?.tables) return x;
                                  const xx: any = x as any;
                                  if (!xx?.tables) return x;
                                  const tables = [...(xx.tables || []), { name: "", columns: ["列1"], rows: [{ "列1": "" }] }];
                                  return { ...xx, tables } as MixedDraftItem;
                                })
                              )
                            }
                          >
                            <Plus className="size-4 mr-2" />
                            添加一张表
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 mt-3">
              <Button variant="outline" className="border-red-200 text-red-700 hover:bg-red-50" onClick={onDelete} disabled={!activeId || activeId === "__new__" || saving}>
                <Trash2 className="size-4 mr-2" />
                删除
              </Button>
              <Button className="bg-green-600 hover:bg-green-700" onClick={onSave} disabled={saving}>
                <Save className="size-4 mr-2" />
                {saving ? "保存中..." : "保存"}
              </Button>
            </div>
          </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" className="border-slate-200 text-slate-700 hover:bg-slate-50" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  );
}
