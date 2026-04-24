import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { ok, fail, serverError } from '@/app/lib/api/helpers';
import { getCollection } from '@/app/lib/mongo/mongodb-chatllm';

const COLLECTION = 'agent_rules';

/** PUT /api/rule-checker/rules/[id] — 更新规则 */
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const col = await getCollection(COLLECTION);

    const update: Record<string, any> = { updatedAt: new Date() };
    if (body.name) update.name = body.name;
    if (body.category) update.category = body.category;
    if (body.content) update.content = body.content;
    if (body.keywords) {
      update.keywords = Array.isArray(body.keywords)
        ? body.keywords
        : body.keywords.split(',').map((k: string) => k.trim()).filter(Boolean);
    }

    await col.updateOne({ _id: new ObjectId(id) }, { $set: update });
    return ok({ updated: true });
  } catch (e) {
    return serverError(e);
  }
}

/** DELETE /api/rule-checker/rules/[id] — 删除规则 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const col = await getCollection(COLLECTION);
    await col.deleteOne({ _id: new ObjectId(id) });
    return ok({ deleted: true });
  } catch (e) {
    return serverError(e);
  }
}
