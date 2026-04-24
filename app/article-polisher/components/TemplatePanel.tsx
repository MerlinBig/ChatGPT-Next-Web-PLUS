"use client";

import React, { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  FileText,
  Upload,
  Trash2,
  ChevronDown,
  ChevronRight,
  Eye,
} from "lucide-react";

export interface Template {
  id: string;
  name: string;
  text: string;
}

interface TemplatePanelProps {
  templates: Template[];
  selectedId: string | null;
  onAdd: (template: Omit<Template, "id">) => void;
  onDelete: (id: string) => void;
  onSelect: (id: string | null) => void;
  uploading?: boolean;
}

export default function TemplatePanel({
  templates,
  selectedId,
  onAdd,
  onDelete,
  onSelect,
  uploading,
}: TemplatePanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const selectedTemplate = templates.find((t) => t.id === selectedId);
  const previewTemplate = templates.find((t) => t.id === previewId);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/article-polisher/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (data.ok) {
        onAdd({ name: data.fileName || file.name, text: data.text });
      }
    } catch (err) {
      console.error("[TemplatePanel] upload error", err);
    }

    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="border rounded-lg bg-gray-50/50">
      {/* Header */}
      <button
        className="flex items-center justify-between w-full px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-t-lg transition-colors"
        onClick={() => setCollapsed(!collapsed)}
      >
        <span className="flex items-center gap-1.5">
          <FileText className="h-4 w-4" />
          参照模板
          {templates.length > 0 && (
            <span className="text-xs text-gray-400">({templates.length})</span>
          )}
        </span>
        {collapsed ? (
          <ChevronRight className="h-4 w-4" />
        ) : (
          <ChevronDown className="h-4 w-4" />
        )}
      </button>

      {!collapsed && (
        <div className="px-3 pb-3 space-y-2">
          {/* Upload button */}
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".docx,.pdf,.txt,.md"
            onChange={handleFileChange}
          />
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            <Upload className="h-3.5 w-3.5 mr-1.5" />
            上传模板
          </Button>

          {/* Template list */}
          {templates.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-2">
              暂无模板，请上传参照文章
            </p>
          ) : (
            <div className="space-y-1.5">
              {templates.map((tpl) => {
                const isSelected = tpl.id === selectedId;
                return (
                  <div
                    key={tpl.id}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-md text-sm cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-blue-50 border border-blue-200"
                        : "bg-white border border-gray-200 hover:border-gray-300"
                    }`}
                    onClick={() => onSelect(isSelected ? null : tpl.id)}
                  >
                    <FileText className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
                    <span className="flex-1 truncate text-xs">{tpl.name}</span>
                    <button
                      className="p-0.5 rounded hover:bg-gray-100 text-gray-400 hover:text-blue-500"
                      title="预览"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewId(previewId === tpl.id ? null : tpl.id);
                      }}
                    >
                      <Eye className="h-3 w-3" />
                    </button>
                    <button
                      className="p-0.5 rounded hover:bg-red-50 text-gray-400 hover:text-red-500"
                      title="删除"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(tpl.id);
                      }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Preview area */}
          {previewTemplate && (
            <div className="border rounded-md bg-white">
              <div className="px-2.5 py-1.5 border-b bg-gray-50 flex items-center justify-between">
                <span className="text-xs font-medium text-gray-600 truncate">
                  {previewTemplate.name}
                </span>
                <button
                  className="text-xs text-gray-400 hover:text-gray-600"
                  onClick={() => setPreviewId(null)}
                >
                  关闭
                </button>
              </div>
              <ScrollArea className="h-32">
                <pre className="p-2.5 text-xs text-gray-600 whitespace-pre-wrap leading-relaxed">
                  {previewTemplate.text.slice(0, 2000)}
                  {previewTemplate.text.length > 2000 && "\n..."}
                </pre>
              </ScrollArea>
            </div>
          )}

          {/* Selected indicator */}
          {selectedTemplate && !previewTemplate && (
            <p className="text-xs text-blue-600">
              已选择：{selectedTemplate.name}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
