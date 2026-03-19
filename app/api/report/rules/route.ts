import { NextRequest, NextResponse } from "next/server";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";

// Collection name: report_rule

export async function GET() {
  try {
    const col = await getCollection<any>("report_rule");
    const items = await col.find({}).sort({ updatedAt: -1 }).limit(200).toArray();
    return NextResponse.json({ ok: true, items });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    // Expect: { name?: string, rules: any, description?: string }
    if (!body || typeof body !== "object" || body.rules === undefined) {
      return NextResponse.json({ ok: false, error: "missing rules" }, { status: 400 });
    }
    const col = await getCollection<any>("report_rule");
    const now = new Date();
    const doc = {
      name: body.name || `rules-${Date.now()}`,
      rules: body.rules,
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
