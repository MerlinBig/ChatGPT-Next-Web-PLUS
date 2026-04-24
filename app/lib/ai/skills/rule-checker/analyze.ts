import type { Skill } from '../types';
import { registerSkill } from '../registry';

export const ruleAnalyzeSkill: Skill = {
  name: 'rule-check-analyze',
  description: '检查文档是否违反规则',
  systemPrompt: `/no_think
你是安全审查员。输出JSON，无违规返回{"findings":[]}。
{"findings":[{"excerpt":"原文15字","verdict":"violation","explanation":"说明15字","suggestion":"建议15字"}]}
verdict只能是violation或warning。每项不超15字。`,
  model: 'chat-model',
  temperature: 0.1,
};

registerSkill(ruleAnalyzeSkill);
