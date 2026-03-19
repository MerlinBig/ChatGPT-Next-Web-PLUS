"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Download, MoreHorizontal, Plus, Upload } from "lucide-react";
import type { ReportTemplateItem } from "../hooks/useReportWorkbench";

export default function TemplateSidebar({
  items,
  activeId,
  onSelect,
  onOpenUploadParse,
  onOpenCreateNew,
  onEdit,
  onExport,
  onDelete,
}: {
  items: ReportTemplateItem[];
  activeId: string | null;
  onSelect: (it: ReportTemplateItem) => void;
  onOpenUploadParse: () => void;
  onOpenCreateNew: () => void;
  onEdit: (it: ReportTemplateItem) => void | Promise<void>;
  onExport: (it: ReportTemplateItem) => void | Promise<void>;
  onDelete: (it: ReportTemplateItem) => void | Promise<void>;
}) {
  const fmt = (d: string | undefined) => {
    try {
      if (!d) return "";
      return new Date(d).toLocaleString();
    } catch {
      return d || "";
    }
  };

  return (
    <div className="bg-white/80 backdrop-blur rounded-xl border border-slate-200 shadow-sm flex flex-col min-h-0">
      <div className="flex items-center justify-between mb-2 px-3 pt-3">
        <div className="font-medium text-slate-900">模板库</div>
        <div className="flex items-center gap-0">
          <Button
            variant="outline"
            className="py-1 px-2.5 border-none shadow-none text-slate-700 hover:bg-slate-50 text-xs"
            onClick={onOpenUploadParse}
          >
            <Upload className="size-3" />
            导入
          </Button>
          <Button
            variant="outline"
            className="py-1 px-2.5 border-none shadow-none text-slate-700 hover:bg-slate-50 text-xs"
            onClick={onOpenCreateNew}
          >
            <Plus className="size-3" />
            在线占位标注
          </Button>
        </div>
      </div>
      <div className="h-px bg-slate-100" />
      <div className="mt-3 overflow-auto flex-1 space-y-2 px-3 pt-2 pb-3">
        {items.map((it) => (
          <div
            key={it._id}
            className={`group relative rounded-lg border px-3 py-2.5 transition-all ${
              activeId === it._id
                ? "bg-gradient-to-br from-blue-50/80 to-indigo-50/50 border-blue-200 ring-1 ring-blue-200 shadow-sm"
                : "bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm hover:bg-slate-50/40"
            }`}
          >
            <button
              type="button"
              className="block text-left w-full cursor-pointer overflow-hidden"
              onClick={() => onSelect(it)}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div
                    className="text-sm font-semibold text-slate-900 truncate"
                    title={it.name}
                  >
                    {it.name}
                  </div>
                  <div
                    className="mt-1 text-[12px] text-slate-500 truncate"
                    title={it.description || it.template}
                  >
                    {it.description || it.template}
                  </div>
                </div>
                <div className="text-[11px] text-slate-400 flex-shrink-0">
                  {fmt(it.updatedAt || it.createdAt)}
                </div>
              </div>
            </button>

            <div className="absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 transition">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 px-0 rounded-lg text-slate-600 hover:bg-slate-100"
                    onClick={(e) => e.stopPropagation()}
                    aria-label="更多操作"
                    title="更多"
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  onClick={(e) => e.stopPropagation()}
                >
                  <DropdownMenuItem onClick={() => onExport(it)}>
                    <Download className="size-4" />
                    导出
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onEdit(it)}>
                    编辑
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => onDelete(it)}
                  >
                    删除
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        ))}
        {items.length === 0 && (
          <div className="text-xs text-slate-500">
            暂无模板，请点击右上“导入”导入模板
          </div>
        )}
      </div>
    </div>
  );
}
