import type { NextRequest } from 'next/server';
import { correctionSchema } from '@/app/lib/ai/output/schemas';
import { executeSkillStructured } from '@/app/lib/ai/skills/executor';
import { articlePolishSkill } from '@/app/lib/ai/skills/article/polish';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { text, mode } = (await req.json()) as {
      text: string;
      mode: 'polish' | 'typo' | 'style';
    };

    if (!text) return fail('missing text');

    const modeHint: Record<string, string> = {
      polish: '请全面检查错别字、语法、风格和冗余问题。',
      typo: '请重点检查错别字和拼写错误。',
      grammar: '请重点检查语法错误、病句和用词不当的问题。',
      style: '请重点检查风格问题和表述优化空间。',
    };

    const paragraphs = text.split('\n\n').filter((p) => p.trim().length >= 10);

    let globalOffset = 0;
    const allCorrections: Array<{
      offset: number;
      length: number;
      original: string;
      corrected: string;
      type: 'typo' | 'grammar' | 'style' | 'redundancy';
    }> = [];

    for (const paragraph of paragraphs) {
      const paragraphStart = text.indexOf(paragraph, globalOffset);

      const prompt = [
        modeHint[mode] || modeHint.polish,
        '',
        '段落文本：',
        paragraph,
      ].join('\n');

      const result = await executeSkillStructured(
        articlePolishSkill,
        { prompt },
        correctionSchema,
      );

      for (const correction of result.corrections) {
        allCorrections.push({
          ...correction,
          offset: correction.offset + paragraphStart,
        });
      }

      globalOffset = paragraphStart + paragraph.length;
    }

    return ok({ corrections: allCorrections });
  } catch (e) {
    console.error('[article-polisher/polish] error', e);
    return serverError(e);
  }
}
