import { NextRequest } from 'next/server';
import { unparse } from 'papaparse';

export const runtime = 'nodejs';

/** POST /api/auto-table/export — 导出表格为 CSV 或 XLSX */
export async function POST(req: NextRequest) {
  try {
    const { columns, rows, format } = await req.json();

    if (format === 'xlsx') {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('数据');

      // 表头
      sheet.addRow(columns.map((c: any) => c.label || c.name));
      // 数据行
      for (const row of rows) {
        sheet.addRow(columns.map((c: any) => row[c.key] ?? ''));
      }

      const buffer = await workbook.xlsx.writeBuffer();
      return new Response(buffer as any, {
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="export-${Date.now()}.xlsx"`,
        },
      });
    }

    // 默认 CSV
    const headers = columns.map((c: any) => c.label || c.name);
    const data = rows.map((r: any) =>
      columns.map((c: any) => String(r[c.key] ?? '')),
    );
    const csv = unparse([headers, ...data]);

    return new Response('\uFEFF' + csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="export-${Date.now()}.csv"`,
      },
    });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: (e as Error).message }), {
      status: 500,
    });
  }
}
