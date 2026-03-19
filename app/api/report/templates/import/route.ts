import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { putObjectRaw } from "@/app/lib/minio-client";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";

export const runtime = "nodejs";

function safeFileName(name: string) {
  return (name || "template").replace(/[\\/:*?"<>|]/g, "-").trim() || "template";
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json({ ok: false, error: "expect multipart/form-data" }, { status: 400 });
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "missing file" }, { status: 400 });
    }

    const ab = await file.arrayBuffer();
    const buf = Buffer.from(ab);

    const zip = await JSZip.loadAsync(buf);
    const metaStr = await zip.file("template.json")?.async("string");
    const docxBuf = await zip.file("template.docx")?.async("nodebuffer");
    const placeholdersStr = await zip.file("placeholders.json")?.async("string");

    if (!metaStr || !docxBuf) {
      return NextResponse.json({ ok: false, error: "invalid package: require template.json and template.docx" }, { status: 400 });
    }

    let meta: any = null;
    try {
      meta = JSON.parse(metaStr);
    } catch {
      meta = null;
    }

    let placeholders: any[] = [];
    try {
      if (placeholdersStr) {
        const parsed = JSON.parse(placeholdersStr);
        if (Array.isArray(parsed)) placeholders = parsed;
      } else if (Array.isArray(meta?.placeholders)) {
        placeholders = meta.placeholders;
      }
    } catch {
      placeholders = [];
    }

    const name = String(meta?.name || "template").trim() || "template";
    const description = String(meta?.description || "");
    const data = meta?.data && typeof meta.data === "object" ? meta.data : {};

    const safeDocxName = safeFileName(meta?.templateFileName || `${name}.docx`);
    const docxName = safeDocxName.toLowerCase().endsWith(".docx") ? safeDocxName : `${safeDocxName}.docx`;
    const objectKey = `mcpServer/report_template/${docxName}`;

    await putObjectRaw(objectKey, docxBuf, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");

    const col = await getCollection<any>("report_template");
    const now = new Date();
    const doc = {
      name: name.replace(/\.docx$/i, ""),
      template: objectKey,
      data,
      placeholders,
      description,
      createdAt: now,
      updatedAt: now,
    };

    const r = await col.insertOne(doc);

    return NextResponse.json({ ok: true, item: { _id: r.insertedId, ...doc } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "import failed" }, { status: 500 });
  }
}
