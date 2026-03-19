import { NextRequest, NextResponse } from "next/server";
import { putObjectRaw } from "@/app/lib/minio-client";

const KEY_PREFIX = "mcpServer/report_images/";

export const runtime = "nodejs";

function cleanRelPath(raw: string) {
  return (raw || "")
    .trim()
    .replace(/\\/g, "/")
    .split("/")
    .map((s) => s.trim())
    .filter((s) => !!s && s !== "." && s !== "..")
    .join("/");
}

function cleanFolderName(raw: string) {
  const s = (raw || "").trim().replace(/\\/g, "/");
  const last = s.split("/").filter(Boolean).pop() || "";
  // avoid illegal characters for object names and avoid empty
  return last.replace(/[\\/:*?\"<>|]/g, "-").trim();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const path = cleanRelPath(body?.path || "");
    const name = cleanFolderName(body?.name || "");
    if (!name) {
      return NextResponse.json({ ok: false, error: "missing folder name" }, { status: 400 });
    }

    const prefix = path ? `${KEY_PREFIX}${path}/` : KEY_PREFIX;
    const folderObjectName = `${prefix}${name}/`;

    // Create folder placeholder object (MinIO/S3 style)
    await putObjectRaw(folderObjectName, Buffer.alloc(0), "application/x-directory");

    return NextResponse.json({ ok: true, objectName: folderObjectName, name });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "create folder failed" }, { status: 500 });
  }
}
