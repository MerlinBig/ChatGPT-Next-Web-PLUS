import { NextRequest, NextResponse } from 'next/server'
import { getCollection } from '@/app/lib/mongo/mongodb-serverMcp'
let getFileUrlRaw: undefined | ((p: string) => Promise<string>)
try {
  // Optional fallback if MinIO client exists
  // @ts-ignore
  const mod = require('@/app/lib/minio-client')
  getFileUrlRaw = mod?.getFileUrlRaw
} catch {}

// GET /api/talent/file-url?path=resume/xxx.pdf
const DEFAULT_COLLECTION = process.env.TALENT_COLLECTION || 'Talent_202509'

export async function GET(req: NextRequest) {
  try {
    const path = req.nextUrl.searchParams.get('path')
    const collection = req.nextUrl.searchParams.get('collection') || DEFAULT_COLLECTION
    if (!path) {
      return NextResponse.json({ error: 'Missing path' }, { status: 400 })
    }
    // 1) Try Mongo record
    try {
      const col = await getCollection<any>(collection)
      const doc = await col.findOne({ $or: [
        { file_path: path },
        { path },
        { basename: path?.split('/').pop() },
        { name: path?.split('/').pop() },
        { source: path?.split('/').pop() },
      ] })
      const urlFromDb = doc?.file_url || doc?.url
      if (urlFromDb) {
        return NextResponse.json({ success: true, url: urlFromDb })
      }
    } catch {}

    // 2) Fallback to MinIO if available
    if (getFileUrlRaw) {
      const url = await getFileUrlRaw(path)
      return NextResponse.json({ success: true, url })
    }

    // 3) Public URL construction fallback (path treated as "source" basename)
    try {
      const PUBLIC_ENDPOINT = process.env.MINIO_ENDPOINT || 'http://localhost:9069'
      const BUCKET = process.env.MINIO_BUCKET || 'next-chatllm-files'
      const PREFIX = (process.env.MINIO_PREFIX || 'mcpServer/talent/').replace(/^\/+|\/+$/g, '') + '/'
      const baseName = path.split('/').pop() || path
      // If caller already passes a full key like mcpServer/talent/xxx.pdf, use it as key
      const key = path.includes('/') ? path : `${PREFIX}${baseName}`
      const publicUrl = `${PUBLIC_ENDPOINT.replace(/\/$/, '')}/${encodeURIComponent(BUCKET)}/${key.split('/').map(encodeURIComponent).join('/')}`
      return NextResponse.json({ success: true, url: publicUrl })
    } catch {}

    return NextResponse.json({ success: false, error: 'No file url found' }, { status: 404 })
  } catch (e: any) {
    console.error('[talent:file-url] error:', e)
    return NextResponse.json({ success: false, error: e?.message || 'Failed to generate url' }, { status: 500 })
  }
}
