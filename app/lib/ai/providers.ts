import {
  customProvider,
  extractReasoningMiddleware,
  wrapLanguageModel,
} from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

const chatModelName = process.env.QWEN_CHAT_MODEL ?? 'qwen-plus';
const reasoningModelName = process.env.QWEN_REASONING_MODEL ?? chatModelName;
const imageModelName = process.env.QWEN_IMAGE_MODEL ?? 'qwen-image-2.0';

const qwen = createOpenAICompatible({
  name: 'qwen3',
  apiKey: process.env.PROVIDER_API_KEY,
  baseURL: process.env.PROVIDER_BASE_URL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  includeUsage: true,
  supportsStructuredOutputs: false,
});

export const myProvider = customProvider({
  languageModels: {
    'chat-model': qwen(chatModelName),
    'chat-model-reasoning': wrapLanguageModel({
      model: qwen(reasoningModelName),
      middleware: extractReasoningMiddleware({ tagName: 'think' }),
    }),
    // 'title-model': qwen('qwen3-max'),
    // 'artifact-model': qwen('qwen3-max'),
  },
  imageModels: {
    'small-model': qwen.imageModel(imageModelName),
  },
});
