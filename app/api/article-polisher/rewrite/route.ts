import type { NextRequest } from 'next/server';
import { executeSkill } from '@/app/lib/ai/skills/executor';
import { articleRewriteSkill } from '@/app/lib/ai/skills/article/polish';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { text, instruction } = (await req.json()) as {
      text: string;
      instruction?: string;
    };

    if (!text) return fail('missing text');

    const prompt = instruction
      ? `请按以下要求重写文本：\n要求：${instruction}\n\n原文：\n${text}`
      : `请润色并重写以下文本，使其更通顺、专业：\n\n${text}`;

    const result = await executeSkill(articleRewriteSkill, { prompt });

    return ok({ rewritten: result.text });
  } catch (e) {
    console.error('[article-polisher/rewrite] error', e);
    return serverError(e);
  }
}
