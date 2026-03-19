import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import { getFileUrlRaw } from "@/app/lib/minio-client";

export const runtime = "nodejs";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const col = await getCollection<any>("report_template");
    const doc = await col.findOne({ _id: new ObjectId(id) });
    if (!doc) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });

    const templateKey = String(doc.template || "");
    if (!templateKey) return NextResponse.json({ ok: false, error: "missing template path" }, { status: 400 });

    const url = await getFileUrlRaw(templateKey);

    return NextResponse.json({
      ok: true,
      item: {
        _id: doc._id,
        name: doc.name || "",
        description: doc.description || "",
        template: templateKey,
        data: doc.data || {},
        placeholders: Array.isArray(doc.placeholders) ? doc.placeholders : [],
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      },
      url,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "editor-data failed" }, { status: 500 });
  }
}
