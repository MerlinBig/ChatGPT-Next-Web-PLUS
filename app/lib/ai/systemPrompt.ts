/**
 * 通用智能体系统提示词
 * 各应用可基于此扩展自己的 system prompt
 */
export function generateSystemPrompt(appContext?: string) {
  const base = [
    '你是一个智能助手，服务于智能体应用平台。',
    '你擅长文档处理、数据分析、规则审查、文章编辑等任务。',
    '请根据用户的需求，准确、高效地完成任务。',
    '回答使用中文，保持简洁专业。',
  ].join('\n');

  if (appContext) {
    return `${base}\n\n当前应用上下文：\n${appContext}`;
  }
  return base;
}
