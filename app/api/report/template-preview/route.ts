import { NextRequest, NextResponse } from "next/server";
import { getFileUrlRaw } from "@/app/lib/minio-client";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const path = searchParams.get("path") || "";
    if (!path) return NextResponse.json({ ok: false, error: "missing path" }, { status: 400 });
    const url = await getFileUrlRaw(path);
    return NextResponse.json({ ok: true, url });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "preview error" }, { status: 500 });
  }
}
