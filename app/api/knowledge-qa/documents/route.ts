import type { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { getCollection } from '@/app/lib/mongo/mongodb-chatllm';
import { chunkText } from '@/app/lib/ai/files/extractor';
import { extractKeywords } from '@/app/lib/knowledge/chunker';
import type { KnowledgeChunk } from '@/app/lib/knowledge/chunker';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

/** GET: 列出所有知识库文档 */
export async function GET() {
  try {
    const col = await getCollection('agent_knowledge_docs');
    const docs = await col.find({}).sort({ createdAt: -1 }).toArray();
    return ok({ docs });
  } catch (e) {
    return serverError(e);
  }
}

/** POST: 导入文档并进行分块和关键词提取 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { fileName, text, objectName, size } = body as {
      fileName: string;
      text: string;
      objectName: string;
      size: number;
    };

    if (!fileName || !text) {
      return fail('missing fileName or text');
    }

    const docCol = await getCollection('agent_knowledge_docs');
    const chunkCol = await getCollection<KnowledgeChunk>('agent_knowledge_chunks');

    // 插入文档元数据
    const docResult = await docCol.insertOne({
      fileName,
      objectName: objectName ?? '',
      size: size ?? 0,
      charCount: text.length,
      createdAt: new Date(),
    });
    const docId = String(docResult.insertedId);

    // 切分文本
    const chunks = chunkText(text, 2000);

    // 为每个块提取关键词并存入数据库
    const chunkDocs: KnowledgeChunk[] = chunks.map((chunkText, index) => ({
      docId,
      fileName,
      chunkIndex: index,
      text: chunkText,
      keywords: extractKeywords(chunkText),
      charCount: chunkText.length,
    }));

    if (chunkDocs.length > 0) {
      await chunkCol.insertMany(chunkDocs);
    }

    // 更新文档记录中的块数
    await docCol.updateOne(
      { _id: new ObjectId(docId) },
      { $set: { chunkCount: chunkDocs.length } },
    );

    return ok({
      doc: {
        _id: docId,
        fileName,
        objectName: objectName ?? '',
        size: size ?? 0,
        charCount: text.length,
        chunkCount: chunkDocs.length,
        createdAt: new Date(),
      },
    });
  } catch (e) {
    return serverError(e);
  }
}
