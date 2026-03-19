import { NextRequest, NextResponse } from "next/server";
import { replaceFirstTextInDocxBuffer, replaceNthImageInDocxBuffer } from "@/app/lib/docxPlaceholder";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json({ ok: false, error: "expect multipart/form-data" }, { status: 400 });
    }

    const form = await req.formData();
    const file = form.get("file");
    const findText = String(form.get("findText") || "");
    const imgIndexRaw = form.get("imgIndex");
    const key = String(form.get("key") || "").trim();
    const applyMode = String(form.get("applyMode") || "replace");

    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "missing file" }, { status: 400 });
    }
    if (!key) {
      return NextResponse.json({ ok: false, error: "missing key" }, { status: 400 });
    }

    const hasFindText = !!findText.trim();
    const imgIndex = imgIndexRaw === null || imgIndexRaw === undefined || imgIndexRaw === "" ? null : Number(imgIndexRaw);
    const hasImgIndex = imgIndex !== null && Number.isFinite(imgIndex) && imgIndex >= 0;

    if (!hasFindText && !hasImgIndex) {
      return NextResponse.json({ ok: false, error: "missing findText or imgIndex" }, { status: 400 });
    }

    const ab = await file.arrayBuffer();
    const buf = Buffer.from(ab);

    const placeholder = `{${key}}`;

    let outBuf: Buffer;
    if (hasFindText) {
      const mode = applyMode === "after" || applyMode === "newline" || applyMode === "replace" ? applyMode : "replace";
      const replaceWith = mode === "replace" ? placeholder : mode === "after" ? `${findText}${placeholder}` : `${findText}\n${placeholder}`;
      outBuf = replaceFirstTextInDocxBuffer(buf, findText, replaceWith);
    } else {
      outBuf = replaceNthImageInDocxBuffer(buf, imgIndex as number, placeholder);
    }

    return NextResponse.json({ ok: true, docxBase64: outBuf.toString("base64") });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "apply failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
