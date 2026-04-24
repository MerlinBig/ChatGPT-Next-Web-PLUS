import type { Skill } from '../types';
import { registerSkill } from '../registry';

/** 知识问答技能 - 基于参考资料回答用户问题 */
export const knowledgeAnswerSkill: Skill = {
  name: 'knowledge-answer',
  description: '基于检索到的知识库参考资料回答用户问题，引用来源',
  systemPrompt: [
    '你是一个专业的知识问答助手。你的任务是基于提供的参考资料回答用户的问题。',
    '',
    '规则：',
    '1) 仔细阅读所有参考资料，基于其中的信息回答问题。',
    '2) 在回答中使用 [1]、[2] 等标注信息来源，对应参考资料的编号。',
    '3) 如果参考资料中没有足够的信息来回答问题，请如实说明"根据现有资料，无法找到相关信息"。',
    '4) 回答语言为中文，表达清晰、准确、简洁。',
    '5) 不要编造参考资料中不存在的信息。',
    '6) 如果多条参考资料包含相关信息，综合回答并分别标注来源。',
  ].join('\n'),
  model: 'chat-model',
  temperature: 0.3,
};

registerSkill(knowledgeAnswerSkill);
