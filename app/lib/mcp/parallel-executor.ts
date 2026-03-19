import { MCPOClient } from "./mcpo-client";

// 并行执行器：只保留新版并发/串行批量调用逻辑
export class ParallelExecutor {
  constructor(private mcpoClient: MCPOClient) {}

  // 单一工具执行方法
  async execute(params: { tool: string; args: any }): Promise<any> {
    return await this.mcpoClient.callTool(params.tool, params.args);
  }

  // services: [{name, toolName, toolArguments}]
  async executeAll(services: any[], parallel = false): Promise<any[]> {
    if (parallel) {
      return Promise.all(
        services.map(s => this.mcpoClient.callTool(s.name, s.toolArguments))
      );
    } else {
      const results = [];
      for (const s of services) {
        results.push(await this.mcpoClient.callTool(s.name, s.toolArguments));
      }
      return results;
    }
  }
}
