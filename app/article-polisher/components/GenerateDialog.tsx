"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";

interface GenerateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGenerate: (text: string) => void;
}

const STYLE_OPTIONS = [
  { value: "政务", label: "政务公文" },
  { value: "周报", label: "工作周报" },
  { value: "通知", label: "通知公告" },
  { value: "总结", label: "工作总结" },
];

export default function GenerateDialog({
  open,
  onOpenChange,
  onGenerate,
}: GenerateDialogProps) {
  const [topic, setTopic] = useState("");
  const [style, setStyle] = useState("政务");
  const [keyPoints, setKeyPoints] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGenerate = async () => {
    if (!topic.trim()) return;

    setLoading(true);
    try {
      const res = await fetch("/api/article-polisher/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: topic.trim(),
          style,
          keyPoints: keyPoints.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (data.ok && data.article) {
        onGenerate(data.article);
        onOpenChange(false);
        setTopic("");
        setKeyPoints("");
      }
    } catch (err) {
      console.error("[GenerateDialog] error", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>AI 生成文章</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">
              文章主题
            </label>
            <Input
              placeholder="请输入文章主题..."
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">
              文章风格
            </label>
            <Select value={style} onValueChange={setStyle}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STYLE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">
              关键要点（可选）
            </label>
            <Textarea
              placeholder="每行一个要点，AI 将围绕这些要点展开..."
              rows={4}
              value={keyPoints}
              onChange={(e) => setKeyPoints(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            取消
          </Button>
          <Button
            onClick={handleGenerate}
            disabled={loading || !topic.trim()}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                生成中...
              </>
            ) : (
              "生成文章"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
