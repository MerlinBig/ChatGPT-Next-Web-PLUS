import type { NextRequest } from 'next/server';
import { extractTextFromBuffer } from '@/app/lib/ai/files/extractor';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    if (!file) return fail('missing file');

    const buffer = Buffer.from(await file.arrayBuffer());
    const text = await extractTextFromBuffer(buffer, file.name, file.type);

    if (!text.trim()) return fail('无法从文件中提取文本');

    return ok({ text, fileName: file.name });
  } catch (e) {
    console.error('[article-polisher/upload] error', e);
    return serverError(e);
  }
}
