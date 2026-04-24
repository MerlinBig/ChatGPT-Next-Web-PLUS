import { NextRequest, NextResponse } from "next/server";
import { workerFetch } from "@/app/lib/kaoqin/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const tail = req.nextUrl.searchParams.get("tail") ?? "200";
  const r = await workerFetch(`/jobs/${encodeURIComponent(id)}?tail=${tail}`);
  return NextResponse.json(await r.json(), { status: r.status });
}
