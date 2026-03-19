import PizZip from "pizzip";

function escapeXml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function unescapeXml(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function buildTextRunXml(text: string) {
  // Use xml:space="preserve" so spaces are not collapsed by Word.
  return `<w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

export function replaceFirstTextInDocxBuffer(docxBuf: Buffer, findText: string, replaceWith: string) {
  if (!findText) {
    throw new Error("missing findText");
  }

  const zip = new PizZip(docxBuf);
  const docPath = "word/document.xml";
  const xml = zip.file(docPath)?.asText() || "";

  const tRe = /<w:t[^>]*>([\s\S]*?)<\/w:t>/g;
  // `text` holds the original inner content of <w:t> (XML entities escaped)
  // `decoded` holds the decoded human-readable text used for matching/slicing
  const segments: Array<{ text: string; decoded: string; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = tRe.exec(xml))) {
    const raw = m[1] || "";
    segments.push({ text: raw, decoded: unescapeXml(raw), start: m.index, end: tRe.lastIndex });
  }

  const plainText = segments.map((s) => s.decoded).join("");
  const startIndex = plainText.indexOf(findText);
  if (startIndex < 0) {
    throw new Error("text not found");
  }
  const endIndex = startIndex + findText.length;

  let cursor = 0;
  const hitIndexes: number[] = [];
  let hitStartSeg = -1;
  let hitEndSeg = -1;
  let startOffsetInSeg = 0;
  let endOffsetInSeg = 0;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const segStart = cursor;
    const segEnd = cursor + seg.decoded.length;

    const overlaps = !(segEnd <= startIndex || segStart >= endIndex);
    if (overlaps) {
      hitIndexes.push(i);
      if (hitStartSeg === -1) {
        hitStartSeg = i;
        startOffsetInSeg = Math.max(0, startIndex - segStart);
      }
      hitEndSeg = i;
      endOffsetInSeg = Math.min(seg.text.length, endIndex - segStart);
    }

    cursor = segEnd;
    if (cursor >= endIndex) break;
  }

  if (hitStartSeg === -1 || hitEndSeg === -1) {
    throw new Error("failed to locate text");
  }

  const first = segments[hitStartSeg];
  const last = segments[hitEndSeg];
  const prefix = first.decoded.slice(0, startOffsetInSeg);
  const suffix = last.decoded.slice(endOffsetInSeg);
  const nextMergedDecoded = prefix + replaceWith + suffix;
  const nextMergedEscaped = escapeXml(nextMergedDecoded);

  for (const i of hitIndexes) {
    if (i === hitStartSeg) {
      // Write the merged content into the first impacted <w:t>.
      // We re-escape the full merged decoded string to avoid slicing inside entities.
      segments[i].text = nextMergedEscaped;
    } else {
      segments[i].text = "";
    }
  }

  // Important: do not use `_full.replace(inner, ...)` because `inner` may appear
  // multiple times inside the matched string and can corrupt XML. Use groups.
  const tRe2 = /(<w:t[^>]*>)([\s\S]*?)(<\/w:t>)/g;
  let segIndex = 0;
  const nextXml = xml.replace(tRe2, (_full, open: string, inner: string, close: string) => {
    const newInner = segments[segIndex]?.text ?? inner;
    segIndex++;
    // `newInner` is already raw inner-xml (entities escaped as needed)
    return `${open}${newInner}${close}`;
  });

  zip.file(docPath, nextXml);
  return zip.generate({ type: "nodebuffer" }) as Buffer;
}

export function replaceNthImageInDocxBuffer(docxBuf: Buffer, imgIndex: number, replaceWith: string) {
  if (!Number.isFinite(imgIndex) || imgIndex < 0) {
    throw new Error("invalid imgIndex");
  }

  const zip = new PizZip(docxBuf);
  const docPath = "word/document.xml";
  const xml = zip.file(docPath)?.asText() || "";

  const drawingRe = /<w:drawing[\s\S]*?<\/w:drawing>/g;
  const pictRe = /<w:pict[\s\S]*?<\/w:pict>/g;

  const matches: Array<{ start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = drawingRe.exec(xml))) {
    matches.push({ start: m.index, end: drawingRe.lastIndex });
  }
  while ((m = pictRe.exec(xml))) {
    matches.push({ start: m.index, end: pictRe.lastIndex });
  }

  matches.sort((a, b) => a.start - b.start);
  const hit = matches[imgIndex];
  if (!hit) {
    throw new Error("image not found");
  }

  const runXml = buildTextRunXml(replaceWith);
  const nextXml = xml.slice(0, hit.start) + runXml + xml.slice(hit.end);

  zip.file(docPath, nextXml);
  return zip.generate({ type: "nodebuffer" }) as Buffer;
}

export type PlaceholderValueType = "text" | "image" | "table" | "reports";

export type PlaceholderItem = {
  key: string;
  valueType: PlaceholderValueType;
  section?: string;
};

type ReportImageItem = { path: string; size?: unknown };
type ReportSection = {
  title: string;
  text?: Record<string, unknown>;
  date?: Record<string, unknown>;
  image?: Record<string, ReportImageItem[]>;
  tables?: Array<{ name: string; columns: string[]; rows: Array<Record<string, unknown>> }>;
  reports?: Array<{ text?: Record<string, unknown>; image?: Record<string, ReportImageItem[]> }>;
};

export function buildReportDataSkeletonFromPlaceholders(list: PlaceholderItem[]) {
  const out: Record<string, unknown> = { __tags: {} };
  const ensureSec = (sec: string) => {
    if (!out[sec]) out[sec] = { title: sec } satisfies ReportSection;
    return out[sec] as ReportSection;
  };

  for (const ph of list || []) {
    const raw = (ph.key || "")
      .replace(/^\$\{\s*/, "")
      .replace(/^\{\s*/, "")
      .replace(/\s*\}$/, "");
    const parts = raw.split(".").filter(Boolean);
    const sec = parts[0] || ph.section || "header";
    const secObj = ensureSec(sec);

    const type = (parts[1] || ph.valueType || "text") as PlaceholderValueType | "date";

    if (type === "text" || type === "date") {
      if (!secObj[type]) secObj[type] = {};
      const field = parts.slice(2).join(".") || `field_${Math.random().toString(36).slice(2, 6)}`;
      (secObj[type] as Record<string, unknown>)[field] = "";
    } else if (type === "image") {
      if (!secObj.image) secObj.image = {};
      const label = parts.slice(2).join(".") || "图片";
      if (!Array.isArray(secObj.image[label])) secObj.image[label] = [];
    } else if (type === "table") {
      if (!Array.isArray(secObj.tables)) secObj.tables = [];
      secObj.tables.push({ name: "表1", columns: [], rows: [] });
    } else if (type === "reports") {
      if (!Array.isArray(secObj.reports)) secObj.reports = [];
      secObj.reports.push({ text: {}, image: {} });
    }
  }

  return out;
}
