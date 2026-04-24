"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import FileUploader, { type UploadedFile } from "@/components/agent/FileUploader";
import EditableGrid, { type GridColumn } from "@/components/agent/EditableGrid";
import {
  Loader2,
  Play,
  Plus,
  Minus,
  Download,
  Globe,
} from "lucide-react";

interface TableData {
  columns: GridColumn[];
  rows: Record<string, any>[];
}

export default function AutoTablePage() {
  const [sourceTab, setSourceTab] = useState("paste");
  const [pasteText, setPasteText] = useState("");
  const [apiUrl, setApiUrl] = useState("");
  const [fileText, setFileText] = useState("");
  const [instruction, setInstruction] = useState("");
  const [table, setTable] = useState<TableData | null>(null);
  const [processing, setProcessing] = useState(false);
  const [fetchingUrl, setFetchingUrl] = useState(false);

  const getSourceData = () => {
    if (sourceTab === "paste") return pasteText;
    if (sourceTab === "file") return fileText;
    return "";
  };

  const handleProcess = async () => {
    const data = getSourceData();
    if (!data && !table) return;

    setProcessing(true);
    try {
      const resp = await fetch("/api/auto-table/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data,
          instruction: instruction || undefined,
          currentTable: table || undefined,
        }),
      });
      const result = await resp.json();
      if (result.ok && result.table) {
        setTable({
          columns: result.table.columns.map((c: any) => ({
            key: c.key,
            name: c.label,
            editable: true,
          })),
          rows: result.table.rows,
        });
      }
    } catch (e) {
      console.error("[auto-table] process error:", e);
    } finally {
      setProcessing(false);
    }
  };

  const handleFetchUrl = async () => {
    if (!apiUrl) return;
    setFetchingUrl(true);
    try {
      const resp = await fetch("/api/auto-table/fetch-source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: apiUrl }),
      });
      const result = await resp.json();
      if (result.ok) {
        setPasteText(result.data);
        setSourceTab("paste");
      }
    } catch (e) {
      console.error("[auto-table] fetch error:", e);
    } finally {
      setFetchingUrl(false);
    }
  };

  const handleFileUpload = (files: UploadedFile[]) => {
    if (files.length > 0) {
      setFileText(files.map((f) => f.text).join("\n\n"));
    }
  };

  const handleExport = async (format: "csv" | "xlsx") => {
    if (!table) return;
    const resp = await fetch("/api/auto-table/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        columns: table.columns.map((c) => ({ key: c.key, label: c.name })),
        rows: table.rows,
        format,
      }),
    });
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `export-${Date.now()}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const addRow = () => {
    if (!table) return;
    const emptyRow: Record<string, any> = {};
    table.columns.forEach((c) => (emptyRow[c.key] = ""));
    setTable({ ...table, rows: [...table.rows, emptyRow] });
  };

  const addColumn = () => {
    if (!table) return;
    const key = `col_new_${Date.now()}`;
    const newCol: GridColumn = { key, name: "新列", editable: true };
    const newRows = table.rows.map((r) => ({ ...r, [key]: "" }));
    setTable({ columns: [...table.columns, newCol], rows: newRows });
  };

  return (
    <div className="flex flex-col w-full h-dvh min-h-0 overflow-hidden bg-slate-50">
      {/* 数据源区域 */}
      <div className="shrink-0 bg-white border-b p-4 space-y-3">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold">自动化表格</h1>
        </div>

        <Tabs value={sourceTab} onValueChange={setSourceTab}>
          <TabsList>
            <TabsTrigger value="paste">粘贴文本</TabsTrigger>
            <TabsTrigger value="file">文件上传</TabsTrigger>
            <TabsTrigger value="url">API / URL</TabsTrigger>
          </TabsList>
          <TabsContent value="paste" className="mt-2">
            <Textarea
              placeholder="粘贴 CSV、JSON、或任意文本数据..."
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
          </TabsContent>
          <TabsContent value="file" className="mt-2">
            <FileUploader appName="auto-table" onUpload={handleFileUpload} />
          </TabsContent>
          <TabsContent value="url" className="mt-2">
            <div className="flex gap-2">
              <Input
                placeholder="输入 API 或网页 URL"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="flex-1"
              />
              <Button
                variant="outline"
                onClick={handleFetchUrl}
                disabled={fetchingUrl || !apiUrl}
              >
                {fetchingUrl ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Globe className="h-4 w-4" />
                )}
              </Button>
            </div>
          </TabsContent>
        </Tabs>

        {/* AI 指令行 */}
        <div className="flex gap-2">
          <Input
            placeholder='AI 指令（可选）：如"提取姓名和电话"、"按金额降序排列"、"增加合计行"...'
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            className="flex-1"
          />
          <Button onClick={handleProcess} disabled={processing}>
            {processing ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1" />
            ) : (
              <Play className="h-4 w-4 mr-1" />
            )}
            处理
          </Button>
        </div>
      </div>

      {/* 工具栏 */}
      {table && (
        <div className="shrink-0 flex items-center gap-2 px-4 py-2 bg-white border-b">
          <Button variant="outline" size="sm" onClick={addRow}>
            <Plus className="h-3 w-3 mr-1" />行
          </Button>
          <Button variant="outline" size="sm" onClick={addColumn}>
            <Plus className="h-3 w-3 mr-1" />列
          </Button>
          <div className="flex-1" />
          <Button variant="outline" size="sm" onClick={() => handleExport("csv")}>
            <Download className="h-3 w-3 mr-1" />
            CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport("xlsx")}>
            <Download className="h-3 w-3 mr-1" />
            XLSX
          </Button>
          <span className="text-xs text-gray-400">
            {table.rows.length} 行 × {table.columns.length} 列
          </span>
        </div>
      )}

      {/* 表格区域 */}
      <div className="flex-1 min-h-0 p-4">
        {table ? (
          <EditableGrid
            columns={table.columns}
            rows={table.rows}
            onRowsChange={(newRows) => setTable({ ...table, rows: newRows })}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-gray-400">
            输入数据并点击"处理"生成表格
          </div>
        )}
      </div>
    </div>
  );
}
