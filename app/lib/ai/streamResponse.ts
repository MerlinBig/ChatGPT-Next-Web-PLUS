import { ChatCompletionMessageParam } from "openai/resources";
import OpenAI from "openai";

// 扩展OpenAI类型以支持自定义参数
interface CustomChatCompletionParams {
    enable_thinking?: boolean;
}

// 扩展非流式请求参数
type CustomChatCompletionCreateParamsNonStreaming = OpenAI.ChatCompletionCreateParamsNonStreaming & CustomChatCompletionParams;

// 扩展流式请求参数
type CustomChatCompletionCreateParamsStreaming = OpenAI.ChatCompletionCreateParamsStreaming & CustomChatCompletionParams;

export async function streamResponseCall({
    messages,
    model,
    openai,
    enableThinking = false // 添加思考模式控制参数
}: {
    messages: ChatCompletionMessageParam[],
    model: string,
    openai: OpenAI,
    enableThinking?: boolean // 是否启用思考模式，true=思考，false=不思考
}) {


    console.log('启动流式响应...');
    try {

        // 尝试使用流式调用
        // 流式调用也需要始终设置enable_thinking为true，由指令词控制思考模式
        const response = await openai.chat.completions.create({
            model,
            messages: messages,
            stream: true,
            temperature: 0.7,
            enable_thinking: enableThinking // 流式调用中启用思考模式
        } as CustomChatCompletionCreateParamsStreaming);

        return {
            content: null,
            streamResponse: response, // 正确地保留AsyncIterable类型
        };
    } catch (streamError) {
        console.error('流式调用失败，尝试非流式返回:', streamError);
        // 如果流式调用失败，回退到非流式模式
        // 回退调用也需要enable_thinking为true
        const fallbackResponse = await openai.chat.completions.create({
            model,
            messages: messages,
            stream: false,
            temperature: 0.7,
            enable_thinking: false, // 非流式调用中启用思考模式
            // 非流式调用中移除 enable_thinking 参数
        } as CustomChatCompletionCreateParamsNonStreaming);

        return {
            content: fallbackResponse.choices[0].message.content,
            streamResponse: null
        };
    }
}

