import { NextRequest, NextResponse } from "next/server";
import { putObjectRaw, getFileUrlRaw, statObjectRaw } from "@/app/lib/minio-client";

// Store under default bucket with this key prefix
const KEY_PREFIX = "mcpServer/report_images/";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const keepName = (searchParams.get("keepName") || "0").trim() === "1";

    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json({ ok: false, error: "expect multipart/form-data" }, { status: 400 });
    }

    const form = await req.formData();
    const rawPath = (form.get("path") as string | null) || "";
    const cleanPath = rawPath
      .trim()
      .replace(/\\/g, "/")
      .split("/")
      .map((s) => s.trim())
      .filter((s) => !!s && s !== "." && s !== "..")
      .join("/");

    const prefix = cleanPath ? `${KEY_PREFIX}${cleanPath}/` : KEY_PREFIX;
    const files: File[] = [];

    // Accept either 'images' (multiple) or 'image' (single)
    const images = form.getAll("images");
    if (images && images.length > 0) {
      for (const item of images) {
        if (item instanceof File) files.push(item);
      }
    }
    const single = form.get("image");
    if (single && single instanceof File) files.push(single);

    if (files.length === 0) {
      return NextResponse.json({ ok: false, error: "no files provided (use field 'images' or 'image')" }, { status: 400 });
    }

    const results: any[] = [];
    for (const f of files) {
      const buf = Buffer.from(await f.arrayBuffer());
      // object key in default bucket: mcpServer/report_images/<timestamp>-<sanitized-name>
      const safeName = f.name.replace(/[\\/:*?\"<>|]/g, "-");
      let objectName = keepName ? `${prefix}${safeName}` : `${prefix}${Date.now()}-${safeName}`;
      if (keepName && (await statObjectRaw(objectName))) {
        // avoid overwrite
        const dot = safeName.lastIndexOf(".");
        const base = dot > 0 ? safeName.slice(0, dot) : safeName;
        const ext = dot > 0 ? safeName.slice(dot) : "";
        const suffix = Math.random().toString(36).slice(2, 7);
        objectName = `${prefix}${base}-${suffix}${ext}`;
      }
      await putObjectRaw(objectName, buf, f.type || "application/octet-stream");
      const url = await getFileUrlRaw(objectName);
      results.push({
        originalName: f.name,
        bucket: process.env.MINIO_BUCKET || "next-chatllm-files",
        objectName,
        presignedUrl: url,
        path: url,
        size: f.size,
        type: f.type,
      });
    }

    return NextResponse.json({ ok: true, items: results });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "upload failed" }, { status: 500 });
  }
}
