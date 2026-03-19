"use client";

import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { ReportOutputItem } from "../hooks/useReportWorkbench";

export default function OutputRecordsDialog({
  open,
  onOpenChange,
  outputs,
  onRefresh,
  onDownload,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  outputs: ReportOutputItem[];
  onRefresh: () => void;
  onDownload: (o: ReportOutputItem) => void;
  onDelete: (o: ReportOutputItem) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[980px] w-[92vw] max-h-[85vh] overflow-hidden">
        <DialogHeader>
          <DialogTitle>输出记录</DialogTitle>
        </DialogHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs text-slate-500">共 {outputs.length} 条</div>
          <Button size="sm" variant="outline" onClick={onRefresh}>
            刷新
          </Button>
        </div>
        <div className="mt-2 border border-slate-200 rounded-lg overflow-auto max-h-[65vh] divide-y">
          {outputs.map((o) => (
            <div key={o._id} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{(o.templateName || "report") + " 输出"}</div>
                <div className="text-xs text-slate-500 truncate" title={o.outputPath}>
                  {o.outputPath}
                </div>
                <div className="text-[10px] text-slate-400 truncate">{new Date(o.createdAt || "").toLocaleString()}</div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => onDownload(o)}>
                  下载
                </Button>
                <Button size="sm" variant="outline" className="h-7 px-2 text-red-600 border-red-200 hover:bg-red-50" onClick={() => onDelete(o)}>
                  删除
                </Button>
              </div>
            </div>
          ))}
          {outputs.length === 0 && <div className="p-6 text-xs text-slate-500">暂无输出</div>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
