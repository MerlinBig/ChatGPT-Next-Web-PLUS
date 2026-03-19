import fs from 'fs';
import path from 'path';
import os from 'os';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import ImageModule from 'docxtemplater-image-module-free';
import axios from 'axios';
import expressions from 'angular-expressions';

// Convert size with unit to pixels (approx for 96 DPI)
function cmToPx(cm) {
  return Math.round(cm * 37.7952755906);
}

// Build a safe JS expression from a tag path supporting hyphens and non-ascii keys
function toSafeExprGlobal(t) {
  t = String(t).trim();
  const parts = [];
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
    let safeHead;
    if (head === '') safeHead = '';
    else if (isIdent) safeHead = (idx === 0 ? head.replace(/-/g, '_') : head);
    else safeHead = (idx === 0 ? `this['${head.replace(/'/g, "\\'")}']` : `['${head.replace(/'/g, "\\'")}']`);
    return safeHead + tail;
  });
  let expr = '';
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    expr += (i === 0) ? s : (s.startsWith('[') ? s : '.' + s);
  }
  return expr;
}

async function fetchImageBytes(imagePath) {
  // Supports http(s) URL or local filesystem path
  if (/^https?:\/\//i.test(imagePath)) {
    const resp = await axios.get(imagePath, { responseType: 'arraybuffer' });
    return Buffer.from(resp.data);
  }
  // local path
  return fs.readFileSync(path.resolve(imagePath));
}

// Download http(s) image to a temp file and return local path
async function downloadToTemp(imageUrl) {
  const resp = await axios.get(imageUrl, { responseType: 'arraybuffer' });
  const dir = path.join(os.tmpdir(), 'report-img-cache');
  fs.mkdirSync(dir, { recursive: true });
  const name = 'img_' + Math.random().toString(36).slice(2) + '.bin';
  const fp = path.join(dir, name);
  fs.writeFileSync(fp, Buffer.from(resp.data));
  return fp;
}

// Sweep old cache files older than maxAgeMinutes (default 120 minutes)
function sweepOldCacheFiles() {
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
      } catch (_) {}
    }
    if (removed > 0) console.log(`[image] sweep cleanup removed ${removed} old files`);
  } catch (_) {}
}

// Recursively walk data and for any object with a 'path' that is http(s),
// download to a local temp file and replace the path with the local path.
async function prefetchRemoteImages(input, collected = []) {
  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) {
      input[i] = await prefetchRemoteImages(input[i], collected);
    }
    return input;
  }
  if (input && typeof input === 'object') {
    const out = Array.isArray(input) ? [] : { ...input };
    for (const [k, v] of Object.entries(input)) {
      if (k === 'path' && typeof v === 'string' && /^https?:\/\//i.test(v)) {
        try {
          const local = await downloadToTemp(v);
          out[k] = local;
          collected.push(local);
        } catch (_) {
          out[k] = v; // keep original if download fails
        }
      } else {
        out[k] = await prefetchRemoteImages(v, collected);
      }
    }
    return out;
  }
  return input;
}

function buildImageModule(dataRoot) {
  return new ImageModule({
    centered: false,
    getImage: function (tagValue, tagName) {
      try {
        const kind = Array.isArray(tagValue) ? `array(${tagValue.length})` : (tagValue && typeof tagValue);
        const preview = Array.isArray(tagValue)
          ? (tagValue[0] && (tagValue[0].path || String(tagValue[0]).slice(0, 80)))
          : (tagValue && (tagValue.path || String(tagValue).slice(0, 80)));
        console.log(`[image] getImage tag=${tagName} kind=${kind} preview=${preview ?? 'null'}`);
      } catch (_) {}
      // tagValue can be a string, an object with path, or an array
      if (typeof tagValue === 'string') {
        if (/^https?:\/\//i.test(tagValue)) {
          console.warn('[image] unexpected http url at getImage, was not prefetched:', tagValue.slice(0, 120));
          // best-effort: return empty buffer to avoid crashing
          try { return fs.readFileSync(path.resolve(tagValue)); } catch (_) { return Buffer.from([]); }
        }
        return fs.readFileSync(path.resolve(tagValue));
      }
      if (Array.isArray(tagValue) && tagValue.length > 0) {
        // Take the first image from array
        const firstImage = tagValue[0];
        if (firstImage && firstImage.path) {
          if (/^https?:\/\//i.test(firstImage.path)) {
            console.warn('[image] unexpected http url in array item at getImage, was not prefetched');
            try { return fs.readFileSync(path.resolve(firstImage.path)); } catch (_) { return Buffer.from([]); }
          }
          return fs.readFileSync(path.resolve(firstImage.path));
        }
      }
      if (tagValue && tagValue.path) {
        if (/^https?:\/\//i.test(tagValue.path)) {
          console.warn('[image] unexpected http url in object at getImage, was not prefetched');
          try { return fs.readFileSync(path.resolve(tagValue.path)); } catch (_) { return Buffer.from([]); }
        }
        return fs.readFileSync(path.resolve(tagValue.path));
      }
      throw new Error(`Invalid image tag value for ${tagName}: ${JSON.stringify(tagValue)}`);
    },
    getSize: function (img, tagValue, tagName) {
      try {
        const kind = Array.isArray(tagValue) ? `array(${tagValue.length})` : (tagValue && typeof tagValue);
        console.log(`[image] getSize tag=${tagName} kind=${kind}`);
      } catch (_) {}
      // Handle array case - take size from first image
      if (Array.isArray(tagValue) && tagValue.length > 0) {
        tagValue = tagValue[0];
      }
      
      // Prefer explicit size from tagValue.size { width, height, unit }
      if (tagValue && tagValue.size) {
        const { width, height, unit } = tagValue.size;
        if (unit === 'cm') {
          return [cmToPx(width), cmToPx(height)];
        }
        if (unit === 'px' || !unit) {
          return [width, height];
        }
      }
      // default size
      return [cmToPx(10), cmToPx(7.5)];
    }
  });
}

// Parse a date string like "2025年8月20日" to structured fields
function parseCnDateString(str) {
  if (typeof str !== 'string') return null;
  const m = str.trim().match(/^(\d{1,4})年(\d{1,2})月(\d{1,2})日$/);
  if (!m) return null;
  const [, y, mo, d] = m;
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

// Recursively preprocess data: expand any `date` object values
function preprocessDataForDate(input) {
  if (Array.isArray(input)) {
    return input.map(preprocessDataForDate);
  }
  if (input && typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (k === 'date' && v && typeof v === 'object' && !Array.isArray(v)) {
        const dateObj = {};
        for (const [dk, dv] of Object.entries(v)) {
          // Keep original string so {header.date.投标日期} stays a plain string
          dateObj[dk] = dv;
          // Provide parsed helpers alongside, e.g. {header.date.投标日期Parsed.year}
          const parsed = parseCnDateString(dv);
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

// Expand table rows based on single anchor tag like {{appendix3-1.table[0].rows}}
function expandTableRowsAnchors(zip, data) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return; // nothing to do
  let xml = file.asText();

  const tagRegex = /\{\s*([^}]+\.table\s*\[[^\]]+\]\s*\.rows)\s*\}/g;
  let match;
  const seen = new Set();

  while ((match = tagRegex.exec(xml)) !== null) {
    const full = match[0];
    const exprStr = match[1].trim();
    // Prevent infinite loops if xml changes shift regex index
    const key = `${match.index}:${exprStr}`;
    if (seen.has(key)) continue;
    seen.add(key);

    // Evaluate rows array using angular-expressions
    let rows = [];
    try {
      const expr = expressions.compile(exprStr);
      const val = expr(data);
      if (Array.isArray(val)) rows = val; else continue;
    } catch (_) {
      continue;
    }

    // Find enclosing table row <w:tr> ... </w:tr>
    const startTr = xml.lastIndexOf('<w:tr', match.index);
    const endTrClose = xml.indexOf('</w:tr>', match.index);
    if (startTr === -1 || endTrClose === -1) continue;
    const endTr = endTrClose + '</w:tr>'.length;
    const rowXml = xml.slice(startTr, endTr);

    // Remove the anchor tag itself from the row template
    const rowTemplate = rowXml.replace(full, '');

    // Robust approach: delegate row multiplication to docxtemplater by
    // wrapping the row with a loop using the ORIGINAL exprStr.
    // Our angularParser will safe-ify it at render time.
    const looped = `{#${exprStr}}` + rowTemplate + `{/${exprStr}}`;

    // Replace the single row with looped row so docxtemplater handles runs
    xml = xml.slice(0, startTr) + looped + xml.slice(endTr);

    // Reset regex lastIndex to continue searching after current replacement
    tagRegex.lastIndex = startTr + looped.length;
  }

  zip.file(docPath, xml);
}

// Transform bracket-based reports blocks into docxtemplater loops
// Matches blocks like:
// [\n{{appendix3-7.text.X}}\n{{appendix3-7.image.Y}}\n]
// and turns them into:
// {#appendix3-7.reports}\n{{text.X}}\n{{image.Y}}\n{/appendix3-7.reports}
function transformReportsBracketBlocks(zip) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml = file.asText();

  // Greedy enough to cover paragraph breaks, but limited by closing bracket
  const blockRe = /\[([\s\S]*?)\]/g;
  let m;
  const seen = new Set();
  while ((m = blockRe.exec(xml)) !== null) {
    const full = m[0];
    const inner = m[1];
    // Must contain at least one tag like {appendixX-...}
    const tagMatch = inner.match(/\{\s*(appendix[\d-]+)\.[^}]+\}/);
    if (!tagMatch) continue;
    const section = tagMatch[1];

    // Build loop template: shorten tags within inner
    let loopInner = inner
      .replace(new RegExp('\\{\\s*' + section.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\.text\\.', 'g'), '{text.')
      .replace(new RegExp('\\{\\s*' + section.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\.image\\.', 'g'), '{image.');

    const replacement = `{#${section}.reports}` + loopInner + `{/${section}.reports}`;
    // Replace once
    const start = m.index;
    const end = m.index + full.length;
    xml = xml.slice(0, start) + replacement + xml.slice(end);
    // Adjust regex index
    blockRe.lastIndex = start + replacement.length;
  }

  zip.file(docPath, xml);
}

// Expand single image placeholder to multiple when its data is an array
// Example: {{appendix3-4.image.授权代表身份证}} with data image.授权代表身份证 = [ {...}, {...} ]
// We duplicate the enclosing <w:p> and convert tag to indexed form: [0], [1], ...
function expandImageArrayAnchors(zip, data) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml = file.asText();

  const tagRegex = /\{\s*([^}]+\.image\.[^}\s]+)\s*\}/g;
  let match;
  while ((match = tagRegex.exec(xml)) !== null) {
    const full = match[0];
    const exprStr = match[1].trim();

    // Evaluate the tag to get its value from data
    let val;
    try {
      const expr = expressions.compile(exprStr);
      val = expr(data);
    } catch (_) { continue; }
    if (!Array.isArray(val) || val.length <= 1) continue; // only expand when multiple

    // Find enclosing paragraph <w:p> ... </w:p>
    const pStart = xml.lastIndexOf('<w:p', match.index);
    const pEndClose = xml.indexOf('</w:p>', match.index);
    if (pStart === -1 || pEndClose === -1) continue;
    const pEnd = pEndClose + '</w:p>'.length;
    const pXml = xml.slice(pStart, pEnd);

    // Build duplicated paragraphs with indexed tags
    const encodedExpr = exprStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const baseRe = new RegExp('\\{\\s*' + encodedExpr + '\\s*\\}', 'g');
    const paras = val.map((_, i) => pXml.replace(baseRe, `{${exprStr}[${i}]}`));
    const replacement = paras.join('');

    xml = xml.slice(0, pStart) + replacement + xml.slice(pEnd);
    tagRegex.lastIndex = pStart + replacement.length;
  }

  zip.file(docPath, xml);
}

// Normalize split template tags that are broken across multiple <w:r>/<w:t>
// - Merge everything between '{' and '}' into a single contiguous tag (single braces now)
// - Remove XML tags inside, collapse whitespace, and normalize some fullwidth symbols
function normalizeSplitTags(zip) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml = file.asText();

  // Fast-return: if there is no single brace tags present
  if (xml.indexOf('{') === -1) return;

  console.log('Normalizing split tags...');
  let modified = false;
  
  // More aggressive approach: find all potential tag boundaries
  // Look for patterns like {something...content...}
  const tagPattern = /\{[^{}]*\}/g;
  let match;
  const replacements = [];
  
  // First pass: collect all potential tags
  while ((match = tagPattern.exec(xml)) !== null) {
    const fullMatch = match[0];
    const start = match.index;
    const end = start + fullMatch.length;
    
    // Clean the content inside braces
    const inside = fullMatch.slice(1, -1); // Remove { and }
    let cleaned = inside.replace(/<[^>]*>/g, ''); // Remove XML tags
    cleaned = cleaned.replace(/[\r\n\t]/g, ''); // Remove control chars
    cleaned = cleaned.replace(/\s+/g, ''); // Collapse whitespace
    
    // Normalize fullwidth symbols
    cleaned = cleaned
      .replace(/[．。]/g, '.')
      .replace(/[［【]/g, '[')
      .replace(/[］】]/g, ']')
      .replace(/[｛]/g, '{')
      .replace(/[｝]/g, '}');

    const newTag = `{${cleaned}}`;
    
    if (fullMatch !== newTag) {
      replacements.push({ start, end, original: fullMatch, replacement: newTag });
      modified = true;
    }
  }
  
  // Apply replacements in reverse order to maintain indices
  replacements.reverse().forEach(({ start, end, replacement }) => {
    xml = xml.slice(0, start) + replacement + xml.slice(end);
  });
  
  if (modified) {
    console.log(`Normalized ${replacements.length} split tags`);
    zip.file(docPath, xml);
  }
}

// Aggressive compression of duplicate braces that cause parsing errors
function compressDuplicateBraces(zip) {
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) return;
  let xml = file.asText();

  // Compress multiple consecutive opening braces to exactly 2
  xml = xml.replace(/\{\{+/g, '{{');
  
  // Compress multiple consecutive closing braces to exactly 2
  xml = xml.replace(/\}+\}/g, '}}');
  
  // Fix common patterns that cause duplicate tag errors
  xml = xml.replace(/\{\{\s*\{\{/g, '{{');  // {{ {{ -> {{
  xml = xml.replace(/\}\}\s*\}\}/g, '}}');  // }} }} -> }}
  
  zip.file(docPath, xml);
}

export async function generateDocxBuffer(templatePath, data) {
  const content = fs.readFileSync(templatePath, 'binary');
  const zip = new PizZip(content);

  const imageModule = buildImageModule();

  // Enable robust access: support non-ASCII keys (中文)、hyphens and array indices
  function angularParser(tag) {
    if (tag === '.') return { get: s => s };

    // Allow image-module style tags like {%path} by stripping leading '%'
    // The module detects the presence of '%' in the raw tag, but we still need
    // to evaluate the expression after the '%'. This preserves backward
    // compatibility for normal text tags.
    let rawTag = tag;
    let leadingPercent = false;
    if (typeof rawTag === 'string' && rawTag.startsWith('%')) {
      leadingPercent = true;
      tag = rawTag.slice(1); // evaluate expression after '%'
    }

    // If tag is a single segment with non-identifier chars (e.g. 中文/符号) and no brackets,
    // read directly from current scope to support row fields like {序号}
    const simpleKey = typeof tag === 'string' && tag.indexOf('.') === -1 && tag.indexOf('[') === -1 && tag.indexOf(']') === -1;
    const identRe = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
    if (simpleKey && !identRe.test(tag)) {
      const key = String(tag);
      return { get: function (scope) { try { return scope ? scope[key] : undefined; } catch (_) { return undefined; } } };
    }

    // Convert path-like tags to a JS expression that angular-expressions can parse
    // Example: appendix3-7.text.缴纳社会保障金日期 -> appendix3_7.text['缴纳社会保障金日期']
    // Keep indices: table[0].rows -> table[0].rows
    function toSafeExpr(t) {
      // fast path: if contains spaces, trim
      t = String(t).trim();
      // Split by dots not inside brackets
      const parts = [];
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
        // If contains bracket access already, keep as is for the tail, but sanitize the head before first '['
        const m = seg.match(/^[^\[]+/);
        const head = m ? m[0] : '';
        const tail = seg.slice(head.length); // includes bracket parts
        const isIdent = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(head);
        let safeHead;
        if (head === '') safeHead = '';
        else if (isIdent) safeHead = (idx === 0 ? head.replace(/-/g, '_') : head); // first seg: replace '-' with '_'
        else safeHead = (idx === 0 ? `this['${head.replace(/'/g, "\\'")}']` : `['${head.replace(/'/g, "\\'")}']`);
        return safeHead + tail;
      });
      // Join with dot for simple identifiers; for bracketed first seg, avoid leading dot
      let expr = '';
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (i === 0) expr += s; else expr += (s.startsWith('[') ? s : '.' + s);
      }
      return expr;
    }

    const safe = toSafeExpr(tag);
    const expr = expressions.compile(safe);
    return {
      get: function (scope) {
        try {
          const v = expr(scope);
          return v === undefined || v === null ? '' : v;
        } catch (_) {
          return '';
        }
      }
    };
  }

  // First, preprocess template XML:
  // 1) Transform bracket-based reports blocks into loops
  // 2) Expand table rows for single-anchor syntax
  // 3) Expand single image anchor to multiple when JSON provides an array
  // 0) Optionally normalize split tags to reduce duplicate_open/close_tag errors
  try { if (process.env.NORMALIZE_TAGS !== 'false') normalizeSplitTags(zip); } catch (e) { /* best-effort */ }
  // 0.1) Aggressive brace compression for problematic templates
  try { if (process.env.COMPRESS_BRACES === 'true') compressDuplicateBraces(zip); } catch (e) { /* best-effort */ }
  try { transformReportsBracketBlocks(zip); } catch (e) { /* best-effort */ }
  try { expandTableRowsAnchors(zip, data); } catch (e) { /* best-effort */ }
  try { expandImageArrayAnchors(zip, data); } catch (e) { /* best-effort */ }

  const doc = new Docxtemplater(zip, {
    modules: [imageModule],
    paragraphLoop: true,
    linebreaks: true,
    parser: angularParser,
    delimiters: {
      start: '{',
      end: '}'
    }
  });

  // Preprocess for custom types (e.g., date)
  let processed = preprocessDataForDate(data);
  // Prefetch remote images so image module can synchronously read from disk
  const _downloaded = [];
  try { processed = await prefetchRemoteImages(processed, _downloaded); } catch (e) { /* best-effort */ }
  // Opportunistic sweep of old files
  sweepOldCacheFiles();

  // Data mapping: pass processed JSON. 
  // Template uses tags like {header.text.项目名称}; for date use
  // {#appendix3-4.date.授权书日期.yearDigits}{.}{/appendix3-4.date.授权书日期.yearDigits}年...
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
    } catch (_) {}
    doc.render();
  } catch (error) {
    const e = {
      message: error.message,
      name: error.name,
      stack: error.stack,
      properties: error.properties,
    };
    console.error(JSON.stringify({ error: e }, null, 2));
    throw error;
  } finally {
    // Cleanup downloaded temp images (best-effort)
    try {
      let removed = 0;
      for (const fp of _downloaded) {
        try { fs.unlinkSync(fp); removed++; } catch (_) {}
      }
      if (removed > 0) console.log(`[image] cleanup removed ${removed} files`);
    } catch (_) {}
  }

  const out = doc.getZip().generate({ type: 'nodebuffer' });
  return out;
}
