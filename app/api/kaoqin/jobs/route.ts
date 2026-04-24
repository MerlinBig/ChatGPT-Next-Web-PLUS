import { NextRequest, NextResponse } from "next/server";
import { workerFetch } from "@/app/lib/kaoqin/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const r = await workerFetch("/jobs");
    return NextResponse.json(await r.json(), { status: r.status });
  } catch (e) {
    return NextResponse.json(
      { error: "worker_unreachable", message: (e as Error).message },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const r = await workerFetch("/jobs", { method: "POST", body: form });
    return NextResponse.json(await r.json(), { status: r.status });
  } catch (e) {
    return NextResponse.json(
      { error: "worker_unreachable", message: (e as Error).message },
      { status: 502 },
    );
  }
}
