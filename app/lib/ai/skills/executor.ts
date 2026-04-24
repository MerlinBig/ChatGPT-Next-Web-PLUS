import { streamText, generateText, stepCountIs } from 'ai';
import type { ZodType } from 'zod';
import { myProvider } from '../providers';
import type { Skill, SkillInput } from './types';

function resolveSystemPrompt(skill: Skill, input: SkillInput): string {
  if (typeof skill.systemPrompt === 'function') {
    return skill.systemPrompt(input.context ?? { appName: '' });
  }
  return skill.systemPrompt;
}

function resolveModel(skill: Skill) {
  return myProvider.languageModel(skill.model ?? 'chat-model');
}

/** 流式执行技能，返回 AI SDK StreamTextResult */
export function executeSkillStream(skill: Skill, input: SkillInput) {
  return streamText({
    model: resolveModel(skill),
    system: resolveSystemPrompt(skill, input),
    ...(input.messages ? { messages: input.messages as any } : {}),
    ...(input.prompt ? { prompt: input.prompt } : {}),
    tools: skill.tools,
    stopWhen: stepCountIs(skill.maxSteps ?? 5),
    temperature: skill.temperature,
  });
}

/** 非流式执行技能，返回完整文本结果 */
export async function executeSkill(skill: Skill, input: SkillInput) {
  return generateText({
    model: resolveModel(skill),
    system: resolveSystemPrompt(skill, input),
    ...(input.messages ? { messages: input.messages as any } : {}),
    ...(input.prompt ? { prompt: input.prompt } : {}),
    tools: skill.tools,
    stopWhen: stepCountIs(skill.maxSteps ?? 5),
    temperature: skill.temperature,
  });
}

/**
 * 从模型文本响应中提取 JSON
 * 处理: 纯JSON、```json 代码块、```代码块、混杂文本中的JSON
 */
function extractJSON(text: string): string {
  // 1. 尝试 ```json ... ``` 代码块
  const fenced = text.match(/```(?:json)?\s*\n?([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();

  // 2. 尝试找第一个 { 到最后一个 } 之间的内容
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first !== -1 && last > first) return text.slice(first, last + 1);

  return text.trim();
}

/**
 * 结构化输出：generateText + 手动 JSON 解析 + Zod 校验
 * 比 generateObject 对弱模型更健壮
 */
export async function executeSkillStructured<T>(
  skill: Skill,
  input: SkillInput,
  schema: ZodType<T>,
): Promise<T> {
  const systemPrompt = resolveSystemPrompt(skill, input);
  const userPrompt = input.prompt ?? '';

  const result = await generateText({
    model: resolveModel(skill),
    system: systemPrompt + '\n\n你必须以纯JSON格式回复，不要包含任何其他文字说明。',
    prompt: userPrompt,
    temperature: skill.temperature,
  });

  const raw = extractJSON(result.text);

  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      `模型返回的内容不是有效JSON。原始响应前200字: ${result.text.slice(0, 200)}`,
    );
  }

  let validated = schema.safeParse(parsed);
  if (validated.success) {
    return validated.data;
  }

  // 常见修复：AI 返回数组但 schema 期望对象包裹数组
  // 例如 AI 返回 [{...}] 但 schema 期望 { corrections: [{...}] }
  if (Array.isArray(parsed)) {
    const shapeDef = (schema as any)._def;
    const shape = typeof shapeDef?.shape === 'function'
      ? shapeDef.shape()
      : shapeDef?.shape;
    if (shape && typeof shape === 'object') {
      const keys = Object.keys(shape);
      if (keys.length === 1) {
        const wrapped = { [keys[0]]: parsed };
        validated = schema.safeParse(wrapped);
        if (validated.success) {
          return validated.data;
        }
      }
    }
  }

  throw new Error(
    `JSON结构不匹配: ${validated.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
  );
}
