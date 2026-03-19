"use client";
import { useState, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  jsonObj: any;
  onApply: (next: any) => void;
};

function listPaths(obj: any, base = ""): string[] {
  const paths: string[] = [];
  if (obj && typeof obj === "object") {
    if (Array.isArray(obj)) return paths;
    for (const k of Object.keys(obj)) {
      const p = base ? `${base}.${k}` : k;
      paths.push(p);
      paths.push(...listPaths(obj[k], p));
    }
  }
  return paths;
}

export default function SchemaEditorDialog({ open, onOpenChange, jsonObj, onApply }: Props) {
  const [oldPath, setOldPath] = useState("");
  const [newPath, setNewPath] = useState("");
  const allPaths = useMemo(() => listPaths(jsonObj), [jsonObj]);

  function getByPath(o: any, path: string) {
    const parts = path.split(".").filter(Boolean);
    let cur = o;
    for (const p of parts) {
      if (cur == null || typeof cur !== "object") return undefined;
      cur = cur[p];
    }
    return cur;
  }
  function setByPath(o: any, path: string, val: any) {
    const parts = path.split(".").filter(Boolean);
    let cur = o;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!cur[p] || typeof cur[p] !== "object") cur[p] = {};
      cur = cur[p];
    }
    cur[parts[parts.length - 1]] = val;
  }
  function delByPath(o: any, path: string) {
    const parts = path.split(".").filter(Boolean);
    let cur = o;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!cur[p] || typeof cur[p] !== "object") return;
      cur = cur[p];
    }
    delete cur[parts[parts.length - 1]];
  }

  function handleApplyRename() {
    if (!oldPath || !newPath) return;
    const cloned = JSON.parse(JSON.stringify(jsonObj || {}));
    const val = getByPath(cloned, oldPath);
    if (typeof val === "undefined") return;
    delByPath(cloned, oldPath);
    setByPath(cloned, newPath, val);
    onApply(cloned);
    setOldPath("");
    setNewPath("");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[840px]">
        <DialogHeader>
          <DialogTitle>编辑字段结构</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4 min-h-[360px]">
          <div className="border rounded p-2 overflow-auto text-sm">
            {allPaths.map(p => (
              <div key={p} className="flex items-center justify-between gap-2 py-1">
                <div className="truncate" title={p}>{p}</div>
                <Button size="sm" className="h-7 px-2" onClick={() => setOldPath(p)}>选为旧路径</Button>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <div className="text-sm">旧路径</div>
            <Input value={oldPath} onChange={e=>setOldPath(e.target.value)} placeholder="如 appendix3-4.text.授权代表姓名" />
            <div className="text-sm">新路径</div>
            <Input value={newPath} onChange={e=>setNewPath(e.target.value)} placeholder="如 appendix3-4.text.授权代表姓名2" />
            <div className="pt-2 flex gap-2">
              <Button className="bg-blue-600 hover:bg-blue-700" onClick={handleApplyRename}>应用</Button>
              <Button variant="outline" onClick={()=>onOpenChange(false)}>取消</Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
