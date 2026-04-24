/**
 * 中文文本关键词提取与知识块定义
 */

/** 知识块结构 */
export interface KnowledgeChunk {
  docId: string;
  fileName: string;
  chunkIndex: number;
  text: string;
  keywords: string[];
  charCount: number;
}

/** 常用中文停用词 */
const STOPWORDS = new Set([
  '的', '了', '在', '是', '我', '有', '和', '就', '不', '都',
  '而', '及', '与', '着', '或', '一个', '没有', '我们', '他们', '这个',
  '那个', '这', '那', '你', '她', '它', '也', '很', '到', '说',
  '要', '会', '对', '能', '可以', '但', '如果', '因为', '所以', '已经',
  '可能', '这样', '那样', '什么', '怎么', '为什么', '哪', '吗', '吧', '呢',
  '啊', '呀', '哦', '嗯', '把', '被', '让', '给', '从', '向',
  '去', '来', '上', '下', '中', '里', '外', '前', '后', '个',
  '们', '地', '得', '过', '么', '之', '以', '于', '为', '其',
]);

/**
 * 从中文文本中提取关键词
 * 1. 移除标点和空白
 * 2. 过滤停用词
 * 3. 提取 2-4 字符 n-grams
 * 4. 按频率排序返回 top 50
 */
export function extractKeywords(text: string): string[] {
  // 移除标点符号、数字、空白和英文字符以外的特殊符号
  const cleaned = text
    .replace(/[，。！？、；：""''（）【】《》\s\r\n\t.,!?;:'"()\[\]{}<>\/\\@#$%^&*+=~`|_-]/g, '')
    .replace(/\d+/g, '');

  if (!cleaned) return [];

  // 将文本按字符分割，过滤停用词中的单字
  const chars = [...cleaned];
  const freqMap = new Map<string, number>();

  // 提取 2-4 字符的 n-grams
  for (let n = 2; n <= 4; n++) {
    for (let i = 0; i <= chars.length - n; i++) {
      const gram = chars.slice(i, i + n).join('');
      // 跳过包含停用词的 n-gram
      if (STOPWORDS.has(gram)) continue;
      // 检查 n-gram 中是否全部由停用词单字组成
      const allStopChars = [...gram].every((c) => STOPWORDS.has(c));
      if (allStopChars) continue;

      freqMap.set(gram, (freqMap.get(gram) ?? 0) + 1);
    }
  }

  // 按频率降序排序，取 top 50
  const sorted = [...freqMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(([term]) => term);

  return sorted;
}
