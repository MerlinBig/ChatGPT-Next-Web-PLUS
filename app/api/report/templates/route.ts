import { NextRequest, NextResponse } from "next/server";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";

// Collection name: report_template

export async function GET() {
  try {
    const col = await getCollection<any>("report_template");
    const items = await col.find({}).sort({ updatedAt: -1 }).limit(100).toArray();
    return NextResponse.json({ ok: true, items });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    // Expect: { name?: string, template: string, data?: object, description?: string }
    if (!body || typeof body !== "object" || !body.template || typeof body.template !== "string") {
      return NextResponse.json({ ok: false, error: "missing template path" }, { status: 400 });
    }
    const col = await getCollection<any>("report_template");
    const now = new Date();
    const doc = {
      name: body.name || `template-${Date.now()}`,
      template: body.template as string,
      data: body.data && typeof body.data === "object" ? body.data : {},
      description: body.description || "",
      createdAt: now,
      updatedAt: now,
    };
    const r = await col.insertOne(doc as any);
    return NextResponse.json({ ok: true, id: r.insertedId, item: { _id: r.insertedId, ...doc } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}
