import { getCollection } from "@/app/lib/mongo/mongodb-chatllm";
import { ChatMessage } from "@/app/types/chat";
import type { ChatCompletionMessageParam } from "openai/resources";

/**
 * 获取对话上下文
 * @param chatId 对话ID
 * @returns 对话上下文，包含消息列表
 */
export async function getConversationContext(chatId: string) {
  if (!chatId) return null;
  
  try {
    const collection = await getCollection("chats");
    const chat = await collection.findOne({ id: chatId });
    
    if (chat && chat.messages) {
      // 使用最近几条消息作为上下文
      const recentMessages = chat.messages.slice(-5);
      
      // 转换为OpenAI消息格式
      const messages: ChatCompletionMessageParam[] = recentMessages.map((msg: ChatMessage) => ({
        role: msg.role as "user" | "assistant" | "system",
        content: msg.content || "",
      }));
      
      return { 
        id: chatId,
        messages
      };
    }
  } catch (error) {
    console.error("获取对话上下文失败:", error);
  }
  
  return null;
}

/**
 * 创建系统提示消息
 * @param content 提示内容
 * @returns 系统提示消息
 */
export function createSystemPrompt(content: string): ChatCompletionMessageParam {
  return {
    role: "system",
    content
  };
}

/**
 * 创建用户消息
 * @param content 消息内容
 * @returns 用户消息
 */
export function createUserMessage(content: string): ChatCompletionMessageParam {
  return {
    role: "user",
    content
  };
}

/**
 * 创建助手消息
 * @param content 消息内容
 * @returns 助手消息
 */
export function createAssistantMessage(content: string): ChatCompletionMessageParam {
  return {
    role: "assistant",
    content
  };
}
