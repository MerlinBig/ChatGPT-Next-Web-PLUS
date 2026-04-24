import type { FileContent, RuleItem } from '../skills/types';

/** 将文件内容拼接为 AI 可消费的上下文文本 */
export function buildFileAnalysisPrompt(files: FileContent[]): string {
  return files
    .map(
      (f) =>
        `--- 文件: ${f.fileName} (${f.mimeType}) ---\n${f.text}\n--- 文件结束 ---`,
    )
    .join('\n\n');
}

/** 将规则库条目拼接为上下文 */
export function buildRuleContextPrompt(rules: RuleItem[]): string {
  return rules
    .map(
      (r, i) => `规则${i + 1} [${r.category}] ${r.name}:\n${r.content}`,
    )
    .join('\n\n');
}

/** 包装为 JSON-only 指令 */
export function buildJsonOnlyPrompt(instruction: string): string {
  return `${instruction}\n\n规则：只返回严格 JSON，不要包含任何多余文字、注释或 markdown 代码块。`;
}
