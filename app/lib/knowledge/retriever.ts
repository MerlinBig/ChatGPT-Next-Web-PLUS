/**
 * BM25 检索器 - 从 MongoDB 中检索相关知识块
 */

import { getCollection } from '@/app/lib/mongo/mongodb-chatllm';
import { extractKeywords } from './chunker';
import type { KnowledgeChunk } from './chunker';

/** 检索结果 */
export interface RetrievalResult {
  chunkId: string;
  docId: string;
  fileName: string;
  text: string;
  score: number;
  chunkIndex: number;
}

/** BM25 参数 */
const K1 = 1.2;
const B = 0.75;

/**
 * 使用 BM25 算法检索最相关的知识块
 * @param query 用户查询
 * @param topK 返回的最大结果数，默认 5
 */
export async function retrieveChunks(
  query: string,
  topK = 5,
): Promise<RetrievalResult[]> {
  const queryTerms = extractKeywords(query);
  if (queryTerms.length === 0) return [];

  const col = await getCollection<KnowledgeChunk & { _id: any }>(
    'agent_knowledge_chunks',
  );

  // 查询包含任意查询关键词的候选块
  const candidates = await col
    .find({ keywords: { $in: queryTerms } })
    .toArray();

  if (candidates.length === 0) return [];

  const N = candidates.length;

  // 计算平均文档长度 (charCount)
  const avgdl =
    candidates.reduce((sum, c) => sum + c.charCount, 0) / N;

  // 计算每个 term 出现在多少个候选块中
  const termDocFreq = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const c of candidates) {
      if (c.keywords.includes(term)) count++;
    }
    termDocFreq.set(term, count);
  }

  // 为每个候选块计算 BM25 分数
  const scored: RetrievalResult[] = candidates.map((c) => {
    let score = 0;
    const dl = c.charCount;

    for (const term of queryTerms) {
      const nt = termDocFreq.get(term) ?? 0;
      // IDF: log((N - n(t) + 0.5) / (n(t) + 0.5) + 1)
      const idf = Math.log((N - nt + 0.5) / (nt + 0.5) + 1);

      // tf: 该 term 在块 keywords 中出现的次数
      const tf = c.keywords.filter((k) => k === term).length;

      // BM25 term score
      const numerator = tf * (K1 + 1);
      const denominator = tf + K1 * (1 - B + B * (dl / avgdl));

      score += idf * (numerator / denominator);
    }

    return {
      chunkId: String(c._id),
      docId: c.docId,
      fileName: c.fileName,
      text: c.text,
      score,
      chunkIndex: c.chunkIndex,
    };
  });

  // 按分数降序排序，取 top K
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}
