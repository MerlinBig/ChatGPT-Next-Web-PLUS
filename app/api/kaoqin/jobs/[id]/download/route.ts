import { NextRequest, NextResponse } from "next/server";
import { workerFetch } from "@/app/lib/kaoqin/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const name = req.nextUrl.searchParams.get("name");
  if (!name) return NextResponse.json({ error: "name required" }, { status: 400 });
  const r = await workerFetch(
    `/jobs/${encodeURIComponent(id)}/download?name=${encodeURIComponent(name)}`,
  );
  if (!r.ok) {
    return NextResponse.json({ error: await r.text() }, { status: r.status });
  }
  const buf = await r.arrayBuffer();
  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type":
        r.headers.get("content-type") || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(name)}"`,
    },
  });
}
