import { MidConfig, AgentInputParams as NewAgentInputParams, AgentOutputParams, AgentResource } from "@/app/types/chat";

// 智能体入口类型：子系统路由 / 聊天
export type AgentRouteType = "subsystem" | "chat";

// 智能体基础信息
export interface AgentBaseMeta {
  id: string;
  name: string;
  description: string;
  category: string;
  tags?: string[];
  icon: {
    iconType?: string;
    iconName?: string;
    iconColor?: string;
  };
  public: boolean;
  organizationIds?: string[];
  usageCount?: number;
  creator?: string;
  createdAt: Date;
  updatedAt: Date;
}

// 路由入口配置：每个智能体都对应一个路由子系统或聊天入口
export interface AgentRouteConfig {
  routeType: AgentRouteType;
  /**
   * 智能体入口路径，例如：
   * - "/talent-master"
   * - "/report"
   * - "/midAgent"（聊天/超级智能体工作台）
   */
  entryPath: string;
  /**
   * 可选：用于前端导航的自定义跳转参数
   */
  entryQuery?: Record<string, string | number | boolean>;
}

// LLM / MCP 能力配置
export interface AgentLlmCapability {
  /** 是否启用大模型能力 */
  enabled: boolean;
  /** 绑定的 MidConfig（MCP + 输入/输出参数等） */
  midConfig?: MidConfig;
}

// 云盘与资源池能力
export interface AgentResourceCapability {
  /** 是否允许访问用户云盘 */
  enableCloudDisk?: boolean;
  /** 云盘访问范围限定，例如 source/path 前缀等 */
  cloudDiskScope?: {
    sources?: Array<"chat" | "mydocs" | string>;
    basePathPrefixes?: string[];
  };
  /** 绑定到智能体的固定资源池（知识库、数据库等） */
  resourcePools?: AgentResource;
}

// 用户信息与权限能力
export interface AgentUserCapability {
  /** 是否需要用户登录信息 */
  requireUser?: boolean;
  /** 允许访问的角色或权限标签 */
  allowedRoles?: string[];
}

// UI 能力声明（方便在前端快速组合组件）
export interface AgentUiCapability {
  /** 是否需要聊天工作区 */
  enableChat?: boolean;
  /** 是否需要参数配置面板 */
  enableParamsPanel?: boolean;
  /** 是否需要结果/报告展示区 */
  enableResultView?: boolean;
}

export interface AgentCapabilities {
  llm?: AgentLlmCapability;
  resources?: AgentResourceCapability;
  user?: AgentUserCapability;
  ui?: AgentUiCapability;
}

// 统一的新 Agent 模型：基础信息 + 路由入口 + 能力配置
export interface UnifiedAgent extends AgentBaseMeta {
  route: AgentRouteConfig;
  capabilities: AgentCapabilities;
  /**
   * 可选：覆盖 MidConfig 的输入输出参数定义，用于路由子系统定制
   */
  inputParamsOverride?: NewAgentInputParams;
  outputParamsOverride?: AgentOutputParams;
}
