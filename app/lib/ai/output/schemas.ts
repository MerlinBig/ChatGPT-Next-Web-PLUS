import { z } from 'zod';

/** 通用表格输出 schema */
export const tableOutputSchema = z.object({
  columns: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      type: z.enum(['text', 'number', 'date']),
    }),
  ),
  rows: z.array(z.record(z.string(), z.any())),
});
export type TableOutput = z.infer<typeof tableOutputSchema>;

/** AI 建议/审查结果 schema */
export const suggestionSchema = z.object({
  items: z.array(
    z.object({
      location: z.string().describe('位置描述，如"第3段"或"第12行"'),
      original: z.string().describe('原文内容'),
      suggestion: z.string().describe('建议内容'),
      reason: z.string().describe('原因'),
      severity: z.enum(['error', 'warning', 'info']),
    }),
  ),
});
export type SuggestionOutput = z.infer<typeof suggestionSchema>;

/** 文本纠错 schema */
export const correctionSchema = z.object({
  corrections: z.array(
    z.object({
      offset: z.number().describe('修正位置（字符偏移）'),
      length: z.number().describe('原文长度'),
      original: z.string().describe('原文'),
      corrected: z.string().describe('修正后'),
      type: z.enum(['typo', 'grammar', 'style', 'redundancy']),
    }),
  ),
});
export type CorrectionOutput = z.infer<typeof correctionSchema>;

/** 规则审查结果 schema — 精简版，减少AI输出量 */
export const ruleCheckResultSchema = z.object({
  findings: z.array(
    z.object({
      excerpt: z.string().default(''),
      verdict: z.string().default('violation'),
      explanation: z.string().default(''),
      suggestion: z.string().optional().default(''),
    }),
  ),
});
export type RuleCheckResult = z.infer<typeof ruleCheckResultSchema>;
