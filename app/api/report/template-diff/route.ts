import { NextRequest, NextResponse } from "next/server";
import { makePlaceholderDocx } from "@/app/lib/templateDiff";
import { getObjectBufferRaw } from "@/app/lib/minio-client";

export const runtime = "nodejs";

async function parseBodyOnce(req: NextRequest): Promise<{ type: 'form'|'json'|'none'; form?: FormData; json?: any }> {
  const contentType = req.headers.get('content-type') || '';
  try {
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      return { type: 'form', form };
    }
    if (contentType.includes('application/json')) {
      const json = await req.json();
      return { type: 'json', json };
    }
  } catch {}
  return { type: 'none' };
}

async function readBufferFrom(body: { type: 'form'|'json'|'none'; form?: FormData; json?: any }, key: string): Promise<Buffer | null> {
  try {
    if (body.type === 'form' && body.form) {
      const candidates = [key, key+"File"];
      let f: any = null;
      for (const k of candidates) { const v = body.form.get(k); if (v) { f = v; break; } }
      if (f && typeof f !== 'string') {
        const arr = new Uint8Array(await (f as File).arrayBuffer());
        return Buffer.from(arr);
      }
      const p = (body.form.get(key + 'Path') || body.form.get(key + 'FilePath')) as any;
      if (typeof p === 'string' && p) {
        const buf = await getObjectBufferRaw(p);
        return buf || null;
      }
    } else if (body.type === 'json' && body.json) {
      const j = body.json;
      if (j?.[key + 'Base64'] || j?.[key + 'FileBase64']) return Buffer.from(j[key + 'Base64'] || j[key + 'FileBase64'], 'base64');
      const pathVal = j?.[key + 'Path'] || j?.[key + 'FilePath'];
      if (pathVal) {
        const buf = await getObjectBufferRaw(pathVal);
        return buf || null;
      }
    }
  } catch {}
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await parseBodyOnce(req);
    const emptyBuf = await readBufferFrom(body, 'empty');
    const filledBuf = await readBufferFrom(body, 'filled');
    if (!emptyBuf || !filledBuf) {
      const hint = body.type==='form' ? '需要表单字段 empty/filled (或 emptyFile/filledFile)，也可提供 emptyPath/filledPath' : '请以multipart/form-data上传或提供 emptyBase64/filledBase64 或 emptyPath/filledPath';
      return NextResponse.json({ ok: false, error: `empty/filled template required: ${hint}` }, { status: 400 });
    }
    const { outBuf, placeholders } = makePlaceholderDocx(emptyBuf, filledBuf);
    const base64 = outBuf.toString("base64");
    return NextResponse.json({ ok: true, draftDocxBase64: base64, placeholders });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "template diff failed" }, { status: 500 });
  }
}
