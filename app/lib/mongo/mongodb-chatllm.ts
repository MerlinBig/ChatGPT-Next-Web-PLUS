import "dotenv/config"
import { MongoClient, Db, Collection, MongoClientOptions, Document } from 'mongodb';

// 从环境变量或根据环境选择MongoDB连接字符串
const MONGODB_URL = process.env.MONGODB_URL ||
  "mongodb://chatllm:123456@localhost:27022/chatllm?authSource=admin";;
if (!MONGODB_URL) {
  throw new Error('MONGODB_URL 环境变量未设置');
}

const DB_NAME = process.env.MONGODB_DB || 'chatllm';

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
  var chatllmClientPromise: Promise<MongoClient>;
}

// 确保在生产环境中也能正确创建连接
let clientPromise: Promise<MongoClient>;

if (!isServer) {
  // 客户端环境，不执行任何操作
  throw new Error('MongoDB连接只能在服务器端初始化');
} else {
  // 服务器端环境
  try {
    // 在开发环境中为每个请求创建新的实例
    // 在生产环境中复用连接
    if (!global.chatllmClientPromise) {
      const client = new MongoClient(MONGODB_URL, connectionOptions);
      // 连接数据库并保存promise
      global.chatllmClientPromise = client.connect();
    }
    clientPromise = global.chatllmClientPromise;
  } catch (error) {
    console.error('MongoDB初始化失败:', error);
    throw new Error('无法初始化MongoDB客户端');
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
