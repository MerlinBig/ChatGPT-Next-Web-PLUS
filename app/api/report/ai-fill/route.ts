import { NextRequest } from 'next/server';
import { generateText } from 'ai';
import { myProvider } from '@/app/lib/ai/providers';
import { aiFillSkill } from '@/app/lib/ai/skills/report/ai-fill';
import { constrainToSchema, mergeSection } from '@/app/lib/ai/output/section-merge';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { sectionKey, section, prompt } = await req.json();
    if (!sectionKey) return fail('missing sectionKey');

    const userPrompt = [
      `分节键：${sectionKey}`,
      `用户提示：${prompt || '(无)'}`,
      '请在不改变已有非空值的前提下补全以下分节。',
      '要求：不得留空字符串，缺失值给合理示例；只返回 JSON 对象。',
      `分节：\n${JSON.stringify(section || {}, null, 2)}`,
    ].join('\n');

    // 使用 AI SDK generateText 替代手动 fetch + SSE 解析
    const result = await generateText({
      model: myProvider.languageModel(aiFillSkill.model ?? 'chat-model'),
      system: aiFillSkill.systemPrompt as string,
      prompt: userPrompt,
      temperature: aiFillSkill.temperature,
    });

    let out: any = null;
    try {
      out = JSON.parse(result.text);
    } catch {
      // 尝试提取 JSON 对象
      const m = result.text.match(/\{[\s\S]*\}$/);
      if (m) {
        try { out = JSON.parse(m[0]); } catch { /* ignore */ }
      }
    }

    const looksEmpty = (obj: any) => {
      const s = JSON.stringify(obj || {});
      return s.replace(/\s|""/g, '').length < 4;
    };

    // 如果首次输出为空，用更高温度重试
    if (!out || looksEmpty(out)) {
      console.log('[ai-fill] first attempt empty, retrying with higher temperature');
      const retry = await generateText({
        model: myProvider.languageModel(aiFillSkill.model ?? 'chat-model'),
        system: aiFillSkill.systemPrompt as string,
        prompt: userPrompt + '\n请务必填充非空示例值。',
        temperature: 0.7,
      });
      try {
        out = JSON.parse(retry.text);
      } catch {
        const m = retry.text.match(/\{[\s\S]*\}$/);
        if (m) {
          try { out = JSON.parse(m[0]); } catch { /* ignore */ }
        }
      }
    }

    const constrained = constrainToSchema(section || {}, out || {});
    const merged = mergeSection(section || {}, constrained);

    return ok({ section: merged });
  } catch (e) {
    console.error('[ai-fill] error', e);
    return serverError(e);
  }
}
