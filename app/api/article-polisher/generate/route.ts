import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { executeSkill, executeSkillStructured } from '@/app/lib/ai/skills/executor';
import { articleGenerateSkill } from '@/app/lib/ai/skills/article/polish';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

const outlineSchema = z.object({
  title: z.string(),
  sections: z.array(
    z.object({
      heading: z.string(),
      keyPoints: z.array(z.string()),
    }),
  ),
});

export async function POST(req: NextRequest) {
  try {
    const { topic, style, keyPoints } = (await req.json()) as {
      topic: string;
      style: string;
      keyPoints?: string;
    };

    if (!topic) return fail('missing topic');
    if (!style) return fail('missing style');

    // Step 1: 生成大纲
    const outlinePrompt = [
      `请为以下主题生成文章大纲。`,
      `主题：${topic}`,
      `风格：${style}`,
      keyPoints ? `要点：${keyPoints}` : '',
      '',
      '生成包含标题和分节的大纲结构。',
    ]
      .filter(Boolean)
      .join('\n');

    const outline = await executeSkillStructured(
      articleGenerateSkill,
      { prompt: outlinePrompt },
      outlineSchema,
    );

    // Step 2: 逐节生成内容
    const sectionTexts: string[] = [];

    for (const section of outline.sections) {
      const sectionPrompt = [
        `文章标题：${outline.title}`,
        `当前章节：${section.heading}`,
        `本节要点：${section.keyPoints.join('、')}`,
        `风格：${style}`,
        '',
        '请撰写本节内容，直接输出正文，不要包含章节标题。',
      ].join('\n');

      const result = await executeSkill(articleGenerateSkill, {
        prompt: sectionPrompt,
      });

      sectionTexts.push(result.text);
    }

    // Step 3: 组装完整文章
    const parts: string[] = [`# ${outline.title}`, ''];

    for (let i = 0; i < outline.sections.length; i++) {
      parts.push(`## ${outline.sections[i].heading}`, '');
      parts.push(sectionTexts[i], '');
    }

    const article = parts.join('\n');

    return ok({ article, outline });
  } catch (e) {
    console.error('[article-polisher/generate] error', e);
    return serverError(e);
  }
}
