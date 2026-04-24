"use client";

import { useTheme } from "next-themes";
import { parse, unparse } from "papaparse";
import { memo, useEffect, useMemo, useState } from "react";
import DataGrid, { textEditor } from "react-data-grid";
import { cn } from "@/lib/utils";

import "react-data-grid/lib/styles.css";

export interface GridColumn {
  key: string;
  name: string;
  editable?: boolean;
  width?: number;
}

interface EditableGridProps {
  /** 列定义。如果为空则从数据自动推断 */
  columns?: GridColumn[];
  /** 行数据 */
  rows: Record<string, any>[];
  /** 行变更回调 */
  onRowsChange?: (rows: Record<string, any>[]) => void;
  className?: string;
  /** 最少显示的行数 */
  minRows?: number;
  /** 最少显示的列数 */
  minCols?: number;
}

const MIN_ROWS_DEFAULT = 20;
const MIN_COLS_DEFAULT = 10;

function PureEditableGrid({
  columns: externalColumns,
  rows: externalRows,
  onRowsChange,
  className = "",
  minRows = MIN_ROWS_DEFAULT,
  minCols = MIN_COLS_DEFAULT,
}: EditableGridProps) {
  const { resolvedTheme } = useTheme();

  // 行号列
  const rowNumberColumn = useMemo(
    () => ({
      key: "rowNumber",
      name: "",
      frozen: true,
      width: 50,
      renderCell: ({ rowIdx }: { rowIdx: number }) => rowIdx + 1,
      cellClass: "border-t border-r dark:bg-neutral-950 dark:text-neutral-50",
      headerCellClass:
        "border-t border-r dark:bg-neutral-900 dark:text-neutral-50",
    }),
    [],
  );

  // 数据列
  const dataColumns = useMemo(() => {
    if (externalColumns && externalColumns.length > 0) {
      return externalColumns.map((col, i) => ({
        key: col.key,
        name: col.name,
        renderEditCell: col.editable !== false ? textEditor : undefined,
        width: col.width ?? 120,
        resizable: true,
        sortable: true,
        cellClass: cn("border-t dark:bg-neutral-950 dark:text-neutral-50", {
          "border-l": i !== 0,
        }),
        headerCellClass: cn(
          "border-t dark:bg-neutral-900 dark:text-neutral-50",
          { "border-l": i !== 0 },
        ),
      }));
    }
    // 自动生成 A-Z 列
    const count = Math.max(minCols, 26);
    return Array.from({ length: count }, (_, i) => ({
      key: String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : ""),
      name: String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : ""),
      renderEditCell: textEditor,
      width: 120,
      resizable: true,
      sortable: true,
      cellClass: cn("border-t dark:bg-neutral-950 dark:text-neutral-50", {
        "border-l": i !== 0,
      }),
      headerCellClass: cn(
        "border-t dark:bg-neutral-900 dark:text-neutral-50",
        { "border-l": i !== 0 },
      ),
    }));
  }, [externalColumns, minCols]);

  const columns = useMemo(
    () => [rowNumberColumn, ...dataColumns],
    [rowNumberColumn, dataColumns],
  );

  // 填充行数据
  const rows = useMemo(() => {
    const paddedRows = [...externalRows];
    while (paddedRows.length < minRows) {
      const emptyRow: Record<string, any> = { id: paddedRows.length };
      dataColumns.forEach((col) => {
        emptyRow[col.key] = "";
      });
      paddedRows.push(emptyRow);
    }
    return paddedRows.map((row, i) => ({
      ...row,
      id: row.id ?? i,
      rowNumber: i + 1,
    }));
  }, [externalRows, dataColumns, minRows]);

  const [localRows, setLocalRows] = useState<Record<string, any>[]>(rows);

  useEffect(() => {
    setLocalRows(rows);
  }, [rows]);

  const handleRowsChange = (newRows: Record<string, any>[]) => {
    setLocalRows(newRows);
    // 去除 id/rowNumber 辅助字段后回调
    const cleanRows = newRows.map((r) => {
      const clean = { ...r };
      delete clean.id;
      delete clean.rowNumber;
      return clean;
    });
    onRowsChange?.(cleanRows);
  };

  return (
    <DataGrid
      className={`${resolvedTheme === "dark" ? "rdg-dark" : "rdg-light"} ${className}`}
      columns={columns}
      defaultColumnOptions={{ resizable: true, sortable: true }}
      enableVirtualization
      onCellClick={(args) => {
        if (args.column.key !== "rowNumber") {
          args.selectCell(true);
        }
      }}
      onRowsChange={handleRowsChange}
      rows={localRows}
      style={{ height: "100%" }}
    />
  );
}

/** 从 CSV 字符串解析为 columns + rows */
export function parseCSV(csv: string): {
  columns: GridColumn[];
  rows: Record<string, any>[];
} {
  const result = parse<string[]>(csv, { skipEmptyLines: true });
  if (!result.data.length) return { columns: [], rows: [] };

  // 第一行当作表头
  const headers = result.data[0];
  const columns: GridColumn[] = headers.map((h, i) => ({
    key: `col_${i}`,
    name: h || `列${i + 1}`,
  }));

  const rows = result.data.slice(1).map((row) => {
    const obj: Record<string, any> = {};
    columns.forEach((col, i) => {
      obj[col.key] = row[i] ?? "";
    });
    return obj;
  });

  return { columns, rows };
}

/** 将 columns + rows 导出为 CSV 字符串 */
export function toCSV(
  columns: GridColumn[],
  rows: Record<string, any>[],
): string {
  const headers = columns.map((c) => c.name);
  const data = rows.map((r) => columns.map((c) => String(r[c.key] ?? "")));
  return unparse([headers, ...data]);
}

export default memo(PureEditableGrid);
