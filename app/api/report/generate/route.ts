import { NextRequest, NextResponse } from "next/server";
import { generateDocxFromMinioTemplate } from "../../../lib/report";
import { putObjectRaw, getFileUrlRaw } from "@/app/lib/minio-client";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";

export const runtime = "nodejs";

// Body: { template: string, data: object, options?: { format?: 'docx'|'pdf' } }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "invalid body" }, { status: 400 });
    }
    const { template, data } = body as { template?: string; data?: any };
    if (!template || typeof template !== "string") {
      return NextResponse.json({ ok: false, error: "missing template path" }, { status: 400 });
    }
    if (!data || typeof data !== "object") {
      return NextResponse.json({ ok: false, error: "missing data" }, { status: 400 });
    }

    // 1) 渲染生成 docx Buffer
    let buffer: Buffer;
    try {
      buffer = await generateDocxFromMinioTemplate(template, data);
    } catch (e: any) {
      console.error("[report.generate] render error:", e);
      return NextResponse.json({ ok: false, stage: "render", error: e?.message || String(e) }, { status: 500 });
    }

    // 2) 存入 MinIO 指定路径
    const templateBase = template.split('/')?.pop()?.replace(/\.docx$/i, '') || 'report';
    const outName = `${templateBase}-${Date.now()}.docx`;
    const outPath = `mcpServer/report_output/${outName}`;
    try {
      await putObjectRaw(outPath, buffer, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    } catch (e: any) {
      console.error("[report.generate] upload error:", e);
      return NextResponse.json({ ok: false, stage: "upload", error: e?.message || String(e) }, { status: 500 });
    }
    let downloadUrl: string;
    try {
      downloadUrl = await getFileUrlRaw(outPath);
    } catch (e: any) {
      console.error("[report.generate] presign error:", e);
      return NextResponse.json({ ok: false, stage: "presign", error: e?.message || String(e) }, { status: 500 });
    }

    // 3) 写入历史记录
    const history = await getCollection<any>("report_history");
    const now = new Date();
    const doc = {
      template,
      templateName: templateBase,
      data,
      outputPath: outPath,
      outputUrl: downloadUrl,
      status: "completed",
      error: "",
      createdAt: now,
      updatedAt: now,
    };
    let r;
    try {
      r = await history.insertOne(doc as any);
    } catch (e: any) {
      console.error("[report.generate] history error:", e);
      return NextResponse.json({ ok: false, stage: "history", error: e?.message || String(e) }, { status: 500 });
    }

    return NextResponse.json({ ok: true, path: outPath, url: downloadUrl, historyId: r.insertedId });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "generate failed" }, { status: 500 });
  }
}
