// 获取所有文档（严格按 ragflow API 规范）
export async function getDocuments(
  datasetId: string,
  options?: {
    page?: number;
    pageSize?: number;
    orderby?: "create_time" | "update_time";
    desc?: boolean;
    keywords?: string;
    documentId?: string;
    documentName?: string;
  }
) {
  // 构建查询参数，ragflow规范用 page_size
  const params: Record<string, string | number | boolean> = {
    page: options?.page ?? 1,
    page_size: options?.pageSize ?? 30,
    orderby: options?.orderby ?? "create_time",
    desc: options?.desc ?? true,
  };
  if (options?.keywords) params.keywords = options.keywords;
  if (options?.documentId) params.id = options.documentId;
  if (options?.documentName) params.name = options.documentName;

  const query = new URLSearchParams(params as any).toString();
  const url = `${process.env.RAG_FLOW_API_URL}/api/v1/datasets/${datasetId}/documents?${query}`;

  console.log("Get all documents URL:", url);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: "Bearer " + process.env.RAG_FLOW_API_KEY!,
        "Content-Type": "application/json",
      },
    });
    const data = await res.json();
    console.log("Get all documents 原始返回：", data);
    if (data.code !== 0) throw new Error(data.message);
    // ragflow 返回 { code: 0, data: { docs: [...], total: n } }
    return {
      items: data.data?.docs || [],
      total: data.data?.total || 0,
      page: params.page,
      pageSize: params.page_size,
    };
  } catch (e) {
    console.error("getAllDocuments error:", e);
    throw e;
  }
}

// 删除文档
export async function deleteDocument(datasetId: string, documentIds: string[]) {
  const url = `${process.env.RAG_FLOW_API_URL}/api/v1/datasets/${datasetId}/documents`;
  console.log("删除文档 URL:", url, "文档IDs:", documentIds);

  try {
    const res = await fetch(url, {
      method: "DELETE",
      headers: {
        Authorization: "Bearer " + process.env.RAG_FLOW_API_KEY!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ids: documentIds }),
    });

    const data = await res.json();
    console.log("删除文档响应:", data);

    if (data.code !== 0) {
      throw new Error(data.message || "删除文档失败");
    }

    return { success: true };
  } catch (e) {
    console.error("deleteDocument error:", e);
    throw e;
  }
}

/**
 * 上传文档到指定数据集（严格按 RAG Flow API 规范）
 * @param datasetId 数据集ID
 * @param files 文件数组（支持 File/Blob/Buffer/路径字符串）
 * @returns 成功返回文档信息数组，失败抛出异常
 */
/**
 * 上传文档到指定数据集（只支持 Node.js，本地文件路径数组）
 * @param datasetId 数据集ID
 * @param files 文件路径数组（string[]，每项为本地文件路径）
 * @returns 成功返回文档信息数组，失败抛出异常
 */
export async function createDocument(datasetId: string, files: string[]) {
  if (!files || files.length === 0) {
    throw new Error("未指定要上传的文件");
  }
  console.log("上传文档到指定数据集，数据集ID:", datasetId, "文件:", files);
  const url = `${process.env.RAG_FLOW_API_URL}/api/v1/datasets/${datasetId}/documents`;

  const FormData = require("form-data");
  const path = require("path");
  const fs = require("fs");
  const formData = new FormData();

  for (let i = 0; i < files.length; i++) {
    const filePath = files[i];
    const fileName = path.basename(filePath);
    const fileContent = fs.createReadStream(filePath);
    formData.append("file", fileContent, fileName);
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RAG_FLOW_API_KEY!,
      ...formData.getHeaders(),
    },
    body: formData,
  });

  const data = await res.json();
  if (data.code !== 0) {
    throw new Error(data.message || "上传文档失败");
  }
  return data.data;
}

/**
 * 解析指定数据集中的文档
 * @param datasetId 数据集ID
 * @param documentIds 要解析的文档ID数组
 * @returns 成功返回 { success: true }，失败抛出异常
 */
export async function parseDocuments(datasetId: string, documentIds: string[]) {
  if (!documentIds || documentIds.length === 0) {
    throw new Error("未指定要解析的文档ID");
  }
  const url = `${process.env.RAG_FLOW_API_URL}/api/v1/datasets/${datasetId}/chunks`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RAG_FLOW_API_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ document_ids: documentIds }),
  });
  const data = await res.json();
  if (data.code !== 0) {
    throw new Error(data.message || "解析文档失败");
  }
  return { success: true };
}

/**
 * 停止解析指定数据集中的文档
 * @param datasetId 数据集ID
 * @param documentIds 要停止解析的文档ID数组
 * @returns 成功返回 { success: true }，失败抛出异常
 */
export async function stopParseDocuments(
  datasetId: string,
  documentIds: string[]
) {
  if (!documentIds || documentIds.length === 0) {
    throw new Error("未指定要停止解析的文档ID");
  }
  const url = `${process.env.RAG_FLOW_API_URL}/api/v1/datasets/${datasetId}/chunks`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: {
      Authorization: "Bearer " + process.env.RAG_FLOW_API_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ document_ids: documentIds }),
  });
  const data = await res.json();
  if (data.code !== 0) {
    throw new Error(data.message || "停止解析文档失败");
  }
  return { success: true };
}
