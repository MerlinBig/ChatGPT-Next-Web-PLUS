import type { NextRequest } from 'next/server';
import { checkGrammar } from '@/app/lib/ai/files/grammar-checker';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { text } = (await req.json()) as { text: string };
    if (!text) return fail('missing text');

    const issues = checkGrammar(text);

    const corrections = issues.map((issue) => ({
      offset: issue.offset,
      length: issue.length,
      original: issue.original,
      corrected: issue.corrected,
      type: issue.type,
    }));

    return ok({ corrections });
  } catch (e) {
    console.error('[article-polisher/grammar-check] error', e);
    return serverError(e);
  }
}
