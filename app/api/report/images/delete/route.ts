import { NextRequest, NextResponse } from "next/server";
import { deleteObjectRaw } from "@/app/lib/minio-client";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(()=>null);
    const objectName = body?.objectName as string;
    if (!objectName || typeof objectName !== 'string') {
      return NextResponse.json({ ok: false, error: 'missing objectName' }, { status: 400 });
    }
    await deleteObjectRaw(objectName);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'delete failed' }, { status: 500 });
  }
}
