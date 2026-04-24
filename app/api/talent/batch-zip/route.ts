import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';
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

  if (getFileUrlRaw) {
    try {
      const url = await getFileUrlRaw(path);
      if (url) return url;
    } catch {}
  }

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

// POST /api/talent/batch-zip
// body: { paths: string[]; collection?: string }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const paths: string[] = Array.isArray(body?.paths) ? body.paths : [];
    const collection: string = body?.collection || DEFAULT_COLLECTION;

    if (!paths.length) {
      return NextResponse.json({ success: false, error: 'No paths provided' }, { status: 400 });
    }

    const zip = new JSZip();

    for (const rawPath of paths) {
      const p = String(rawPath);
      const fileUrl = await resolveFileUrl(p, collection);
      if (!fileUrl) continue;
      const resp = await fetch(fileUrl);
      if (!resp.ok) continue;
      const arrayBuf = await resp.arrayBuffer();
      const baseName = p.split('/').pop() || 'file.pdf';
      zip.file(baseName, arrayBuf);
    }

    const out = await zip.generateAsync({ type: 'uint8array' });
    const content = new ArrayBuffer(out.byteLength);
    new Uint8Array(content).set(out);

    return new NextResponse(content, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="resumes.zip"',
        'Cache-Control': 'private, max-age=0, no-cache',
      },
    });
  } catch (e: any) {
    console.error('[talent:batch-zip] error:', e);
    return NextResponse.json(
      { success: false, error: e?.message || 'Failed to create zip' },
      { status: 500 },
    );
  }
}
