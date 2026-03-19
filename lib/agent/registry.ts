import { UnifiedAgent } from "./types";

// TODO: 后续从数据库或配置中心加载，这里先用静态配置作为智能体中心的数据源
export const registeredAgents: UnifiedAgent[] = [
  // 示例：人才大师子系统
  {
    id: "talent-master",
    name: "人才大师",
    description: "人才测评与画像分析子系统示例",
    category: "人力资源",
    tags: ["人才评估", "画像分析"],
    icon: {
      iconType: "icon",
      iconName: "RiUserStarLine",
      iconColor: "#3b82f6",
    },
    public: true,
    organizationIds: [],
    usageCount: 0,
    creator: "system",
    createdAt: new Date(),
    updatedAt: new Date(),
    route: {
      routeType: "subsystem",
      entryPath: "/talent-master",
    },
    capabilities: {
      llm: { enabled: true },
      resources: { enableCloudDisk: true },
      user: { requireUser: true },
      ui: { enableChat: false, enableParamsPanel: false, enableResultView: true },
    },
  },
  // 示例：报告生成子系统
  {
    id: "report-center",
    name: "智能报告中心",
    description: "各类业务报告生成与管理子系统示例",
    category: "报表分析",
    tags: ["报告生成", "分析"],
    icon: {
      iconType: "icon",
      iconName: "RiFileList3Line",
      iconColor: "#6366f1",
    },
    public: true,
    organizationIds: [],
    usageCount: 0,
    creator: "system",
    createdAt: new Date(),
    updatedAt: new Date(),
    route: {
      routeType: "subsystem",
      entryPath: "/report",
    },
    capabilities: {
      llm: { enabled: true },
      resources: { enableCloudDisk: true },
      user: { requireUser: true },
      ui: { enableChat: false, enableParamsPanel: false, enableResultView: true },
    },
  },
];
