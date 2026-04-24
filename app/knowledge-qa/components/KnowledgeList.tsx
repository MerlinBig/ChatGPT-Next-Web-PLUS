"use client";

import React, {
  useCallback,
  useEffect,
  useState,
  forwardRef,
  useImperativeHandle,
} from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileText, Trash2, Loader2 } from "lucide-react";

interface DocItem {
  _id: string;
  fileName: string;
  chunkCount?: number;
  charCount?: number;
  createdAt: string;
}

export interface KnowledgeListHandle {
  refresh: () => void;
}

const KnowledgeList = forwardRef<KnowledgeListHandle>(function KnowledgeList(
  _props,
  ref,
) {
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/knowledge-qa/documents");
      const data = await res.json();
      if (data.ok && data.docs) {
        setDocs(data.docs);
      }
    } catch (e) {
      console.error("Failed to fetch docs:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useImperativeHandle(ref, () => ({ refresh: fetchDocs }), [fetchDocs]);

  useEffect(() => {
    fetchDocs();
  }, [fetchDocs]);

  const handleDelete = async (id: string) => {
    if (!confirm("确定删除该文档及其所有知识块？")) return;
    setDeleting(id);
    try {
      const res = await fetch(`/api/knowledge-qa/documents/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.ok) {
        setDocs((prev) => prev.filter((d) => d._id !== id));
      }
    } catch (e) {
      console.error("Delete failed:", e);
    } finally {
      setDeleting(null);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <ScrollArea className="flex-1">
      {loading && docs.length === 0 && (
        <div className="flex items-center justify-center py-8 text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin mr-2" />
          加载中...
        </div>
      )}
      {!loading && docs.length === 0 && (
        <div className="text-center py-8 text-gray-400 text-sm">
          暂无文档，请上传文件
        </div>
      )}
      <div className="space-y-1 p-1">
        {docs.map((doc) => (
          <div
            key={doc._id}
            className="flex items-start gap-2 px-2 py-2 rounded-md hover:bg-gray-100 group"
          >
            <FileText className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium truncate" title={doc.fileName}>
                {doc.fileName}
              </div>
              <div className="text-xs text-gray-400 flex items-center gap-2">
                <span>{doc.chunkCount ?? 0} 块</span>
                <span>{formatDate(doc.createdAt)}</span>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
              disabled={deleting === doc._id}
              onClick={() => handleDelete(doc._id)}
            >
              {deleting === doc._id ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Trash2 className="h-3 w-3 text-red-500" />
              )}
            </Button>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
});

export default KnowledgeList;
