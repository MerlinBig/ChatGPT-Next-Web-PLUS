import { NextRequest, NextResponse } from "next/server";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import { ObjectId } from "mongodb";
import { deleteObjectRaw } from "@/app/lib/minio-client";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const col = await getCollection<any>("report_template");
    const item = await col.findOne({ _id: new ObjectId(id) });
    if (!item) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
    return NextResponse.json({ ok: true, item });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const col = await getCollection<any>("report_template");
    const update: any = { updatedAt: new Date() };
    if (typeof body.name === "string") update.name = body.name;
    if (typeof body.description === "string") update.description = body.description;
    if (typeof body.template === "string") update.template = body.template;
    if (body.data && typeof body.data === "object") update.data = body.data;
    const r = await col.updateOne({ _id: new ObjectId(id) }, { $set: update });
    return NextResponse.json({ ok: true, matched: r.matchedCount, modified: r.modifiedCount });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const col = await getCollection<any>("report_template");
    const doc = await col.findOne({ _id: new ObjectId(id) });
    const r = await col.deleteOne({ _id: new ObjectId(id) });
    if (r.deletedCount && doc?.template) {
      try { await deleteObjectRaw(doc.template); } catch {}
    }
    return NextResponse.json({ ok: true, deleted: r.deletedCount });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}
