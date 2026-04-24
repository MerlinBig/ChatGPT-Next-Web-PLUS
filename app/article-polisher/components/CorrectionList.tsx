"use client";

import React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Check, X } from "lucide-react";

interface CorrectionItem {
  id: string;
  offset: number;
  length: number;
  original: string;
  corrected: string;
  type: "typo" | "grammar" | "style" | "redundancy";
}

interface CorrectionListProps {
  corrections: CorrectionItem[];
  activeId?: string | null;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onAcceptAll: () => void;
  onClick?: (id: string) => void;
}

const typeBadgeConfig: Record<
  string,
  { label: string; className: string }
> = {
  typo: { label: "错别字", className: "bg-red-100 text-red-700 border-red-200" },
  grammar: { label: "语法", className: "bg-yellow-100 text-yellow-700 border-yellow-200" },
  style: { label: "风格", className: "bg-blue-100 text-blue-700 border-blue-200" },
  redundancy: { label: "冗余", className: "bg-gray-100 text-gray-600 border-gray-200" },
};

export default function CorrectionList({
  corrections,
  activeId,
  onAccept,
  onReject,
  onAcceptAll,
  onClick,
}: CorrectionListProps) {
  if (corrections.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">
          共 {corrections.length} 处问题
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs"
          onClick={onAcceptAll}
        >
          <Check className="h-3.5 w-3.5 mr-1" />
          全部接受
        </Button>
      </div>

      <div className="space-y-1.5">
        {corrections.map((correction) => {
          const config = typeBadgeConfig[correction.type] ?? typeBadgeConfig.typo;
          const isActive = activeId === correction.id;

          return (
            <div
              key={correction.id}
              className={`border rounded-lg p-2.5 text-sm space-y-1 cursor-pointer transition-all ${
                isActive
                  ? "bg-blue-50 border-blue-300 ring-1 ring-blue-200"
                  : "bg-white hover:bg-slate-50 hover:border-blue-200"
              }`}
              onClick={() => onClick?.(correction.id)}
            >
              <div className="flex items-center justify-between">
                <Badge
                  variant="outline"
                  className={config.className}
                >
                  {config.label}
                </Badge>
                <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    className="p-1 rounded hover:bg-green-50 text-green-600"
                    title="接受"
                    onClick={() => onAccept(correction.id)}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    className="p-1 rounded hover:bg-red-50 text-red-500"
                    title="忽略"
                    onClick={() => onReject(correction.id)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="line-through text-red-500">
                  {correction.original}
                </span>
                <span className="text-gray-400">&rarr;</span>
                <span className="text-green-600 font-medium">
                  {correction.corrected}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
