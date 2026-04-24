import { NextRequest, NextResponse } from 'next/server'
import { getCollection } from '@/app/lib/mongo/mongodb-serverMcp'
let getFileUrlRaw: undefined | ((p: string) => Promise<string>)
let statObjectRaw: undefined | ((p: string) => Promise<boolean>)
try {
  // Optional fallback if MinIO client exists
  // @ts-ignore
  const mod = require('@/app/lib/minio-client')
  getFileUrlRaw = mod?.getFileUrlRaw
  statObjectRaw = mod?.statObjectRaw
} catch {}

// GET /api/talent/file-url?path=resume/xxx.pdf
const DEFAULT_COLLECTION = process.env.TALENT_COLLECTION || 'Talent_202509'

function buildCandidateKeys(path: string) {
  const normalizedPath = path.trim().replace(/^\/+/, '')
  const baseName = normalizedPath.split('/').pop() || normalizedPath
  const prefix = (process.env.MINIO_PREFIX || 'mcpServer/talent/').replace(/^\/+|\/+$/g, '')

  return Array.from(new Set([
    normalizedPath,
    baseName,
    prefix ? `${prefix}/${normalizedPath}` : normalizedPath,
    prefix ? `${prefix}/${baseName}` : baseName,
  ].filter(Boolean)))
}

function buildDocCandidateKeys(path: string, doc: any) {
  return Array.from(new Set([
    ...buildCandidateKeys(path),
    ...buildCandidateKeys(doc?.file_path || ''),
    ...buildCandidateKeys(doc?.path || ''),
    ...buildCandidateKeys(doc?.source || ''),
    ...buildCandidateKeys(doc?.basename || ''),
    ...buildCandidateKeys(doc?.name || ''),
  ].filter(Boolean)))
}

async function resolveObjectKey(candidates: string[]) {
  if (!statObjectRaw) {
    return candidates[0] || null
  }

  for (const candidate of candidates) {
    try {
      const exists = await statObjectRaw(candidate)
      if (exists) return candidate
    } catch {}
  }

  return null
}

export async function GET(req: NextRequest) {
  try {
    const path = req.nextUrl.searchParams.get('path')
    const collection = req.nextUrl.searchParams.get('collection') || DEFAULT_COLLECTION
    if (!path) {
      return NextResponse.json({ error: 'Missing path' }, { status: 400 })
    }
    // 1) Try Mongo record and derive a valid object key first
    try {
      const col = await getCollection<any>(collection)
      const doc = await col.findOne({ $or: [
        { file_path: path },
        { path },
        { basename: path?.split('/').pop() },
        { name: path?.split('/').pop() },
        { source: path?.split('/').pop() },
      ] })
      const resolvedKey = await resolveObjectKey(buildDocCandidateKeys(path, doc))
      if (resolvedKey && getFileUrlRaw) {
        const url = await getFileUrlRaw(resolvedKey)
        return NextResponse.json({ success: true, url, objectKey: resolvedKey })
      }

      const urlFromDb = doc?.file_url || doc?.url
      if (urlFromDb) {
        return NextResponse.json({ success: true, url: urlFromDb })
      }
    } catch {}

    // 2) Fallback to MinIO if available
    if (getFileUrlRaw) {
      const resolvedKey = await resolveObjectKey(buildCandidateKeys(path))
      if (resolvedKey) {
        const url = await getFileUrlRaw(resolvedKey)
        return NextResponse.json({ success: true, url, objectKey: resolvedKey })
      }
    }

    // 3) Public URL construction fallback (path treated as "source" basename)
    try {
      const PUBLIC_ENDPOINT = process.env.MINIO_ENDPOINT || 'http://localhost:9069'
      const BUCKET = process.env.MINIO_BUCKET || 'next-chatllm-files'
      const key = (await resolveObjectKey(buildCandidateKeys(path))) || buildCandidateKeys(path)[0]
      if (!key) {
        return NextResponse.json({ success: false, error: 'No file url found' }, { status: 404 })
      }
      const publicUrl = `${PUBLIC_ENDPOINT.replace(/\/$/, '')}/${encodeURIComponent(BUCKET)}/${key.split('/').map(encodeURIComponent).join('/')}`
      return NextResponse.json({ success: true, url: publicUrl, objectKey: key })
    } catch {}

    return NextResponse.json({ success: false, error: 'No file url found' }, { status: 404 })
  } catch (e: any) {
    console.error('[talent:file-url] error:', e)
    return NextResponse.json({ success: false, error: e?.message || 'Failed to generate url' }, { status: 500 })
  }
}
