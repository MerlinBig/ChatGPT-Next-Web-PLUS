import { NextRequest, NextResponse } from "next/server";
import { deleteObjectRaw, getFileUrlRaw, putObjectRaw } from "@/app/lib/minio-client";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(()=>null);
    const objectName = body?.objectName as string;
    const newName = (body?.newName as string || '').trim();
    if (!objectName || !newName) {
      return NextResponse.json({ ok: false, error: 'missing objectName or newName' }, { status: 400 });
    }
    // compute target object key in same folder
    const idx = objectName.lastIndexOf('/');
    const folder = idx >= 0 ? objectName.slice(0, idx + 1) : '';
    const target = folder + newName;

    // fetch original then re-upload to new key, then delete old key
    const url = await getFileUrlRaw(objectName);
    const res = await fetch(url);
    if (!res.ok) throw new Error('fetch origin failed');
    const buf = Buffer.from(await res.arrayBuffer());
    const contentType = res.headers.get('content-type') || 'application/octet-stream';
    await putObjectRaw(target, buf, contentType);
    await deleteObjectRaw(objectName);
    return NextResponse.json({ ok: true, objectName: target });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'rename failed' }, { status: 500 });
  }
}
