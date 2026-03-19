import { NextRequest, NextResponse } from "next/server";
import { putObjectRaw, getFileUrlRaw } from "@/app/lib/minio-client";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import { buildReportDataSkeletonFromPlaceholders, PlaceholderItem } from "@/app/lib/docxPlaceholder";
import type { Document } from "mongodb";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json({ ok: false, error: "expect multipart/form-data" }, { status: 400 });
    }

    const form = await req.formData();
    const name = String(form.get("name") || "").trim() || `template-${Date.now()}`;
    const description = String(form.get("description") || "").trim();
    const file = form.get("file");
    const placeholdersJson = String(form.get("placeholders") || "[]");

    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "missing file" }, { status: 400 });
    }

    let placeholders: PlaceholderItem[] = [];
    try {
      const parsed = JSON.parse(placeholdersJson);
      if (Array.isArray(parsed)) placeholders = parsed;
    } catch {}

    const ab = await file.arrayBuffer();
    const buf = Buffer.from(ab);

    const safeName = (name.endsWith(".docx") ? name : `${name}.docx`).replace(/[\\/:*?"<>|]/g, "-");
    const objectKey = `mcpServer/report_template/${safeName}`;
    await putObjectRaw(objectKey, buf, file.type || "application/vnd.openxmlformats-officedocument.wordprocessingml.document");

    const dataSkeleton = buildReportDataSkeletonFromPlaceholders(placeholders);

    const col = await getCollection<Document>("report_template");
    const now = new Date();
    const doc: Record<string, unknown> = {
      name: name.replace(/\.docx$/i, ""),
      template: objectKey,
      data: dataSkeleton,
      placeholders,
      description,
      createdAt: now,
      updatedAt: now,
    };

    const r = await col.insertOne(doc);
    const url = await getFileUrlRaw(objectKey);

    return NextResponse.json({ ok: true, item: { _id: r.insertedId, ...doc }, url });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "save failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
