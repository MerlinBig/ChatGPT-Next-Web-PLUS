import * as mongodb from './mongodb-serverMcp';
import { ServerTool } from './mongodb-serverMcp';

/**
 * ServerMcp客户端类，封装对MongoDB serverMcp库的所有操作
 */
class ServerMcpClient {
  /**
   * 获取所有服务器工具
   */
  async getAllServers(): Promise<ServerTool[]> {
    try {
      return await mongodb.getAllServers();
    } catch (error) {
      console.error('获取所有服务器工具失败:', error);
      return [];
    }
  }

  /**
   * 根据ID获取服务器工具
   */
  async getServerById(id: string): Promise<ServerTool | null> {
    try {
      return await mongodb.getServerById(id);
    } catch (error) {
      console.error(`获取服务器工具失败(ID: ${id}):`, error);
      return null;
    }
  }

  /**
   * 根据名称和工具名获取服务器工具
   */
  async getServerByNameAndTool(name: string, toolName: string): Promise<ServerTool | null> {
    try {
      return await mongodb.getServerByNameAndTool(name, toolName);
    } catch (error) {
      console.error(`获取服务器工具失败(名称: ${name}, 工具: ${toolName}):`, error);
      return null;
    }
  }

  /**
   * 添加或更新服务器工具
   */
  async upsertServer(server: ServerTool): Promise<boolean> {
    try {
      await mongodb.upsertServer(server);
      return true;
    } catch (error) {
      console.error('添加或更新服务器工具失败:', error);
      return false;
    }
  }
}

// 创建单例实例
export const serverMcpClient = new ServerMcpClient();
