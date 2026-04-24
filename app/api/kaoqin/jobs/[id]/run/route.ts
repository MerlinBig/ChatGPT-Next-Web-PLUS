import { NextRequest, NextResponse } from "next/server";
import { workerFetch } from "@/app/lib/kaoqin/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const r = await workerFetch(`/jobs/${encodeURIComponent(id)}/run`, {
    method: "POST",
  });
  return NextResponse.json(await r.json(), { status: r.status });
}
