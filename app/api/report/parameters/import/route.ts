import { NextRequest, NextResponse } from "next/server";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";

const ALLOWED_TYPES = ["text", "table", "image", "mixed"] as const;

type ParamType = (typeof ALLOWED_TYPES)[number];

type ImportItem = {
  type: ParamType;
  name: string;
  description?: string;
  value?: any;
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const items: any[] = Array.isArray(body?.items) ? body.items : Array.isArray(body) ? body : [];
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ ok: false, error: "missing items" }, { status: 400 });
    }

    const normalized: ImportItem[] = items
      .map((it: any) => {
        const type = String(it?.type || "").trim() as ParamType;
        const name = String(it?.name || "").trim();
        if (!(ALLOWED_TYPES as readonly string[]).includes(type)) return null;
        if (!name) return null;
        return {
          type,
          name,
          description: typeof it?.description === "string" ? it.description : "",
          value: it?.value,
        } as ImportItem;
      })
      .filter(Boolean) as ImportItem[];

    if (normalized.length === 0) {
      return NextResponse.json({ ok: false, error: "no valid items" }, { status: 400 });
    }

    const col = await getCollection<any>("report_parameter");
    const now = new Date();

    let inserted = 0;
    let updated = 0;

    for (const it of normalized) {
      const existing = await col.findOne({ type: it.type, name: it.name });
      if (existing?._id) {
        const r = await col.updateOne(
          { _id: existing._id },
          {
            $set: {
              description: it.description || "",
              value: it.value,
              updatedAt: now,
            },
          }
        );
        if (r.modifiedCount > 0) updated += 1;
      } else {
        await col.insertOne({
          type: it.type,
          name: it.name,
          description: it.description || "",
          value: it.value,
          createdAt: now,
          updatedAt: now,
        });
        inserted += 1;
      }
    }

    return NextResponse.json({ ok: true, total: normalized.length, inserted, updated });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "import failed" }, { status: 500 });
  }
}
