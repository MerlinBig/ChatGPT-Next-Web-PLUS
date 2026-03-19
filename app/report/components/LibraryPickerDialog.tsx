"use client";
import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type LibraryItem = { objectName: string; name: string; url?: string; size?: number; lastModified?: string | Date };

export default function LibraryPickerDialog({
  open,
  onOpenChange,
  onConfirm,
  title = "从库中选择文件",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onConfirm: (items: LibraryItem[]) => void;
  title?: string;
}) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(false);

  const fetchList = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/report/images/list?page=1&pageSize=50");
      const j = await r.json();
      if (j.ok) setItems(j.items || []);
    } finally { setLoading(false); }
  };

  useEffect(() => { if (open) fetchList(); }, [open]);

  // Clear selections and search keyword each time dialog opens
  useEffect(() => {
    if (open) {
      setSelected({});
      setKeyword("");
    }
  }, [open]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return items;
    return items.filter(it => it.name.toLowerCase().includes(kw));
  }, [items, keyword]);

  const checked = useMemo(() => filtered.filter(i => selected[i.objectName]), [filtered, selected]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[720px] w-[90vw]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Input placeholder="搜索文件名" value={keyword} onChange={e=>setKeyword(e.target.value)} />
            <Button variant="outline" onClick={fetchList} disabled={loading}>{loading?"刷新中...":"刷新"}</Button>
          </div>
          <div className="border rounded max-h-[50vh] overflow-auto divide-y">
            {filtered.map(it => (
              <label key={it.objectName} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-gray-50">
                <input type="checkbox" checked={!!selected[it.objectName]} onChange={e=> setSelected(s=> ({...s, [it.objectName]: e.target.checked}))} />
                <div className="flex-1 overflow-hidden">
                  <div className="truncate text-sm" title={it.name}>{it.name}</div>
                  <div className="text-[10px] text-gray-400 truncate">{it.objectName}</div>
                </div>
                <div className="text-[10px] text-gray-500 whitespace-nowrap">{it.lastModified? new Date(it.lastModified).toLocaleString():''}</div>
              </label>
            ))}
            {filtered.length===0 && <div className="p-4 text-xs text-gray-500">无文件</div>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={()=>onOpenChange(false)}>取消</Button>
          <Button className="bg-blue-600 hover:bg-blue-700" onClick={()=>{ onConfirm(checked); onOpenChange(false); }}>添加所选</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
