"use client";

import React, { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Upload, X, FileText, Loader2 } from "lucide-react";

export interface UploadedFile {
  fileName: string;
  mimeType: string;
  text: string;
  objectName: string;
  size: number;
}

interface FileUploaderProps {
  /** 应用标识，用于文件存储路径区分 */
  appName: string;
  /** 允许的文件类型，如 ".pdf,.docx,.txt" */
  accept?: string;
  /** 是否支持多文件 */
  multiple?: boolean;
  /** 上传成功回调 */
  onUpload?: (files: UploadedFile[]) => void;
  /** 自定义类名 */
  className?: string;
}

export default function FileUploader({
  appName,
  accept = ".pdf,.docx,.txt,.csv,.xlsx,.md",
  multiple = true,
  onUpload,
  className = "",
}: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [dragOver, setDragOver] = useState(false);

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const arr = Array.from(fileList);
      if (!arr.length) return;

      setUploading(true);
      const results: UploadedFile[] = [];

      for (const file of arr) {
        try {
          const formData = new FormData();
          formData.append("file", file);
          formData.append("appName", appName);

          const resp = await fetch("/api/agent/upload", {
            method: "POST",
            body: formData,
          });
          const data = await resp.json();
          if (data.ok && data.file) {
            results.push(data.file);
          }
        } catch (e) {
          console.error("Upload failed:", file.name, e);
        }
      }

      setFiles((prev) => [...prev, ...results]);
      onUpload?.(results);
      setUploading(false);
    },
    [appName, onUpload],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      handleFiles(e.dataTransfer.files);
    },
    [handleFiles],
  );

  const removeFile = (idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className={className}>
      <div
        className={`
          border-2 border-dashed rounded-lg p-6 text-center transition-colors cursor-pointer
          ${dragOver ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-gray-400"}
        `}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => e.target.files && handleFiles(e.target.files)}
        />
        {uploading ? (
          <div className="flex items-center justify-center gap-2 text-gray-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>正在上传和解析...</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-gray-500">
            <Upload className="h-8 w-8" />
            <span className="text-sm">拖拽文件到这里，或点击选择文件</span>
            <span className="text-xs text-gray-400">
              支持 PDF、DOCX、TXT、CSV、XLSX、MD
            </span>
          </div>
        )}
      </div>

      {files.length > 0 && (
        <div className="mt-3 space-y-2">
          {files.map((f, i) => (
            <div
              key={f.objectName + i}
              className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-md text-sm"
            >
              <FileText className="h-4 w-4 text-gray-400 shrink-0" />
              <span className="truncate flex-1">{f.fileName}</span>
              <span className="text-gray-400 text-xs shrink-0">
                {(f.size / 1024).toFixed(1)}KB
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={(e) => {
                  e.stopPropagation();
                  removeFile(i);
                }}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
