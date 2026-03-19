import { getFileUrlRaw } from "@/app/lib/minio-client";
import fs from "fs";
import path from "path";
import os from "os";

/**
 * Render DOCX using a template stored in MinIO and provided JSON data.
 *
 * Dependencies expected (user will install):
 *   - docxtemplater
 *   - pizzip
 *   - (optional) docxtemplater-image-module-free for images
 */
export async function generateDocxFromMinioTemplate(templatePath: string, data: any): Promise<Buffer> {
  // 1) download template buffer via presigned URL
  const url = await getFileUrlRaw(templatePath);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download template failed: ${res.status}`);
  const arrayBuf = await res.arrayBuffer();
  const templateBuffer = Buffer.from(arrayBuf);

  // 2) try to render with docxtemplater + pizzip
  let PizZip: any;
  let Docxtemplater: any;
  let ImageModule: any | null = null;
  let angularExpressions: any | null = null;
  try {
    // dynamic import avoids build break before deps installed
    const piz = await import("pizzip");
    PizZip = (piz as any).default ?? piz;
    const docx = await import("docxtemplater");
    Docxtemplater = (docx as any).default ?? (docx as any);
    // try optional image module
    try {
      const img = await import("docxtemplater-image-module-free");
      ImageModule = (img as any).default ?? img;
    } catch {
      ImageModule = null; // images not supported if module missing
    }

  // Some templates use .table[0] while JSON uses .tables[0]; align tags
  function normalizeTablesAlias(z: any) {
    const docPath = "word/document.xml";
    const file = z.file(docPath);
    if (!file) return;
    let xml: string = file.asText();
    xml = xml.replace(/\{([^}]*?)\.table\s*\[/g, (m, g1) => `{${g1}.tables[`);
    xml = xml.replace(/#([^}]*)\.table\s*\[/g, (m, g1) => `#${g1}.tables[`);
    xml = xml.replace(/\/([^}]*)\.table\s*\]/g, (m, g1) => `/${g1}.tables]`);
    z.file(docPath, xml);
  }
    try {
      const exp = await import("angular-expressions");
      angularExpressions = (exp as any).default ?? exp;
    } catch {
      angularExpressions = null;
    }
  } catch (e) {
    throw new Error("缺少依赖，请安装 docxtemplater 与 pizzip 后重试");
  }

  const zip = new PizZip(templateBuffer);

  // --- Helpers ported from generator.ts and extras ---
  function normalizeSplitTags(z: any) {
    const docPath = "word/document.xml";
    const file = z.file(docPath);
    if (!file) return;
    let xml: string = file.asText();
    if (xml.indexOf("{") === -1) return;
    const tagPattern = /\{[^{}]*\}/g;
    let match: RegExpExecArray | null;
    const replacements: Array<{ start: number; end: number; replacement: string }>=[];
    while ((match = tagPattern.exec(xml)) !== null) {
      const fullMatch = match[0];
      const start = match.index;
      const end = start + fullMatch.length;
      let inside = fullMatch.slice(1, -1);
      inside = inside.replace(/<[^>]*>/g, "");
      inside = inside.replace(/[\r\n\t]/g, "");
      inside = inside.replace(/\s+/g, "");
      inside = inside
        .replace(/[．。]/g, ".")
        .replace(/[［【]/g, "[")
        .replace(/[］】]/g, "]")
        .replace(/[｛]/g, "{")
        .replace(/[｝]/g, "}");
      const newTag = `{${inside}}`;
      if (fullMatch !== newTag) replacements.push({ start, end, replacement: newTag });
    }
    replacements.reverse().forEach(({ start, end, replacement }) => {
      xml = xml.slice(0, start) + replacement + xml.slice(end);
    });
    if (replacements.length > 0) z.file(docPath, xml);
  }

  function transformReportsBracketBlocks(z: any) {
    const docPath = "word/document.xml";
    const file = z.file(docPath);
    if (!file) return;
    let xml: string = file.asText();
    const blockRe = /\[([\s\S]*?)\]/g;
    let m: RegExpExecArray | null;
    while ((m = blockRe.exec(xml)) !== null) {
      const full = m[0];
      const inner = m[1];
      const tagMatch = inner.match(/\{\s*(appendix[\d-]+)\.[^}]+\}/);
      if (!tagMatch) continue;
      const section = tagMatch[1];
      let loopInner = inner
        .replace(new RegExp("\\\\{\\\\s*" + section.replace(/[-/\\\\^$*+?.()|[\]{}]/g, "\\$&") + "\\.text\\.", "g"), "{text.")
        .replace(new RegExp("\\\\{\\\\s*" + section.replace(/[-/\\\\^$*+?.()|[\]{}]/g, "\\$&") + "\\.image\\.", "g"), "{image.");
      const replacement = `{#${section}.reports}` + loopInner + `{/${section}.reports}`;
      const start = m.index;
      const end = m.index + full.length;
      xml = xml.slice(0, start) + replacement + xml.slice(end);
      blockRe.lastIndex = start + replacement.length;
    }
    z.file(docPath, xml);
  }

  // Some templates use .table[0] while JSON uses .tables[0]; align tags
  function normalizeTablesAlias(z: any) {
    const docPath = "word/document.xml";
    const file = z.file(docPath);
    if (!file) return;
    let xml: string = file.asText();
    xml = xml.replace(/\{([^}]*?)\.table\s*\[/g, (m, g1) => `{${g1}.tables[`);
    xml = xml.replace(/#([^}]*)\.table\s*\[/g, (m, g1) => `#${g1}.tables[`);
    xml = xml.replace(/\/([^}]*)\.table\s*\]/g, (m, g1) => `/${g1}.tables]`);
    z.file(docPath, xml);
  }

  function expandImageArrayAnchors(z: any, scope: any) {
    if (!angularExpressions) return; // requires evaluation
    const docPath = "word/document.xml";
    const file = z.file(docPath);
    if (!file) return;
    let xml: string = file.asText();
    const tagRegex = /\{\s*([^}]+\.image\.[^}\s]+)\s*\}/g;
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(xml)) !== null) {
      const full = match[0];
      const exprStr = match[1].trim();
      let val: any;
      try {
        const expr = (angularExpressions as any).compile(exprStr);
        val = expr(scope);
      } catch { continue; }
      if (!Array.isArray(val) || val.length <= 1) continue;
      const pStart = xml.lastIndexOf('<w:p', match.index);
      const pEndClose = xml.indexOf('</w:p>', match.index);
      if (pStart === -1 || pEndClose === -1) continue;
      const pEnd = pEndClose + '</w:p>'.length;
      const pXml = xml.slice(pStart, pEnd);
      const encodedExpr = exprStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const baseRe = new RegExp('\\{\\s*' + encodedExpr + '\\s*\\}', 'g');
      const paras = val.map((_: any, i: number) => pXml.replace(baseRe, `{${exprStr}[${i}]}`));
      const replacement = paras.join('');
      xml = xml.slice(0, pStart) + replacement + xml.slice(pEnd);
      tagRegex.lastIndex = pStart + replacement.length;
    }
    z.file(docPath, xml);
  }

  function expandTableRowsAnchors(z: any, scope: any) {
    if (!angularExpressions) return;
    const docPath = 'word/document.xml';
    const file = z.file(docPath);
    if (!file) return;
    let xml: string = file.asText();
    const tagRegex = /\{\s*([^}]+\.t(?:able|ables)\s*\[[^\]]+\]\s*\.rows)\s*\}/g;
    let match: RegExpExecArray | null;
    const seen = new Set<string>();
    while ((match = tagRegex.exec(xml)) !== null) {
      const full = match[0];
      const exprStr = match[1].trim();
      const key = `${match.index}:${exprStr}`;
      if (seen.has(key)) continue; seen.add(key);
      let rows: any[] = [];
      try {
        const expr = (angularExpressions as any).compile(exprStr);
        const val = expr(scope);
        if (Array.isArray(val)) rows = val; else continue;
      } catch { continue; }
      const startTr = xml.lastIndexOf('<w:tr', match.index);
      const endTrClose = xml.indexOf('</w:tr>', match.index);
      if (startTr === -1 || endTrClose === -1) continue;
      const endTr = endTrClose + '</w:tr>'.length;
      const rowXml = xml.slice(startTr, endTr);
      const rowTemplate = rowXml.replace(full, '');
      const looped = `{#${exprStr}}` + rowTemplate + `{/${exprStr}}`;
      xml = xml.slice(0, startTr) + looped + xml.slice(endTr);
      tagRegex.lastIndex = startTr + looped.length;
    }
    z.file(docPath, xml);
  }

  // Download a remote URL to a local temp file
  async function downloadToTemp(imageUrl: string): Promise<string> {
    const resp = await fetch(imageUrl);
    if (!resp.ok) throw new Error(`fetch image failed: ${resp.status}`);
    const ab = await resp.arrayBuffer();
    const dir = path.join(os.tmpdir(), "report-img-cache");
    fs.mkdirSync(dir, { recursive: true });
    const name = "img_" + Math.random().toString(36).slice(2) + ".bin";
    const fp = path.join(dir, name);
    fs.writeFileSync(fp, Buffer.from(ab));
    return fp;
  }

  // Recursively prefetch any { path: string } images in the data to local temp files
  async function prefetchRemoteImages(input: any, collected: string[] = []): Promise<any> {
    // Special-case: if the node itself is an object like { path: 'xxx.pdf' }, convert PDF to images
    if (input && typeof input === 'object' && typeof (input as any).path === 'string' && /\.pdf$/i.test((input as any).path)) {
      try {
        let keyOrUrl = (input as any).path as string;
        if (!/^https?:\/\//i.test(keyOrUrl)) {
          const key = keyOrUrl.includes("/") ? keyOrUrl : `mcpServer/report_images/${keyOrUrl}`;
          keyOrUrl = await getFileUrlRaw(key);
        }
        const pdfLocal = await downloadToTemp(keyOrUrl);
        const imgs = await convertPdfToImages(pdfLocal, (input as any).pages);
        imgs.forEach(p=> collected.push(p));
        return imgs.map(p => ({ path: p }));
      } catch {
        // fallthrough to normal logic if conversion fails
      }
    }
    if (Array.isArray(input)) {
      const outArr: any[] = [];
      for (let i = 0; i < input.length; i++) {
        const processed = await prefetchRemoteImages(input[i], collected);
        if (Array.isArray(processed)) {
          // Flatten one level to support cases like PDF -> multiple images
          outArr.push(...processed);
        } else {
          outArr.push(processed);
        }
      }
      return outArr;
    }
    if (input && typeof input === "object") {
      const out: any = { ...input };
      for (const [k, v] of Object.entries(input)) {
        if (k === "path" && typeof v === "string") {
          try {
            let keyOrUrl = v;
            if (!/^https?:\/\//i.test(keyOrUrl)) {
              // treat as MinIO object key
              const key = keyOrUrl.includes("/") ? keyOrUrl : `mcpServer/report_images/${keyOrUrl}`;
              keyOrUrl = await getFileUrlRaw(key);
            }
            // If it's a PDF here, convert to images and bubble up at parent array/object level
            if (/\.pdf$/i.test(v)) {
              try {
                const pdfLocal = await downloadToTemp(keyOrUrl);
                const parent: any = input;
                const imgs = await convertPdfToImages(pdfLocal, parent?.pages);
                imgs.forEach(p=> collected.push(p));
                // Represent as array of objects at this node's parent: handled by special-case above.
                return imgs.map(p => ({ path: p }));
              } catch {}
            }
            const local = await downloadToTemp(keyOrUrl);
            (out as any)[k] = local;
            collected.push(local);
          } catch {
            (out as any)[k] = v;
          }
        } else {
          (out as any)[k] = await prefetchRemoteImages(v as any, collected);
        }
      }
      return out;
    }
    return input;
  }

  // Convert a local PDF file into PNG images (one per page). Returns array of local image paths (ordered).
  async function convertPdfToImages(pdfLocalPath: string, pages?: 'first' | 'all' | number[] | number): Promise<string[]> {
    try {
      const mod: any = await import('pdf2pic');
      const fromPath = (mod?.fromPath || mod?.default?.fromPath);
      if (!fromPath) throw new Error('pdf2pic.fromPath not found');
      const outDir = path.join(os.tmpdir(), 'report-img-cache');
      fs.mkdirSync(outDir, { recursive: true });
      const outPrefix = 'p2p_' + Math.random().toString(36).slice(2);
      // 默认分辨率，适中清晰度；可按需从 env 覆盖
      const density = Number(process.env.PDF_IMAGE_DPI || 144);
      const width = Number(process.env.PDF_IMAGE_WIDTH || 1200);
      const converter = fromPath(pdfLocalPath, {
        density,
        saveFilename: outPrefix,
        savePath: outDir,
        format: 'png',
        width,
      });
      const outFiles: string[] = [];
      // 调用一次以探测总页数
      let totalPages = 0;
      try {
        const meta: any = await (converter as any).info?.();
        if (meta && typeof meta.numpages === 'number') totalPages = meta.numpages;
      } catch {}
      const wantPages: number[] = (()=>{
        if (pages === 'first' || pages === 1) return [1];
        if (Array.isArray(pages) && pages.length>0) return pages.map(n=> Math.max(1, Math.floor(Number(n)||1)));
        if (typeof pages === 'number' && pages>0) return [Math.floor(pages)];
        if (totalPages>0) return Array.from({length: totalPages}, (_,i)=> i+1);
        // 若拿不到页数，就尽量尝试前 10 页
        return Array.from({length: 10}, (_,i)=> i+1);
      })();
      for (const pn of wantPages) {
        try {
          const res: any = await converter(pn);
          const file = res?.path || path.join(outDir, `${outPrefix}-${pn}.png`);
          if (res?.buffer && !fs.existsSync(file)) fs.writeFileSync(file, res.buffer);
          if (fs.existsSync(file)) outFiles.push(file);
        } catch {}
      }
      return outFiles;
    } catch {
      return [];
    }
  }

  // Clean up stale cached files periodically
  function sweepOldCacheFiles(): void {
    try {
      const maxAgeMin = Number(process.env.IMAGE_CACHE_MAX_AGE_MIN || 120);
      const dir = path.join(os.tmpdir(), "report-img-cache");
      if (!fs.existsSync(dir)) return;
      const now = Date.now();
      const files = fs.readdirSync(dir);
      for (const f of files) {
        const fp = path.join(dir, f);
        try {
          const st = fs.statSync(fp);
          if (now - st.mtimeMs > maxAgeMin * 60 * 1000) {
            fs.unlinkSync(fp);
          }
        } catch {}
      }
    } catch {}
  }

  // Angular-style parser that supports dashes/Chinese keys by converting to bracket access
  function angularParser(tag: string) {
    if (!angularExpressions) return { get: () => "" };
    if (tag === '.') return { get: (s: any) => s };
    // handle simple non-identifier keys like {序号}
    const simpleKey = typeof tag === 'string' && tag.indexOf('.') === -1 && tag.indexOf('[') === -1 && tag.indexOf(']') === -1;
    const identRe = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
    if (simpleKey && !identRe.test(tag)) {
      const key = String(tag);
      return { get: (scope: any) => { try { return scope ? scope[key] : ''; } catch { return ''; } } } as any;
    }
    function toSafeExpr(t: string) {
      t = String(t).trim();
      const parts: string[] = [];
      let cur = '';
      let depth = 0;
      for (let i = 0; i < t.length; i++) {
        const ch = t[i];
        if (ch === '[') depth++;
        if (ch === ']') depth = Math.max(0, depth - 1);
        if (ch === '.' && depth === 0) { parts.push(cur); cur = ''; continue; }
        cur += ch;
      }
      if (cur) parts.push(cur);
      const segs = parts.map((seg, idx) => {
        const m = seg.match(/^[^\[]+/);
        const head = m ? m[0] : '';
        const tail = seg.slice(head.length);
        const isIdent = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(head);
        if (head === '') return '' + tail;
        if (isIdent) return (idx === 0 ? head.replace(/-/g, '_') : head) + tail;
        return (idx === 0 ? `this['${head.replace(/'/g, "\\'")}']` : `['${head.replace(/'/g, "\\'")}']`) + tail;
      });
      let expr = '';
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        expr += (i === 0 ? s : (s.startsWith('[') ? s : '.' + s));
      }
      return expr;
    }
    const safe = toSafeExpr(tag);
    const expr = (angularExpressions as any).compile(safe);
    return {
      get: function (scope: any) {
        try {
          const v = expr(scope);
          return v === undefined || v === null ? '' : v;
        } catch { return ''; }
      }
    } as any;
  }
  // Optional image module configuration
  const modules: any[] = [];
  if (ImageModule) {
    const DPI = 96; // px/inch
    const CM_TO_PX = (cm: number) => Math.round(cm * (DPI / 2.54));

    function getImageDimensions(buf: Buffer): { width: number; height: number } | null {
      try {
        // PNG: width/height at bytes 16-24 (big-endian)
        if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
          const width = buf.readUInt32BE(16);
          const height = buf.readUInt32BE(20);
          return { width, height };
        }
        // JPEG: scan markers for SOF0..SOF3
        if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
          let offset = 2;
          while (offset + 9 < buf.length) {
            if (buf[offset] !== 0xff) { offset++; continue; }
            const marker = buf[offset + 1];
            const len = buf.readUInt16BE(offset + 2);
            if (marker >= 0xc0 && marker <= 0xc3) {
              const height = buf.readUInt16BE(offset + 5);
              const width = buf.readUInt16BE(offset + 7);
              return { width, height };
            }
            offset += 2 + len;
          }
        }
      } catch {}
      return null;
    }
    const imageModule = new ImageModule({
      centered: false,
      // Must be synchronous for image-module-free
      getImage: (tagValue: any) => {
        try {
          if (typeof tagValue === 'string') {
            return fs.readFileSync(path.resolve(tagValue));
          }
          if (Array.isArray(tagValue) && tagValue.length > 0) {
            const first = tagValue[0];
            if (first && first.path) return fs.readFileSync(path.resolve(first.path));
          }
          if (tagValue && tagValue.path) {
            return fs.readFileSync(path.resolve(tagValue.path));
          }
          return Buffer.from([]);
        } catch { return Buffer.from([]); }
      },
      getSize: (img: Buffer, _tagValue: any) => {
        // 宽度自适应：根据原始尺寸按最大宽度缩放，保持比例
        if (Buffer.isBuffer(img)) {
          const dim = getImageDimensions(img);
          if (dim) {
            let { width: w, height: h } = dim;
            const envMaxW = Number(process.env.REPORT_IMAGE_MAX_PX || 540);
            const maxW = isNaN(envMaxW) ? 540 : envMaxW;
            if (w > maxW) {
              const ratio = maxW / w;
              w = Math.round(w * ratio);
              h = Math.round(h * ratio);
            }
            return [w, h];
          }
        }
        // 3) fallback default
        return [CM_TO_PX(10), CM_TO_PX(7.5)];
      },
    });
    modules.push(imageModule);
  }

  // Prefetch images to local temp for sync getImage
  const _downloaded: string[] = [];
  let processedData = data || {};
  try { processedData = await prefetchRemoteImages(processedData, _downloaded); } catch {}
  sweepOldCacheFiles();

  // Preprocess document XML to support custom bracketed blocks and anchors
  try { normalizeSplitTags(zip); } catch {}
  try { normalizeTablesAlias(zip); } catch {}
  try { transformReportsBracketBlocks(zip); } catch {}
  try { expandTableRowsAnchors(zip, processedData || {}); } catch {}
  try { expandImageArrayAnchors(zip, processedData || {}); } catch {}

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
    modules,
    parser: angularExpressions ? (angularParser as any) : undefined,
    delimiters: { start: '{', end: '}' },
  });
  try {
    doc.render(processedData || {});
  } catch (e: any) {
    throw new Error(`docx render error: ${e?.message || e}`);
  }
  const out: Buffer = doc.getZip().generate({ type: "nodebuffer" });
  // cleanup temp images
  try { for (const fp of _downloaded) { try { fs.unlinkSync(fp); } catch {} } } catch {}
  return out;
}
