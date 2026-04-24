"use client";

import React, { useMemo, useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowUpDown, Download, Search } from "lucide-react";

export interface Column {
  key: string;
  label: string;
  type?: "text" | "number" | "date";
}

interface ResultTableProps {
  columns: Column[];
  rows: Record<string, any>[];
  /** 是否显示搜索框 */
  searchable?: boolean;
  /** 是否支持导出 CSV */
  exportable?: boolean;
  /** 空状态文本 */
  emptyText?: string;
  className?: string;
}

export default function ResultTable({
  columns,
  rows,
  searchable = true,
  exportable = true,
  emptyText = "暂无数据",
  className = "",
}: ResultTableProps) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const filteredRows = useMemo(() => {
    let result = rows;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((r) =>
        columns.some((c) => String(r[c.key] ?? "").toLowerCase().includes(q)),
      );
    }
    if (sortKey) {
      result = [...result].sort((a, b) => {
        const av = a[sortKey] ?? "";
        const bv = b[sortKey] ?? "";
        const cmp =
          typeof av === "number" && typeof bv === "number"
            ? av - bv
            : String(av).localeCompare(String(bv), "zh-CN");
        return sortAsc ? cmp : -cmp;
      });
    }
    return result;
  }, [rows, columns, search, sortKey, sortAsc]);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const exportCSV = () => {
    const header = columns.map((c) => c.label).join(",");
    const body = filteredRows
      .map((r) =>
        columns
          .map((c) => {
            const v = String(r[c.key] ?? "");
            return v.includes(",") || v.includes('"')
              ? `"${v.replace(/"/g, '""')}"`
              : v;
          })
          .join(","),
      )
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + "\n" + body], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `export-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={className}>
      {(searchable || exportable) && (
        <div className="flex items-center gap-2 mb-3">
          {searchable && (
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
              <Input
                placeholder="搜索..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
          )}
          {exportable && (
            <Button
              variant="outline"
              size="sm"
              onClick={exportCSV}
              disabled={!filteredRows.length}
            >
              <Download className="h-4 w-4 mr-1" />
              导出 CSV
            </Button>
          )}
          <span className="text-xs text-gray-400 ml-auto">
            共 {filteredRows.length} 条
          </span>
        </div>
      )}

      <div className="border rounded-md overflow-auto max-h-[60vh]">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead
                  key={col.key}
                  className="cursor-pointer select-none whitespace-nowrap"
                  onClick={() => toggleSort(col.key)}
                >
                  <span className="flex items-center gap-1">
                    {col.label}
                    <ArrowUpDown className="h-3 w-3 opacity-40" />
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredRows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="text-center text-gray-400 py-8"
                >
                  {emptyText}
                </TableCell>
              </TableRow>
            ) : (
              filteredRows.map((row, i) => (
                <TableRow key={i}>
                  {columns.map((col) => (
                    <TableCell key={col.key} className="max-w-xs truncate">
                      {String(row[col.key] ?? "")}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
