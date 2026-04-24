import { NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { extractTextFromBuffer } from '@/app/lib/ai/files/extractor';
import { serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

const TEMPLATE_FILE = '详细需求(1).pdf';

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), TEMPLATE_FILE);

    try {
      await fs.access(filePath);
    } catch {
      return NextResponse.json({ ok: false, error: 'template file not found' }, { status: 404 });
    }

    const buffer = await fs.readFile(filePath);
    const text = await extractTextFromBuffer(buffer, TEMPLATE_FILE, 'application/pdf');

    if (!text.trim()) {
      return NextResponse.json({ ok: false, error: 'empty template' }, { status: 400 });
    }

    return NextResponse.json({ ok: true, text, fileName: TEMPLATE_FILE });
  } catch (e) {
    console.error('[article-polisher/default-template] error', e);
    return serverError(e);
  }
}
