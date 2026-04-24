import { NextRequest } from 'next/server';
import { ok, fail, serverError } from '@/app/lib/api/helpers';

export const runtime = 'nodejs';

/** POST /api/auto-table/fetch-source — 服务端抓取外部 URL 数据（避免 CORS） */
export async function POST(req: NextRequest) {
  try {
    const { url } = await req.json();
    if (!url) return fail('缺少 URL');

    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 AutoTable/1.0' },
      signal: AbortSignal.timeout(15000),
    });

    if (!resp.ok) {
      return fail(`请求失败: ${resp.status} ${resp.statusText}`);
    }

    const contentType = resp.headers.get('content-type') || '';
    const text = await resp.text();

    return ok({ data: text, contentType });
  } catch (e) {
    return serverError(e);
  }
}
