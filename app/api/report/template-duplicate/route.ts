import { NextRequest, NextResponse } from "next/server";
import { getFileUrlRaw, putObjectRaw } from "@/app/lib/minio-client";

export const runtime = "nodejs";

// Body: { path: string, newName?: string }
// Duplicates a template file in MinIO. If newName is provided, it will be used as the new filename (without folder).
// Returns: { ok: true, path: string }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null) as { path?: string; newName?: string } | null;
    if (!body || !body.path) {
      return NextResponse.json({ ok: false, error: "missing path" }, { status: 400 });
    }
    const srcPath = body.path.trim();

    // 1) presign and download source
    const url = await getFileUrlRaw(srcPath);
    const res = await fetch(url);
    if (!res.ok) return NextResponse.json({ ok: false, error: `source download failed: ${res.status}` }, { status: 404 });
    const buf = Buffer.from(await res.arrayBuffer());

    // 2) compute dest path in same folder
    const folder = srcPath.includes('/') ? srcPath.slice(0, srcPath.lastIndexOf('/')) : '';
    const srcName = srcPath.split('/').pop() || 'template.docx';
    const baseName = (body.newName || srcName.replace(/\.docx$/i, "-副本")).replace(/\/+/, '');
    const destName = baseName.toLowerCase().endsWith('.docx') ? baseName : `${baseName}.docx`;
    const destPath = folder ? `${folder}/${destName}` : destName;

    // 3) upload
    await putObjectRaw(destPath, buf, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

    return NextResponse.json({ ok: true, path: destPath });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'duplicate failed' }, { status: 500 });
  }
}
