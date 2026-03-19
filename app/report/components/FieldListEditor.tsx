"use client";
import { useMemo } from "react";
import { Input } from "@/components/ui/input";

export type FieldListEditorProps = {
  jsonObj: any;
  onRename: (oldPath: string, newPath: string) => void;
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

export default function FieldListEditor({ jsonObj, onRename }: FieldListEditorProps) {
  const paths = useMemo(() => listPaths(jsonObj), [jsonObj]);
  return (
    <div className="border rounded h-[50vh] overflow-auto p-2 space-y-2 text-sm">
      {paths.map((p) => (
        <div key={p} className="grid grid-cols-[220px_1fr] items-center gap-2">
          <div className="truncate text-gray-500" title={p}>{p}</div>
          <Input defaultValue={p} onBlur={(e)=>{ const v=e.target.value.trim(); if(v && v!==p) onRename(p, v); }} />
        </div>
      ))}
      {paths.length===0 && <div className="text-xs text-gray-500">无可编辑字段</div>}
    </div>
  );
}
