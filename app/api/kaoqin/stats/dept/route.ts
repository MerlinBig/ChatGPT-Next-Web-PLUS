import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/app/lib/mongo/mongodb-serverMcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const year = req.nextUrl.searchParams.get("year");
  const month = req.nextUrl.searchParams.get("month");
  const mm = month ? String(Number(month)).padStart(2, "0") : "";
  const collection =
    req.nextUrl.searchParams.get("collection") ||
    (year && month ? `kaoqin_total_${year}_${mm}` : "kaoqin_total");
  const db = await getDatabase();
  const docs = await db.collection(collection).find({}).toArray();
  return NextResponse.json({ collection, docs });
}
