import type { NextRequest } from 'next/server';
import { retrieveChunks } from '@/app/lib/knowledge/retriever';
import { knowledgeAnswerSkill } from '@/app/lib/ai/skills/knowledge/answer';
import { executeSkillStream } from '@/app/lib/ai/skills/executor';

export const runtime = 'nodejs';

/** POST: 知识库问答 - 流式响应 */
export async function POST(req: NextRequest) {
  try {
    const { query, history } = (await req.json()) as {
      query: string;
      history?: Array<{ role: string; content: string }>;
    };

    if (!query) {
      return new Response(
        JSON.stringify({ type: 'error', error: 'missing query' }) + '\n',
        { status: 400, headers: { 'Content-Type': 'application/x-ndjson' } },
      );
    }

    // 检索相关知识块
    const chunks = await retrieveChunks(query, 5);

    // 构建来源元数据
    const sources = chunks.map((c, i) => ({
      index: i + 1,
      fileName: c.fileName,
      chunkIndex: c.chunkIndex,
      text: c.text,
      score: c.score,
    }));

    // 构建带参考资料的提示词
    let contextBlock = '';
    if (chunks.length > 0) {
      const refs = chunks
        .map(
          (c, i) =>
            `[${i + 1}] ${c.fileName} 第${c.chunkIndex + 1}段: ${c.text}`,
        )
        .join('\n\n');
      contextBlock = `基于以下参考资料回答用户问题。在回答中用[1][2]等标注信息来源。如果参考资料中没有相关信息，请如实说明。\n\n参考资料：\n${refs}\n\n用户问题: ${query}`;
    } else {
      contextBlock = `没有检索到相关参考资料。请告知用户知识库中暂无相关信息。\n\n用户问题: ${query}`;
    }

    // 构建消息列表
    const messages: Array<{ role: string; content: string }> = [
      ...(history ?? []),
      { role: 'user', content: contextBlock },
    ];

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          // 第一行: 来源元数据
          controller.enqueue(
            encoder.encode(
              JSON.stringify({ type: 'sources', sources }) + '\n',
            ),
          );

          // 流式传输 AI 响应
          const result = executeSkillStream(knowledgeAnswerSkill, {
            messages,
          });

          for await (const chunk of result.textStream) {
            controller.enqueue(
              encoder.encode(
                JSON.stringify({ type: 'text', text: chunk }) + '\n',
              ),
            );
          }

          controller.enqueue(
            encoder.encode(JSON.stringify({ type: 'done' }) + '\n'),
          );
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'stream error';
          controller.enqueue(
            encoder.encode(
              JSON.stringify({ type: 'error', error: message }) + '\n',
            ),
          );
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'unknown error';
    return new Response(
      JSON.stringify({ type: 'error', error: message }) + '\n',
      { status: 500, headers: { 'Content-Type': 'application/x-ndjson' } },
    );
  }
}
