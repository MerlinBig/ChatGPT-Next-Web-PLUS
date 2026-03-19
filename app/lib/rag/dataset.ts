
import { auth } from "@/auth";
import { DatasetSimple } from "@/app/types/rag_disk";

export async function getDatasets(params: {
  page?: string;
  page_size?: string;
  orderby?: string;
  desc?: string;
  name?: string;
  id?: string;
}) {
  // 构建 query 字符串
  const query = new URLSearchParams(params as any).toString();
  const url = `${process.env.RAG_FLOW_API_URL}/api/v1/datasets?${query}`;
  const session = await auth();
  const userId = session?.user?.email;

  console.log("Get all datasets URL:", url);

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: "Bearer " + process.env.RAG_FLOW_API_KEY!, // 你要替换成实际的 key
      },
    });
    const data = await res.json();
    if (data.code !== 0) throw new Error(data.message);

    const prefix = `${userId}_`;
    const result: DatasetSimple[] = (data.data || [])
      .filter((item: any) => item.name && item.name.startsWith(prefix))
      .map((item: any) => ({
        datasetId: item.id,
        datasetName: item.name.replace(prefix, ""),
        datasetFullName: item.name,
      }));

    console.log("Get all datasets 返回：", result);
    return result;
  } catch (e) {
    console.error("getAllDatasets error:", e);
    throw e;
  }
}

/**
 * 删除数据集
 * 按照 API 规范：DELETE /api/v1/datasets
 * @param datasetIds 要删除的数据集ID数组
 * @returns 成功返回 { success: true }，失败抛出异常
 */
export async function deleteDataset(datasetIds: string[]) {
  const url = `${process.env.RAG_FLOW_API_URL}/api/v1/datasets`;
  console.log("删除数据集 URL:", url, "IDs:", datasetIds);

  try {
    const res = await fetch(url, {
      method: "DELETE",
      headers: {
        "Authorization": "Bearer " + process.env.RAG_FLOW_API_KEY!,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ ids: datasetIds })
    });
    
    const data = await res.json();
    console.log("删除数据集响应:", data);
    
    // 根据 API 规范，成功响应 code=0，失败则有错误信息
    if (data.code !== 0) {
      // 特别处理数据集所有权错误 (code=102)
      if (data.code === 102) {
        throw new Error(`没有权限删除数据集: ${data.message}`);
      }
      throw new Error(data.message || "删除数据集失败");
    }
    
    return { success: true };
  } catch (e) {
    console.error("deleteDataset error:", e);
    throw e;
  }
}


/**
 * 创建数据集（严格按 RAG Flow API 规范）
 * @param name 数据集名称（必需）
 * @param options 可选参数，包括头像、描述、嵌入模型等
 * @returns 成功返回创建的数据集信息，失败抛出异常
 */
export async function createDataset(
  name: string,
  options?: {
    avatar?: string;
    description?: string;
    embedding_model?: string;
    permission?: 'me' | 'team';
    chunk_method?: 'naive' | 'manual' | 'qa' | 'table' | 'paper' | 'book' | 'laws' | 'presentation' | 'picture' | 'one' | 'email';
    parser_config?: Record<string, any>;
  }
) {
  if (!name) throw new Error("数据集名称不能为空");
  const session = await auth();
  const userId = session?.user?.email;
  const url = `${process.env.RAG_FLOW_API_URL}/api/v1/datasets`;
  const body = { name: `${userId}_${name}`, ...options };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + process.env.RAG_FLOW_API_KEY!,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (data.code !== 0) {
      if (data.code === 102) throw new Error("数据集名称重复: " + data.message);
      throw new Error(data.message || "创建数据集失败");
    }
    return data.data;
  } catch (e) {
    console.error("createDataset error:", e);
    throw e;
  }
}