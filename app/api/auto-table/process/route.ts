import { NextRequest } from 'next/server';
import { parse } from 'papaparse';
import { ok, fail, serverError } from '@/app/lib/api/helpers';
import { executeSkillStructured } from '@/app/lib/ai/skills/executor';
import { tableExtractSkill, tableTransformSkill } from '@/app/lib/ai/skills/auto-table/extract';
import { tableOutputSchema, type TableOutput } from '@/app/lib/ai/output/schemas';

export const runtime = 'nodejs';

/**
 * POST /api/auto-table/process
 * 启发式优先 + AI 兜底的数据处理
 */
export async function POST(req: NextRequest) {
  try {
    const { data, instruction, currentTable } = (await req.json()) as {
      data: string;
      instruction?: string;
      currentTable?: TableOutput;
    };

    if (!data && !currentTable) return fail('缺少数据');

    // 转换模式：已有表格 + 新指令
    if (currentTable && instruction) {
      const prompt = [
        '当前表格数据：',
        JSON.stringify(currentTable, null, 2),
        '',
        `转换指令：${instruction}`,
      ].join('\n');

      const result = await executeSkillStructured(
        tableTransformSkill,
        { prompt },
        tableOutputSchema,
      );
      return ok({ table: result });
    }

    // 提取模式：原始数据 → 表格
    const text = data.trim();

    // 1. 启发式：CSV/TSV 检测
    const csvResult = tryParseCSV(text);
    if (csvResult) {
      if (instruction) {
        // 有指令时让 AI 优化
        const prompt = [
          '以下是已解析的表格数据：',
          JSON.stringify(csvResult, null, 2),
          '',
          `用户要求：${instruction}`,
          '请根据要求优化列名和数据类型。',
        ].join('\n');
        const result = await executeSkillStructured(
          tableTransformSkill,
          { prompt },
          tableOutputSchema,
        );
        return ok({ table: result });
      }
      return ok({ table: csvResult });
    }

    // 2. 启发式：JSON 数组检测
    const jsonResult = tryParseJSON(text);
    if (jsonResult) {
      return ok({ table: jsonResult });
    }

    // 3. AI 提取
    const prompt = [
      instruction ? `提取要求：${instruction}` : '请从以下文本中提取结构化表格数据。',
      '',
      '原始数据：',
      text.slice(0, 8000), // 限制长度
    ].join('\n');

    const result = await executeSkillStructured(
      tableExtractSkill,
      { prompt },
      tableOutputSchema,
    );
    return ok({ table: result });
  } catch (e) {
    console.error('[auto-table/process] error', e);
    return serverError(e);
  }
}

function tryParseCSV(text: string): TableOutput | null {
  // 检查是否像 CSV（至少 2 行，有逗号或制表符分隔）
  const lines = text.split('\n').filter((l) => l.trim());
  if (lines.length < 2) return null;

  const delimiter = text.includes('\t') ? '\t' : ',';
  const firstLineCols = lines[0].split(delimiter).length;
  if (firstLineCols < 2) return null;

  // 检查至少 50% 的行有相同列数
  const sameColCount = lines.filter(
    (l) => l.split(delimiter).length === firstLineCols,
  ).length;
  if (sameColCount / lines.length < 0.5) return null;

  const result = parse<string[]>(text, { skipEmptyLines: true, delimiter });
  if (!result.data.length || result.data.length < 2) return null;

  const headers = result.data[0];
  const columns = headers.map((h, i) => ({
    key: `col_${i}`,
    label: h || `列${i + 1}`,
    type: 'text' as 'text' | 'number' | 'date',
  }));

  const rows = result.data.slice(1).map((row) => {
    const obj: Record<string, any> = {};
    columns.forEach((col, i) => {
      const val = row[i] ?? '';
      obj[col.key] = isNaN(Number(val)) || val === '' ? val : Number(val);
    });
    return obj;
  });

  // 推断类型
  for (const col of columns) {
    const vals = rows.map((r) => r[col.key]).filter((v) => v !== '' && v != null);
    if (vals.length > 0 && vals.every((v) => typeof v === 'number')) {
      col.type = 'number';
    }
  }

  return { columns, rows };
}

function tryParseJSON(text: string): TableOutput | null {
  try {
    const data = JSON.parse(text);
    if (!Array.isArray(data) || data.length === 0) return null;
    if (typeof data[0] !== 'object' || data[0] === null) return null;

    const keys = Object.keys(data[0]);
    if (keys.length === 0) return null;

    const columns = keys.map((k) => ({
      key: k,
      label: k,
      type: 'text' as 'text' | 'number' | 'date',
    }));

    // 推断类型
    for (const col of columns) {
      const vals = data
        .map((r: any) => r[col.key])
        .filter((v: any) => v !== '' && v != null);
      if (vals.length > 0 && vals.every((v: any) => typeof v === 'number')) {
        col.type = 'number';
      }
    }

    return { columns, rows: data };
  } catch {
    return null;
  }
}
