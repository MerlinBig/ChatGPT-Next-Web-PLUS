import { NextRequest, NextResponse } from "next/server";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";

export const runtime = "nodejs";

const ALLOWED_TYPES = ["text", "table", "image", "mixed"] as const;

type ParamType = (typeof ALLOWED_TYPES)[number];

type QuickFillItem = {
  type: ParamType;
  name: string;
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function pickTextValueFromParam(param: any, field: string): string {
  const kbVal = param?.value;
  if (typeof kbVal === "string") return kbVal;
  if (!kbVal) return "";

  // 1) [{key,value}] array
  if (Array.isArray(kbVal)) {
    const hit = kbVal.find((x: any) => String(x?.key || "").trim() === field);
    if (hit && isNonEmptyString(hit.value)) return hit.value;
    return "";
  }

  // 2) object map
  if (typeof kbVal === "object") {
    const direct = (kbVal as any)[field];
    if (isNonEmptyString(direct)) return direct;
    if (Array.isArray((kbVal as any).text)) {
      const hit = (kbVal as any).text.find((x: any) => String(x?.key || "").trim() === field);
      if (hit && isNonEmptyString(hit.value)) return hit.value;
    }
  }
  return "";
}

function pickImagePathFromParam(param: any, label: string): string {
  const kbVal = param?.value;
  if (typeof kbVal === "string") return kbVal;
  if (!kbVal) return "";

  const pickFromAny = (v: any): string => {
    if (isNonEmptyString(v)) return v;
    if (Array.isArray(v)) {
      const first = v.find((x: any) => x?.path) || v[0];
      const p = String(first?.path || "").trim();
      return p;
    }
    if (v && typeof v === "object") {
      const p = String(v?.path || "").trim();
      return p;
    }
    return "";
  };

  if (Array.isArray(kbVal)) {
    const kv = kbVal.find((x: any) => String(x?.key || "").trim() === label);
    if (kv) return pickFromAny(kv?.value);
    return pickFromAny(kbVal);
  }

  if (typeof kbVal === "object") {
    if ((kbVal as any)[label] !== undefined) return pickFromAny((kbVal as any)[label]);
    if (Array.isArray((kbVal as any).image)) {
      const kv = (kbVal as any).image.find((x: any) => String(x?.key || "").trim() === label);
      if (kv) return pickFromAny(kv?.value);
    }
    return pickFromAny(kbVal);
  }
  return "";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const items = Array.isArray(body?.items) ? (body.items as any[]) : [];

    const normalized: QuickFillItem[] = items
      .map((it) => ({ type: String(it?.type || "").trim(), name: String(it?.name || "").trim() }))
      .filter((x) => x.name && (ALLOWED_TYPES as readonly string[]).includes(x.type)) as any;

    if (!normalized.length) {
      return NextResponse.json({ ok: true, matched: [], stats: { requested: 0, matched: 0 } });
    }

    // De-dup
    const uniqKey = new Set<string>();
    const uniq: QuickFillItem[] = [];
    for (const it of normalized) {
      const k = `${it.type}:${it.name}`;
      if (uniqKey.has(k)) continue;
      uniqKey.add(k);
      uniq.push(it);
    }

    const col = await getCollection<any>("report_parameter");

    // We support two matching strategies:
    // - (type,name) exact match
    // - For text/image, also match by embedded item key inside `value` (e.g. value: [{key:'项目名称', value:'...'}]).
    const or: any[] = [];
    for (const it of uniq) {
      or.push({ type: it.type, name: it.name });
      if (it.type === "text" || it.type === "image") {
        or.push({ type: it.type, "value.key": it.name });
      }
    }

    const docs = await col.find({ $or: or }).limit(800).toArray();

    // Build response keyed by requested (type,name)
    const matched: Array<{ type: ParamType; name: string; value: any }> = [];
    for (const it of uniq) {
      let val: any = undefined;
      if (it.type === "text") {
        // Prefer exact name match document
        const docExact = docs.find((d: any) => d?.type === "text" && String(d?.name || "") === it.name);
        if (docExact) {
          val = docExact.value;
        } else {
          // fallback to any doc containing this key in value
          const doc = docs.find((d: any) => d?.type === "text" && Array.isArray(d?.value) && d.value.some((x: any) => String(x?.key || "").trim() === it.name));
          if (doc) {
            const picked = pickTextValueFromParam(doc, it.name);
            val = picked;
          }
        }
      } else if (it.type === "image") {
        const docExact = docs.find((d: any) => d?.type === "image" && String(d?.name || "") === it.name);
        if (docExact) {
          val = docExact.value;
        } else {
          const doc = docs.find((d: any) => d?.type === "image" && Array.isArray(d?.value) && d.value.some((x: any) => String(x?.key || "").trim() === it.name));
          if (doc) {
            const picked = pickImagePathFromParam(doc, it.name);
            val = picked;
          }
        }
      } else {
        const docExact = docs.find((d: any) => d?.type === it.type && String(d?.name || "") === it.name);
        if (docExact) val = docExact.value;
      }

      if (val !== undefined) {
        matched.push({ type: it.type, name: it.name, value: val });
      }
    }

    return NextResponse.json({ ok: true, matched, stats: { requested: uniq.length, matched: matched.length } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "quick fill failed" }, { status: 500 });
  }
}
