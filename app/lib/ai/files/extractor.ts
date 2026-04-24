import mammoth from 'mammoth';
import type { FileContent } from '../skills/types';

/**
 * 从文件 Buffer 中提取纯文本
 * 支持: .docx, .pdf, .txt, .csv, .md, .json, .xlsx
 */
export async function extractTextFromBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
): Promise<string> {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';

  // DOCX
  if (ext === 'docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  // PDF
  if (ext === 'pdf' || mimeType === 'application/pdf') {
    const { extractText } = await import('unpdf');
    const result = await extractText(new Uint8Array(buffer));
    return (result.text as string[]).join('\n\n');
  }

  // Excel
  if (ext === 'xlsx' || ext === 'xls' || mimeType.includes('spreadsheet')) {
    const ExcelJS = (await import('exceljs')).default;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const lines: string[] = [];
    workbook.eachSheet((sheet) => {
      lines.push(`[工作表: ${sheet.name}]`);
      sheet.eachRow((row) => {
        const cells = (row.values as any[])
          .slice(1) // ExcelJS row.values 第0位为空
          .map((v) => String(v ?? ''));
        lines.push(cells.join('\t'));
      });
      lines.push('');
    });
    return lines.join('\n');
  }

  // 纯文本类型
  if (['txt', 'csv', 'md', 'json', 'log', 'xml', 'html'].includes(ext)) {
    return buffer.toString('utf-8');
  }

  // 尝试当纯文本处理
  return buffer.toString('utf-8');
}

/**
 * 处理上传文件：提取文本并构建 FileContent 对象
 */
export async function processUploadedFile(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
  objectName: string,
): Promise<FileContent> {
  const text = await extractTextFromBuffer(buffer, fileName, mimeType);
  return {
    fileName,
    mimeType,
    text,
    objectName,
    size: buffer.length,
  };
}

/**
 * 将长文本按块大小切分（适用于大文档分块处理）
 * @param text 原始文本
 * @param maxChars 每块最大字符数，默认 6000（约 4000 tokens 中文）
 */
export function chunkText(text: string, maxChars = 6000): string[] {
  if (text.length <= maxChars) return [text];

  const chunks: string[] = [];
  // 按段落切分
  const paragraphs = text.split(/\n\s*\n/);
  let current = '';

  for (const para of paragraphs) {
    if (current.length + para.length + 2 > maxChars) {
      if (current) chunks.push(current.trim());
      // 单段超长则硬切
      if (para.length > maxChars) {
        for (let i = 0; i < para.length; i += maxChars) {
          chunks.push(para.slice(i, i + maxChars));
        }
        current = '';
      } else {
        current = para;
      }
    } else {
      current += (current ? '\n\n' : '') + para;
    }
  }
  if (current.trim()) chunks.push(current.trim());

  return chunks;
}
