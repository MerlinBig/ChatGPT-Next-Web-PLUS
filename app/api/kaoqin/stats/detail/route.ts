import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/app/lib/mongo/mongodb-serverMcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 原始明细集合：kaoqin_{YYYY}_{MM}
export async function GET(req: NextRequest) {
  const year = req.nextUrl.searchParams.get("year");
  const month = req.nextUrl.searchParams.get("month");
  const mm = month ? String(Number(month)).padStart(2, "0") : "";
  const collection =
    req.nextUrl.searchParams.get("collection") ||
    (year && month ? `kaoqin_${year}_${mm}` : "kaoqin");
  const name = req.nextUrl.searchParams.get("name");
  const dept = req.nextUrl.searchParams.get("dept");
  const limit = Number(req.nextUrl.searchParams.get("limit") || 500);
  const q: Record<string, unknown> = {};
  if (name) q["名称"] = name;
  if (dept) q["部门"] = dept;
  const db = await getDatabase();
  const docs = await db
    .collection(collection)
    .find(q)
    .limit(Math.min(limit, 5000))
    .toArray();
  return NextResponse.json({ collection, count: docs.length, docs });
}
