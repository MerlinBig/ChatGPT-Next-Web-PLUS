"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Folder } from "lucide-react";

type ListedFolder = { name: string; objectName: string; lastModified?: string | Date };
export type BrowseFileItem = { objectName: string; name: string; url?: string; size?: number; lastModified?: string | Date };

export default function ImageBrowseDialog({
  open,
  onOpenChange,
  onPickImages,
  title = "浏览图片目录",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onPickImages: (items: BrowseFileItem[]) => void;
  title?: string;
}) {
  const [path, setPath] = useState<string>("");
  const [folders, setFolders] = useState<ListedFolder[]>([]);
  const [items, setItems] = useState<BrowseFileItem[]>([]);
  const [keyword, setKeyword] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const [selectedFolder, setSelectedFolder] = useState<string>("");
  const [selectedFiles, setSelectedFiles] = useState<Record<string, boolean>>({});

  const fetchList = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (path) q.set("path", path);
      q.set("page", "1");
      q.set("pageSize", "200");
      const r = await fetch(`/api/report/images/list?${q.toString()}`);
      const j = await r.json();
      if (j.ok) {
        setFolders(j.folders || []);
        setItems(j.items || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setPath("");
    setKeyword("");
    setFolders([]);
    setItems([]);
    setSelectedFolder("");
    setSelectedFiles({});
    fetchList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    fetchList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, path]);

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

  const filteredFiles = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return items;
    return items.filter((it) => String(it.name || "").toLowerCase().includes(kw));
  }, [items, keyword]);

  const checkedFiles = useMemo(() => filteredFiles.filter((it) => selectedFiles[it.objectName]), [filteredFiles, selectedFiles]);

  const onToggleFile = (objectName: string, checked: boolean) => {
    setSelectedFolder("");
    setSelectedFiles((s) => ({ ...s, [objectName]: checked }));
  };

  const onPickFolder = (folderPath: string) => {
    setSelectedFiles({});
    setSelectedFolder(folderPath);
  };

  const confirmPick = async () => {
    if (selectedFolder) {
      try {
        const q = new URLSearchParams();
        q.set("path", selectedFolder);
        q.set("includePdf", "0");
        q.set("includeOther", "0");
        q.set("includeUrl", "1");
        const r = await fetch(`/api/report/images/list-all?${q.toString()}`);
        const j = await r.json();
        if (!r.ok || !j?.ok) throw new Error(j?.error || "展开文件夹失败");
        const list: BrowseFileItem[] = (j?.items || []).map((it: any) => ({
          objectName: it.objectName,
          name: it.relPath || it.name,
          url: it.url,
          size: it.size,
          lastModified: it.lastModified,
        }));
        onPickImages(list);
        onOpenChange(false);
        return;
      } catch (e: any) {
        alert(e?.message || "展开文件夹失败");
        return;
      }
    }

    onPickImages(checkedFiles);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[900px] w-[92vw]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {breadcrumbs.map((b, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="text-xs text-slate-600 hover:text-blue-600"
                  onClick={() => {
                    setSelectedFolder("");
                    setSelectedFiles({});
                    setPath(b.value);
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Input className="w-[260px]" placeholder="搜索文件名" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
              <Button variant="outline" onClick={fetchList} disabled={loading}>
                {loading ? "刷新中..." : "刷新"}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-[280px_1fr] gap-2">
            <div className="border rounded-lg overflow-hidden">
              <div className="px-3 py-2 text-xs text-slate-500 bg-slate-50 border-b">文件夹（可直接选择文件夹）</div>
              <div className="max-h-[52vh] overflow-auto">
                {folders.length === 0 && <div className="p-3 text-xs text-slate-500">无文件夹</div>}
                {folders.map((f: any) => (
                  <button
                    key={String(f.path || f.name)}
                    type="button"
                    className={
                      "w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 border-b last:border-b-0 " +
                      (selectedFolder === String(f.path || f.name) ? "bg-blue-50/60" : "")
                    }
                    onClick={() => onPickFolder(String(f.path || f.name))}
                    onDoubleClick={() => {
                      setSelectedFolder("");
                      setSelectedFiles({});
                      setPath(String(f.path || f.name));
                    }}
                    title="双击进入文件夹"
                  >
                    <Folder className="size-4 text-slate-500" />
                    <div className="truncate">{f.name || f.path}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="border rounded-lg overflow-hidden">
              <div className="px-3 py-2 text-xs text-slate-500 bg-slate-50 border-b">文件（可多选）</div>
              <div className="max-h-[52vh] overflow-auto divide-y">
                {filteredFiles.map((it) => (
                  <label key={it.objectName} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={!!selectedFiles[it.objectName]}
                      onChange={(e) => onToggleFile(it.objectName, e.target.checked)}
                    />
                    <div className="flex-1 overflow-hidden">
                      <div className="truncate text-sm" title={it.name}>
                        {it.name}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">{it.objectName}</div>
                    </div>
                    {!!it.url && (
                      <a className="text-xs text-blue-600 hover:underline" href={it.url} target="_blank" onClick={(e) => e.stopPropagation()}>
                        预览
                      </a>
                    )}
                    <div className="text-[10px] text-slate-500 whitespace-nowrap">
                      {it.lastModified ? new Date(it.lastModified).toLocaleString() : ""}
                    </div>
                  </label>
                ))}
                {filteredFiles.length === 0 && <div className="p-4 text-xs text-slate-500">无文件</div>}
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-500">
            已选：{selectedFolder ? `文件夹「${selectedFolder}」` : `${checkedFiles.length} 个文件`}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button className="bg-blue-600 hover:bg-blue-700" onClick={confirmPick} disabled={!selectedFolder && checkedFiles.length === 0}>
            使用所选
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
