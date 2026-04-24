import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { getCollection } from '@/app/lib/mongo/mongodb-chatllm';
import { executeSkillStructured } from '@/app/lib/ai/skills/executor';
import { ruleAnalyzeSkill } from '@/app/lib/ai/skills/rule-checker/analyze';
import { ruleCheckResultSchema } from '@/app/lib/ai/output/schemas';
import { scanDocument } from '@/app/lib/ai/skills/rule-checker/scanner';
import type { FileContent } from '@/app/lib/ai/skills/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const { files, ruleIds, mode = 'fast' } = (await req.json()) as {
      files: FileContent[];
      ruleIds: string[];
      mode?: 'fast' | 'ai' | 'hybrid';
    };

    if (!files?.length || !ruleIds?.length) {
      return new Response(
        JSON.stringify({ ok: false, error: '缺少文件或规则' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const col = await getCollection('agent_rules');
    const rules = await col
      .find({ _id: { $in: ruleIds.map((id) => new ObjectId(id)) } })
      .toArray();

    if (!rules.length) {
      return new Response(
        JSON.stringify({ ok: false, error: '未找到选中的规则' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const compressRule = (content: string) => {
      const items = content.match(/\d+\.\s*[^\n]+/g);
      return items ? items.join('\n') : content.slice(0, 500);
    };

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (obj: Record<string, any>) =>
          controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'));

        send({ type: 'meta', total: files.length * rules.length });

        let findingsCount = 0;

        // ===== 阶段1：关键词快速扫描（所有模式都执行，秒出结果）=====
        send({ type: 'step', step: 1, label: '关键词扫描中...', detail: '' });

        for (const file of files) {
          for (const rule of rules) {
            const keywords: string[] = Array.isArray(rule.keywords) ? rule.keywords : [];
            const scanResults = scanDocument(file.text, keywords);

            for (const f of scanResults) {
              findingsCount++;
              send({
                type: 'finding',
                fileName: file.fileName,
                location: '',
                ruleName: rule.name,
                excerpt: f.excerpt,
                verdict: f.verdict,
                explanation: f.explanation,
                suggestion: f.suggestion,
                source: 'scan',
              });
            }
          }
        }

        send({
          type: 'step', step: 1,
          label: `关键词扫描完成`,
          detail: `发现 ${findingsCount} 条`,
        });

        // ===== 阶段2：AI 深度审查（仅 ai / hybrid 模式）=====
        if (mode === 'ai' || mode === 'hybrid') {
          send({ type: 'step', step: 2, label: 'AI 深度审查中...', detail: '正在调用大模型' });

          const aiStart = findingsCount;
          const tasks = files.flatMap((file) =>
            rules.map((rule) => ({
              fileName: file.fileName,
              text: file.text.slice(0, 4000),
              ruleName: rule.name,
              rulePoints: compressRule(rule.content),
            })),
          );

          await Promise.allSettled(
            tasks.map(async (task) => {
              try {
                const prompt = `规则:\n${task.rulePoints}\n\n文档:\n${task.text}`;
                const result = await executeSkillStructured(
                  ruleAnalyzeSkill,
                  { prompt },
                  ruleCheckResultSchema,
                );

                if (result.findings?.length > 0) {
                  for (const f of result.findings) {
                    findingsCount++;
                    send({
                      type: 'finding',
                      fileName: task.fileName,
                      location: '',
                      ruleName: task.ruleName,
                      excerpt: f.excerpt,
                      verdict: f.verdict,
                      explanation: f.explanation,
                      suggestion: f.suggestion || '',
                      source: 'ai',
                    });
                  }
                }
              } catch (e: any) {
                send({
                  type: 'error',
                  fileName: task.fileName,
                  ruleName: task.ruleName,
                  message: e.message?.slice(0, 150) || '分析失败',
                });
              }
            }),
          );

          send({
            type: 'step', step: 2,
            label: 'AI 审查完成',
            detail: `新增 ${findingsCount - aiStart} 条`,
          });
        }

        // ===== 完成 =====
        const lastStep = mode === 'fast' ? 2 : 3;
        send({
          type: 'step', step: lastStep,
          label: '审查完成',
          detail: `共 ${findingsCount} 条发现`,
        });
        send({
          type: 'summary',
          findingsCount,
          message: findingsCount === 0
            ? '审查完成，未发现问题。'
            : `审查完成，发现 ${findingsCount} 条违规。`,
        });
        send({ type: 'done' });
        controller.close();
      },
    });

    return new Response(stream, {
      headers: { 'Content-Type': 'application/x-ndjson' },
    });
  } catch (e) {
    return new Response(
      JSON.stringify({ ok: false, error: (e as Error).message }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
}
