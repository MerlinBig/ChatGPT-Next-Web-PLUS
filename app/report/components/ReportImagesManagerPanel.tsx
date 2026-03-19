"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileImage, FileText, Folder, FolderPlus, RefreshCcw, Upload } from "lucide-react";
import JSZip from "jszip";

function isPdfFile(f: File) {
  const name = String(f?.name || "").toLowerCase();
  const type = String((f as any)?.type || "").toLowerCase();
  return type === "application/pdf" || name.endsWith(".pdf");
}

function kindByName(name: string): "image" | "pdf" | "other" {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp") || lower.endsWith(".gif") || lower.endsWith(".bmp")) return "image";
  return "other";
}

function stripPdfExt(name: string) {
  return String(name || "").replace(/\.pdf$/i, "");
}

function safeFolderNameFromFileName(name: string) {
  return stripPdfExt(String(name || "")).trim().replace(/[\\/:*?\"<>|]/g, "-");
}

export default function ReportImagesManagerPanel() {
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const [path, setPath] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(24);
  const [totalFiles, setTotalFiles] = useState<number>(0);
  const [folders, setFolders] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [pdfFolderMap, setPdfFolderMap] = useState<Record<string, boolean>>({});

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
    } finally {
      setLoading(false);
    }
  };

  const detectPdfFolders = async (folderNames: string[]) => {
    if (!folderNames || folderNames.length === 0) {
      setPdfFolderMap({});
      return;
    }
    try {
      const results = await Promise.all(
        folderNames.map(async (folderName) => {
          try {
            const folderPath = path ? `${path}/${folderName}` : folderName;
            const q = new URLSearchParams();
            q.set("path", folderPath);
            q.set("includePdf", "1");
            q.set("includeOther", "0");
            q.set("includeUrl", "0");
            const r = await fetch(`/api/report/images/list-all?${q.toString()}`);
            const j = await r.json();
            if (!r.ok || !j.ok) return [folderName, false] as const;
            const items: any[] = Array.isArray(j.items) ? j.items : [];
            const want = `${folderName}.pdf`.toLowerCase();
            const hasPdf = items.some((x) => {
              const name = String(x?.name || "").toLowerCase();
              const rel = String(x?.relPath || "").toLowerCase();
              if (!name && !rel) return false;
              // Only treat as a PDF package when a same-name PDF exists in that folder
              return name === want || rel === want;
            });
            return [folderName, hasPdf] as const;
          } catch {
            return [folderName, false] as const;
          }
        })
      );

      setPdfFolderMap((prev) => {
        const next: Record<string, boolean> = {};
        for (const [name, isPdf] of results) next[name] = isPdf;
        return next;
      });
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchList({ keepPage: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, page, pageSize]);

  useEffect(() => {
    const names = (folders || []).map((f: any) => String(f?.name || "")).filter(Boolean);
    detectPdfFolders(names);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, folders]);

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

  const totalPages = Math.max(1, Math.ceil((totalFiles || 0) / pageSize));
  const canPrev = page > 1;
  const canNext = page < totalPages;

  const renderPdfToImages = async (pdf: File): Promise<File[]> => {
    const fd = new FormData();
    fd.set("file", pdf, pdf.name);
    const r = await fetch(`/api/report/pdf/render-images?dpi=150&image_format=png`, { method: "POST", body: fd });
    if (!r.ok) {
      let detail = "";
      try {
        detail = await r.text();
      } catch {}
      throw new Error(`PDF 转图片失败: ${pdf.name} (${r.status}) ${detail}`);
    }
    const zipBuf = await r.arrayBuffer();
    const zip = await JSZip.loadAsync(zipBuf);
    const entries = Object.keys(zip.files)
      .map((k) => zip.files[k])
      .filter((z) => !z.dir);
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    const out: File[] = [];
    for (const entry of entries) {
      const blob = await entry.async("blob");
      const fname = `${entry.name.replace(/\//g, "_")}`;
      out.push(new File([blob], fname, { type: blob.type || "image/png" }));
    }
    return out;
  };

  const onUpload = async (files: File[] | FileList | null) => {
    const list = Array.isArray(files) ? files : files ? Array.from(files) : [];
    if (!list || list.length === 0) return;
    setUploading(true);
    try {
      const normalFiles: File[] = [];
      const pdfFiles: File[] = [];
      for (const f of list) {
        if (isPdfFile(f)) pdfFiles.push(f);
        else normalFiles.push(f);
      }

      // 1) upload normal files to current folder
      if (normalFiles.length > 0) {
        const fd2 = new FormData();
        if (path) fd2.append("path", path);
        normalFiles.forEach((f) => fd2.append("images", f));
        const r2 = await fetch("/api/report/images", { method: "POST", body: fd2 });
        const j2 = await r2.json();
        if (!r2.ok || !j2.ok) throw new Error(j2?.error || "upload failed");
      }

      // 2) treat each PDF as a folder package: <current>/<pdfName>/ contains original PDF + extracted images
      for (const pdf of pdfFiles) {
        const folderName = safeFolderNameFromFileName(pdf.name);
        if (!folderName) continue;

        // ensure folder placeholder exists so it shows up as a folder
        {
          const r = await fetch("/api/report/images/folder/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ path, name: folderName }),
          });
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error(j?.error || "create folder failed");
        }

        const folderPath = path ? `${path}/${folderName}` : folderName;

        // Upload original PDF as <folderName>.pdf (stable name), so the folder can be recognized as a PDF package.
        {
          const stablePdf = new File([pdf], `${folderName}.pdf`, { type: pdf.type || "application/pdf" });
          const fdPdf = new FormData();
          fdPdf.append("path", folderPath);
          fdPdf.append("images", stablePdf);
          const rPdf = await fetch("/api/report/images?keepName=1", { method: "POST", body: fdPdf });
          const jPdf = await rPdf.json();
          if (!rPdf.ok || !jPdf.ok) throw new Error(jPdf?.error || "upload failed");
        }

        // Upload extracted images (timestamped names are fine)
        const imgs = await renderPdfToImages(pdf);
        if (imgs.length > 0) {
          const fdImgs = new FormData();
          fdImgs.append("path", folderPath);
          imgs.forEach((f) => fdImgs.append("images", f));
          const r2 = await fetch("/api/report/images", { method: "POST", body: fdImgs });
          const j2 = await r2.json();
          if (!r2.ok || !j2.ok) throw new Error(j2?.error || "upload failed");
        }
      }

      await fetchList({ keepPage: true });
    } catch (e: any) {
      alert("上传失败: " + (e?.message || ""));
    } finally {
      setUploading(false);
    }
  };

  const previewPdfInFolder = async (folderName: string) => {
    try {
      const folderPath = path ? `${path}/${folderName}` : folderName;
      const q = new URLSearchParams();
      q.set("path", folderPath);
      q.set("includePdf", "1");
      q.set("includeOther", "0");
      q.set("includeUrl", "1");
      const r = await fetch(`/api/report/images/list-all?${q.toString()}`);
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j?.error || "list failed");
      const items: any[] = Array.isArray(j.items) ? j.items : [];
      const wantName = `${folderName}.pdf`.toLowerCase();
      const hit =
        items.find((x) => String(x?.name || "").toLowerCase() === wantName) ||
        items.find((x) => String(x?.relPath || "").toLowerCase().endsWith(".pdf")) ||
        items.find((x) => String(x?.name || "").toLowerCase().endsWith(".pdf"));

      const url = hit?.url;
      if (!url) throw new Error("该文件夹内未找到可预览的 PDF");
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e: any) {
      alert("预览失败: " + (e?.message || ""));
    }
  };

  const onDelete = async () => {
    if (selectedList.length === 0) return;
    if (!confirm(`确定删除选中的 ${selectedList.length} 个文件吗？`)) return;
    for (const objectName of selectedList) {
      try {
        await fetch("/api/report/images/delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ objectName }),
        });
      } catch {}
    }
    await fetchList({ keepPage: true });
    setSelected({});
  };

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
    <div className="flex flex-col gap-3 flex-1 min-h-0 h-full">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1 text-sm text-slate-600 flex-wrap">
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

        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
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

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 flex-1 min-h-0 overflow-auto content-start auto-rows-max">
        {folders.map((fo: any) => (
          <div key={fo.objectName} className="border rounded-xl p-3 bg-white hover:border-blue-200 transition">
            {pdfFolderMap[fo.name] ? (
              <div className="w-full text-left" title={fo.name}>
                <div className="flex items-center gap-2">
                  <FileText className="size-5 text-rose-600" />
                  <div className="font-medium text-slate-900 truncate flex-1">{fo.name}</div>
                </div>
                <div className="text-xs text-rose-600 mt-1">PDF 包（不可下钻）</div>
              </div>
            ) : (
              <button
                type="button"
                className="w-full text-left"
                onClick={() => {
                  const next = path ? `${path}/${fo.name}` : fo.name;
                  setSelected({});
                  setPath(next);
                  setPage(1);
                }}
                title={fo.name}
              >
                <div className="flex items-center gap-2">
                  <Folder className="size-5 text-slate-500" />
                  <div className="font-medium text-slate-900 truncate flex-1">{fo.name}</div>
                </div>
                <div className="text-xs text-slate-400 mt-1">文件夹</div>
              </button>
            )}
            <div className="mt-2 flex items-center justify-end">
              <button
                type="button"
                className="text-xs text-blue-600 hover:underline"
                onClick={() => previewPdfInFolder(fo.name)}
              >
                预览PDF
              </button>
              <span className="text-xs text-slate-300 px-2">|</span>
              <button
                type="button"
                className="text-xs text-slate-500 hover:text-slate-900 underline"
                onClick={() => onRenameFolder(fo.name)}
              >
                重命名
              </button>
            </div>
          </div>
        ))}

        {items.map((it: any) => {
          const k = kindByName(it.name);
          return (
            <div key={it.objectName} className="border rounded-xl p-3 bg-white hover:border-blue-200 transition">
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={!!selected[it.objectName]}
                  onChange={(e) => setSelected((s) => ({ ...s, [it.objectName]: e.target.checked }))}
                  style={{ marginTop: 4 }}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {k === "image" ? <FileImage className="size-5 text-slate-500" /> : k === "pdf" ? <FileText className="size-5 text-slate-500" /> : <FileText className="size-5 text-slate-500" />}
                    <div className="font-medium text-slate-900 truncate" title={it.name}>
                      {it.name}
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-1" title={it.objectName}>
                    {it.objectName}
                  </div>
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="text-[10px] text-slate-400 whitespace-nowrap">
                  {it.lastModified ? new Date(it.lastModified).toLocaleString() : ""}
                </div>
                <div className="flex items-center gap-2">
                  {!!it.url && (
                    <a className="text-xs text-blue-600 hover:underline" href={it.url} target="_blank" rel="noreferrer">
                      预览
                    </a>
                  )}
                  {!!it.url && (
                    <a className="text-xs text-slate-500 hover:text-slate-900 underline" href={it.url} download>
                      下载
                    </a>
                  )}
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
              </div>
            </div>
          );
        })}

        {folders.length === 0 && items.length === 0 && (
          <div className="col-span-full border rounded-xl p-8 text-sm text-slate-500 bg-white">暂无文件</div>
        )}
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-500">共 {totalFiles} 个文件</div>
          <div className="text-xs text-slate-500">每页</div>
          <select
            className="border rounded px-2 py-1 text-xs"
            value={pageSize}
            onChange={(e) => {
              setPageSize(parseInt(e.target.value, 10) || 24);
              setPage(1);
            }}
          >
            {[12, 24, 48, 96].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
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

      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent className="sm:max-w-[640px] w-[90vw]">
          <DialogHeader>
            <DialogTitle>移动到</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <div className="text-sm text-slate-600 flex items-center gap-1 flex-wrap">
              <button type="button" className="hover:underline" onClick={() => setMoveBrowsePath("")}>首页</button>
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
              {!moveLoading &&
                moveFolders.map((fo: any) => (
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
              {!moveLoading && moveFolders.length === 0 && <div className="p-4 text-xs text-slate-500">此目录下暂无文件夹</div>}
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
    </div>
  );
}
