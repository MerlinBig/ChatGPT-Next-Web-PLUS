import { NextRequest, NextResponse } from 'next/server';
import { getCollection } from '@/app/lib/mongo/mongodb-serverMcp';

export const runtime = 'nodejs';

const LIKE_COLLECTION = process.env.TALENT_LIKE_COLLECTION || 'Talent_Like';

// GET /api/talent/like?collection=Talent_202509
// 返回某个人才集合下所有已标记的喜欢/不喜欢记录
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const collection = searchParams.get('collection') || undefined;

    const col = await getCollection<any>(LIKE_COLLECTION);
    const filter: any = {};
    if (collection) filter.collection = collection;

    const items = await col
      .find(filter)
      .sort({ updatedAt: -1, _id: 1 })
      .toArray();

    return NextResponse.json({ success: true, items });
  } catch (e: any) {
    console.error('[talent:like][GET] error:', e);
    return NextResponse.json(
      { success: false, error: e?.message || 'Failed to load likes' },
      { status: 500 },
    );
  }
}

// POST /api/talent/like
// body: { collection: string; file_path: string; status: 'liked' | 'disliked' | 'none'; item?: any }
// status = 'none' 表示取消（删除记录）
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { collection, file_path, status, item } = body || {};

    if (!collection || !file_path) {
      return NextResponse.json(
        { success: false, error: 'collection 和 file_path 必填' },
        { status: 400 },
      );
    }

    const col = await getCollection<any>(LIKE_COLLECTION);

    if (status === 'none') {
      await col.deleteOne({ collection, file_path });
      return NextResponse.json({ success: true, removed: true });
    }

    if (status !== 'liked' && status !== 'disliked') {
      return NextResponse.json(
        { success: false, error: 'status 必须是 liked / disliked / none 之一' },
        { status: 400 },
      );
    }

    const now = new Date();
    const doc = {
      collection,
      file_path,
      status,
      name: item?.name ?? '',
      school: item?.school ?? '',
      degree_tier: item?.degree_tier ?? '',
      major: item?.major ?? '',
      updatedAt: now,
    };

    const result = await col.findOneAndUpdate(
      { collection, file_path },
      {
        $set: doc,
        $setOnInsert: { createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );

    const saved = (result && (result as any).value) || doc;

    return NextResponse.json({ success: true, item: saved });
  } catch (e: any) {
    console.error('[talent:like][POST] error:', e);
    return NextResponse.json(
      { success: false, error: e?.message || 'Failed to update like status' },
      { status: 500 },
    );
  }
}
