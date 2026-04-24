import { NextResponse } from "next/server";
import { getDatabase } from "@/app/lib/mongo/mongodb-serverMcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 新规范命名：kaoqin_{YYYY}_{MM}、kaoqin_total_{YYYY}_{MM}、kaoqin_user_{YYYY}_{MM}
export async function GET() {
  const db = await getDatabase();
  const cols = await db.listCollections({}, { nameOnly: true }).toArray();
  const names = new Set(cols.map((c) => c.name));

  const reDetail = /^kaoqin_(\d{4})_(\d{2})$/;

  const months: { year: number; month: number; count: number }[] = [];
  for (const name of names) {
    const m = reDetail.exec(name);
    if (!m) continue;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const totalName = `kaoqin_total_${year}_${String(month).padStart(2, "0")}`;
    const count = names.has(totalName)
      ? await db.collection(totalName).countDocuments({})
      : 0;
    months.push({ year, month, count });
  }

  months.sort((a, b) => b.year - a.year || b.month - a.month);
  return NextResponse.json({ months });
}
