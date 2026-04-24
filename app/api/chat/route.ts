import {
  streamText,
  UIMessage,
  convertToModelMessages,
  stepCountIs,
} from 'ai';
import { NextResponse } from 'next/server';
import { myProvider } from '@/app/lib/ai/providers';
import { generateSystemPrompt } from '@/app/lib/ai/systemPrompt';

export async function POST(req: Request) {
  const body = (await req.json()) as {
    messages?: UIMessage[];
    prompt?: string;
    appContext?: string;
  };

  const system = generateSystemPrompt(body.appContext);

  // 单次 prompt 模式（非流式）
  if (typeof body.prompt === 'string' && body.prompt.trim()) {
    const result = streamText({
      model: myProvider.languageModel('chat-model'),
      system,
      messages: await convertToModelMessages([
        { id: 'user_msg', role: 'user', content: body.prompt.trim() } as any,
      ]),
      stopWhen: stepCountIs(5),
    });

    const text = await (result as any).text;
    return NextResponse.json({ ok: true, text: String(text ?? '') });
  }

  // 多轮对话模式（流式）
  const messages = (body.messages ?? []) as UIMessage[];

  const result = streamText({
    model: myProvider.languageModel('chat-model'),
    system,
    messages: await convertToModelMessages(messages),
    stopWhen: stepCountIs(5),
  });

  return result.toUIMessageStreamResponse();
}
