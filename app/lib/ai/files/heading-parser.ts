/**
 * Local heading parser for Chinese documents.
 * Extracts hierarchical headings using regex — no AI needed.
 */

export interface Heading {
  level: number;        // 1 = top-level (一、), 2 = sub (（一）), 3 = numbered (1.)
  raw: string;          // full matched line
  title: string;        // heading text without numbering prefix
  index: number;        // character offset in original text
}

/* ---- numbering patterns ---- */

// 一、二、三、... 十一、十二、... (top-level)
const CN_NUM_PATTERN = /^[一二三四五六七八九十]{1,3}、\s*(.+)/;

// （一）（二）... or (一)(二)...
const CN_PAREN_PATTERN = /^[（(][一二三四五六七八九十]{1,3}[）)]\s*(.+)/;

// 1. 2. 3. ... or 1、2、3、...
const ARABIC_DOT_PATTERN = /^(\d{1,2})[.、．]\s*(.+)/;

// 1.1 1.2 ... (sub-numbered)
const ARABIC_SUB_PATTERN = /^(\d{1,2}\.\d{1,2})[.、．]?\s*(.+)/;

/**
 * Extract headings from plain text of a Chinese document.
 */
export function extractHeadings(text: string): Heading[] {
  const lines = text.split('\n');
  const headings: Heading[] = [];
  let charOffset = 0;

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip empty or very long lines (likely body text, not headings)
    if (!trimmed || trimmed.length > 80) {
      charOffset += line.length + 1; // +1 for \n
      continue;
    }

    let match: RegExpMatchArray | null;

    // Level 1: 一、xxx
    match = trimmed.match(CN_NUM_PATTERN);
    if (match) {
      headings.push({
        level: 1,
        raw: trimmed,
        title: match[1].trim(),
        index: charOffset,
      });
      charOffset += line.length + 1;
      continue;
    }

    // Level 2: （一）xxx
    match = trimmed.match(CN_PAREN_PATTERN);
    if (match) {
      headings.push({
        level: 2,
        raw: trimmed,
        title: match[1].trim(),
        index: charOffset,
      });
      charOffset += line.length + 1;
      continue;
    }

    // Level 3: 1.1 xxx (check before 1. to avoid false match)
    match = trimmed.match(ARABIC_SUB_PATTERN);
    if (match) {
      headings.push({
        level: 3,
        raw: trimmed,
        title: match[2].trim(),
        index: charOffset,
      });
      charOffset += line.length + 1;
      continue;
    }

    // Level 2: 1. xxx or 1、xxx
    match = trimmed.match(ARABIC_DOT_PATTERN);
    if (match) {
      headings.push({
        level: 2,
        raw: trimmed,
        title: match[2].trim(),
        index: charOffset,
      });
      charOffset += line.length + 1;
      continue;
    }

    charOffset += line.length + 1;
  }

  return headings;
}

/* ---- fuzzy comparison helpers ---- */

/**
 * Compute similarity between two Chinese strings (0–1).
 * Uses longest common subsequence ratio.
 */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;

  const m = a.length;
  const n = b.length;

  // LCS via DP (two-row optimization)
  let prev = new Array(n + 1).fill(0);
  let curr = new Array(n + 1).fill(0);

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        curr[j] = prev[j - 1] + 1;
      } else {
        curr[j] = Math.max(prev[j], curr[j - 1]);
      }
    }
    [prev, curr] = [curr, prev];
    curr.fill(0);
  }

  const lcsLen = prev[n];
  return (2 * lcsLen) / (m + n);
}

export interface CompareResult {
  heading: string;
  status: 'match' | 'missing' | 'extra' | 'mismatch';
  suggestion: string;
  /** The raw heading line in the article (for scroll-to). Undefined for "missing". */
  articleRaw?: string;
}

/**
 * Compare article headings against template headings (local, no AI).
 * Returns a result list suitable for the chapter-check UI.
 */
export function compareHeadings(
  templateHeadings: Heading[],
  articleHeadings: Heading[],
): { chapters: CompareResult[]; summary: string } {
  const results: CompareResult[] = [];

  // Only compare level-1 headings for the main chapter structure
  const tplL1 = templateHeadings.filter((h) => h.level === 1);
  const artL1 = articleHeadings.filter((h) => h.level === 1);

  const EXACT_THRESHOLD = 1.0;
  const FUZZY_THRESHOLD = 0.4;

  // Track which article headings have been matched
  const matchedArticle = new Set<number>();

  // For each template heading, find best match in article
  for (const tpl of tplL1) {
    let bestScore = 0;
    let bestIdx = -1;

    for (let i = 0; i < artL1.length; i++) {
      if (matchedArticle.has(i)) continue;
      const score = similarity(tpl.title, artL1[i].title);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestScore >= EXACT_THRESHOLD && bestIdx >= 0) {
      matchedArticle.add(bestIdx);
      results.push({
        heading: tpl.title,
        status: 'match',
        suggestion: '',
        articleRaw: artL1[bestIdx].raw,
      });
    } else if (bestScore >= FUZZY_THRESHOLD && bestIdx >= 0) {
      matchedArticle.add(bestIdx);
      results.push({
        heading: tpl.title,
        status: 'mismatch',
        suggestion: `文章中对应章节为「${artL1[bestIdx].title}」，名称不完全一致`,
        articleRaw: artL1[bestIdx].raw,
      });
    } else {
      results.push({
        heading: tpl.title,
        status: 'missing',
        suggestion: '文章中未找到对应章节',
      });
    }
  }

  // Article headings not matched = extra
  for (let i = 0; i < artL1.length; i++) {
    if (!matchedArticle.has(i)) {
      results.push({
        heading: artL1[i].title,
        status: 'extra',
        suggestion: '模板中无对应章节',
        articleRaw: artL1[i].raw,
      });
    }
  }

  // Build summary
  const matchCount = results.filter((r) => r.status === 'match').length;
  const mismatchCount = results.filter((r) => r.status === 'mismatch').length;
  const missingCount = results.filter((r) => r.status === 'missing').length;
  const extraCount = results.filter((r) => r.status === 'extra').length;

  const parts: string[] = [];
  parts.push(`模板共 ${tplL1.length} 个章节，文章共 ${artL1.length} 个章节。`);
  if (matchCount) parts.push(`完全匹配 ${matchCount} 个`);
  if (mismatchCount) parts.push(`名称相近 ${mismatchCount} 个`);
  if (missingCount) parts.push(`缺失 ${missingCount} 个`);
  if (extraCount) parts.push(`多余 ${extraCount} 个`);

  return {
    chapters: results,
    summary: parts.join('，'),
  };
}
