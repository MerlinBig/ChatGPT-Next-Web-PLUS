import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const base = (process.env.PDF_SERVICE_URL || "").replace(/\/$/, "");
    if (!base) {
      return NextResponse.json({ ok: false, error: "PDF_SERVICE_URL not configured" }, { status: 500 });
    }

    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json({ ok: false, error: "expect multipart/form-data" }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const dpi = searchParams.get("dpi") || "150";
    const image_format = searchParams.get("image_format") || "png";

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "missing file" }, { status: 400 });
    }

    const fd = new FormData();
    fd.set("file", file, file.name || "input.pdf");

    const upstreamUrl = `${base}/pdf/render-images?dpi=${encodeURIComponent(dpi)}&image_format=${encodeURIComponent(image_format)}`;
    const upstream = await fetch(upstreamUrl, {
      method: "POST",
      body: fd,
    });

    if (!upstream.ok) {
      let detail = "";
      try {
        detail = await upstream.text();
      } catch {}
      return NextResponse.json(
        { ok: false, error: `pdf-service error: ${upstream.status}`, detail },
        { status: 502 }
      );
    }

    const buf = await upstream.arrayBuffer();
    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/zip",
        "Content-Disposition": upstream.headers.get("content-disposition") || "attachment; filename=images.zip",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "proxy failed" }, { status: 500 });
  }
}
