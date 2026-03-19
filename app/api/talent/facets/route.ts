import { NextRequest, NextResponse } from 'next/server'
import { getCollection } from '@/app/lib/mongo/mongodb-serverMcp'

const DEFAULT_COLLECTION = process.env.TALENT_COLLECTION || 'Talent_202509'

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams
    const collection = q.get('collection') || DEFAULT_COLLECTION
    const col = await getCollection<any>(collection)
    // Collect from both top-level and nested result.*
    const [topSchools, topMajors, topDegrees] = await Promise.all([
      col.distinct('school'),
      col.distinct('major'),
      col.distinct('degree_tier'),
    ])
    const [resSchools, resMajors, resDegrees] = await Promise.all([
      col.distinct('result.university'),
      col.distinct('result.major'),
      col.distinct('result.degree'),
    ])
    const schools = Array.from(new Set([...(topSchools || []), ...(resSchools || [])].filter(Boolean)))
    const majors = Array.from(new Set([...(topMajors || []), ...(resMajors || [])].filter(Boolean)))
    const degreeTiers = Array.from(new Set([...(topDegrees || []), ...(resDegrees || [])].filter(Boolean)))
    return NextResponse.json({ success: true, collection, schools, majors, degreeTiers })
  } catch (e: any) {
    console.error('[talent:facets] error:', e)
    return NextResponse.json({ success: false, error: e?.message || 'Failed to load facets' }, { status: 500 })
  }
}
