import { NextRequest, NextResponse } from "next/server";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import { deleteObjectRaw } from "@/app/lib/minio-client";
import { ObjectId } from "mongodb";

export const runtime = "nodejs";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = (await params).id;
    if (!id) return NextResponse.json({ ok: false, error: "missing id" }, { status: 400 });

    const col = await getCollection<any>("report_history");
    const item = await col.findOne({ _id: new ObjectId(id) });
    if (!item) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });

    if (item.outputPath) {
      try { await deleteObjectRaw(item.outputPath); } catch {}
    }

    await col.deleteOne({ _id: new ObjectId(id) });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "delete failed" }, { status: 500 });
  }
}
