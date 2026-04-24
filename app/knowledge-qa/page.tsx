"use client";

import React, { useCallback, useRef } from "react";
import FileUploader from "@/components/agent/FileUploader";
import type { UploadedFile } from "@/components/agent/FileUploader";
import KnowledgeList from "./components/KnowledgeList";
import type { KnowledgeListHandle } from "./components/KnowledgeList";
import ChatPanel from "./components/ChatPanel";
import { BookOpen } from "lucide-react";

export default function KnowledgeQAPage() {
  const listRef = useRef<KnowledgeListHandle>(null);

  const handleFileUploaded = useCallback(async (files: UploadedFile[]) => {
    // 对每个上传成功的文件，调用知识库文档导入接口
    for (const file of files) {
      try {
        await fetch("/api/knowledge-qa/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: file.fileName,
            text: file.text,
            objectName: file.objectName,
            size: file.size,
          }),
        });
      } catch (e) {
        console.error("Failed to ingest document:", file.fileName, e);
      }
    }
    // 刷新文档列表
    listRef.current?.refresh();
  }, []);

  return (
    <div className="flex flex-col w-full h-dvh min-h-0 overflow-hidden bg-slate-50">
      {/* 顶部标题栏 */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-slate-200 bg-white/80 backdrop-blur shrink-0">
        <BookOpen className="h-5 w-5 text-blue-600" />
        <h1 className="text-lg font-semibold text-slate-900">知识问答</h1>
        <span className="text-sm text-slate-400">
          上传文档，基于知识库进行智能问答
        </span>
      </div>

      {/* 主体区域 */}
      <div className="flex flex-1 min-h-0">
        {/* 左侧边栏 */}
        <div className="w-[280px] shrink-0 flex flex-col border-r border-slate-200 bg-white">
          <div className="p-3 border-b border-slate-100">
            <FileUploader
              appName="knowledge-qa"
              onUpload={handleFileUploaded}
            />
          </div>
          <KnowledgeList ref={listRef} />
        </div>

        {/* 右侧聊天区 */}
        <div className="flex-1 min-w-0">
          <ChatPanel />
        </div>
      </div>
    </div>
  );
}
