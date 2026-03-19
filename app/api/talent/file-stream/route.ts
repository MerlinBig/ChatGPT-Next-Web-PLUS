import { NextRequest, NextResponse } from 'next/server';
import { getCollection } from '@/app/lib/mongo/mongodb-serverMcp';

let getFileUrlRaw: undefined | ((p: string) => Promise<string>);
try {
  // 与 file-url 保持一致的 MinIO 客户端可选依赖
  // @ts-ignore
  const mod = require('@/app/lib/minio-client');
  getFileUrlRaw = mod?.getFileUrlRaw;
} catch {}

export const runtime = 'nodejs';

const DEFAULT_COLLECTION = process.env.TALENT_COLLECTION || 'Talent_202509';

async function resolveFileUrl(path: string, collection: string): Promise<string | null> {
  // 1) Mongo 里直接存的 file_url
  try {
    const col = await getCollection<any>(collection);
    const doc = await col.findOne({
      $or: [
        { file_path: path },
        { path },
        { basename: path?.split('/').pop() },
        { name: path?.split('/').pop() },
        { source: path?.split('/').pop() },
      ],
    });
    const urlFromDb = doc?.file_url || doc?.url;
    if (urlFromDb) return urlFromDb as string;
  } catch {}

  // 2) MinIO SDK 生成的临时 URL
  if (getFileUrlRaw) {
    try {
      const url = await getFileUrlRaw(path);
      if (url) return url;
    } catch {}
  }

  // 3) 直接拼 PUBLIC_ENDPOINT（通常是 9069），由服务器端去访问
  try {
    const PUBLIC_ENDPOINT = process.env.MINIO_ENDPOINT || 'http://localhost:9069';
    const BUCKET = process.env.MINIO_BUCKET || 'next-chatllm-files';
    const PREFIX = (process.env.MINIO_PREFIX || 'mcpServer/talent/')
      .replace(/^\/+|\/+$/g, '') + '/';
    const baseName = path.split('/').pop() || path;
    const key = path.includes('/') ? path : `${PREFIX}${baseName}`;
    const publicUrl = `${PUBLIC_ENDPOINT.replace(/\/$/, '')}/${encodeURIComponent(
      BUCKET,
    )}/${key
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    return publicUrl;
  } catch {}

  return null;
}

// GET /api/talent/file-stream?path=xxx.pdf&collection=Talent_202509
// 由服务端去拉取 MinIO / 9069 的文件流，再转发给浏览器
export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const path = url.searchParams.get('path');
    const downloadFlag = url.searchParams.get('download');
    const collection = url.searchParams.get('collection') || DEFAULT_COLLECTION;
    if (!path) {
      return NextResponse.json({ success: false, error: 'Missing path' }, { status: 400 });
    }

    const fileUrl = await resolveFileUrl(path, collection);
    if (!fileUrl) {
      return NextResponse.json({ success: false, error: 'File url not found' }, { status: 404 });
    }

    const upstream = await fetch(fileUrl);
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { success: false, error: `Upstream fetch failed: ${upstream.status}` },
        { status: 502 },
      );
    }

    const contentType = upstream.headers.get('content-type') || 'application/pdf';
    const disposition = upstream.headers.get('content-disposition');
    const filename = path.split('/').pop() || 'file.pdf';

    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=0, no-cache',
    };
    const forceDownload = downloadFlag === '1' || downloadFlag === 'true';
    if (forceDownload) {
      headers['Content-Disposition'] = `attachment; filename="${encodeURIComponent(filename)}"`;
    } else if (!disposition) {
      headers['Content-Disposition'] = `inline; filename="${encodeURIComponent(filename)}"`;
    } else {
      headers['Content-Disposition'] = disposition;
    }

    return new NextResponse(upstream.body, {
      status: 200,
      headers,
    });
  } catch (e: any) {
    console.error('[talent:file-stream] error:', e);
    return NextResponse.json(
      { success: false, error: e?.message || 'Failed to stream file' },
      { status: 500 },
    );
  }
}
