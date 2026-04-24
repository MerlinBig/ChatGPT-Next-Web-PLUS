import { NextRequest, NextResponse } from "next/server";
import { workerFetch } from "@/app/lib/kaoqin/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const year = req.nextUrl.searchParams.get("year");
  const month = req.nextUrl.searchParams.get("month");
  if (!year || !month) {
    return NextResponse.json({ error: "year & month required" }, { status: 400 });
  }
  try {
    const r = await workerFetch(
      `/export?year=${encodeURIComponent(year)}&month=${encodeURIComponent(month)}`,
    );
    if (!r.ok) {
      return NextResponse.json(
        { error: await r.text() },
        { status: r.status },
      );
    }
    const buf = await r.arrayBuffer();
    const fname = `kaoqin_all_${year}_${String(Number(month)).padStart(2, "0")}.xlsx`;
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type":
          r.headers.get("content-type") ||
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fname}"`,
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: "worker_unreachable", message: (e as Error).message },
      { status: 502 },
    );
  }
}
