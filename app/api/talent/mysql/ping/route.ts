import { NextResponse } from 'next/server'
import { ping } from '@/app/lib/mysql'

export async function GET() {
  try {
    const ok = await ping()
    return NextResponse.json({ success: ok })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e?.message || 'Ping failed' }, { status: 500 })
  }
}
