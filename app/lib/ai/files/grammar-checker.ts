/**
 * 本地中文语病检查器 — 基于规则和正则，不使用 AI
 */

export interface GrammarIssue {
  offset: number;
  length: number;
  original: string;
  corrected: string;
  type: 'typo' | 'grammar' | 'style' | 'redundancy';
  rule: string;
}

type Rule = {
  name: string;
  type: GrammarIssue['type'];
  check: (text: string) => Omit<GrammarIssue, 'rule'>[];
};

/* ---- 规则定义 ---- */

/** 1. 重复字词：连续出现相同的字/词 */
const duplicateChars: Rule = {
  name: '重复字词',
  type: 'typo',
  check(text) {
    const results: Omit<GrammarIssue, 'rule'>[] = [];
    // 连续重复 2-3 字的词（排除叠词如"慢慢"、"常常"等有意义的）
    const allowedDoubles = new Set([
      '慢慢', '常常', '往往', '刚刚', '仅仅', '渐渐', '稍稍', '偏偏',
      '恰恰', '悄悄', '默默', '频频', '纷纷', '层层', '步步', '处处',
      '天天', '年年', '时时', '事事', '人人', '个个', '条条', '件件',
      '项项', '种种', '方方', '面面', '点点', '滴滴', '丝丝', '缕缕',
    ]);
    const re = /(.{1,3})\1/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const word = m[1];
      const full = m[0];
      // Skip allowed doubles and punctuation
      if (allowedDoubles.has(full)) continue;
      if (/[，。、；：！？\s\n\r.,;:!?]/.test(word)) continue;
      // Skip single-char repeats that are common (AA式叠词)
      if (word.length === 1 && allowedDoubles.has(full)) continue;

      results.push({
        offset: m.index,
        length: full.length,
        original: full,
        corrected: word,
        type: 'typo',
      });
    }
    return results;
  },
};

/** 2. 的地得误用 */
const deUsage: Rule = {
  name: '的地得误用',
  type: 'grammar',
  check(text) {
    const results: Omit<GrammarIssue, 'rule'>[] = [];

    // "的" before verb → should be "地"
    // Pattern: X + 的 + common verb patterns
    const deBeforeVerb = /(.)(的)(进行|开展|实施|执行|完成|落实|加强|提高|推进|做好|确保|保证|组织|安排|检查|监督|管理|处理|解决|分析|研究|制定|建立|完善|开始|继续|逐步|全面|认真|严格|积极|及时|迅速|有效|深入|大力)/g;
    let m: RegExpExecArray | null;
    while ((m = deBeforeVerb.exec(text)) !== null) {
      // Only flag if preceded by an adverbial marker
      const preceding = m[1];
      if (/[快慢好大小多少高低强弱深浅远近早晚]/.test(preceding)) {
        results.push({
          offset: m.index + 1,
          length: 1,
          original: '的',
          corrected: '地',
          type: 'grammar',
        });
      }
    }

    // "的" after verb + "得" pattern: verb + 的 + adjective → should be "得"
    const deAfterVerb = /(做|跑|说|写|看|想|干|搞|弄|走|长|变|飞|跳|唱|打|吃|喝|睡|哭|笑|学|教|讲|听)(的)(很|非常|特别|十分|极其|比较|相当|更加|越来越|不太|不够|太|真|好|快|慢|高|低|大|小|多|少|远|近|深|浅|难|容易)/g;
    while ((m = deAfterVerb.exec(text)) !== null) {
      results.push({
        offset: m.index + m[1].length,
        length: 1,
        original: '的',
        corrected: '得',
        type: 'grammar',
      });
    }

    return results;
  },
};

/** 3. 标点符号问题 */
const punctuation: Rule = {
  name: '标点符号',
  type: 'style',
  check(text) {
    const results: Omit<GrammarIssue, 'rule'>[] = [];

    // 连续相同标点（排除省略号…… 和破折号——）
    const doublePunc = /(([，。、；：！？])\2)/g;
    let m: RegExpExecArray | null;
    while ((m = doublePunc.exec(text)) !== null) {
      results.push({
        offset: m.index,
        length: 2,
        original: m[0],
        corrected: m[2],
        type: 'style',
      });
    }

    // 中英文标点混用：英文逗号/句号在中文语境中
    const mixedPunc = /[\u4e00-\u9fff]([,.])\s*[\u4e00-\u9fff]/g;
    while ((m = mixedPunc.exec(text)) !== null) {
      const eng = m[1];
      const chn = eng === ',' ? '，' : '。';
      results.push({
        offset: m.index + 1,
        length: 1,
        original: eng,
        corrected: chn,
        type: 'style',
      });
    }

    return results;
  },
};

/** 4. 冗余表述 */
const redundancy: Rule = {
  name: '冗余表述',
  type: 'redundancy',
  check(text) {
    const results: Omit<GrammarIssue, 'rule'>[] = [];

    const patterns: [RegExp, string][] = [
      [/正在进行着/g, '正在进行'],
      [/被予以/g, '被'],
      [/加以解决/g, '解决'],
      [/加以改善/g, '改善'],
      [/加以处理/g, '处理'],
      [/进行了讨论/g, '讨论了'],
      [/进行了研究/g, '研究了'],
      [/进行了检查/g, '检查了'],
      [/进行了分析/g, '分析了'],
      [/进行了调查/g, '调查了'],
      [/进行了整改/g, '整改了'],
      [/进行了验收/g, '验收了'],
      [/对其进行/g, '对其'],
      [/大约[约近]|[约近]大约/g, '大约'],
      [/互相协商/g, '协商'],
      [/亲眼目睹/g, '目睹'],
      [/免费赠送/g, '赠送'],
      [/提前预[约定警告]/g, '预$1'],
      [/第一个首先/g, '首先'],
      [/可以能够/g, '能够'],
      [/并且而且/g, '并且'],
      [/但是但/g, '但是'],
    ];

    for (const [re, replacement] of patterns) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        results.push({
          offset: m.index,
          length: m[0].length,
          original: m[0],
          corrected: replacement,
          type: 'redundancy',
        });
      }
    }

    return results;
  },
};

/** 5. 句子过长（无标点超过 80 字） */
const longSentence: Rule = {
  name: '句子过长',
  type: 'style',
  check(text) {
    const results: Omit<GrammarIssue, 'rule'>[] = [];
    // Split by sentence-ending punctuation
    const segments = text.split(/([。！？；\n])/);
    let offset = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      // Only check content segments (not the punctuation itself)
      if (seg && !/^[。！？；\n]$/.test(seg)) {
        const clean = seg.replace(/[，、：""''（）【】《》\s]/g, '');
        if (clean.length > 80) {
          results.push({
            offset,
            length: seg.length,
            original: seg.slice(0, 20) + '...' + seg.slice(-10),
            corrected: '建议拆分为多个短句',
            type: 'style',
          });
        }
      }
      offset += seg.length;
    }
    return results;
  },
};

/** 6. 常见搭配错误 */
const collocation: Rule = {
  name: '搭配不当',
  type: 'grammar',
  check(text) {
    const results: Omit<GrammarIssue, 'rule'>[] = [];

    const patterns: [RegExp, string, string][] = [
      [/提高认识水平/g, '提高认识水平', '提高认识'],
      [/发挥.*优势作用/g, '优势作用', '优势'],
      [/防止不再/g, '防止不再', '防止再次'],
      [/避免不/g, '避免不', '避免'],
      [/切忌不要/g, '切忌不要', '切忌'],
      [/严禁不得/g, '严禁不得', '严禁'],
      [/减少不必要的损失/g, '减少不必要的损失', '减少损失'],
    ];

    for (const [re, orig, fix] of patterns) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        results.push({
          offset: m.index,
          length: m[0].length,
          original: m[0],
          corrected: m[0].replace(orig, fix),
          type: 'grammar',
        });
      }
    }

    return results;
  },
};

/** 7. 成分残缺/语序不当的常见模式 */
const structure: Rule = {
  name: '结构问题',
  type: 'grammar',
  check(text) {
    const results: Omit<GrammarIssue, 'rule'>[] = [];

    // "通过...使..." 缺主语
    const throughMake = /通过[^。！？；]{5,40}使[^。！？；]{3,}/g;
    let m: RegExpExecArray | null;
    while ((m = throughMake.exec(text)) !== null) {
      if (m[0].length > 60) {
        results.push({
          offset: m.index,
          length: m[0].length > 30 ? 30 : m[0].length,
          original: m[0].slice(0, 30) + (m[0].length > 30 ? '...' : ''),
          corrected: '建议检查主语是否缺失（"通过…使…"句式常导致主语不明）',
          type: 'grammar',
        });
      }
    }

    return results;
  },
};

/* ---- 主函数 ---- */

const ALL_RULES: Rule[] = [
  duplicateChars,
  deUsage,
  punctuation,
  redundancy,
  longSentence,
  collocation,
  structure,
];

/**
 * 对文本进行本地语病检查，返回所有发现的问题。
 * 纯本地规则，不调用 AI。
 */
export function checkGrammar(text: string): GrammarIssue[] {
  const issues: GrammarIssue[] = [];

  for (const rule of ALL_RULES) {
    const found = rule.check(text);
    for (const item of found) {
      issues.push({ ...item, rule: rule.name });
    }
  }

  // Sort by offset
  issues.sort((a, b) => a.offset - b.offset);

  // Deduplicate overlapping issues (keep the first one)
  const filtered: GrammarIssue[] = [];
  let lastEnd = -1;
  for (const issue of issues) {
    if (issue.offset >= lastEnd) {
      filtered.push(issue);
      lastEnd = issue.offset + issue.length;
    }
  }

  return filtered;
}
