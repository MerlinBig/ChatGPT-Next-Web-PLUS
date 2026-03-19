import { NextRequest, NextResponse } from "next/server";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";

// collection: report_history
// doc: { template: string, data: object, outputPath?: string, status: 'queued'|'processing'|'completed'|'failed', error?: string, createdAt: Date, updatedAt: Date }

export async function GET() {
  try {
    const col = await getCollection<any>("report_history");
    const items = await col.find({}).sort({ createdAt: -1 }).limit(200).toArray();
    return NextResponse.json({ ok: true, items });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || typeof body.template !== "string" || typeof body.data !== "object") {
      return NextResponse.json({ ok: false, error: "missing template or data" }, { status: 400 });
    }
    const col = await getCollection<any>("report_history");
    const now = new Date();
    const doc = {
      template: body.template as string,
      data: body.data as object,
      outputPath: body.outputPath || "",
      status: (body.status as any) || "queued",
      error: body.error || "",
      createdAt: now,
      updatedAt: now,
    };
    const r = await col.insertOne(doc as any);
    return NextResponse.json({ ok: true, id: r.insertedId, item: { _id: r.insertedId, ...doc } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}
