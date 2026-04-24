import { NextRequest, NextResponse } from 'next/server';
import { getCollection } from '@/app/lib/mongo/mongodb-serverMcp';

let getFileUrlRaw: undefined | ((p: string) => Promise<string>);
let statObjectRaw: undefined | ((p: string) => Promise<boolean>);
try {
  // 与 file-url 保持一致的 MinIO 客户端可选依赖
  // @ts-ignore
  const mod = require('@/app/lib/minio-client');
  getFileUrlRaw = mod?.getFileUrlRaw;
  statObjectRaw = mod?.statObjectRaw;
} catch {}

export const runtime = 'nodejs';

const DEFAULT_COLLECTION = process.env.TALENT_COLLECTION || 'Talent_202509';

function repairMojibake(value: string) {
  if (!value) {
    return value;
  }

  try {
    const repaired = Buffer.from(value, 'latin1').toString('utf8');
    if (repaired && repaired !== value && !repaired.includes('�')) {
      return repaired;
    }
  } catch {}

  return value;
}

function buildCandidateKeys(path: string) {
  const normalizedPath = path.trim().replace(/^\/+/, '');
  const repairedPath = repairMojibake(normalizedPath).trim().replace(/^\/+/, '');
  const prefix = (process.env.MINIO_PREFIX || 'mcpServer/talent/').replace(/^\/+|\/+$/g, '');

  const variants = Array.from(new Set([normalizedPath, repairedPath].filter(Boolean)));

  return Array.from(
    new Set(
      variants.flatMap((variant) => {
        const baseName = variant.split('/').pop() || variant;
        return [
          variant,
          baseName,
          prefix ? `${prefix}/${variant}` : variant,
          prefix ? `${prefix}/${baseName}` : baseName,
        ].filter(Boolean);
      }),
    ),
  );
}

function buildDocCandidateKeys(path: string, doc: any) {
  return Array.from(
    new Set(
      [
        ...buildCandidateKeys(path),
        ...buildCandidateKeys(doc?.file_path || ''),
        ...buildCandidateKeys(doc?.path || ''),
        ...buildCandidateKeys(doc?.source || ''),
        ...buildCandidateKeys(doc?.result?.filename || ''),
        ...buildCandidateKeys(doc?.meta?.filename || ''),
        ...buildCandidateKeys(doc?.basename || ''),
        ...buildCandidateKeys(doc?.name || ''),
      ].filter(Boolean),
    ),
  );
}

async function resolveObjectKey(path: string) {
  const candidates = buildCandidateKeys(path);
  if (!statObjectRaw) {
    return candidates[0] || null;
  }

  for (const candidate of candidates) {
    try {
      const exists = await statObjectRaw(candidate);
      if (exists) {
        return candidate;
      }
    } catch {}
  }

  return null;
}

async function resolveObjectKeyFromCandidates(candidates: string[]) {
  if (!statObjectRaw) {
    return candidates[0] || null;
  }

  for (const candidate of candidates) {
    try {
      const exists = await statObjectRaw(candidate);
      if (exists) {
        return candidate;
      }
    } catch {}
  }

  return null;
}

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
    const resolvedKey = await resolveObjectKeyFromCandidates(buildDocCandidateKeys(path, doc));
    if (resolvedKey && getFileUrlRaw) {
      const resolvedUrl = await getFileUrlRaw(resolvedKey);
      if (resolvedUrl) return resolvedUrl;
    }
    const urlFromDb = doc?.file_url || doc?.url;
    if (urlFromDb) return urlFromDb as string;
  } catch {}

  // 2) MinIO SDK 生成的临时 URL
  if (getFileUrlRaw) {
    try {
      const resolvedKey = await resolveObjectKey(path);
      if (resolvedKey) {
        const url = await getFileUrlRaw(resolvedKey);
        if (url) return url;
      }
    } catch {}
  }

  // 3) 直接拼 PUBLIC_ENDPOINT（通常是 9069），由服务器端去访问
  try {
    const PUBLIC_ENDPOINT = process.env.MINIO_ENDPOINT || 'http://localhost:9069';
    const BUCKET = process.env.MINIO_BUCKET || 'next-chatllm-files';
    const key = (await resolveObjectKey(path)) || buildCandidateKeys(path)[0];
    if (!key) {
      return null;
    }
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
