import { NextRequest, NextResponse } from "next/server";
import { getFileUrlRaw, listObjectsByPrefixRaw } from "@/app/lib/minio-client";

const KEY_PREFIX = "mcpServer/report_images/";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawPath = (searchParams.get("path") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = Math.min(50, Math.max(1, parseInt(searchParams.get("pageSize") || "10", 10) || 10));

    const cleanPath = rawPath
      .replace(/\\/g, "/")
      .split("/")
      .map((s) => s.trim())
      .filter((s) => !!s && s !== "." && s !== "..")
      .join("/");

    const prefix = cleanPath ? `${KEY_PREFIX}${cleanPath}/` : KEY_PREFIX;
    const objs = await listObjectsByPrefixRaw(prefix, false);

    const folders: { name: string; objectName: string; lastModified?: Date }[] = [];
    const files: { objectName: string; name: string; size?: number; lastModified?: Date; url?: string }[] = [];

    for (const o of objs) {
      const rel = o.name.replace(prefix, "");
      if (!rel) continue;

      // Folder placeholders in S3/MinIO are keys ending with '/'.
      // In non-recursive listing, folders appear as e.g. "foo/".
      if (rel.endsWith("/")) {
        const folderName = rel.slice(0, -1);
        if (folderName) {
          folders.push({ name: folderName, objectName: o.name, lastModified: o.lastModified });
        }
        continue;
      }

      if (rel.includes("/")) {
        // Defensive: non-recursive listing should not include nested children.
        continue;
      }

      files.push({ objectName: o.name, name: rel, size: o.size, lastModified: o.lastModified });
    }

    folders.sort((a, b) => a.name.localeCompare(b.name));
    files.sort((a, b) => (b.lastModified?.getTime?.() || 0) - (a.lastModified?.getTime?.() || 0));

    const totalFiles = files.length;
    const start = (page - 1) * pageSize;
    const end = start + pageSize;
    const pageItems = files.slice(start, end);

    const items = await Promise.all(
      pageItems.map(async (f) => {
        let url = "";
        try {
          url = await getFileUrlRaw(f.objectName);
        } catch {}
        return { ...f, url };
      })
    );

    return NextResponse.json({ ok: true, path: cleanPath, page, pageSize, totalFiles, folders, items });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "list failed" }, { status: 500 });
  }
}
