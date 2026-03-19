import { logger } from '../utils/logger';
import OpenAI from 'openai';

export type LLMConfig = {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  temperature?: number;
  maxTokens?: number;
};

export type Message = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

// 创建 OpenAI 实例，直接导出给 route.ts 等使用
export const openai = new OpenAI({
  apiKey: process.env.LLM_API_KEY,
  baseURL: process.env.LLM_API_URL,
  dangerouslyAllowBrowser: true // 允许在浏览器环境使用
});

/**
 * LLM 客户端
 * 对接 OpenAI API，支持 Function Calling
 */
export class LLMClient {
  private apiKey: string;
  private model: string;
  private temperature: number;
  private maxTokens: number;
  private client: OpenAI;
  
  constructor(config?: LLMConfig) {
    this.apiKey = config?.apiKey || process.env.LLM_API_KEY || '';
    this.model = config?.model || process.env.LLM_MODEL || 'gpt-3.5-turbo';
    this.temperature = config?.temperature || 0.7;
    this.maxTokens = config?.maxTokens || 1500;
    
    this.client = new OpenAI({
      apiKey: this.apiKey,
      baseURL: config?.baseUrl,
      dangerouslyAllowBrowser: true
    });
    
    if (!this.apiKey) {
      logger.warn('LLM API key not provided, ensure it\'s set in the environment');
    }
  }
  
  /**
   * 使用简单的单轮对话生成回复
   */
  async generate(prompt: string): Promise<string> {
    return this.chat([{ role: 'user', content: prompt }]);
  }

  /**
   * 支持多轮对话的消息生成
   */
  async chat(messages: Message[], tools?: any[]): Promise<string> {
    try {
      logger.info('Sending request to LLM API', { model: this.model });
      
      const params: any = {
        model: this.model,
        messages: messages,
        temperature: this.temperature,
        max_tokens: this.maxTokens
      };
      
      // 如果有提供 tools，添加到请求参数中
      if (tools && tools.length > 0) {
        params.tools = tools;
        params.tool_choice = 'auto';
      }

      // 使用 OpenAI 客户端发起请求
      const response = await this.client.chat.completions.create(params);

      logger.info('Received complete response from LLM API');
      
      // 返回生成的文本内容
      if (response.choices && response.choices[0]?.message?.content) {
        return response.choices[0].message.content;
      }
      
      return '';
    } catch (error) {
      if (error instanceof Error) {
        logger.error('LLM API request failed', { error: error.message });
        throw error;
      } else {
        logger.error('LLM API call failed with unexpected error', { error });
        throw new Error('Unknown error in LLM API call');
      }
    }
  }
}