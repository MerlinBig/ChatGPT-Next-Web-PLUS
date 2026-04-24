import { NextRequest, NextResponse } from 'next/server'
import { getCollection } from '@/app/lib/mongo/mongodb-serverMcp'

const DEFAULT_COLLECTION = process.env.TALENT_COLLECTION || 'Talent_202509'

// GET /api/talent/resumes?page=1&pageSize=20&all=true
export async function GET(req: NextRequest) {
  try {
    const returnAll = req.nextUrl.searchParams.get('all') === 'true'
    const page = Math.max(parseInt(req.nextUrl.searchParams.get('page') || '1', 10), 1)
    const pageSize = Math.min(Math.max(parseInt(req.nextUrl.searchParams.get('pageSize') || '20', 10), 1), 1000)
    const collection = req.nextUrl.searchParams.get('collection') || DEFAULT_COLLECTION

    const col = await getCollection<any>(collection)

    const total = await col.countDocuments({})
    const cursor = col.find({}).sort({ updatedAt: -1 })
    const docs = returnAll
      ? await cursor.toArray()
      : await cursor.skip((page - 1) * pageSize).limit(pageSize).toArray()

    const items = docs.map((d: any) => {
      const resultFilename = d?.result?.filename || d?.meta?.filename || ''
      const source = d?.source || ''
      const path = d.file_path || d.path || source || resultFilename || d.basename || d.name || d._id?.toString?.() || ''
      const fileName = d.basename || d.name || resultFilename || (typeof source === 'string' ? (source.split('/').pop() || source) : '') || (typeof path === 'string' ? (path.split('/').pop() || path) : path)
      const url = d.file_url || d.url || ''
      return {
        path,
        fileName,
        size: d.size || 0,
        lastModified: d.updatedAt || d.createdAt || null,
        url,
        meta: d,
      }
    })

    return NextResponse.json({ success: true, collection, total, page: returnAll ? 1 : page, pageSize: returnAll ? items.length : pageSize, items })
  } catch (e: any) {
    console.error('[talent:resumes] error:', e)
    return NextResponse.json({ success: false, error: e?.message || 'Failed to list resumes' }, { status: 500 })
  }
}
