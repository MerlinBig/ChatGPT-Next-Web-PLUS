import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import type { Document } from "mongodb";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import { putObjectRaw } from "@/app/lib/minio-client";
import { buildReportDataSkeletonFromPlaceholders, PlaceholderItem } from "@/app/lib/docxPlaceholder";

export const runtime = "nodejs";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;

    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json({ ok: false, error: "expect multipart/form-data" }, { status: 400 });
    }

    const col = await getCollection<Document>("report_template");
    const existing = await col.findOne({ _id: new ObjectId(id) } as any);
    if (!existing) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });

    const templateKey = String((existing as any).template || "");
    if (!templateKey) return NextResponse.json({ ok: false, error: "missing template path" }, { status: 400 });

    const form = await req.formData();
    const name = String(form.get("name") || (existing as any).name || "").trim() || `template-${Date.now()}`;
    const description = String(form.get("description") || (existing as any).description || "");
    const placeholdersJson = String(form.get("placeholders") || "[]");
    const file = form.get("file");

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
    await putObjectRaw(templateKey, buf, file.type || "application/vnd.openxmlformats-officedocument.wordprocessingml.document");

    const dataSkeleton = buildReportDataSkeletonFromPlaceholders(placeholders);
    const now = new Date();

    const update: any = {
      name: name.replace(/\.docx$/i, ""),
      description,
      placeholders,
      data: dataSkeleton,
      updatedAt: now,
    };

    await col.updateOne({ _id: new ObjectId(id) } as any, { $set: update });

    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "save failed" }, { status: 500 });
  }
}
