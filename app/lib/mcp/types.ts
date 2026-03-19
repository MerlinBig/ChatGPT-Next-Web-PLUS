/**
 * MCP服务相关类型定义
 */

/**
 * MCP服务配置
 */
export interface MCPServiceConfig {
  // 服务唯一标识
  id: string;
  // 服务名称
  name: string;
  // 工具名称
  toolName: string;
  // 工具参数
  toolArguments?: MCPToolArguments;
  // 可选提示信息
  prompt?: string;
}

/**
 * MCP工具参数
 */
export interface MCPToolArguments {
  // 参数类型
  type?: string;
  // 操作类型
  action?: string;
  // 用户问题
  question?: string;
  // 其他任意参数
  [key: string]: any;
}

/**
 * MCP服务响应
 */
export interface MCPResponse {
  // 请求ID
  id: string;
  // 服务名称
  name: string;
  // 工具名称
  toolName: string;
  // 是否成功
  success: boolean;
  // 返回数据
  data: any;
  // 错误信息
  error: string | null;
}

/**
 * 任务执行结果项
 */
export interface MCPResultItem {
  // 服务名称
  name: string;
  // 工具名称
  toolName?: string;
  // 结果数据
  result: {
    // 是否成功
    success: boolean;
    // 返回数据
    data: any;
    // 错误信息
    error?: string | null;
    // 统计信息
    stats?: {
      // 总记录数
      totalRecords?: number;
      // 执行时间(毫秒)
      executionTimeMs?: number;
      // 其他统计数据
      [key: string]: any;
    };
  };
}

/**
 * 任务分解结果
 */
export interface TaskDecompositionResult {
  // 分解后的MCP服务配置列表
  services: MCPServiceConfig[];
  // 任务解释
  explanation?: string;
}

/**
 * 分页查询配置
 */
export interface PaginationOptions {
  // 单页大小
  pageSize?: number;
  // 最大页数限制
  maxPages?: number;
  // 页面加载完成回调
  onPageComplete?: (info: { page: number; data: any[] }) => void;
}

// 定义客户端配置接口
export interface ClientConfig {
  id: string; // 客户端唯一标识
  name: string; // 客户端名称
  toolName: string; // 要调用的工具名称
  toolArguments: ToolArguments_Mongo | any;
  prompt?: string; // 可选的描述，帮助大模型理解该工具的用途
}

// 工具定义
export interface ToolArguments_Mongo {
  type?: string; // 查询类型，如 mongo
  action?: string; // 操作类型，如 find
  question?: string; // 模型对话
  collection?: string; // 集合名称
  database?: string; // 数据库名称
  limit?: number; // 查询限制
  noLimit?: boolean; // 是否不限制查询结果数量，当为true时优先级高于limit
  skip?: number; // 跳过的记录数，用于分页
  filter?: any; // 查询过滤条件
  prompt?: string; // 查询问题提示词
  jsonSchema?: Object; // 查询数据库结构
  projection?: Record<string, 0 | 1>; // 字段投影，指定要返回哪些字段
  sort?: Record<string, 1 | -1>; // 排序条件
  countOnly?: boolean; // 是否只返回数量
  summary?: boolean; // 是否返回摘要而非完整数据
  timeoutMs?: number; // 查询超时时间(毫秒)
  maxResults?: number; // 最大结果数量，用于流式处理和分页
}

// API调用参数定义
export interface ToolArguments_Api {
  type: 'api';
  url: string; // API端点URL
  method?: string; // HTTP方法，如GET、POST等
  headers?: Record<string, string>; // HTTP请求头
  params?: Record<string, any>; // URL查询参数
  body?: any; // 请求体内容（用于POST、PUT等）
  timeout?: number; // 请求超时时间（毫秒）
  question?: string; // 原始问题
}

// 向量查询参数定义
export interface ToolArguments_Vector {
  type: 'vector';
  query: string; // 查询文本
  embeddingModel?: string; // 嵌入模型名称
  topK?: number; // 返回最相似的K个结果
  threshold?: number; // 相似度阈值
  namespace?: string; // 向量命名空间
  collection?: string; // 向量集合名称
  question?: string; // 原始问题
}
