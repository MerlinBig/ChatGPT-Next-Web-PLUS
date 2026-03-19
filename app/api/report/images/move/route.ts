import { NextRequest, NextResponse } from "next/server";
import { deleteObjectRaw, getFileUrlRaw, putObjectRaw, statObjectRaw } from "@/app/lib/minio-client";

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

function baseName(objectName: string) {
  const parts = (objectName || "").split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const objectNames = (body?.objectNames || []) as string[];
    const targetPath = cleanRelPath(body?.targetPath || "");

    if (!Array.isArray(objectNames) || objectNames.length === 0) {
      return NextResponse.json({ ok: false, error: "missing objectNames" }, { status: 400 });
    }

    const targetPrefix = targetPath ? `${KEY_PREFIX}${targetPath}/` : KEY_PREFIX;

    const moved: { from: string; to: string }[] = [];

    for (const from of objectNames) {
      if (typeof from !== "string" || !from.startsWith(KEY_PREFIX) || from.endsWith("/")) continue;
      const name = baseName(from);
      if (!name) continue;

      let to = `${targetPrefix}${name}`;
      if (to === from) continue;

      if (await statObjectRaw(to)) {
        // avoid overwrite
        to = `${targetPrefix}${Date.now()}-${name}`;
      }

      const url = await getFileUrlRaw(from);
      const res = await fetch(url);
      if (!res.ok) throw new Error("fetch origin failed");
      const buf = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get("content-type") || "application/octet-stream";

      await putObjectRaw(to, buf, contentType);
      await deleteObjectRaw(from);
      moved.push({ from, to });
    }

    return NextResponse.json({ ok: true, moved });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "move failed" }, { status: 500 });
  }
}
