import type { ToolSet } from 'ai';

/** 可组合的 AI 能力单元 */
export interface Skill {
  name: string;
  description: string;
  /** 系统提示词，可以是字符串或根据上下文动态生成 */
  systemPrompt: string | ((ctx: SkillContext) => string);
  /** AI SDK tool 定义 */
  tools?: ToolSet;
  /** 模型 ID，对应 providers.ts 中的注册名，默认 'chat-model' */
  model?: string;
  maxSteps?: number;
  temperature?: number;
}

/** 技能执行上下文 */
export interface SkillContext {
  appName: string;
  /** 从上传文件中提取的文本内容 */
  fileContents?: FileContent[];
  /** 规则库条目（规则审查用） */
  rules?: RuleItem[];
  /** 扩展元数据 */
  metadata?: Record<string, unknown>;
}

/** 从文件中提取的文本内容 */
export interface FileContent {
  fileName: string;
  mimeType: string;
  /** 提取出的纯文本 */
  text: string;
  /** MinIO 存储路径 */
  objectName: string;
  size: number;
}

/** 规则库条目 */
export interface RuleItem {
  _id: string;
  name: string;
  category: string;
  content: string;
  keywords?: string[];
}

/** 技能执行输入 */
export interface SkillInput {
  messages?: Array<{ role: string; content: string }>;
  prompt?: string;
  context?: SkillContext;
}
