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
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Check, RotateCcw } from "lucide-react";

interface RewriteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedText: string;
  onApply: (rewrittenText: string) => void;
}

export default function RewriteDialog({
  open,
  onOpenChange,
  selectedText,
  onApply,
}: RewriteDialogProps) {
  const [instruction, setInstruction] = useState("");
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRewrite = async () => {
    if (!selectedText.trim()) return;

    setLoading(true);
    setResult("");

    try {
      const res = await fetch("/api/article-polisher/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: selectedText,
          instruction: instruction.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (data.ok && data.rewritten) {
        setResult(data.rewritten);
      }
    } catch (err) {
      console.error("[RewriteDialog] error", err);
    } finally {
      setLoading(false);
    }
  };

  const handleApply = () => {
    if (result) {
      onApply(result);
      onOpenChange(false);
      setInstruction("");
      setResult("");
    }
  };

  const handleClose = (open: boolean) => {
    if (!open) {
      setInstruction("");
      setResult("");
    }
    onOpenChange(open);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>重写选中文本</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Original text */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">
              选中的原文
            </label>
            <div className="p-3 rounded-md bg-gray-50 border text-sm text-gray-600 max-h-32 overflow-y-auto whitespace-pre-wrap">
              {selectedText}
            </div>
          </div>

          {/* Instruction */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">
              改写要求（可选）
            </label>
            <Textarea
              placeholder="例如：使语气更正式、精简表述、改为被动语态..."
              rows={2}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              disabled={loading}
            />
          </div>

          {/* Result */}
          {result && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-green-700">
                改写结果
              </label>
              <div className="p-3 rounded-md bg-green-50 border border-green-200 text-sm text-gray-800 max-h-40 overflow-y-auto whitespace-pre-wrap">
                {result}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => handleClose(false)}
            disabled={loading}
          >
            取消
          </Button>

          {result ? (
            <>
              <Button
                variant="outline"
                onClick={handleRewrite}
                disabled={loading}
              >
                <RotateCcw className="h-4 w-4 mr-1" />
                重新生成
              </Button>
              <Button onClick={handleApply}>
                <Check className="h-4 w-4 mr-1" />
                应用改写
              </Button>
            </>
          ) : (
            <Button
              onClick={handleRewrite}
              disabled={loading || !selectedText.trim()}
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                  改写中...
                </>
              ) : (
                "开始改写"
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
