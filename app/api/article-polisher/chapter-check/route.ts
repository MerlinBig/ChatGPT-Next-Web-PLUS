import type { NextRequest } from 'next/server';
import { extractHeadings, compareHeadings } from '@/app/lib/ai/files/heading-parser';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { articleText, templateText } = (await req.json()) as {
      articleText: string;
      templateText: string;
    };

    if (!articleText) return fail('missing articleText');
    if (!templateText) return fail('missing templateText');

    const templateHeadings = extractHeadings(templateText);
    const articleHeadings = extractHeadings(articleText);

    const result = compareHeadings(templateHeadings, articleHeadings);

    return ok(result);
  } catch (e) {
    console.error('[article-polisher/chapter-check] error', e);
    return serverError(e);
  }
}
