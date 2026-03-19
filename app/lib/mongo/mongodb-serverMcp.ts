import "dotenv/config"
import { MongoClient, Db, Collection, MongoClientOptions, Document } from 'mongodb';
import { ChatCompletionTool } from "openai/resources";

// 服务器工具接口
export interface ServerTool {
  _id?: string;
  name: string;
  description?: string;
  toolName: string;
  toolSchema: any;
  function?: any;
  type?: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}


// 从环境变量或根据环境选择MongoDB连接字符串
const MONGODB_URL = process.env.MCPSERVER_DATABASE_URL ||
  "mongodb://serverMcp:123456@localhost:27022/serverMcp?authSource=admin";
if (!MONGODB_URL) {
  throw new Error('MCPSERVER_DATABASE_URL 环境变量未设置');
}

const DB_NAME = process.env.MCPSERVER_DATABASE_DB || 'serverMcp';
const SERVERS_COLLECTION = 'server';

// 连接选项
const connectionOptions: MongoClientOptions = {
  connectTimeoutMS: 10000, // 10秒连接超时
  socketTimeoutMS: 45000,  // 45秒socket超时
  maxPoolSize: 10,        // 最大连接池大小
  minPoolSize: 5,         // 最小连接池大小
  maxIdleTimeMS: 30000,   // 连接最大空闲时间
};

// 检测是否在服务器端
const isServer = typeof window === 'undefined';

// 声明全局变量类型
declare global {
  var serverMcpClientPromise: Promise<MongoClient>;
}

// 确保在生产环境中也能正确创建连接
let clientPromise: Promise<MongoClient>;

if (isServer) {
  // 在服务器端，如果连接尚未建立，则创建新连接
  if (!global.serverMcpClientPromise) {
    global.serverMcpClientPromise = new MongoClient(MONGODB_URL, connectionOptions).connect();
  }
  clientPromise = global.serverMcpClientPromise;
} else {
  // 在客户端，不允许使用MongoDB连接
  throw new Error('MongoDB连接只能在服务器端初始化');
}



// 获取数据库实例
export async function getDatabase(): Promise<Db> {
  const client = await clientPromise;
  return client.db(DB_NAME);
}

// 获取服务器集合
export async function getServersCollection(): Promise<Collection<ServerTool>> {
  const db = await getDatabase();
  return db.collection<ServerTool>(SERVERS_COLLECTION);
}

// 获取所有服务器
export async function getAllServers(): Promise<ServerTool[]> {
  const collection = await getServersCollection();
  return collection.find({}).sort({ createdAt: -1 }).toArray();
}

// 获取单个服务器
export async function getServerById(id: string): Promise<ServerTool | null> {
  const collection = await getServersCollection();
  return collection.findOne({ _id: id });
}

// 根据名称和工具名获取服务器
export async function getServerByNameAndTool(name: string, toolName: string): Promise<ServerTool | null> {
  const collection = await getServersCollection();
  return collection.findOne({ name, toolName });
}

// 添加或更新服务器
export async function upsertServer(server: ServerTool): Promise<void> {
  const collection = await getServersCollection();
  const now = new Date();

  // 如果没有指定创建时间，设置为当前时间
  if (!server.createdAt) {
    server.createdAt = now;
  } else if (typeof server.createdAt === 'string') {
    // 如果是字符串格式的时间，转换为Date对象
    server.createdAt = new Date(server.createdAt);
  }

  // 总是更新更新时间
  server.updatedAt = now;

  // 查找是否已存在相同名称和工具名的服务器
  const existingServer = await getServerByNameAndTool(server.name, server.toolName);

  if (existingServer) {
    // 更新现有服务器
    await collection.updateOne(
      { _id: existingServer._id },
      { $set: server }
    );
  } else {
    // 创建新服务器
    await collection.insertOne(server);
  }
}

/**
 * 连接到MongoDB并返回数据库实例
 */
export async function connectToDatabase(): Promise<{ client: MongoClient; db: Db }> {
  try {
    // 确保这个函数只在服务器端运行
    if (!isServer) {
      throw new Error('connectToDatabase 只能在服务器端调用');
    }

    // 获取client和db实例
    const client = await clientPromise;
    const db = client.db(DB_NAME);

    return { client, db };
  } catch (error) {
    console.error('MongoDB连接失败:', error);
    throw new Error('无法连接到数据库');
  }
}

/**
 * 获取MongoDB集合
 * @param collectionName 集合名称
 */
export async function getCollection<T extends Document = Document>(collectionName: string): Promise<Collection<T>> {
  // 确保这个函数只在服务器端运行
  if (!isServer) {
    throw new Error('getCollection 只能在服务器端调用');
  }

  const { db } = await connectToDatabase();
  return db.collection<T>(collectionName);
}

/**
 * 关闭MongoDB连接 - 在生产环境中我们不需要关闭连接
 * 因为Next.js的serverless函数会在执行完后自动清理资源
 */
export async function closeConnection(): Promise<void> {
  // 在生产环境下不再主动关闭连接，让Next.js处理资源清理
  // 避免过早关闭连接导致后续请求失败
  return;
}

export default clientPromise;
