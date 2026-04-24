import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import JSZip from "jszip";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import { getFileUrlRaw } from "@/app/lib/minio-client";

export const runtime = "nodejs";

function safeFileName(name: string) {
  return (name || "template").replace(/[\\/:*?"<>|]/g, "-").trim() || "template";
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const col = await getCollection<any>("report_template");
    const doc = await col.findOne({ _id: new ObjectId(id) });
    if (!doc) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });

    const templateKey = String(doc.template || "");
    if (!templateKey) return NextResponse.json({ ok: false, error: "missing template path" }, { status: 400 });

    const url = await getFileUrlRaw(templateKey);
    const res = await fetch(url);
    if (!res.ok) return NextResponse.json({ ok: false, error: `download failed: ${res.status}` }, { status: 404 });
    const docxBuf = Buffer.from(await res.arrayBuffer());

    const placeholders = Array.isArray(doc.placeholders) ? doc.placeholders : [];

    const meta = {
      name: doc.name || "template",
      description: doc.description || "",
      data: doc.data || {},
      placeholders,
      templateFileName: templateKey.split("/").pop() || "template.docx",
      exportedAt: new Date().toISOString(),
      version: 1,
    };

    const zip = new JSZip();
    zip.file("template.json", JSON.stringify(meta, null, 2));
    zip.file("placeholders.json", JSON.stringify(placeholders, null, 2));
    zip.file("template.docx", docxBuf);
    const out = await zip.generateAsync({ type: "uint8array" });
    const body = new ArrayBuffer(out.byteLength);
    new Uint8Array(body).set(out);

    const fileName = safeFileName(doc.name || "template") + ".zip";

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "export failed" }, { status: 500 });
  }
}
