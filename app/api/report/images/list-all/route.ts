import { NextRequest, NextResponse } from "next/server";
import { getFileUrlRaw, listObjectsByPrefixRaw } from "@/app/lib/minio-client";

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

function guessKindByName(name: string): "image" | "pdf" | "other" {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp") || lower.endsWith(".gif") || lower.endsWith(".bmp")) return "image";
  return "other";
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawPath = (searchParams.get("path") || "").trim();
    const includePdf = (searchParams.get("includePdf") || "1").trim() !== "0";
    const includeOther = (searchParams.get("includeOther") || "0").trim() === "1";
    const includeUrl = (searchParams.get("includeUrl") || "0").trim() === "1";

    const cleanPath = cleanRelPath(rawPath);
    const prefix = cleanPath ? `${KEY_PREFIX}${cleanPath}/` : KEY_PREFIX;

    const objs = await listObjectsByPrefixRaw(prefix, true);

    const items: Array<{
      objectName: string;
      name: string;
      relPath: string;
      kind: "image" | "pdf" | "other";
      size?: number;
      lastModified?: Date;
      url?: string;
    }> = [];

    for (const o of objs) {
      const rel = o.name.replace(prefix, "");
      if (!rel) continue;
      if (rel.endsWith("/")) continue; // skip folder placeholder

      const kind = guessKindByName(rel);
      if (kind === "pdf" && !includePdf) continue;
      if (kind === "other" && !includeOther) continue;

      const entry: any = {
        objectName: o.name,
        name: rel.split("/").pop() || rel,
        relPath: rel,
        kind,
        size: o.size,
        lastModified: o.lastModified,
      };

      if (includeUrl) {
        try {
          entry.url = await getFileUrlRaw(o.name);
        } catch {
          entry.url = "";
        }
      }

      items.push(entry);
    }

    items.sort((a, b) => String(a.relPath).localeCompare(String(b.relPath), undefined, { numeric: true }));

    return NextResponse.json({ ok: true, path: cleanPath, prefix, total: items.length, items });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "list-all failed" }, { status: 500 });
  }
}
