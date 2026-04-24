import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { ok, fail, serverError } from '@/app/lib/api/helpers';
import { getCollection } from '@/app/lib/mongo/mongodb-chatllm';

const COLLECTION = 'agent_rules';

/** GET /api/rule-checker/rules — 获取所有规则 */
export async function GET() {
  try {
    const col = await getCollection(COLLECTION);
    const rules = await col.find({}).sort({ category: 1, name: 1 }).toArray();
    return ok({ rules });
  } catch (e) {
    return serverError(e);
  }
}

/** POST /api/rule-checker/rules — 创建规则 */
export async function POST(req: NextRequest) {
  try {
    const { name, category, content, keywords } = await req.json();
    if (!name || !content) return fail('缺少 name 或 content');

    const col = await getCollection(COLLECTION);
    const doc = {
      name,
      category: category || '通用',
      content,
      keywords: Array.isArray(keywords)
        ? keywords
        : (keywords || '').split(',').map((k: string) => k.trim()).filter(Boolean),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const result = await col.insertOne(doc);
    return ok({ rule: { ...doc, _id: result.insertedId } });
  } catch (e) {
    return serverError(e);
  }
}
