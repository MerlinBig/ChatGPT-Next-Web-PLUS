"use client";

import { Button } from "@/components/ui/button";
import { Copy, Save } from "lucide-react";

export default function ReportToolbar({
  title,
  disabled,
  actionLoading,
  onSave,
  onOpenSaveAs,
  onGenerate,
  onOpenKnowledgeBase,
  onOpenOutputs,
}: {
  title: string;
  disabled: { save: boolean; saveAs: boolean; generate: boolean };
  actionLoading: "save" | "saveAs" | "generate" | null;
  onSave: () => void;
  onOpenSaveAs: () => void;
  onGenerate: () => void;
  onOpenKnowledgeBase: () => void;
  onOpenOutputs: () => void;
}) {
  return (
    <div className="sticky top-0 z-30 px-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="font-semibold text-slate-900 truncate text-2xl">
            {title}
          </div>
          <div className="h-6 w-px bg-slate-200" />
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-slate-700 hover:bg-slate-100"
              onClick={onSave}
              disabled={disabled.save || actionLoading !== null}
              aria-label="保存"
              title={actionLoading === "save" ? "保存中..." : "保存"}
            >
              <Save className="size-4" />
              <span className="ml-1 text-xs">保存</span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-slate-700 hover:bg-slate-100"
              onClick={onOpenSaveAs}
              disabled={disabled.saveAs || actionLoading !== null}
              aria-label="另存为"
              title={actionLoading === "saveAs" ? "另存中..." : "另存为"}
            >
              <Copy className="size-4" />
              <span className="ml-1 text-xs">另存为</span>
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <Button
            variant="outline"
            className="border-blue-200 text-blue-700 hover:bg-blue-50"
            onClick={onOpenKnowledgeBase}
          >
            参数预设
          </Button>
          <Button
            className="bg-blue-600 hover:bg-blue-700 text-white"
            onClick={onGenerate}
            disabled={disabled.generate || actionLoading !== null}
          >
            {actionLoading === "generate" ? "生成中..." : "生成报告"}
          </Button>
          <Button
            variant="outline"
            className="border-slate-200 text-slate-700 hover:bg-slate-50"
            onClick={onOpenOutputs}
          >
            输出记录
          </Button>
        </div>
      </div>
    </div>
  );
}
