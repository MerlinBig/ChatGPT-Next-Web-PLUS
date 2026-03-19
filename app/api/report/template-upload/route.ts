import { NextRequest, NextResponse } from "next/server";
import { putObjectRaw, getFileUrlRaw } from "@/app/lib/minio-client";

// Upload docx template to MinIO at next-chatllm-files/mcpServer/report_template/
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file") as unknown as File | null;
    if (!file) {
      return NextResponse.json({ ok: false, error: "missing file" }, { status: 400 });
    }
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const safeName = file.name.replace(/[\\/:*?"<>|]/g, "-");
    const objectKey = `mcpServer/report_template/${safeName}`;
    await putObjectRaw(objectKey, buffer, file.type || "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    const url = await getFileUrlRaw(objectKey);
    return NextResponse.json({ ok: true, path: objectKey, url });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "upload error" }, { status: 500 });
  }
}
