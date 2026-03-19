"use client";
import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Folder, FolderPlus, RefreshCcw, Upload } from "lucide-react";
import JSZip from "jszip";

export default function LibraryManagerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const uploadRef = React.useRef<HTMLInputElement | null>(null);
  const [path, setPath] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [totalFiles, setTotalFiles] = useState<number>(0);
  const [folders, setFolders] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const [moveOpen, setMoveOpen] = useState(false);
  const [moveObjectName, setMoveObjectName] = useState<string | null>(null);
  const [moveBrowsePath, setMoveBrowsePath] = useState<string>("");
  const [moveFolders, setMoveFolders] = useState<any[]>([]);
  const [moveLoading, setMoveLoading] = useState(false);
  const [moving, setMoving] = useState(false);

  const fetchList = async (opts?: { keepPage?: boolean }) => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (path) q.set("path", path);
      q.set("page", String(opts?.keepPage ? page : 1));
      q.set("pageSize", String(pageSize));
      const r = await fetch(`/api/report/images/list?${q.toString()}`);
      const j = await r.json();
      if (j.ok) {
        setFolders(j.folders || []);
        setItems(j.items || []);
        setTotalFiles(j.totalFiles || 0);
        if (!opts?.keepPage) setPage(1);
      }
    } finally { setLoading(false); }
  };

  useEffect(()=>{
    if (!open) return;
    setPath("");
    setPage(1);
    setSelected({});
    fetchList();
  }, [open]);

  useEffect(()=>{
    if (!open) return;
    fetchList({ keepPage: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, page, pageSize]);

  const onUpload = async (files: File[] | FileList | null) => {
    const list = Array.isArray(files) ? files : files ? Array.from(files) : [];
    if (!list || list.length === 0) return;
    setUploading(true);
    try {
      const normalFiles: File[] = [];
      const pdfFiles: File[] = [];
      for (const f of list) {
        const name = (f?.name || "").toLowerCase();
        const type = (f?.type || "").toLowerCase();
        const isPdf = type === "application/pdf" || name.endsWith(".pdf");
        if (isPdf) pdfFiles.push(f);
        else normalFiles.push(f);
      }

      const imagesFromPdf: File[] = [];
      for (const pdf of pdfFiles) {
        const fd = new FormData();
        fd.set("file", pdf, pdf.name);
        const r = await fetch(`/api/report/pdf/render-images?dpi=150&image_format=png`, {
          method: "POST",
          body: fd,
        });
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
        // keep stable order page-1.png, page-2.png ...
        entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        for (const entry of entries) {
          const blob = await entry.async("blob");
          const fname = `${pdf.name.replace(/\.pdf$/i, "")}-${entry.name.replace(/\//g, "_")}`;
          imagesFromPdf.push(new File([blob], fname, { type: blob.type || "image/png" }));
        }
      }

      const finalUploadList = [...normalFiles, ...imagesFromPdf];
      if (finalUploadList.length === 0) return;

      const fd2 = new FormData();
      if (path) fd2.append("path", path);
      finalUploadList.forEach((f) => fd2.append("images", f));
      const r2 = await fetch("/api/report/images", { method: "POST", body: fd2 });
      const j2 = await r2.json();
      if (!r2.ok || !j2.ok) throw new Error(j2?.error || "upload failed");
      await fetchList({ keepPage: true });
    } catch (e:any) {
      alert('上传失败: ' + (e?.message||''));
    } finally { setUploading(false); }
  };

  const onDelete = async () => {
    const list = Object.keys(selected).filter(k=>selected[k]);
    if (list.length===0) return;
    if (!confirm(`确定删除选中的 ${list.length} 个文件吗？`)) return;
    for (const objectName of list) {
      try { await fetch('/api/report/images/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ objectName }) }); } catch {}
    }
    await fetchList({ keepPage: true });
    setSelected({});
  };

  const totalPages = Math.max(1, Math.ceil((totalFiles || 0) / pageSize));
  const canPrev = page > 1;
  const canNext = page < totalPages;

  const breadcrumbs = useMemo(() => {
    const segs = (path || "").split("/").filter(Boolean);
    const out: { label: string; value: string }[] = [{ label: "首页", value: "" }];
    let acc = "";
    for (const s of segs) {
      acc = acc ? `${acc}/${s}` : s;
      out.push({ label: s, value: acc });
    }
    return out;
  }, [path]);

  const selectedList = useMemo(() => Object.keys(selected).filter((k) => selected[k] && !k.endsWith("/")), [selected]);

  const onCreateFolder = async () => {
    const name = prompt("新建文件夹名称", "新建文件夹");
    if (!name) return;
    try {
      const r = await fetch("/api/report/images/folder/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path, name }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j?.error || "create folder failed");
      await fetchList({ keepPage: true });
    } catch (e: any) {
      alert("创建文件夹失败: " + (e?.message || ""));
    }
  };

  const onRenameFolder = async (folderName: string) => {
    const newName = prompt("文件夹重命名", folderName);
    if (!newName || newName === folderName) return;
    try {
      const r = await fetch("/api/report/images/folder/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path, oldName: folderName, newName }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j?.error || "rename folder failed");
      await fetchList({ keepPage: true });
    } catch (e: any) {
      alert("重命名失败: " + (e?.message || ""));
    }
  };

  const fetchMoveFolders = async () => {
    setMoveLoading(true);
    try {
      const q = new URLSearchParams();
      if (moveBrowsePath) q.set("path", moveBrowsePath);
      q.set("page", "1");
      q.set("pageSize", "1");
      const r = await fetch(`/api/report/images/list?${q.toString()}`);
      const j = await r.json();
      if (j.ok) setMoveFolders(j.folders || []);
    } finally {
      setMoveLoading(false);
    }
  };

  useEffect(() => {
    if (!moveOpen) return;
    fetchMoveFolders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveOpen, moveBrowsePath]);

  const openMoveDialog = (objectName: string) => {
    setMoveObjectName(objectName);
    setMoveBrowsePath("");
    setMoveOpen(true);
  };

  const confirmMove = async () => {
    if (!moveObjectName) return;
    setMoving(true);
    try {
      const r = await fetch("/api/report/images/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectNames: [moveObjectName], targetPath: moveBrowsePath }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j?.error || "move failed");
      setMoveOpen(false);
      setMoveObjectName(null);
      await fetchList({ keepPage: true });
    } catch (e: any) {
      alert("移动失败: " + (e?.message || ""));
    } finally {
      setMoving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[1200px] w-[90vw] h-[80vh] overflow-hidden flex flex-col gap-2 p-5">
        <DialogHeader className="gap-1">
          <DialogTitle>资源库管理</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 flex-1 min-h-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-1 text-sm text-slate-600">
              {breadcrumbs.map((b, idx) => (
                <React.Fragment key={b.value + idx}>
                  {idx > 0 && <span className="text-slate-400">&gt;</span>}
                  <button
                    type="button"
                    className="truncate hover:underline"
                    onClick={() => {
                      setPath(b.value);
                      setPage(1);
                    }}
                    title={b.value || "report_images"}
                  >
                    {idx === 0 ? "首页" : b.label}
                  </button>
                </React.Fragment>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <Button size="sm" variant="outline" className="h-8 px-2.5" onClick={onCreateFolder}>
                <FolderPlus className="size-4" />
                新建文件夹
              </Button>

              <Input
                ref={uploadRef}
                type="file"
                multiple
                accept="image/*,.pdf"
                className="hidden"
                onChange={(e) => {
                  onUpload(e.currentTarget.files);
                  e.currentTarget.value = "";
                }}
              />
              <Button
                size="sm"
                className="h-8 px-2.5 bg-blue-600 hover:bg-blue-700"
                type="button"
                disabled={uploading}
                onClick={() => uploadRef.current?.click()}
              >
                <Upload className="size-4" />
                {uploading ? "上传中" : "上传"}
              </Button>

              <Button size="sm" variant="outline" className="h-8 px-2.5" onClick={() => fetchList({ keepPage: true })} disabled={loading}>
                <RefreshCcw className="size-4" />
                {loading ? "刷新中" : "刷新"}
              </Button>
              <Button size="sm" variant="destructive" className="h-8 px-2.5" onClick={onDelete} disabled={selectedList.length === 0}>
                删除所选
              </Button>
            </div>
          </div>

          <div className="border rounded-lg flex-1 min-h-0 overflow-auto divide-y bg-white">
            {folders.map((fo: any) => (
              <div key={fo.objectName} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <Folder className="size-4 text-slate-500" />
                  <button
                    type="button"
                    className="truncate text-sm font-medium text-slate-900 hover:underline"
                    onClick={() => {
                      const next = path ? `${path}/${fo.name}` : fo.name;
                      setPath(next);
                      setPage(1);
                    }}
                    title={fo.name}
                  >
                    {fo.name}
                  </button>
                </div>
                <button
                  type="button"
                  className="text-xs text-slate-500 hover:text-slate-900 underline"
                  onClick={() => onRenameFolder(fo.name)}
                >
                  重命名
                </button>
              </div>
            ))}

            {items.map((it: any) => (
              <label key={it.objectName} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!selected[it.objectName]}
                  onChange={(e) => setSelected((s) => ({ ...s, [it.objectName]: e.target.checked }))}
                />
                <div className="flex-1 overflow-hidden">
                  <div className="truncate text-sm" title={it.name}>
                    {it.name}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{it.objectName}</div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-[10px] text-slate-400 whitespace-nowrap">
                    {it.lastModified ? new Date(it.lastModified).toLocaleString() : ""}
                  </div>
                  <a className="text-xs text-blue-600 hover:underline" href={it.url} target="_blank">
                    预览
                  </a>
                  <button
                    type="button"
                    className="text-xs text-slate-500 hover:text-slate-900 underline"
                    onClick={(e) => {
                      e.preventDefault();
                      openMoveDialog(it.objectName);
                    }}
                  >
                    移动
                  </button>
                  <button
                    className="text-xs text-slate-500 hover:text-slate-900 underline"
                    onClick={async (e) => {
                      e.preventDefault();
                      const newName = prompt("重命名为（仅文件名）", it.name);
                      if (!newName || newName === it.name) return;
                      try {
                        const r = await fetch("/api/report/images/rename", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ objectName: it.objectName, newName }),
                        });
                        const j = await r.json();
                        if (!j.ok) throw new Error(j.error || "rename failed");
                        await fetchList({ keepPage: true });
                      } catch (err: any) {
                        alert("重命名失败: " + (err?.message || ""));
                      }
                    }}
                  >
                    重命名
                  </button>
                </div>
              </label>
            ))}

            {folders.length === 0 && items.length === 0 && <div className="p-6 text-xs text-slate-500">暂无文件</div>}
          </div>

          <div className="flex items-center justify-between">
            <div className="text-xs text-slate-500">共 {totalFiles} 个文件</div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" className="h-8 px-2" disabled={!canPrev} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                上一页
              </Button>
              <div className="text-xs text-slate-600">
                {page} / {totalPages}
              </div>
              <Button size="sm" variant="outline" className="h-8 px-2" disabled={!canNext} onClick={() => setPage((p) => p + 1)}>
                下一页
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>

      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent className="sm:max-w-[640px] w-[90vw]">
          <DialogHeader>
            <DialogTitle>移动到</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <div className="text-sm text-slate-600 flex items-center gap-1 flex-wrap">
              <button
                type="button"
                className="hover:underline"
                onClick={() => setMoveBrowsePath("")}
              >
                首页
              </button>
              {(moveBrowsePath || "")
                .split("/")
                .filter(Boolean)
                .reduce(
                  (acc: { label: string; value: string }[], seg) => {
                    const prev = acc.length ? acc[acc.length - 1].value : "";
                    const next = prev ? `${prev}/${seg}` : seg;
                    acc.push({ label: seg, value: next });
                    return acc;
                  },
                  []
                )
                .map((b) => (
                  <React.Fragment key={b.value}>
                    <span className="text-slate-400">&gt;</span>
                    <button type="button" className="hover:underline" onClick={() => setMoveBrowsePath(b.value)}>
                      {b.label}
                    </button>
                  </React.Fragment>
                ))}
            </div>

            <div className="border rounded-lg overflow-auto max-h-[50vh] divide-y">
              {moveLoading && <div className="p-3 text-xs text-slate-500">加载中...</div>}
              {!moveLoading && moveFolders.map((fo: any) => (
                <div key={fo.objectName} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50">
                  <Folder className="size-4 text-slate-500" />
                  <button
                    type="button"
                    className="text-sm text-slate-900 hover:underline truncate"
                    onClick={() => {
                      const next = moveBrowsePath ? `${moveBrowsePath}/${fo.name}` : fo.name;
                      setMoveBrowsePath(next);
                    }}
                    title={fo.name}
                  >
                    {fo.name}
                  </button>
                </div>
              ))}
              {!moveLoading && moveFolders.length === 0 && (
                <div className="p-4 text-xs text-slate-500">此目录下暂无文件夹</div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoveOpen(false)} disabled={moving}>
              取消
            </Button>
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={confirmMove} disabled={moving || !moveObjectName}>
              {moving ? "移动中..." : "确定"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
