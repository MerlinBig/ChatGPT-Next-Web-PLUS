import { NextRequest, NextResponse } from 'next/server'
import { getDatabase } from '@/app/lib/mongo/mongodb-serverMcp'

// GET /api/talent/collections
// 列出以 Talent_ 开头的集合名，按时间倒序（假设后缀为 YYYYMM 或 YYYYMMDD）
export async function GET(_req: NextRequest) {
  try {
    const db = await getDatabase()
    const cursor = db.listCollections({}, { nameOnly: true })
    const all: string[] = []
    for await (const c of cursor as any) {
      if (typeof c?.name === 'string' && c.name.startsWith('Talent_')) {
        all.push(c.name)
      }
    }
    // 尝试按数字后缀倒序
    all.sort((a, b) => {
      const na = parseInt(a.replace(/[^0-9]/g, '') || '0', 10)
      const nb = parseInt(b.replace(/[^0-9]/g, '') || '0', 10)
      return nb - na
    })
    return NextResponse.json({ success: true, items: all })
  } catch (e: any) {
    console.error('[talent:collections] error:', e)
    return NextResponse.json({ success: false, error: e?.message || 'Failed to list collections' }, { status: 500 })
  }
}
