"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight, FileText } from "lucide-react";

interface SourceCardProps {
  fileName: string;
  chunkIndex: number;
  text: string;
  query?: string;
}

/** 高亮查询词 */
function highlightText(text: string, query?: string): React.ReactNode {
  if (!query) return text;

  // 将查询拆成 2-4 字的片段用于匹配
  const terms = new Set<string>();
  const chars = [...query.replace(/\s+/g, "")];
  for (let n = 2; n <= Math.min(4, chars.length); n++) {
    for (let i = 0; i <= chars.length - n; i++) {
      terms.add(chars.slice(i, i + n).join(""));
    }
  }

  if (terms.size === 0) return text;

  const pattern = [...terms]
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const regex = new RegExp(`(${pattern})`, "g");

  const parts = text.split(regex);
  return parts.map((part, i) =>
    regex.test(part) ? (
      <mark key={i} className="bg-yellow-200 rounded px-0.5">
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

export default function SourceCard({
  fileName,
  chunkIndex,
  text,
  query,
}: SourceCardProps) {
  const [expanded, setExpanded] = useState(false);
  const excerpt = text.length > 100 ? text.slice(0, 100) + "..." : text;

  return (
    <div className="border border-gray-200 rounded-lg bg-gray-50 text-sm">
      <button
        type="button"
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-gray-100 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-400" />
        )}
        <FileText className="h-3.5 w-3.5 shrink-0 text-blue-500" />
        <span className="font-medium text-gray-700 truncate">
          {fileName}
        </span>
        <span className="text-xs text-gray-400 shrink-0">
          第{chunkIndex + 1}段
        </span>
      </button>
      {expanded && (
        <div className="px-3 pb-3 text-xs text-gray-600 leading-relaxed whitespace-pre-wrap border-t border-gray-200 pt-2">
          {highlightText(text, query)}
        </div>
      )}
      {!expanded && (
        <div className="px-3 pb-2 text-xs text-gray-400 truncate">
          {excerpt}
        </div>
      )}
    </div>
  );
}
