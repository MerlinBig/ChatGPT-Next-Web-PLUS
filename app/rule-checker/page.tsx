"use client";

import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import FileUploader, {
  type UploadedFile,
} from "@/components/agent/FileUploader";
import RuleLibrary from "./components/RuleLibrary";
import {
  Loader2,
  Play,
  Square,
  Trash2,
  FileText,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Download,
  X,
  Check,
  Zap,
  Brain,
} from "lucide-react";

/* ---------- types ---------- */
type AnalyzeMode = "fast" | "ai" | "hybrid";

interface Finding {
  fileName: string;
  location: string;
  ruleName: string;
  excerpt: string;
  verdict: string;
  explanation: string;
  suggestion: string;
  source?: "scan" | "ai";
}

interface Step {
  step: number;
  label: string;
  detail: string;
  done: boolean;
}

const VERDICT_STYLE: Record<string, { label: string; bg: string; border: string; icon: typeof XCircle }> = {
  violation: { label: "违规", bg: "bg-red-50", border: "border-l-red-500", icon: XCircle },
  warning: { label: "警告", bg: "bg-amber-50", border: "border-l-amber-500", icon: AlertTriangle },
};

/* ---------- component ---------- */
export default function RuleCheckerPage() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [selectedRuleIds, setSelectedRuleIds] = useState<string[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [mode, setMode] = useState<AnalyzeMode>("fast");
  const [, setProgress] = useState({ completed: 0, total: 0 });
  const [summaryMsg, setSummaryMsg] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const handleUpload = useCallback((uploaded: UploadedFile[]) => {
    setFiles((prev) => [...prev, ...uploaded]);
  }, []);

  const removeFile = (idx: number) =>
    setFiles((prev) => prev.filter((_, i) => i !== idx));

  const startAnalysis = async () => {
    if (!files.length || !selectedRuleIds.length) return;

    setAnalyzing(true);
    setFindings([]);
    setErrors([]);
    setSummaryMsg("");
    setProgress({ completed: 0, total: 0 });
    setSteps([]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch("/api/rule-checker/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          files: files.map((f) => ({
            fileName: f.fileName,
            mimeType: f.mimeType,
            text: f.text,
            objectName: f.objectName,
            size: f.size,
          })),
          ruleIds: selectedRuleIds,
          mode,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        setSummaryMsg(err.error || `请求失败: ${resp.status}`);
        setAnalyzing(false);
        return;
      }
      if (!resp.body) throw new Error("No response body");

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const d = JSON.parse(line);
            switch (d.type) {
              case "meta":
                setProgress({ completed: 0, total: d.total });
                break;
              case "status":
                break;
              case "finding":
                setFindings((prev) => [...prev, d as Finding]);
                break;
              case "progress":
                setProgress({ completed: d.completed, total: d.total });
                break;
              case "error":
                setErrors((prev) => [...prev, `${d.fileName}: ${d.message}`]);
                break;
              case "step":
                setSteps((prev) => {
                  const exists = prev.find((s) => s.step === d.step);
                  if (exists) return prev.map((s) => s.step === d.step ? { ...d, done: true } : s);
                  // 标记前面的步骤为完成
                  return [
                    ...prev.map((s) => ({ ...s, done: true })),
                    { step: d.step, label: d.label, detail: d.detail, done: false },
                  ];
                });
                break;
              case "summary":
                setSummaryMsg(d.message || "审查完成");
                setSteps((prev) => prev.map((s) => ({ ...s, done: true })));
                break;
            }
          } catch {}
        }
      }
    } catch (e: any) {
      if (e.name === "AbortError") setSummaryMsg("已取消");
      else setSummaryMsg(`出错: ${e.message}`);
    } finally {
      setAnalyzing(false);
        abortRef.current = null;
    }
  };

  const stopAnalysis = () => abortRef.current?.abort();

  const clearAll = () => {
    stopAnalysis();
    setFiles([]);
    setFindings([]);
    setErrors([]);
    setSummaryMsg("");
  };

  const exportCSV = () => {
    if (!findings.length) return;
    const header = "文件,位置,规则,判定,原文摘录,说明,建议";
    const rows = findings.map((f) =>
      [f.fileName, f.location, f.ruleName, f.verdict, f.excerpt, f.explanation, f.suggestion]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    const csv = "\uFEFF" + header + "\n" + rows.join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `审查报告-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* --- stats --- */
  const violationCount = findings.filter((f) => f.verdict === "violation").length;
  const warningCount = findings.filter((f) => f.verdict === "warning").length;

  return (
    <div className="flex flex-col w-full h-dvh min-h-0 overflow-hidden bg-slate-50">
      {/* 顶栏 */}
      <div className="flex items-center gap-3 px-4 py-2.5 border-b bg-white shrink-0">
        <ShieldCheck className="h-5 w-5 text-blue-600" />
        <h1 className="text-base font-semibold">规则审查</h1>
        <div className="flex-1" />
        {/* 模式切换 */}
        <div className="hidden sm:flex items-center bg-gray-100 rounded-lg p-0.5 text-xs">
          <button
            onClick={() => setMode("fast")}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition ${mode === "fast" ? "bg-white shadow text-blue-700 font-medium" : "text-gray-500"}`}
          >
            <Zap className="h-3 w-3" />快速
          </button>
          <button
            onClick={() => setMode("hybrid")}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition ${mode === "hybrid" ? "bg-white shadow text-blue-700 font-medium" : "text-gray-500"}`}
          >
            <Brain className="h-3 w-3" />AI增强
          </button>
        </div>
        <span className="text-xs text-gray-400 hidden sm:inline">
          {files.length} 文件 / {selectedRuleIds.length} 规则
        </span>
        {analyzing ? (
          <Button size="sm" variant="destructive" onClick={stopAnalysis}>
            <Square className="h-3.5 w-3.5 mr-1" />停止
          </Button>
        ) : (
          <Button size="sm" onClick={startAnalysis} disabled={!files.length || !selectedRuleIds.length}>
            <Play className="h-4 w-4 mr-1" />开始审查
          </Button>
        )}
        {findings.length > 0 && (
          <Button variant="outline" size="sm" onClick={exportCSV}>
            <Download className="h-3.5 w-3.5 mr-1" />导出
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={clearAll}>
          <Trash2 className="h-3.5 w-3.5 mr-1" />清空
        </Button>
      </div>

      {/* 步骤进度 */}
      {steps.length > 0 && (
        <div className="shrink-0 px-4 py-2.5 bg-slate-50 border-b">
          <div className="flex items-center gap-1">
            {steps.map((s, i) => (
              <div key={s.step} className="flex items-center gap-1">
                {i > 0 && <div className={`w-6 h-px ${s.done ? 'bg-green-400' : 'bg-gray-300'}`} />}
                <div className="flex items-center gap-1.5">
                  {s.done ? (
                    <Check className="h-3.5 w-3.5 text-green-500" />
                  ) : (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
                  )}
                  <span className={`text-xs ${s.done ? 'text-green-700' : 'text-blue-700 font-medium'}`}>
                    {s.label}
                  </span>
                  <span className="text-[11px] text-gray-400">{s.detail}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* 左栏 */}
        <div className="w-[280px] shrink-0 border-r bg-white overflow-auto p-3 space-y-3">
          <div>
            <div className="text-xs font-medium text-gray-500 mb-1.5 flex items-center gap-1">
              <FileText className="h-3.5 w-3.5" />待审查文件
            </div>
            <FileUploader appName="rule-checker" accept=".pdf,.docx,.txt,.md" onUpload={handleUpload} />
            {files.length > 0 && (
              <div className="mt-2 space-y-1">
                {files.map((f, i) => (
                  <div key={f.objectName + i} className="flex items-center gap-1.5 px-2 py-1 bg-gray-50 rounded text-xs group">
                    <FileText className="h-3 w-3 text-gray-400 shrink-0" />
                    <span className="truncate flex-1">{f.fileName}</span>
                    <button onClick={() => removeFile(i)} className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <RuleLibrary selectedIds={selectedRuleIds} onSelectionChange={setSelectedRuleIds} />
        </div>

        {/* 主内容 */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* 统计栏 */}
          {(findings.length > 0 || summaryMsg) && (
            <div className="shrink-0 flex items-center gap-3 px-4 py-2.5 bg-white border-b">
              {violationCount > 0 && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-xs font-medium">
                  <XCircle className="h-3.5 w-3.5" />{violationCount} 违规
                </div>
              )}
              {warningCount > 0 && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" />{warningCount} 警告
                </div>
              )}
              {!analyzing && findings.length === 0 && summaryMsg && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-green-50 text-green-700 text-xs font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" />全部合规
                </div>
              )}
              <div className="flex-1" />
              {summaryMsg && (
                <span className="text-xs text-gray-500">{summaryMsg}</span>
              )}
            </div>
          )}

          {/* 错误 */}
          {errors.length > 0 && (
            <div className="shrink-0 px-4 py-2 bg-red-50 border-b">
              <details className="text-xs text-red-600">
                <summary className="cursor-pointer font-medium">{errors.length} 个错误</summary>
                <div className="mt-1 space-y-0.5 max-h-20 overflow-auto">
                  {errors.map((e, i) => <div key={i}>- {e}</div>)}
                </div>
              </details>
            </div>
          )}

          {/* 结果列表 */}
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="p-4 space-y-2">
              {findings.length === 0 && !analyzing && (
                <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                  <ShieldCheck className="h-12 w-12 mb-3 opacity-30" />
                  <p className="text-sm">
                    {files.length === 0
                      ? "上传文件并选择规则，点击「开始审查」"
                      : summaryMsg || "暂无审查结果"}
                  </p>
                </div>
              )}

              {findings.map((f, i) => {
                const style = VERDICT_STYLE[f.verdict] || VERDICT_STYLE.violation;
                const Icon = style.icon;
                return (
                  <div
                    key={i}
                    className={`border-l-4 ${style.border} ${style.bg} rounded-r-lg px-4 py-3 animate-in fade-in slide-in-from-left-2 duration-300`}
                  >
                    {/* 顶行：位置 + verdict */}
                    <div className="flex items-center gap-2 mb-1.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <Badge variant="outline" className="text-[11px] px-1.5 py-0">
                        {style.label}
                      </Badge>
                      <span className="text-xs text-gray-500">{f.location}</span>
                      <span className="text-xs text-gray-400">·</span>
                      <span className="text-xs text-gray-500">{f.fileName}</span>
                      <span className="text-xs text-gray-400 ml-auto flex items-center gap-1.5">
                        {f.source === "ai" && <Brain className="h-3 w-3 text-purple-400" />}
                        {f.source === "scan" && <Zap className="h-3 w-3 text-blue-400" />}
                        {f.ruleName}
                      </span>
                    </div>
                    {/* 原文摘录 */}
                    {f.excerpt && (
                      <div className="text-sm text-gray-800 bg-white/60 rounded px-2.5 py-1.5 mb-1.5 border border-gray-200/50">
                        &ldquo;{f.excerpt}&rdquo;
                      </div>
                    )}
                    {/* 说明 + 建议 */}
                    <div className="flex gap-4 text-xs text-gray-600">
                      {f.explanation && <span><b>说明：</b>{f.explanation}</span>}
                      {f.suggestion && <span className="text-blue-600"><b>建议：</b>{f.suggestion}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
