import fs from 'fs';
import path from 'path';
import os from 'os';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import ImageModule from 'docxtemplater-image-module-free';
import expressions from 'angular-expressions';

function cmToPx(cm: number): number {
  return Math.round(cm * 37.7952755906);
}

async function downloadToTemp(imageUrl: string): Promise<string> {
  const resp = await fetch(imageUrl);
  if (!resp.ok) throw new Error(`fetch image failed: ${resp.status}`);
  const ab = await resp.arrayBuffer();
  const dir = path.join(os.tmpdir(), 'report-img-cache');
  fs.mkdirSync(dir, { recursive: true });
  const name = 'img_' + Math.random().toString(36).slice(2) + '.bin';
  const fp = path.join(dir, name);
  fs.writeFileSync(fp, Buffer.from(ab));
  return fp;
}

function sweepOldCacheFiles(): void {
  try {
    const maxAgeMin = Number(process.env.IMAGE_CACHE_MAX_AGE_MIN || 120);
    const dir = path.join(os.tmpdir(), 'report-img-cache');
    if (!fs.existsSync(dir)) return;
    const now = Date.now();
    const files = fs.readdirSync(dir);
    let removed = 0;
    for (const f of files) {
      const fp = path.join(dir, f);
      try {
        const st = fs.statSync(fp);
        if (now - st.mtimeMs > maxAgeMin * 60 * 1000) {
          fs.unlinkSync(fp);
          removed++;
        }
      } catch {}
    }
    if (removed > 0) console.log(`[image] sweep cleanup removed ${removed} old files`);
  } catch {}
}

async function prefetchRemoteImages(input: any, collected: string[] = []): Promise<any> {
  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) {
      input[i] = await prefetchRemoteImages(input[i], collected);
    }
    return input;
  }
  if (input && typeof input === 'object') {
    const out: any = Array.isArray(input) ? [] : { ...input };
    for (const [k, v] of Object.entries(input)) {
      if (k === 'path' && typeof v === 'string' && /^https?:\/\//i.test(v)) {
        try {
          const local = await downloadToTemp(v);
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

function buildImageModule(): any {
  return new (ImageModule as any)({
    centered: false,
    getImage: function (tagValue: any, tagName: string) {
      try {
        const kind = Array.isArray(tagValue) ? `array(${tagValue.length})` : (tagValue && typeof tagValue);
        const preview = Array.isArray(tagValue)
          ? (tagValue[0] && (tagValue[0].path || String(tagValue[0]).slice(0, 80)))
          : (tagValue && (tagValue.path || String(tagValue).slice(0, 80)));
        console.log(`[image] getImage tag=${tagName} kind=${kind} preview=${preview ?? 'null'}`);
      } catch {}
      if (typeof tagValue === 'string') {
        if (/^https?:\/\//i.test(tagValue)) {
          console.warn('[image] unexpected http url at getImage, was not prefetched:', tagValue.slice(0, 120));
          try { return fs.readFileSync(path.resolve(tagValue)); } catch { return Buffer.from([]); }
        }
        return fs.readFileSync(path.resolve(tagValue));
      }
      if (Array.isArray(tagValue) && tagValue.length > 0) {
        const firstImage = tagValue[0];
        if (firstImage && firstImage.path) {
          if (/^https?:\/\//i.test(firstImage.path)) {
            console.warn('[image] unexpected http url in array item at getImage, was not prefetched');
            try { return fs.readFileSync(path.resolve(firstImage.path)); } catch { return Buffer.from([]); }
          }
          return fs.readFileSync(path.resolve(firstImage.path));
        }
      }
      if (tagValue && tagValue.path) {
        if (/^https?:\/\//i.test(tagValue.path)) {
          console.warn('[image] unexpected http url in object at getImage, was not prefetched');
          try { return fs.readFileSync(path.resolve(tagValue.path)); } catch { return Buffer.from([]); }
        }
        return fs.readFileSync(path.resolve(tagValue.path));
      }
      throw new Error(`Invalid image tag value for ${tagName}: ${JSON.stringify(tagValue)}`);
    },
    getSize: function (img: Buffer, tagValue: any, tagName: string) {
      try {
        const kind = Array.isArray(tagValue) ? `array(${tagValue.length})` : (tagValue && typeof tagValue);
        console.log(`[image] getSize tag=${tagName} kind=${kind}`);
      } catch {}
      if (Array.isArray(tagValue) && tagValue.length > 0) {
        tagValue = tagValue[0];
      }
      if (tagValue && tagValue.size) {
        const { width, height, unit } = tagValue.size as { width: number; height: number; unit?: 'cm' | 'px' };
        if (unit === 'cm') {
          return [cmToPx(width), cmToPx(height)];
        }
        if (unit === 'px' || !unit) {
          return [width, height];
        }
      }
      return [cmToPx(10), cmToPx(7.5)];
    }
  });
}

function parseCnDateString(str: string | null | undefined): null | {
  year: string; month: string; day: string;
  yearDigits: string[]; monthDigits: string[]; dayDigits: string[]; full: string;
} {
  if (typeof str !== 'string') return null;
  const m = str.trim().match(/^(\d{1,4})年(\d{1,2})月(\d{1,2})日$/);
  if (!m) return null;
  const [, y, mo, d] = m as any;
  return {
    year: y,
    month: mo,
    day: d,
    yearDigits: y.split(''),
    monthDigits: mo.split(''),
    dayDigits: d.split(''),
    full: str
  };
}

function preprocessDataForDate(input: any): any {
  if (Array.isArray(input)) {
    return input.map(preprocessDataForDate);
  }
  if (input && typeof input === 'object') {
    const out: any = {};
    for (const [k, v] of Object.entries(input)) {
      if (k === 'date' && v && typeof v === 'object' && !Array.isArray(v)) {
        const dateObj: any = {};
        for (const [dk, dv] of Object.entries(v as any)) {
          dateObj[dk] = dv;
          const parsed = parseCnDateString(dv as any);
          if (parsed) {
            dateObj[`${dk}Parsed`] = parsed;
          }
        }
        out[k] = dateObj;
      } else {
        out[k] = preprocessDataForDate(v);
      }
    }
    return out;
  }
  return input;
}

function expandTableRowsAnchors(zip: any, data: any) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml: string = file.asText();

  const tagRegex = /\{\s*([^}]+\.table\s*\[[^\]]+\]\s*\.rows)\s*\}/g;
  let match: RegExpExecArray | null;
  const seen = new Set<string>();

  while ((match = tagRegex.exec(xml)) !== null) {
    const full = match[0];
    const exprStr = match[1].trim();
    const key = `${match.index}:${exprStr}`;
    if (seen.has(key)) continue;
    seen.add(key);

    let rows: any[] = [];
    try {
      const expr = (expressions as any).compile(exprStr);
      const val = expr(data);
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

  zip.file(docPath, xml);
}

function applyLandscapeForHorizontalImagePages(zip: any) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml: string = file.asText();

  const sectMatches = Array.from(xml.matchAll(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g));
  const baseSectPr = sectMatches.length ? sectMatches[sectMatches.length - 1][0] : '';
  if (!baseSectPr) return;

  const ensureNextPageType = (sectPr: string) => {
    if (/<w:type\b[^>]*w:val="[^"]+"\s*\/>/.test(sectPr)) {
      return sectPr.replace(/<w:type\b[^>]*w:val="[^"]+"\s*\/>/, '<w:type w:val="nextPage"/>');
    }
    return sectPr.replace(/<w:sectPr\b[^>]*>/, (m) => m + '<w:type w:val="nextPage"/>');
  };

  const buildSectPr = (orient: 'portrait' | 'landscape') => {
    const a4Portrait = { w: 11906, h: 16838 };
    const a4Landscape = { w: 16838, h: 11906 };
    const dim = orient === 'landscape' ? a4Landscape : a4Portrait;

    let s = baseSectPr;
    s = s.replace(/<w:pgSz\b[^>]*\/>/g, '');
    s = s.replace(
      /<w:sectPr\b([^>]*)>/,
      `<w:sectPr$1><w:pgSz w:w="${dim.w}" w:h="${dim.h}"${orient === 'landscape' ? ' w:orient="landscape"' : ''}/>`
    );
    s = ensureNextPageType(s);
    return s;
  };

  const landscapeSectPr = buildSectPr('landscape');
  const portraitSectPr = buildSectPr('portrait');
  const landscapeBreakPara = `<w:p><w:pPr>${landscapeSectPr}</w:pPr></w:p>`;

  const paraRe = /<w:p\b[\s\S]*?<\/w:p>/g;
  const paras = Array.from(xml.matchAll(paraRe));
  if (paras.length === 0) return;

  const replacements: Array<{ start: number; end: number; replacement: string }> = [];

  for (const m of paras) {
    const p = m[0];
    const start = m.index || 0;
    const end = start + p.length;

    if (!/<w:drawing\b/.test(p)) continue;
    if ((p.match(/<w:drawing\b/g) || []).length !== 1) continue;
    if (/<w:sectPr\b/.test(p)) continue;

    const textNodes = Array.from(p.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)).map((x) => String(x[1] || '').trim()).filter(Boolean);
    if (textNodes.length > 0) continue;

    const extent = p.match(/<wp:extent\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"[^>]*\/>/);
    if (!extent) continue;
    const cx = Number(extent[1]);
    const cy = Number(extent[2]);
    if (!(cx > cy)) continue;

    let nextP = p;
    if (/<w:pPr\b[\s\S]*?<\/w:pPr>/.test(nextP)) {
      nextP = nextP.replace(/<w:pPr\b[\s\S]*?<\/w:pPr>/, (pp) => {
        if (/<w:sectPr\b/.test(pp)) return pp;
        return pp.replace(/<\/w:pPr>/, `${portraitSectPr}</w:pPr>`);
      });
    } else {
      nextP = nextP.replace(/<w:p\b([^>]*)>/, `<w:p$1><w:pPr>${portraitSectPr}</w:pPr>`);
    }

    const replacement = landscapeBreakPara + nextP;
    replacements.push({ start, end, replacement });
  }

  if (replacements.length === 0) return;
  replacements.sort((a, b) => b.start - a.start);
  for (const r of replacements) {
    xml = xml.slice(0, r.start) + r.replacement + xml.slice(r.end);
  }

  zip.file(docPath, xml);
}

function transformReportsBracketBlocks(zip: any) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml: string = file.asText();

  const blockRe = /\[([\s\S]*?)\]/g;
  let m: RegExpExecArray | null;
  const seen = new Set<string>();
  while ((m = blockRe.exec(xml)) !== null) {
    const full = m[0];
    const inner = m[1];
    const tagMatch = inner.match(/\{\s*(appendix[\d-]+)\.[^}]+\}/);
    if (!tagMatch) continue;
    const section = tagMatch[1];

    let loopInner = inner
      .replace(new RegExp('\\{\\s*' + section.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\.text\\.', 'g'), '{text.')
      .replace(new RegExp('\\{\\s*' + section.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\.image\\.', 'g'), '{image.');

    const replacement = `{#${section}.reports}` + loopInner + `{/${section}.reports}`;
    const start = m.index;
    const end = m.index + full.length;
    xml = xml.slice(0, start) + replacement + xml.slice(end);
    blockRe.lastIndex = start + replacement.length;
  }

  zip.file(docPath, xml);
}

function expandImageArrayAnchors(zip: any, data: any) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml: string = file.asText();

  const tagRegex = /\{\s*([^}]+\.image\.[^}\s]+)\s*\}/g;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(xml)) !== null) {
    const full = match[0];
    const exprStr = match[1].trim();

    let val: any;
    try {
      const expr = (expressions as any).compile(exprStr);
      val = expr(data);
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

  zip.file(docPath, xml);
}

function normalizeSplitTags(zip: any) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml: string = file.asText();

  if (xml.indexOf('{') === -1) return;

  console.log('Normalizing split tags...');
  let modified = false;
  const tagPattern = /\{[^{}]*\}/g;
  let match: RegExpExecArray | null;
  const replacements: Array<{ start: number; end: number; replacement: string; }> = [];

  while ((match = tagPattern.exec(xml)) !== null) {
    const fullMatch = match[0];
    const start = match.index;
    const end = start + fullMatch.length;

    const inside = fullMatch.slice(1, -1);
    let cleaned = inside.replace(/<[^>]*>/g, '');
    cleaned = cleaned.replace(/[\r\n\t]/g, '');
    cleaned = cleaned.replace(/\s+/g, '');

    cleaned = cleaned
      .replace(/[．。]/g, '.')
      .replace(/[［【]/g, '[')
      .replace(/[］】]/g, ']')
      .replace(/[｛]/g, '{')
      .replace(/[｝]/g, '}');

    const newTag = `{${cleaned}}`;

    if (fullMatch !== newTag) {
      replacements.push({ start, end, replacement: newTag });
      modified = true;
    }
  }

  replacements.reverse().forEach(({ start, end, replacement }) => {
    xml = xml.slice(0, start) + replacement + xml.slice(end);
  });

  if (modified) {
    console.log(`Normalized ${replacements.length} split tags`);
    zip.file(docPath, xml);
  }
}

function compressDuplicateBraces(zip: any) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml: string = file.asText();

  xml = xml.replace(/\{\{+/g, '{{');
  xml = xml.replace(/\}+\}/g, '}}');
  xml = xml.replace(/\{\{\s*\{\{/g, '{{');
  xml = xml.replace(/\}\}\s*\}\}/g, '}}');

  zip.file(docPath, xml);
}

export async function generateDocxBuffer(templatePath: string, data: any): Promise<Buffer> {
  const content = fs.readFileSync(templatePath, 'binary');
  const zip = new PizZip(content);

  const imageModule = buildImageModule();

  function angularParser(tag: string) {
    if (tag === '.') return { get: (s: any) => s };

    let rawTag: any = tag as any;
    let leadingPercent = false;
    if (typeof rawTag === 'string' && rawTag.startsWith('%')) {
      leadingPercent = true;
      tag = rawTag.slice(1);
    }

    const simpleKey = typeof tag === 'string' && tag.indexOf('.') === -1 && tag.indexOf('[') === -1 && tag.indexOf(']') === -1;
    const identRe = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
    if (simpleKey && !identRe.test(tag)) {
      const key = String(tag);
      return { get: function (scope: any) { try { return scope ? scope[key] : undefined; } catch { return undefined; } } };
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
        let safeHead: string;
        if (head === '') safeHead = '';
        else if (isIdent) safeHead = (idx === 0 ? head.replace(/-/g, '_') : head);
        else safeHead = (idx === 0 ? `this['${head.replace(/'/g, "\\'")}']` : `['${head.replace(/'/g, "\\'")}']`);
        return safeHead + tail;
      });
      let expr = '';
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (i === 0) expr += s; else expr += (s.startsWith('[') ? s : '.' + s);
      }
      return expr;
    }

    const safe = toSafeExpr(tag);
    const expr = (expressions as any).compile(safe);
    return {
      get: function (scope: any) {
        try {
          const v = expr(scope);
          return v === undefined || v === null ? '' : v;
        } catch {
          return '';
        }
      }
    };
  }

  try { if (process.env.NORMALIZE_TAGS !== 'false') normalizeSplitTags(zip); } catch {}
  try { if (process.env.COMPRESS_BRACES === 'true') compressDuplicateBraces(zip); } catch {}
  try { transformReportsBracketBlocks(zip); } catch {}
  try { expandTableRowsAnchors(zip, data); } catch {}
  try { expandImageArrayAnchors(zip, data); } catch {}

  const doc = new (Docxtemplater as any)(zip, {
    modules: [imageModule],
    paragraphLoop: true,
    linebreaks: true,
    parser: angularParser as any,
    delimiters: { start: '{', end: '}' }
  });

  let processed: any = preprocessDataForDate(data);
  const _downloaded: string[] = [];
  try { processed = await prefetchRemoteImages(processed, _downloaded); } catch {}
  sweepOldCacheFiles();

  doc.setData(processed);

  try {
    try {
      const r = processed && processed['appendix3-6'];
      const cnt = r && Array.isArray(r.reports) ? r.reports.length : 0;
      console.log(`[render] appendix3-6.reports count=${cnt}`);
      if (cnt > 0) {
        const imgs = r.reports[0] && r.reports[0].image && r.reports[0].image['纳税证明材料'];
        const icnt = Array.isArray(imgs) ? imgs.length : 0;
        console.log(`[render] first report image.纳税证明材料 count=${icnt}`);
      }
    } catch {}
    doc.render();
    try { applyLandscapeForHorizontalImagePages(zip); } catch {}
  } catch (error: any) {
    const e = {
      message: error.message,
      name: error.name,
      stack: error.stack,
      properties: error.properties,
    };
    console.error(JSON.stringify({ error: e }, null, 2));
    throw error;
  } finally {
    try {
      let removed = 0;
      for (const fp of _downloaded) {
        try { fs.unlinkSync(fp); removed++; } catch {}
      }
      if (removed > 0) console.log(`[image] cleanup removed ${removed} files`);
    } catch {}
  }

  const out: Buffer = (doc.getZip().generate({ type: 'nodebuffer' }) as Buffer);
  return out;
}
