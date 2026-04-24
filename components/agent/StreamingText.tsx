"use client";

import React from "react";
import { Loader2 } from "lucide-react";

interface StreamingTextProps {
  /** 已接收到的文本内容 */
  text: string;
  /** 是否仍在加载 */
  loading?: boolean;
  className?: string;
}

/**
 * 流式文本渲染组件
 * 简单渲染 AI 流式输出的文本，支持基本换行处理
 */
export default function StreamingText({
  text,
  loading = false,
  className = "",
}: StreamingTextProps) {
  if (!text && !loading) return null;

  return (
    <div className={`prose prose-sm max-w-none ${className}`}>
      {text.split("\n").map((line, i) => (
        <React.Fragment key={i}>
          {line}
          {i < text.split("\n").length - 1 && <br />}
        </React.Fragment>
      ))}
      {loading && (
        <span className="inline-flex items-center ml-1">
          <Loader2 className="h-3 w-3 animate-spin text-gray-400" />
        </span>
      )}
    </div>
  );
}
