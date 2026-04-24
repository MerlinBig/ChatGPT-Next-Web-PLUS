"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Upload,
  Loader2,
  Languages,
  GitCompareArrows,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Plus,
  Info,
  Download,
  ChevronRight,
} from "lucide-react";
import PolishEditor from "./components/PolishEditor";
import type { PolishEditorHandle } from "./components/PolishEditor";
import CorrectionList from "./components/CorrectionList";
import TemplatePanel from "./components/TemplatePanel";
import type { Template } from "./components/TemplatePanel";
import type { CorrectionInput } from "@/app/lib/editor/corrections";

/* ---------- types ---------- */

interface CorrectionWithId extends CorrectionInput {
  id: string;
}

interface ChapterResult {
  heading: string;
  status: "match" | "missing" | "extra" | "mismatch";
  suggestion: string;
  articleRaw?: string;
}

type TabKey = "chapter" | "grammar";

/* ---------- localStorage helpers ---------- */

const TEMPLATES_KEY = "article-polisher-templates";

function loadTemplates(): Template[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(TEMPLATES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveTemplates(templates: Template[]) {
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify(templates));
}

/* ---------- page component ---------- */

export default function ArticlePolisherPage() {
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const uploadedFileRef = useRef<File | null>(null);

  const [corrections, setCorrections] = useState<CorrectionWithId[]>([]);
  const correctionIdCounter = useRef(0);

  const [running, setRunning] = useState<string | null>(null);

  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    null
  );

  const [chapterResults, setChapterResults] = useState<ChapterResult[] | null>(
    null
  );
  const [chapterSummary, setChapterSummary] = useState("");
  const [activeChapter, setActiveChapter] = useState<string | null>(null);
  const [activeCorrection, setActiveCorrection] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>("chapter");

  const editorRef = useRef<PolishEditorHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Track template loaded state for auto-run
  const templateLoadedRef = useRef(false);

  const wordCount = content.replace(/\s/g, "").length;
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);

  // Load templates / default template
  useEffect(() => {
    const saved = loadTemplates();
    setTemplates(saved);

    if (saved.length === 0) {
      fetch("/api/article-polisher/default-template")
        .then((res) => res.json())
        .then((data) => {
          if (data.ok && data.text) {
            const defaultTpl: Template = {
              id: "tpl-default",
              name: data.fileName || "默认模板",
              text: data.text,
            };
            setTemplates([defaultTpl]);
            setSelectedTemplateId(defaultTpl.id);
            templateLoadedRef.current = true;
          }
        })
        .catch(console.error);
    } else {
      setSelectedTemplateId(saved[0].id);
      templateLoadedRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (templates.length > 0 || loadTemplates().length > 0) {
      saveTemplates(templates);
    }
  }, [templates]);

  /* ---------- run both checks ---------- */

  const runAllChecks = useCallback(
    async (articleText: string, tpl: Template | undefined) => {
      setRunning("checking");
      setChapterResults(null);
      setCorrections([]);
      setActiveTab("chapter");

      // Run chapter check + grammar check in parallel
      const [chapterRes, grammarRes] = await Promise.allSettled([
        tpl
          ? fetch("/api/article-polisher/chapter-check", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                articleText,
                templateText: tpl.text,
              }),
            }).then((r) => r.json())
          : Promise.resolve(null),
        fetch("/api/article-polisher/grammar-check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: articleText }),
        }).then((r) => r.json()),
      ]);

      // Apply chapter results
      if (chapterRes.status === "fulfilled" && chapterRes.value?.ok) {
        setChapterResults(chapterRes.value.chapters || []);
        setChapterSummary(chapterRes.value.summary || "");
      }

      // Apply grammar results
      if (grammarRes.status === "fulfilled" && grammarRes.value?.ok) {
        const withIds: CorrectionWithId[] = (
          grammarRes.value.corrections || []
        ).map((c: CorrectionInput) => ({
          ...c,
          id: `correction-${correctionIdCounter.current++}`,
        }));
        setCorrections(withIds);
      }

      setRunning(null);
    },
    []
  );

  /* ---------- file upload ---------- */

  const handleFileUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      setRunning("upload");
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/article-polisher/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (data.ok) {
          setContent(data.text);
          setFileName(data.fileName || file.name);
          uploadedFileRef.current = file;
          setCorrections([]);
          setChapterResults(null);

          // Wait for editor to mount, then auto-run checks
          setRunning(null);
          // Small delay to let editor render
          setTimeout(() => {
            // Find currently selected template
            const tplId = selectedTemplateId;
            const tpl = templates.find((t) => t.id === tplId);
            runAllChecks(data.text, tpl);
          }, 500);
        }
      } catch (err) {
        console.error("[upload] error", err);
        setRunning(null);
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    },
    [selectedTemplateId, templates, runAllChecks]
  );

  /* ---------- manual re-run ---------- */

  const handleRerun = useCallback(() => {
    if (!content.trim()) return;
    runAllChecks(content, selectedTemplate);
  }, [content, selectedTemplate, runAllChecks]);

  /* ---------- download ---------- */

  const handleDownload = useCallback(() => {
    const file = uploadedFileRef.current;
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  /* ---------- correction handlers ---------- */

  const handleCorrectionAccept = useCallback((id: string) => {
    setCorrections((prev) => prev.filter((c) => c.id !== id));
    setActiveCorrection(null);
  }, []);

  const handleCorrectionReject = useCallback((id: string) => {
    setCorrections((prev) => prev.filter((c) => c.id !== id));
    setActiveCorrection(null);
  }, []);

  const handleAcceptAll = useCallback(() => {
    setCorrections([]);
    setActiveCorrection(null);
  }, []);

  const handleCorrectionClick = useCallback(
    (id: string) => {
      if (activeCorrection === id) {
        setActiveCorrection(null);
      } else {
        setActiveCorrection(id);
        editorRef.current?.scrollToCorrection(id);
      }
    },
    [activeCorrection]
  );

  /* ---------- template handlers ---------- */

  const handleTemplateAdd = useCallback((tpl: Omit<Template, "id">) => {
    const newTemplate: Template = { ...tpl, id: `tpl-${Date.now()}` };
    setTemplates((prev) => [...prev, newTemplate]);
  }, []);

  const handleTemplateDelete = useCallback((id: string) => {
    setTemplates((prev) => prev.filter((t) => t.id !== id));
    setSelectedTemplateId((prev) => (prev === id ? null : prev));
  }, []);

  /* ---------- chapter click ---------- */

  const handleChapterClick = useCallback(
    (ch: ChapterResult) => {
      if (!ch.articleRaw) return;
      const key = ch.articleRaw;
      if (activeChapter === key) {
        setActiveChapter(null);
        editorRef.current?.highlightHeading(null);
      } else {
        setActiveChapter(key);
        editorRef.current?.highlightHeading(key);
        editorRef.current?.scrollToHeading(key);
      }
    },
    [activeChapter]
  );

  /* ---------- status config ---------- */

  const statusConfig: Record<
    string,
    { icon: React.ReactNode; label: string; className: string }
  > = {
    match: {
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      label: "匹配",
      className: "bg-green-50 text-green-700 border-green-200",
    },
    missing: {
      icon: <XCircle className="h-3.5 w-3.5" />,
      label: "缺失",
      className: "bg-red-50 text-red-700 border-red-200",
    },
    extra: {
      icon: <Plus className="h-3.5 w-3.5" />,
      label: "多余",
      className: "bg-yellow-50 text-yellow-700 border-yellow-200",
    },
    mismatch: {
      icon: <AlertTriangle className="h-3.5 w-3.5" />,
      label: "不匹配",
      className: "bg-orange-50 text-orange-700 border-orange-200",
    },
  };

  /* ---------- tab counts ---------- */
  const chapterCount = chapterResults?.length ?? 0;
  const chapterIssueCount = chapterResults
    ? chapterResults.filter((c) => c.status !== "match").length
    : 0;
  const grammarCount = corrections.length;

  /* ---------- render ---------- */

  return (
    <div className="flex flex-col w-full h-dvh min-h-0 overflow-hidden bg-slate-50">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-6 py-3 border-b bg-white shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold">章节纠错</h1>

          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".docx,.pdf,.txt,.md"
            onChange={handleFileUpload}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={!!running}
          >
            {running === "upload" ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <Upload className="h-4 w-4 mr-1" />
            )}
            上传文章
          </Button>

          {fileName && (
            <span className="text-sm text-gray-500 truncate max-w-48">
              {fileName}
            </span>
          )}

          {uploadedFileRef.current && (
            <Button variant="ghost" size="sm" onClick={handleDownload}>
              <Download className="h-4 w-4 mr-1" />
              下载原件
            </Button>
          )}
        </div>

        <div className="flex items-center gap-4 text-sm text-gray-500">
          <span>字数：{wordCount}</span>
          {running && (
            <span className="flex items-center gap-1 text-blue-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {running === "upload" ? "上传中..." : "检查中..."}
            </span>
          )}
        </div>
      </div>

      {/* Main area */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Editor - left */}
        <div className="flex-1 min-w-0 p-4">
          {content ? (
            <PolishEditor
              ref={editorRef}
              content={content}
              onContentChange={setContent}
              corrections={corrections}
              onCorrectionAccept={handleCorrectionAccept}
              onCorrectionReject={handleCorrectionReject}
            />
          ) : (
            <div
              className="h-full flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg bg-white cursor-pointer hover:border-blue-400 hover:bg-blue-50/30 transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-12 w-12 text-gray-300 mb-3" />
              <p className="text-gray-500 font-medium">点击上传文章</p>
              <p className="text-sm text-gray-400 mt-1">
                支持 .docx、.pdf、.txt、.md 格式
              </p>
            </div>
          )}
        </div>

        {/* Sidebar - right */}
        <div className="w-[380px] shrink-0 border-l bg-white flex flex-col min-h-0 overflow-hidden">
          {/* Template panel */}
          <div className="p-4 pb-2 shrink-0">
            <TemplatePanel
              templates={templates}
              selectedId={selectedTemplateId}
              onAdd={handleTemplateAdd}
              onDelete={handleTemplateDelete}
              onSelect={setSelectedTemplateId}
            />
          </div>

          {/* Re-run button */}
          {content && (
            <div className="px-4 pb-3 shrink-0">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                disabled={!!running}
                onClick={handleRerun}
              >
                {running === "checking" ? (
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <GitCompareArrows className="h-4 w-4 mr-1.5" />
                )}
                {running === "checking" ? "检查中..." : "重新检查"}
              </Button>
            </div>
          )}

          {/* Tabs */}
          {(chapterResults || corrections.length > 0 || running === "checking") && (
            <div className="flex border-b shrink-0">
              <button
                className={`flex-1 py-2.5 text-sm font-medium text-center transition-colors relative ${
                  activeTab === "chapter"
                    ? "text-blue-600"
                    : "text-gray-500 hover:text-gray-700"
                }`}
                onClick={() => setActiveTab("chapter")}
              >
                <span className="flex items-center justify-center gap-1.5">
                  <GitCompareArrows className="h-3.5 w-3.5" />
                  章节检查
                  {chapterIssueCount > 0 && (
                    <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 text-[10px] font-medium rounded-full bg-red-100 text-red-600">
                      {chapterIssueCount}
                    </span>
                  )}
                </span>
                {activeTab === "chapter" && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />
                )}
              </button>
              <button
                className={`flex-1 py-2.5 text-sm font-medium text-center transition-colors relative ${
                  activeTab === "grammar"
                    ? "text-blue-600"
                    : "text-gray-500 hover:text-gray-700"
                }`}
                onClick={() => setActiveTab("grammar")}
              >
                <span className="flex items-center justify-center gap-1.5">
                  <Languages className="h-3.5 w-3.5" />
                  语病检查
                  {grammarCount > 0 && (
                    <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 text-[10px] font-medium rounded-full bg-amber-100 text-amber-600">
                      {grammarCount}
                    </span>
                  )}
                </span>
                {activeTab === "grammar" && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />
                )}
              </button>
            </div>
          )}

          {/* Tab content */}
          <div className="flex-1 overflow-y-auto">
            <div className="p-4">
              {/* Loading state */}
              {running === "checking" && (
                <div className="flex flex-col items-center justify-center py-12 text-gray-400">
                  <Loader2 className="h-8 w-8 animate-spin mb-3 text-blue-500" />
                  <p className="text-sm">正在检查文章...</p>
                </div>
              )}

              {/* Chapter tab */}
              {!running && activeTab === "chapter" && (
                <>
                  {chapterResults && chapterResults.length > 0 ? (
                    <div className="space-y-2">
                      {chapterSummary && (
                        <div className="flex items-start gap-1.5 p-2.5 rounded-md bg-blue-50 border border-blue-100">
                          <Info className="h-3.5 w-3.5 text-blue-500 mt-0.5 shrink-0" />
                          <p className="text-xs text-blue-700 leading-relaxed">
                            {chapterSummary}
                          </p>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {chapterResults.map((ch, i) => {
                          const cfg =
                            statusConfig[ch.status] || statusConfig.mismatch;
                          const clickable = !!ch.articleRaw;
                          const isActive = activeChapter === ch.articleRaw;
                          return (
                            <div
                              key={i}
                              className={`border rounded-md p-2.5 text-sm space-y-1 transition-all ${
                                isActive
                                  ? "bg-blue-50 border-blue-300 ring-1 ring-blue-200"
                                  : clickable
                                    ? "bg-white cursor-pointer hover:bg-slate-50 hover:border-blue-200"
                                    : "bg-white opacity-75"
                              }`}
                              onClick={() => handleChapterClick(ch)}
                            >
                              <div className="flex items-center gap-2">
                                <Badge
                                  variant="outline"
                                  className={`${cfg.className} gap-1 shrink-0`}
                                >
                                  {cfg.icon}
                                  {cfg.label}
                                </Badge>
                                <span className="text-xs font-medium truncate flex-1">
                                  {ch.heading}
                                </span>
                                {clickable && (
                                  <ChevronRight
                                    className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                                      isActive
                                        ? "text-blue-500"
                                        : "text-gray-300"
                                    }`}
                                  />
                                )}
                              </div>
                              {ch.suggestion && (
                                <p className="text-xs text-gray-500">
                                  {ch.suggestion}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    !running && (
                      <div className="text-sm text-gray-400 text-center py-8">
                        {content
                          ? "上传文章后自动检查"
                          : "上传文章开始检查"}
                      </div>
                    )
                  )}
                </>
              )}

              {/* Grammar tab */}
              {!running && activeTab === "grammar" && (
                <>
                  {corrections.length > 0 ? (
                    <CorrectionList
                      corrections={corrections}
                      activeId={activeCorrection}
                      onAccept={handleCorrectionAccept}
                      onReject={handleCorrectionReject}
                      onAcceptAll={handleAcceptAll}
                      onClick={handleCorrectionClick}
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center py-8">
                      <CheckCircle2 className="h-8 w-8 text-green-400 mb-2" />
                      <p className="text-sm text-gray-500">未发现语病问题</p>
                    </div>
                  )}
                </>
              )}

              {/* Empty state (no content) */}
              {!running &&
                !chapterResults &&
                corrections.length === 0 &&
                !content && (
                  <div className="text-sm text-gray-400 text-center py-8">
                    上传文章后自动检查
                  </div>
                )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
