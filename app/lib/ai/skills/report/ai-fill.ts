import type { Skill } from '../types';
import { registerSkill } from '../registry';

/** 报告自动填充技能 */
export const aiFillSkill: Skill = {
  name: 'report-ai-fill',
  description: '自动补全报告模板分节中的缺失字段',
  systemPrompt: [
    '你是报告填写助手。只返回 JSON，不要包含任何多余文字或注释。',
    '',
    '规则：',
    '1) 输入是一个报告分节 JSON(section)，可能包含 title/text/date/image/reports/tables。',
    '2) 尽可能补全缺失字段，保持合理且不涉敏示例；已存在的非空值一律保留。',
    '3) image 数组元素为 { path: string, ... }，如无法推断，可给示例路径如 "/static/images/sample.png"。',
    '4) tables.rows 的每个单元格需是字符串；无法确定时给简短示例，如"示例"或"1"；不要留空。',
    '5) date 统一用"YYYY年M月D日"格式；文本尽量简短。',
    '6) 最终仅返回补全后的该分节 JSON 对象(严格 JSON)。',
  ].join('\n'),
  model: 'chat-model',
  temperature: 0.2,
};

registerSkill(aiFillSkill);
