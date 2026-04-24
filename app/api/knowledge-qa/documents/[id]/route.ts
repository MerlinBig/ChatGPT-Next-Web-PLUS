import type { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { getCollection } from '@/app/lib/mongo/mongodb-chatllm';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

/** DELETE: 删除文档及其所有知识块 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    if (!id) return fail('missing id');

    const docCol = await getCollection('agent_knowledge_docs');
    const chunkCol = await getCollection('agent_knowledge_chunks');

    const doc = await docCol.findOne({ _id: new ObjectId(id) });
    if (!doc) return fail('document not found', 404);

    // 删除所有关联的知识块
    await chunkCol.deleteMany({ docId: id });
    // 删除文档记录
    await docCol.deleteOne({ _id: new ObjectId(id) });

    return ok({ deleted: id });
  } catch (e) {
    return serverError(e);
  }
}
