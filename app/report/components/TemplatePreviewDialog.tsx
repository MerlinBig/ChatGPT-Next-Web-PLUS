"use client";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  templatePath?: string;
};

export default function TemplatePreviewDialog({ open, onOpenChange, templatePath }: Props) {
  const [src, setSrc] = useState<string>("");
  const [fileUrl, setFileUrl] = useState<string>("");
  const [err, setErr] = useState<string>("");

  const isPublicHttps = useMemo(() => {
    try {
      const u = new URL(fileUrl);
      const host = u.hostname;
      const isLocal = ["localhost", "127.0.0.1"].includes(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
      return u.protocol === "https:" && !isLocal;
    } catch { return false; }
  }, [fileUrl]);

  useEffect(() => {
    async function load() {
      if (!templatePath) { setSrc(""); return; }
      try {
        const r = await fetch(`/api/report/template-preview?path=${encodeURIComponent(templatePath)}`);
        const j = await r.json();
        if (j.ok && j.url) {
          setFileUrl(j.url);
          // 优先 Office，若非公网 https 则用 Google viewer；都不行则仅提供下载
          if (j.url && isPublicHttps) {
            setSrc(`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(j.url)}`);
          } else if (j.url) {
            setSrc(`https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(j.url)}`);
          } else {
            setSrc("");
          }
          setErr("");
        }
      } catch (e:any) {
        setErr(e?.message || "预览加载失败");
      }
    }
    if (open) load();
  }, [open, templatePath, isPublicHttps]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[1024px] h-[80vh]">
        <DialogHeader>
          <DialogTitle>模板预览</DialogTitle>
        </DialogHeader>
        {src ? (
          <iframe src={src} className="w-full h-full border rounded" onError={()=>setErr("iframe 预览失败")}/>
        ) : (
          <div className="text-sm text-gray-500 flex flex-col gap-2">
            <div>无法加载预览{err?`：${err}`:""}</div>
            {fileUrl && (
              <div className="flex items-center gap-2">
                <Button asChild size="sm" className="h-8">
                  <a href={fileUrl} target="_blank" rel="noreferrer">打开/下载模板</a>
                </Button>
                {!isPublicHttps && <span className="text-xs text-gray-500">提示：在线预览要求公网 HTTPS 可访问链接</span>}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
