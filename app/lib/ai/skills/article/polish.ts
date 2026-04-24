import type { Skill } from '../types';
import { registerSkill } from '../registry';

/** 文章润色纠错技能 */
export const articlePolishSkill: Skill = {
  name: 'article-polish',
  description: '分析段落中的错别字、语法、风格和冗余问题，返回结构化纠错结果',
  systemPrompt: [
    '你是专业的中文文章纠错助手。',
    '分析用户给出的段落文本，找出以下问题：',
    '- typo: 错别字、拼写错误',
    '- grammar: 语法错误、用词不当',
    '- style: 风格问题、表述不佳',
    '- redundancy: 冗余表述、重复内容',
    '',
    '返回 corrections 数组，每项包含：',
    '- offset: 问题在段落文本中的字符偏移位置',
    '- length: 原文长度（字符数）',
    '- original: 有问题的原文',
    '- corrected: 修正后的文本',
    '- type: 问题类型（typo/grammar/style/redundancy）',
    '',
    '如果没有问题，返回空数组。offset 必须精确对应原文中的字符位置。',
  ].join('\n'),
  model: 'chat-model',
  temperature: 0.1,
};

/** 文章重写技能 */
export const articleRewriteSkill: Skill = {
  name: 'article-rewrite',
  description: '根据给定的风格或指令重写文本',
  systemPrompt: [
    '你是专业的中文写作助手。',
    '根据用户的指令，重写给定的文本。',
    '保持原文核心含义不变，按照要求的风格/语气/格式进行改写。',
    '直接返回重写后的文本，不要包含任何解释或标注。',
  ].join('\n'),
  model: 'chat-model',
  temperature: 0.3,
};

/** 文章生成技能 */
export const articleGenerateSkill: Skill = {
  name: 'article-generate',
  description: '根据主题和要点生成指定风格的文章',
  systemPrompt: [
    '你是专业的公文/文章写作助手。',
    '根据用户提供的主题、风格和要点，撰写一篇完整的文章。',
    '支持的风格：政务公文、工作周报、通知公告、工作总结。',
    '要求：',
    '- 结构清晰，分段合理',
    '- 用词规范，符合对应风格的写作惯例',
    '- 内容充实，围绕给定要点展开',
    '- 直接输出文章正文，不要包含额外说明',
  ].join('\n'),
  model: 'chat-model',
  temperature: 0.4,
};

registerSkill(articlePolishSkill);
registerSkill(articleRewriteSkill);
registerSkill(articleGenerateSkill);
