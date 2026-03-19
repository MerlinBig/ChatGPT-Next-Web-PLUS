import { NextRequest, NextResponse } from "next/server";
import { deleteObjectRaw, getFileUrlRaw, listObjectsByPrefixRaw, putObjectRaw } from "@/app/lib/minio-client";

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
  return last.replace(/[\\/:*?\"<>|]/g, "-").trim();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const path = cleanRelPath(body?.path || "");
    const oldName = cleanFolderName(body?.oldName || "");
    const newName = cleanFolderName(body?.newName || "");

    if (!oldName || !newName) {
      return NextResponse.json({ ok: false, error: "missing oldName or newName" }, { status: 400 });
    }
    if (oldName === newName) {
      return NextResponse.json({ ok: true, noChange: true });
    }

    const basePrefix = path ? `${KEY_PREFIX}${path}/` : KEY_PREFIX;
    const oldPrefix = `${basePrefix}${oldName}/`;
    const newPrefix = `${basePrefix}${newName}/`;

    const objects = await listObjectsByPrefixRaw(oldPrefix, true);

    // Ensure target folder placeholder exists
    await putObjectRaw(newPrefix, Buffer.alloc(0), "application/x-directory");

    for (const obj of objects) {
      // Skip the root placeholder itself; it will be removed later.
      if (obj.name === oldPrefix) continue;

      const target = obj.name.replace(oldPrefix, newPrefix);

      if (obj.name.endsWith("/")) {
        await putObjectRaw(target, Buffer.alloc(0), "application/x-directory");
        await deleteObjectRaw(obj.name);
        continue;
      }

      const url = await getFileUrlRaw(obj.name);
      const res = await fetch(url);
      if (!res.ok) throw new Error("fetch origin failed");
      const buf = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get("content-type") || "application/octet-stream";
      await putObjectRaw(target, buf, contentType);
      await deleteObjectRaw(obj.name);
    }

    // Remove old folder placeholder
    try {
      await deleteObjectRaw(oldPrefix);
    } catch {}

    return NextResponse.json({ ok: true, oldPrefix, newPrefix });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "rename folder failed" }, { status: 500 });
  }
}
