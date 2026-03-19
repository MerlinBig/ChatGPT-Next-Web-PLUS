import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  CallToolRequest,
  CallToolResultSchema,
  LoggingMessageNotificationSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { logger } from "../utils/logger";
import { MCPServiceConfig, MCPResponse, MCPToolArguments } from "./types";

// MCPO服务配置
const MCPO_BASE_URL = process.env.MCPO_BASE_URL;
const CLIENT_VERSION = "1.0.0";

/**
 * MCPO客户端实现
 * 使用MCPO框架调用MCP服务
 */
export class MCPOClient {
  private baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl || MCPO_BASE_URL!;
    logger.info("初始化MCPO客户端", { baseUrl: this.baseUrl });
  }

  // 调用 MCP 工具，支持 name/toolName 路径拼接
  async callTool(name: string, args: any): Promise<any> {
    const url = `${this.baseUrl}/${name}`;
    
    // ===== 请求参数详细日志 =====
    console.log("========== [MCP工具调用详情] ==========");
    console.log("工具名称:", name);
    console.log("请求URL:", url);
    console.log("请求参数类型:", typeof args);
    console.log("请求参数(完整):", JSON.stringify(args, null, 2));
    
    // 增加对args的检查
    if (!args || (typeof args === 'object' && Object.keys(args).length === 0)) {
      console.error('警告: 请求参数为空');
      // 如果参数为空，添加一个默认的空对象防止服务器端422错误
      args = { _empty: true };
    }
    
    let responseText = "";
    try {
      // 发送请求
      console.log(`发送请求到 ${url}`);
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      
      // ===== 响应详细日志 =====
      console.log("========== [MCP响应详情] ==========");
      console.log("响应状态码:", response.status);
      console.log("响应状态文本:", response.statusText);
      console.log("响应头部:", JSON.stringify(Object.fromEntries([...response.headers]), null, 2));
      
      // 尝试获取响应文本
      try {
        responseText = await response.text();
        console.log("响应内容(原始):", responseText || "<无响应内容>");
      } catch (textError) {
        console.error("无法读取响应内容:", textError);
        responseText = "<无法读取响应内容>";
      }
      
      if (!response.ok) {
        throw new Error(
          `MCP服务调用失败: ${response.status} ${responseText}`
        );
      }
      
      // 解析JSON响应
      if (responseText) {
        try {
          const jsonData = JSON.parse(responseText);
          console.log("响应内容(JSON):", JSON.stringify(jsonData, null, 2));
          return jsonData;
        } catch (e) {
          console.error("响应不是有效JSON格式:", e);
          return { error: "响应格式错误", text: responseText };
        }
      } else {
        return { empty: true };
      }
    } catch (error: any) {
      console.error("MCP调用异常:", error);
      // 重新抛出更详细的错误信息
      throw new Error(
        `MCP服务调用失败: ${error.message || '未知错误'}\n请求URL: ${url}\n请求参数: ${JSON.stringify(args)}\n响应内容: ${responseText}`
      );
    }
  }

  /**
   * 调用单个MCP服务
   * @param serviceConfig MCP服务配置
   * @returns 服务响应结果
   */
  async callService(serviceConfig: MCPServiceConfig): Promise<MCPResponse> {
    const client = new Client({
      name: serviceConfig.name,
      version: CLIENT_VERSION,
    });

    logger.info(`[${serviceConfig.id}] 创建MCPO客户端`, {
      name: serviceConfig.name,
      toolName: serviceConfig.toolName,
    });

    // 创建传输层
    const transport = new StreamableHTTPClientTransport(new URL(this.baseUrl));

    // 设置错误处理
    client.onerror = (error) => {
      logger.error(`[${serviceConfig.id}] 客户端错误`, { error });
    };

    // 设置日志通知处理
    client.setNotificationHandler(
      LoggingMessageNotificationSchema,
      (notification) => {
        logger.info(`[${serviceConfig.id}] 收到通知`, {
          data: notification.params.data,
        });
      }
    );

    try {
      // 连接到服务器
      await client.connect(transport);
      logger.info(`[${serviceConfig.id}] 已连接到MCPO服务器`);

      // 构建工具调用请求
      const toolRequest: CallToolRequest = {
        method: "tools/call",
        params: {
          name: serviceConfig.toolName,
          arguments: {
            ...serviceConfig.toolArguments,
            caller: serviceConfig.id,
          },
        },
      };

      logger.info(`[${serviceConfig.id}] 发送工具调用请求`, {
        toolName: serviceConfig.toolName,
        arguments: toolRequest.params.arguments,
      });

      // 执行请求
      const result = await client.request(toolRequest, CallToolResultSchema);
      logger.info(`[${serviceConfig.id}] 工具调用完成`);

      // 处理响应结果
      let processedResult = null;
      if (Array.isArray(result.content)) {
        const textContent = result.content.find((item) => item.type === "text");
        if (textContent && "text" in textContent) {
          try {
            processedResult = JSON.parse(textContent.text);
            logger.info(`[${serviceConfig.id}] 响应结果解析成功`, {
              resultLength: JSON.stringify(processedResult).length,
            });
          } catch (e) {
            processedResult = textContent.text;
            logger.info(`[${serviceConfig.id}] 响应结果为纯文本`, {
              textLength: String(processedResult).length,
            });
          }
        }
      }

      // 等待通知完成
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // 断开连接
      await transport.close();
      logger.info(`[${serviceConfig.id}] 已断开与MCPO服务器的连接`);

      return {
        id: serviceConfig.id,
        name: serviceConfig.name,
        toolName: serviceConfig.toolName,
        success: true,
        data: processedResult || result,
        error: null,
      };
    } catch (error) {
      logger.error(`[${serviceConfig.id}] MCPO服务调用失败`, {
        error: error instanceof Error ? error.message : String(error),
        url: this.baseUrl,
      });

      // 处理连接错误特殊情况
      if (
        error instanceof Error &&
        error.message &&
        error.message.includes("ECONNREFUSED")
      ) {
        logger.error(`[${serviceConfig.id}] 连接被拒绝`, { url: this.baseUrl });
      }

      return {
        id: serviceConfig.id,
        name: serviceConfig.name,
        toolName: serviceConfig.toolName,
        success: false,
        data: null,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

/**
 * 创建MCPO客户端实例
 * @param baseUrl MCPO服务基础URL
 * @returns MCPO客户端实例
 */
export function createMCPOClient(baseUrl?: string): MCPOClient {
  return new MCPOClient(baseUrl);
}
