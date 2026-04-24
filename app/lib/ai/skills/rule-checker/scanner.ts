/**
 * 纯代码规则扫描器 —— 零延迟，不依赖 AI
 * 通过关键词模式匹配检测常见违规
 */

export interface ScanFinding {
  excerpt: string;
  verdict: 'violation' | 'warning';
  explanation: string;
  suggestion: string;
}

interface Pattern {
  /** 正则匹配文档内容 */
  regex: RegExp;
  verdict: 'violation' | 'warning';
  explanation: string;
  suggestion: string;
}

/**
 * 内置通用违规模式（适用于安全生产类规则）
 */
const BUILTIN_PATTERNS: Pattern[] = [
  {
    regex: /未召开班前会|未开班前会|没有召开班前会/,
    verdict: 'violation',
    explanation: '未召开班前会即开工',
    suggestion: '作业前必须召开班前会',
  },
  {
    regex: /未到现场签字|电话口头许可|口头许可后开工|电话.*许可/,
    verdict: 'violation',
    explanation: '工作许可人未当面签字',
    suggestion: '必须当面签字确认',
  },
  {
    regex: /一人.*验收|单人验收|独自验收/,
    verdict: 'violation',
    explanation: '单人验收违反双人验收制度',
    suggestion: '验收须双人共同进行',
  },
  {
    regex: /未进行现场勘查|未.*勘查|未经勘查|未进行.*危险点/,
    verdict: 'violation',
    explanation: '未进行现场勘查和危险点分析',
    suggestion: '施工前必须现场勘查',
  },
  {
    regex: /未穿绝缘鞋|普通手套而非绝缘|普通手套.*操作|未戴绝缘手套/,
    verdict: 'violation',
    explanation: '个人防护装备不合规',
    suggestion: '必须穿绝缘鞋戴绝缘手套',
  },
  {
    regex: /未佩戴安全帽|未戴安全帽|没有佩戴安全帽/,
    verdict: 'violation',
    explanation: '高处作业未佩戴安全帽',
    suggestion: '作业现场必须佩戴安全帽',
  },
  {
    regex: /安全带.*搭在肩上|安全带.*未.*系挂|安全带仅搭|未正确系挂/,
    verdict: 'violation',
    explanation: '安全带未正确系挂',
    suggestion: '安全带必须高挂低用系挂牢固',
  },
  {
    regex: /车辆大灯.*替代|大灯照明替代|大灯.*替代.*照明/,
    verdict: 'violation',
    explanation: '使用非标准照明替代作业灯',
    suggestion: '夜间必须使用标准作业照明',
  },
  {
    regex: /超过三年.*继续使用|超三年.*在用|超.*三年仍/,
    verdict: 'violation',
    explanation: '安全带超期未报废',
    suggestion: '到期安全带必须立即报废',
  },
  {
    regex: /氧化.*继续使用|缺陷.*继续|轻微氧化.*使用/,
    verdict: 'warning',
    explanation: '存在缺陷的工器具仍在使用',
    suggestion: '有缺陷工器具应及时更换',
  },
  {
    regex: /审核人[：:]\s*[（(]空[)）]|审核人[：:]?\s*$/m,
    verdict: 'violation',
    explanation: '审核人缺失',
    suggestion: '安全文件必须双签',
  },
  {
    regex: /破损未及时更换|破损.*坚持.*完成|外层破损/,
    verdict: 'violation',
    explanation: '防护用品破损后未更换继续作业',
    suggestion: '破损防护用品必须立即更换',
  },
  {
    regex: /渗油.*继续作业|渗油.*判断.*继续|液压.*渗油/,
    verdict: 'warning',
    explanation: '带病设备未停用继续作业',
    suggestion: '设备异常应停用检修后再使用',
  },
  {
    regex: /来回挪用|挪用接地线|一组.*两个间隔/,
    verdict: 'violation',
    explanation: '接地线未做到一处一组专用',
    suggestion: '接地线必须专组专用不得挪用',
  },
  {
    regex: /未设专人监护|无人监护|未安排监护/,
    verdict: 'violation',
    explanation: '作业现场未设专人监护',
    suggestion: '必须设专人监护',
  },
  {
    regex: /未参加.*未.*补学|缺席.*未补学|未安排补学/,
    verdict: 'warning',
    explanation: '缺席安全培训未安排补学',
    suggestion: '缺席培训必须安排补学',
  },
  {
    regex: /未进行签到|未.*签到登记|未形成.*记录|未形成会议记录/,
    verdict: 'warning',
    explanation: '会议未签到或未形成记录',
    suggestion: '安全会议必须签到并留存记录',
  },
  {
    regex: /磨损.*继续使用|磨损.*判定.*使用|鞋底.*磨损/,
    verdict: 'warning',
    explanation: '磨损工器具仍在使用',
    suggestion: '有磨损的防护用品应及时更换',
  },
];

/**
 * 从规则关键词动态生成模式
 * 例如规则关键词 ["班前会", "安全带"]，文档中出现 "未...班前会" 就命中
 */
function buildDynamicPatterns(ruleKeywords: string[]): Pattern[] {
  const negations = ['未', '没有', '不得', '禁止'];
  const patterns: Pattern[] = [];

  for (const kw of ruleKeywords) {
    if (kw.length < 2) continue;
    // "未" + 关键词 模式
    for (const neg of negations) {
      patterns.push({
        regex: new RegExp(`${neg}[^，。、]{0,6}${kw}`),
        verdict: 'warning',
        explanation: `可能违反关于"${kw}"的规定`,
        suggestion: `请检查"${kw}"相关要求`,
      });
    }
  }

  return patterns;
}

/**
 * 扫描文档，返回所有匹配的违规项
 */
export function scanDocument(
  text: string,
  ruleKeywords: string[] = [],
): ScanFinding[] {
  const allPatterns = [
    ...BUILTIN_PATTERNS,
    ...buildDynamicPatterns(ruleKeywords),
  ];

  const findings: ScanFinding[] = [];
  const seen = new Set<string>(); // 去重

  for (const pattern of allPatterns) {
    const match = text.match(pattern.regex);
    if (match) {
      // 提取匹配上下文作为 excerpt（前后各取一些字）
      const idx = match.index ?? 0;
      const start = Math.max(0, idx - 5);
      const end = Math.min(text.length, idx + match[0].length + 10);
      const excerpt = text.slice(start, end).replace(/\n/g, ' ').trim();

      const key = pattern.explanation;
      if (seen.has(key)) continue;
      seen.add(key);

      findings.push({
        excerpt,
        verdict: pattern.verdict,
        explanation: pattern.explanation,
        suggestion: pattern.suggestion,
      });
    }
  }

  return findings;
}
