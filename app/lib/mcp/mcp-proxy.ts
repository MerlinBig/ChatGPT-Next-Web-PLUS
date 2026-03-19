import { ParallelExecutor } from "./parallel-executor";
import { MCPOClient } from "./mcpo-client";
import type { ChatCompletionMessageParam } from "openai/resources";
import OpenAI from "openai";

// 扩展OpenAI类型以支持自定义参数
interface CustomChatCompletionParams {
  enable_thinking?: boolean;
}

// 扩展非流式请求参数
type CustomChatCompletionCreateParamsNonStreaming = OpenAI.ChatCompletionCreateParamsNonStreaming & CustomChatCompletionParams;

// 扩展流式请求参数
type CustomChatCompletionCreateParamsStreaming = OpenAI.ChatCompletionCreateParamsStreaming & CustomChatCompletionParams;

/**
 * MCP Proxy类
 * 用于在vLLM环境中实现工具调用功能
 * 通过将工具描述转换为文本指令，使不支持function calling的vLLM能够执行工具调用
 */
export class McpProxy {
  /**
   * 执行MCP工具调用，先让大模型识别工具调用意图，再执行工具调用
   * 专为表格数据输出模式设计，直接返回工具调用结果
   * 
   * @param 与 processWithToolCalling 完全相同的参数结构，便于一致性调用
   * @returns 工具调用结果
   */
  async executeMcpTools({
    messages,
    tools,
    model,
    openai,
    parallelExecutor,
    stream = false,
    enableThinking = false,
  }: {
    messages: ChatCompletionMessageParam[], // 消息列表，用于提取用户问题
    tools: any[], // 完整的工具定义列表，与 processWithToolCalling 保持一致
    model: string, // 模型名称，此处仅为兼容参数
    openai: OpenAI, // OpenAI 客户端，此处仅为兼容参数
    parallelExecutor: ParallelExecutor, // 并行执行器
    stream?: boolean, // 是否使用流式响应
    enableThinking?: boolean, // 是否启用思考模式
  }): Promise<any> {
    console.log('执行MCP工具调用，先让模型检测工具调用意图...');

    console.log('开始处理工具调用流程...');
    console.log('消息:', messages);
    // 注入工具说明到系统提示
    let systemPromptUpdated = false;
    const messagesWithTools = messages.map(msg => {
      if (msg.role === "system") {
        systemPromptUpdated = true;
        return {
          ...msg,
          content: this.buildSystemPromptWithTools(msg.content as string, tools)
        };
      }
      return msg;
    });

    // 如果没有系统提示，添加一个
    if (!systemPromptUpdated) {
      messagesWithTools.unshift({
        role: "system",
        content: this.buildSystemPromptWithTools("你是一个有用的AI助手。", tools)
      });
    }

    // 使用特殊指令词控制模型的思考模式
    const updatedMessages = this.applyThinkingModeControl(messagesWithTools, enableThinking);

    console.log(`当前思考模式控制: ${enableThinking ? '开启思考（/think）' : '关闭思考（/no_think）'}`);
    console.log('在最后一条用户消息添加了思考控制指令')

    console.log('发送工具增强的提示到vLLM...');

    // 调用 vLLM API 进行初次生成
    // 注意：对于非流式调用，enable_thinking参数必须显式设置为false
    // 实际思考控制由消息中的/think或/no_think指令词决定
    const response = await openai.chat.completions.create({
      model,
      messages: updatedMessages,
      stream: false,
      temperature: 0.7, // 可从配置获取
      enable_thinking: false // 非流式调用必须设置为false
    } as CustomChatCompletionCreateParamsNonStreaming);

    // 提取模型回应
    const assistantResponse = response.choices[0].message.content || '';
    // 某些大模型可能在 JSON 前后添加 <think>...</think> 思考区域，导致 JSON.parse 失败
    const cleaned = assistantResponse
      .replace(/<\/?think>/gi, "") // 去掉 <think> 标签
      .trim();
    console.log('vLLM初次响应:', cleaned.substring(0, 200) + '...');

    // 检查是否有工具调用意图
    const toolCalls = this.extractToolCalls(assistantResponse);

    if (!toolCalls) {
      console.log('未检测到工具调用意图，直接返回响应');
      // 无工具调用，直接返回结果
      return {
        content: assistantResponse,
        toolCalls: [],
        streamResponse: null
      };
    }

    console.log(`检测到${toolCalls.length}个工具调用意图`);

    // 构建工具服务调用格式
    const services = toolCalls.map(tc => ({
      name: tc.name,
      toolArguments: tc.arguments,
      tool_call_id: tc.id
    }));

    // 执行工具调用
    console.log('执行工具调用...');
    let results;
    try {
      results = await parallelExecutor.executeAll(services, false);
      console.log('工具执行完成，结果:', JSON.stringify(results).substring(0, 200) + '...');
    } catch (error) {
      console.error('工具执行失败:', error);
      results = services.map(() => ({ error: '工具执行失败' }));
    }
    
    // 直接返回工具执行的原始JSON结果
    console.log('返回原始工具执行结果...');
    return results;
  }

  /**
   * 通过指令词控制思考模式
   * 当enable_thinking为true时，可以在提示词中加上/no_think，使模型在之后的回复关闭思考模式。
   * 几轮对话重新开启思考模式，只需在最新输入的提示词加上/think。
   * @param messages 原始消息列表
   * @param enableThinking 是否启用思考模式
   * @returns 添加思考控制指令后的消息列表
   */
  applyThinkingModeControl(messages: ChatCompletionMessageParam[], enableThinking: boolean): ChatCompletionMessageParam[] {
    if (messages.length === 0) return messages;

    // 复制消息列表以避免修改原始对象
    const updatedMessages = [...messages];

    // 找到最后一条用户消息
    let lastUserMessageIndex = -1;
    for (let i = updatedMessages.length - 1; i >= 0; i--) {
      if (updatedMessages[i].role === "user") {
        lastUserMessageIndex = i;
        break;
      }
    }

    if (lastUserMessageIndex !== -1) {
      const lastUserMessage = updatedMessages[lastUserMessageIndex];
      let content = lastUserMessage.content as string;

      // 在消息开头添加思考控制指令
      if (enableThinking) {
        // 如果想让模型思考，使用 /think 指令
        content = `/think\n${content}`;
      } else {
        // 如果不想让模型思考，使用 /no_think 指令
        content = `/no_think\n${content}`;
      }

      // 更新消息内容
      updatedMessages[lastUserMessageIndex] = {
        ...lastUserMessage,
        content: content
      };
    }

    return updatedMessages;
  }

  /**
   * 将工具定义转换为文本格式
   */
  formatToolsAsPrompt(tools: any[]): string {
    return tools.map(tool => {
      let prompt = `工具名: ${tool.function.name}\n`;
      prompt += `描述: ${tool.function.description}\n`;

      // 添加参数说明
      if (tool.function.parameters?.properties) {
        prompt += "参数:\n";
        for (const [key, value] of Object.entries(tool.function.parameters.properties)) {
          const propDesc = (value as any).description || '无描述';
          const propType = (value as any).type || '任意类型';
          prompt += `  - ${key}: (${propType}) ${propDesc}\n`;
        }
      }

      return prompt;
    }).join('\n\n');
  }

  /**
   * 使用正则表达式从模型响应中提取工具调用意图
   */
  extractToolCalls(response: string): Array<{ name: string, arguments: any, id: string }> | null {
    // 提取完整JSON的辅助函数
    const extractCompleteJson = (text: string, startIndex: number): string | null => {
      let depth = 0;
      let inString = false;
      let escape = false;
      let start = -1;

      for (let i = startIndex; i < text.length; i++) {
        const char = text[i];

        if (inString) {
          if (escape) {
            escape = false;
          } else if (char === '\\') {
            escape = true;
          } else if (char === '"') {
            inString = false;
          }
          continue;
        }

        if (char === '"') {
          inString = true;
        } else if (char === '{') {
          if (start === -1) start = i;
          depth++;
        } else if (char === '}') {
          depth--;
          if (depth === 0 && start !== -1) {
            return text.substring(start, i + 1);
          }
        }
      }

      return null; // 没有找到完整的JSON
    };

    // 定义多种工具调用的匹配模式
    const toolPatterns = [
      // 格式1: 我将使用工具 xxx 参数是
      /使用工具\s+([a-zA-Z0-9_\/\-\.]+)[\s，,].*?参数[是为：:]\s*\{/g,
      // 格式2: 调用工具: xxx, 参数:
      /调用工具\s*[：:]\s*([a-zA-Z0-9_\/\-\.]+)[\s，,].*?参数\s*[：:]\s*\{/g,
      // 格式3: 工具: xxx, 参数:
      /工具\s*[：:]\s*([a-zA-Z0-9_\/\-\.]+)[\s，,].*?参数\s*[：:]\s*\{/g,
      // 格式4: function_name(
      /([a-zA-Z0-9_\/\-\.]+)\(\s*\{/g
    ];

    const toolCalls: Array<{ name: string, arguments: any, id: string }> = [];

    // 逐个尝试匹配模式
    for (const pattern of toolPatterns) {
      let match;
      while ((match = pattern.exec(response)) !== null) {
        const toolName = match[1];
        const jsonStartIndex = match.index + match[0].length - 1; // -1 因为我们已经包含了开始的 {

        // 使用辅助函数提取完整JSON
        const jsonStr = extractCompleteJson(response, jsonStartIndex);

        if (jsonStr) {
          try {
            const args = JSON.parse(jsonStr);
            toolCalls.push({
              name: toolName,
              arguments: args,
              id: `call_${toolCalls.length}`
            });
            console.log(`成功提取工具调用: ${toolName}, 参数:`, JSON.stringify(args).substring(0, 100));
          } catch (e) {
            console.error(`JSON解析失败:`, e, `原始文本:`, jsonStr);
            // 尝试修复JSON
            try {
              // 查找是否缺少结束大括号
              let fixedJson = jsonStr;

              // 检查JSON是否不完整，缺少右大括号
              const openBraces = (fixedJson.match(/\{/g) || []).length;
              const closeBraces = (fixedJson.match(/\}/g) || []).length;

              // 如果左大括号比右大括号多，添加缺失的右大括号
              if (openBraces > closeBraces) {
                console.log(`检测到JSON缺失${openBraces - closeBraces}个右大括号，尝试补充`);
                for (let i = 0; i < openBraces - closeBraces; i++) {
                  fixedJson += '}';
                }
              }

              // 常见格式错误修复
              fixedJson = fixedJson
                .replace(/'/g, '"')                  // 替换单引号为双引号
                .replace(/(\w+)\s*:/g, '"$1":')      // 为没有引号的键名添加引号(包含空格)
                .replace(/,\s*}/g, '}')              // 移除尾随逗号
                .replace(/,\s*,/g, ',')              // 移除重复逗号
                .replace(/("[^"]+")\s*([^:,\s\}])/g, '$1:$2') // 修复缺少冒号的情况
                .replace(/:\s*(\w+)(,|\}|$)/g, ':"$1"$2')   // 为没有引号的字符串值添加引号

              const args = JSON.parse(fixedJson);
              console.log("修复后的JSON解析成功:", fixedJson);

              toolCalls.push({
                name: toolName,
                arguments: args,
                id: `call_${toolCalls.length}`
              });
            } catch (e2) {
              console.error("修复后的JSON仍然解析失败，忽略本次工具调用");
            }
          }
        }
      }
    }

    console.log(`检测到${toolCalls.length}个工具调用意图`);
    return toolCalls.length > 0 ? toolCalls : null;
  }

  /**
   * 构建包含工具描述的系统提示
   */
  buildSystemPromptWithTools(originalPrompt: string, tools: any[]): string {
    const toolsText = this.formatToolsAsPrompt(tools);

    return `${originalPrompt}\n\n你可以使用以下工具来帮助解决问题:\n\n${toolsText}\n\n如果需要使用工具，请使用以下格式明确指出：
"我将使用工具 [工具名称]，参数是 {参数JSON格式}"
例如: "我将使用工具 search_web，参数是 {"query": "最新AI研究进展"}"

工具执行后，会给你返回结果，然后你可以基于结果继续回答。
如果不需要使用工具，请直接回答用户问题，不要提及工具。`;
  }

  /**
   * 处理工具调用流程
   */
  async processWithToolCalling({
    messages,
    tools,
    model,
    openai,
    parallelExecutor,
    stream = false,
    enableThinking = false // 添加思考模式控制参数
  }: {
    messages: ChatCompletionMessageParam[],
    tools: any[],
    model: string,
    openai: OpenAI,
    parallelExecutor: ParallelExecutor,
    stream?: boolean,
    enableThinking?: boolean // 是否启用思考模式，true=思考，false=不思考
  }) {
    console.log('开始处理工具调用流程...');
    console.log('消息:', messages);
    // 注入工具说明到系统提示
    let systemPromptUpdated = false;
    const messagesWithTools = messages.map(msg => {
      if (msg.role === "system") {
        systemPromptUpdated = true;
        return {
          ...msg,
          content: this.buildSystemPromptWithTools(msg.content as string, tools)
        };
      }
      return msg;
    });

    // 如果没有系统提示，添加一个
    if (!systemPromptUpdated) {
      messagesWithTools.unshift({
        role: "system",
        content: this.buildSystemPromptWithTools("你是一个有用的AI助手。", tools)
      });
    }

    // 使用特殊指令词控制模型的思考模式
    const updatedMessages = this.applyThinkingModeControl(messagesWithTools, enableThinking);

    console.log(`当前思考模式控制: ${enableThinking ? '开启思考（/think）' : '关闭思考（/no_think）'}`);
    console.log('在最后一条用户消息添加了思考控制指令')

    console.log('发送工具增强的提示到vLLM...');

    // 调用 vLLM API 进行初次生成
    // 注意：对于非流式调用，enable_thinking参数必须显式设置为false
    // 实际思考控制由消息中的/think或/no_think指令词决定
    const response = await openai.chat.completions.create({
      model,
      messages: updatedMessages,
      stream: false,
      temperature: 0.7, // 可从配置获取
      enable_thinking: false // 非流式调用必须设置为false
    } as CustomChatCompletionCreateParamsNonStreaming);

    // 提取模型回应
    const assistantResponse = response.choices[0].message.content || '';
    // 某些大模型可能在 JSON 前后添加 <think>...</think> 思考区域，导致 JSON.parse 失败
    const cleaned = assistantResponse
      .replace(/<\/?think>/gi, "") // 去掉 <think> 标签
      .trim();
    console.log('vLLM初次响应:', cleaned.substring(0, 200) + '...');

    // 检查是否有工具调用意图
    const toolCalls = this.extractToolCalls(assistantResponse);

    if (!toolCalls) {
      console.log('未检测到工具调用意图，直接返回响应');
      // 无工具调用，直接返回结果
      return {
        content: assistantResponse,
        toolCalls: [],
        streamResponse: null
      };
    }

    console.log(`检测到${toolCalls.length}个工具调用意图`);

    // 构建工具服务调用格式
    const services = toolCalls.map(tc => ({
      name: tc.name,
      toolArguments: tc.arguments,
      tool_call_id: tc.id
    }));

    // 执行工具调用
    console.log('执行工具调用...');
    let results;
    try {
      results = await parallelExecutor.executeAll(services, false);
      console.log('工具执行完成，结果:', JSON.stringify(results).substring(0, 200) + '...');
    } catch (error) {
      console.error('工具执行失败:', error);
      results = services.map(() => ({ error: '工具执行失败' }));
    }

    // 构建符合通义千问API要求的消息序列

    // 步骤1: 找出原始的系统和用户消息
    const systemMessages = updatedMessages.filter(msg => msg.role === "system");
    const userMessages = updatedMessages.filter(msg => msg.role === "user");
    const lastUserMessage = userMessages[userMessages.length - 1]; // 最后一条用户消息

    // 构建工具响应消息 - 使用用户消息格式传递工具结果
    // 这避免了通义千问可能不完全支持的tool消息类型
    const toolResults: Array<ChatCompletionMessageParam> = [];

    // 如果有工具调用结果，生成工具响应消息
    if (results && results.length > 0) {
      // 添加助手消息，记录工具调用意图
      toolResults.push({
        role: "assistant",
        content: assistantResponse
      });

      // 将工具结果作为用户消息添加
      for (let i = 0; i < results.length; i++) {
        // 确保结果是字符串形式
        let resultStr = '';
        try {
          resultStr = typeof results[i] === 'string' ? results[i] : JSON.stringify(results[i]);
        } catch (error) {
          console.error('工具结果序列化失败:', error);
          resultStr = '"无法处理的工具返回结果"';
        }

        toolResults.push({
          role: "user",
          content: `【工具返回结果】工具 ${services[i].name} 的执行结果: ${resultStr}`
        });
      }

      // 添加最终用户指令
      toolResults.push({
        role: "user",
        content: "根据工具执行结果，继续回答我的问题。"
      });
    }

    // 构建最终消息序列 - 简化结构以符合通义千问API要求
    const finalMessages: ChatCompletionMessageParam[] = [];

    // 1. 保留第一个系统消息（如果存在）
    if (systemMessages.length > 0) {
      finalMessages.push(systemMessages[0]);
    }

    // 2. 保留原始的用户消息
    if (lastUserMessage) {
      finalMessages.push(lastUserMessage);
    }

    // 3. 添加工具调用和结果消息
    toolResults.forEach(msg => finalMessages.push(msg));

    console.log(`最终请求包含${finalMessages.length}条消息`);

    // 返回流式响应或完整响应
    if (stream) {
      console.log('启动流式响应...');
      try {
        // 检查消息数量，通义千问API可能有消息数量限制
        let optimizedMessages = [...finalMessages];

        if (finalMessages.length > 10) {
          console.log(`消息数量过多(${finalMessages.length})，进行压缩...`);
          // 保留关键消息: 第一条system消息（如果存在），最后3条user消息，最后2条非user消息
          const systemMessages = finalMessages.filter(m => m.role === 'system').slice(0, 1);
          const userMessages = finalMessages.filter(m => m.role === 'user').slice(-3);
          const lastNonUserMessages = finalMessages.filter(m => m.role !== 'user').slice(-2);

          optimizedMessages = [...systemMessages, ...userMessages, ...lastNonUserMessages];
          console.log(`压缩后消息数量: ${optimizedMessages.length}`);
        }

        // 尝试使用流式调用
        // 流式调用也需要始终设置enable_thinking为true，由指令词控制思考模式
        const response = await openai.chat.completions.create({
          model,
          messages: optimizedMessages,
          stream: true,
          temperature: 0.7,
          enable_thinking: true // 流式调用中启用思考模式
        } as CustomChatCompletionCreateParamsStreaming);

        return {
          content: null,
          toolCalls,
          streamResponse: response, // 正确地保留AsyncIterable类型
        };
      } catch (streamError) {
        console.error('流式调用失败，尝试非流式返回:', streamError);
        // 如果流式调用失败，回退到非流式模式
        // 回退调用也需要enable_thinking为true
        const fallbackResponse = await openai.chat.completions.create({
          model,
          messages: finalMessages,
          stream: false,
          temperature: 0.7,
          enable_thinking: false, // 非流式调用中启用思考模式
          // 非流式调用中移除 enable_thinking 参数
        } as CustomChatCompletionCreateParamsNonStreaming);

        return {
          content: fallbackResponse.choices[0].message.content,
          toolCalls,
          streamResponse: null
        };
      }
    } else {
      console.log('请求完整响应...');
      // 最终调用也需要enable_thinking为true
      const finalResponse = await openai.chat.completions.create({
        model,
        messages: finalMessages,
        stream: false,
        temperature: 0.7,
        enable_thinking: false // 始终为true，由指令词控制思考模式
      } as CustomChatCompletionCreateParamsNonStreaming);

      return {
        content: finalResponse.choices[0].message.content,
        toolCalls,
        streamResponse: null
      };
    }
  }
}
