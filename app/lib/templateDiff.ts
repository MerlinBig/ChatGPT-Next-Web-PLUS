import PizZip from 'pizzip';

export type PlaceholderItem = {
  id: string;
  key: string; // default key path, e.g. header.text.var_001
  valueType: 'text' | 'date' | 'image' | 'reports' | 'table';
  context: { around: string };
};

type Run = { start: number; end: number; text: string };

function extractParagraphs(xml: string): { start: number; end: number; xml: string }[] {
  const out: { start: number; end: number; xml: string }[] = [];
  const re = /<w:p[\s\S]*?<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push({ start: m.index, end: re.lastIndex, xml: m[0] });
  return out;
}

function extractRuns(pXml: string): Run[] {
  const out: Run[] = [];
  const re = /<w:t[^>]*>([\s\S]*?)<\/w:t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(pXml))) out.push({ start: m.index, end: re.lastIndex, text: m[1] || '' });
  return out;
}

function longestCommonPrefix(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}
function longestCommonSuffix(a: string, b: string, from: number): number {
  let i = a.length - 1, j = b.length - 1, cnt = 0;
  while (i >= from && j >= from && a[i] === b[j]) { i--; j--; cnt++; }
  return cnt;
}

export function makePlaceholderDocx(emptyBuf: Buffer, filledBuf: Buffer) {
  const emptyZip = new PizZip(emptyBuf);
  const filledZip = new PizZip(filledBuf);
  const docPath = 'word/document.xml';
  const emptyXml0 = emptyZip.file(docPath)?.asText() || '';
  const filledXml0 = filledZip.file(docPath)?.asText() || '';

  const eParas = extractParagraphs(emptyXml0);
  const fParas = extractParagraphs(filledXml0);
  const maxParas = Math.min(eParas.length, fParas.length);

  let draftXml = emptyXml0;
  const placeholders: PlaceholderItem[] = [];
  let counter = 1;

  // Process paragraphs from end to start to keep indices valid
  for (let pi = maxParas - 1; pi >= 0; pi--) {
    const eP = eParas[pi];
    const fP = fParas[pi];
    if (!eP || !fP) continue;
    const eRuns = extractRuns(eP.xml);
    const fRuns = extractRuns(fP.xml);
    const eText = eRuns.map(r => r.text).join('');
    const fText = fRuns.map(r => r.text).join('');
    if (eText === fText) continue; // identical

    const eTrim = eText.trim();
    const fTrim = fText.trim();
    if (fTrim.length === 0) continue; // nothing to fill

    // If empty is blank and filled has something -> whole paragraph becomes a field
    let prefixLen = longestCommonPrefix(eText, fText);
    let suffixLen = longestCommonSuffix(eText, fText, prefixLen);
    const inserted = fText.substring(prefixLen, fText.length - suffixLen);

    // Heuristic guard: ensure we truly detected an insertion, not arbitrary change
    const common = prefixLen + suffixLen;
    const minCommon = Math.min(eText.length, fText.length) * 0.5; // need at least 50% common to treat as insertion
    const treatAsInsertion = inserted.length > 0 && (common >= minCommon || eTrim.length === 0);
    if (!treatAsInsertion) continue;

    const id = String(counter).padStart(3, '0');
    const key = `header.text.var_${id}`;
    const tag = `{${key}}`;

    // Build new paragraph text = eText with insertion replaced by tag
    const newText = eText.length === 0 ? tag : (eText.substring(0, prefixLen) + tag + eText.substring(prefixLen));

    // Rewrite runs: put newText into first <w:t>, clear the rest
    let newPXml = eP.xml;
    if (eRuns.length > 0) {
      // replace first run
      const first = eRuns[0];
      const firstFrag = newPXml.slice(first.start, first.end);
      const firstNew = firstFrag.replace(/(<w:t[^>]*>)[\s\S]*?(<\/w:t>)/, `$1${escapeXml(newText)}$2`);
      newPXml = newPXml.slice(0, first.start) + firstNew + newPXml.slice(first.end);
      // clear subsequent runs
      for (let ri = eRuns.length - 1; ri >= 1; ri--) {
        const r = eRuns[ri];
        const frag = newPXml.slice(r.start, r.end);
        const cleared = frag.replace(/(<w:t[^>]*>)[\s\S]*?(<\/w:t>)/, `$1$2`);
        newPXml = newPXml.slice(0, r.start) + cleared + newPXml.slice(r.end);
      }
    }

    // Splice paragraph back into document xml
    draftXml = draftXml.slice(0, eP.start) + newPXml + draftXml.slice(eP.end);
    placeholders.push({ id: `var_${id}`, key, valueType: 'text', context: { around: inserted.slice(0, 40) } });
    counter++;
  }

  const outZip = new PizZip(emptyBuf);
  outZip.file(docPath, draftXml);
  const outBuf = outZip.generate({ type: 'nodebuffer' });
  return { outBuf, placeholders };
}

function escapeXml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
