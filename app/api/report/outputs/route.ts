import { NextRequest, NextResponse } from "next/server";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import { getFileUrlRaw } from "@/app/lib/minio-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const col = await getCollection<any>("report_history");
    // only completed outputs, latest first
    const items = await col
      .find({ status: "completed", outputPath: { $ne: "" } })
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();

    // refresh presigned URL
    const enriched = await Promise.all(
      items.map(async (it) => ({
        ...it,
        outputUrl: it.outputPath ? await getFileUrlRaw(it.outputPath) : "",
      }))
    );

    return NextResponse.json({ ok: true, items: enriched });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}
