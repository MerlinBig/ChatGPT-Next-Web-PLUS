import * as Minio from 'minio';
import { v4 as uuidv4 } from 'uuid';
// import { auth } from '@/auth';

// MinIO 客户端配置
let minioEndpoint = process.env.MINIO_ENDPOINT || 'http://localhost:9069';
// 移除协议前缀
minioEndpoint = minioEndpoint.replace('http://', '').replace('https://', '');

// 正确分离主机和端口
let host = minioEndpoint.split(':')[0] || 'localhost';
let port = parseInt(minioEndpoint.split(':')[1] || '9069');

const minioClient = new Minio.Client({
  endPoint: host, // 只传入主机名，不带端口
  port: port,  // 端口作为单独的字段
  useSSL: process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY || 'minioadmin',
  secretKey: process.env.MINIO_SECRET_KEY || 'minioadmin123'
});

const bucketName = process.env.MINIO_BUCKET || 'next-chatllm-files';

// 确保存储桶存在
async function ensureBucketExists() {
  try {
    const exists = await minioClient.bucketExists(bucketName);
    if (!exists) {
      await minioClient.makeBucket(bucketName, 'us-east-1');
      // 设置为公开读取（可选）
      const policy = {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: { AWS: ['*'] },
            Action: ['s3:GetObject'],
            Resource: [`arn:aws:s3:::${bucketName}/*`]
          }
        ]
      };
      await minioClient.setBucketPolicy(bucketName, JSON.stringify(policy));
    }
    return true;
  } catch (error) {
    console.error('确保存储桶存在时出错:', error);
    return false;
  }
}

// 获取当前用户ID（如未传入则自动获取）
async function getCurrentUserId(): Promise<string> {
  // const session = await auth();
  // return session?.user?.email!;
  return "meilin";
}

// 上传文件（自动加用户隔离前缀）
export async function uploadFile(
  fileBuffer: Buffer,
  originalName: string,
  userId?: string,
  contentType = 'application/octet-stream'
): Promise<string> {
  await ensureBucketExists();
  const _userId = userId || await getCurrentUserId();

  // 从路径中提取文件夹结构和文件名
  let folderPath = '';
  let fileName = originalName;
  
  if (originalName.includes('/')) {
    // 分离文件夹路径和文件名
    const parts = originalName.split('/');
    fileName = parts.pop() || ''; // 最后一部分是文件名
    folderPath = parts.join('/'); // 前面部分是路径
  }
  
  // 构建用户隔离的路径结构: users/{用户ID}/{原始路径}/{文件名}
  // 这样在顶层就会根据用户ID进行隔离，同时保留原始目录结构
  const timestamp = Date.now();
  const userFolder = `users/${_userId}`;
  
  // 完整对象路径
  let objectName;
  if (folderPath) {
    // 如果有文件夹路径 (例如 chat/mydocs)
    objectName = `${userFolder}/${folderPath}/${timestamp}-${fileName}`;
  } else {
    // 如果没有文件夹路径，直接放在用户文件夹下
    objectName = `${userFolder}/${timestamp}-${fileName}`;
  }
  
  await minioClient.putObject(bucketName, objectName, fileBuffer, fileBuffer.length, { 'Content-Type': contentType });
  return objectName;
}

// 上传文件到指定路径（带source参数）
export async function uploadFileWithPath(
  fileBuffer: Buffer,
  originalName: string,
  sourcePath: string, // 新增参数，表示source（chat或mydocs）
  contentType = 'application/octet-stream',
  userId?: string
): Promise<string> {
  await ensureBucketExists();
  const _userId = userId || await getCurrentUserId();

  // 去除文件名中的非法字符
  let fileName = originalName.replace(/[/:*?"<>|]/g, '-');
  
  // 构建基本路径: users/{用户ID}/{source}/{原始文件名}
  let objectName = `users/${_userId}/${sourcePath}/${fileName}`;
  
  // 验证文件是否已存在，如果存在则添加随机后缀，而不是时间戳前缀
  try {
    const stat = await minioClient.statObject(bucketName, objectName);
    if (stat) {
      // 文件已存在，生成一个短的随机字符串作为后缀
      const randomSuffix = Math.random().toString(36).substring(2, 7);
      const fileNameWithoutExt = fileName.substring(0, fileName.lastIndexOf('.'));
      const fileExt = fileName.substring(fileName.lastIndexOf('.'));
      fileName = `${fileNameWithoutExt}-${randomSuffix}${fileExt}`;
      objectName = `users/${_userId}/${sourcePath}/${fileName}`;
    }
  } catch (error) {
    // 文件不存在，可以直接使用原始文件名
  }
  
  await minioClient.putObject(bucketName, objectName, fileBuffer, fileBuffer.length, { 'Content-Type': contentType });
  return objectName;
}


// 获取文件（自动加用户前缀）
export async function getFileStream(objectName: string, userId?: string) {
  const _userId = userId || await getCurrentUserId();
  
  // 如果路径已经包含users/{userId}前缀，则直接使用
  if (objectName.startsWith(`users/${_userId}/`)) {
    return minioClient.getObject(bucketName, objectName);
  }
  
  // 如果是旧的路径格式 {userId}/xxx，则兼容处理
  if (objectName.startsWith(`${_userId}/`)) {
    return minioClient.getObject(bucketName, objectName);
  }
  
  // 否则添加新的用户路径前缀
  const objectPath = `users/${_userId}/${objectName}`;
  return minioClient.getObject(bucketName, objectPath);
}

// 获取文件的临时URL（自动加用户前缀，有效期1小时）
export async function getFileUrl(objectName: string, userId?: string): Promise<string> {
  const _userId = userId || await getCurrentUserId();

  // 如果路径已经包含users/{userId}前缀，则直接使用
  if (objectName.startsWith(`users/${_userId}/`)) {
    return minioClient.presignedGetObject(bucketName, objectName, 60 * 60);
  }
  
  // 如果是旧的路径格式 {userId}/xxx，则兼容处理
  if (objectName.startsWith(`${_userId}/`)) {
    return minioClient.presignedGetObject(bucketName, objectName, 60 * 60);
  }
  
  // 否则添加新的用户路径前缀
  const objectPath = `users/${_userId}/${objectName}`;
  return minioClient.presignedGetObject(bucketName, objectPath, 60 * 60);
}

// 删除文件（自动加用户前缀）
export async function deleteFile(objectName: string, userId?: string): Promise<void> {
  const _userId = userId || await getCurrentUserId();
  
  // 如果路径已经包含users/{userId}前缀，则直接使用
  if (objectName.startsWith(`users/${_userId}/`)) {
    await minioClient.removeObject(bucketName, objectName);
    return;
  }
  
  // 如果是旧的路径格式 {userId}/xxx，则兼容处理
  if (objectName.startsWith(`${_userId}/`)) {
    await minioClient.removeObject(bucketName, objectName);
    return;
  }
  
  // 否则添加新的用户路径前缀
  const objectPath = `users/${_userId}/${objectName}`;
  await minioClient.removeObject(bucketName, objectPath);
}

// 获取当前用户的所有文件（自动隔离）
export async function listUserFiles(userId?: string): Promise<{name: string, size: number, etag: string, lastModified: Date}[]> {
  const _userId = userId || await getCurrentUserId();
  
  console.log('==============================================');
  console.log(`正在获取用户 ${_userId} 的所有文件`);
  console.log(`MinIO配置: 存储桶=${bucketName}, 端点=${host}:${port}`);
  
  // 新的用户文件夹路径格式
  const userPrefix = `users/${_userId}/`;
  console.log(`搜索前缀: ${userPrefix}`);
  
  // 尝试直接列出所有文件，在内存中过滤
  console.log('尝试列出所有文件，复杂过滤...');
  const allFilesStream = minioClient.listObjects(bucketName, '', true);
  
  // 同时搜索新旧两种路径格式的文件 (兼容模式)
  
  const files: {name: string, size: number, etag: string, lastModified: Date}[] = [];
  
  // 获取所有文件并在内存中过滤
  const getAllFiles = new Promise<void>((resolve, reject) => {
    // 记录全部文件的目录结构
    const allFileStructure: Record<string, any> = {};
    
    allFilesStream.on('data', (obj) => {
      if (obj.name && obj.size !== undefined && obj.etag && obj.lastModified) {
        // 记录全部文件，方便调试
        allFileStructure[obj.name] = {
          size: obj.size,
          lastModified: obj.lastModified
        };
        
        // 检查是否属于当前用户 - 多种路径格式判断
        const belongsToUser = 
          // 新格式: users/{userId}/..
          obj.name.startsWith(`users/${_userId}/`) || 
          // 旧格式: {userId}/..
          obj.name.startsWith(`${_userId}/`);
        
        if (belongsToUser && !files.some(f => f.name === obj.name)) {
          files.push({
            name: obj.name,
            size: obj.size,
            etag: obj.etag,
            lastModified: obj.lastModified
          });
        }
      }
    });

    allFilesStream.on('error', (err) => {
      console.warn('获取所有文件错误:', err);
      resolve(); // 出错也继续
    });

    allFilesStream.on('end', () => {
      // 输出调试信息
      console.log('存储桶内既有文件数量:', Object.keys(allFileStructure).length);
      console.log(`文件路径示例:`, Object.keys(allFileStructure).slice(0, 5));
      console.log(`已找到 ${files.length} 个属于用户 ${_userId} 的文件`);
      console.log(`用户文件名列表:`, files.map(f => f.name));
      console.log('==============================================');
      resolve();
    });
  });
  
  // 等待所有文件获取完成
  await getAllFiles;

  return files;
}

// 获取指定文件夹内的所有文件
export async function listFolderFiles(folderPath: string, userId?: string): Promise<{name: string, size: number, etag: string, lastModified: Date}[]> {
  const _userId = userId || await getCurrentUserId();
  
  // 确保folderPath以/结尾
  const normalizeFolderPath = folderPath.endsWith('/') ? folderPath : `${folderPath}/`;
  
  // 如果路径不包含用户前缀，添加它
  let fullPath = normalizeFolderPath;
  if (!fullPath.startsWith(`users/${_userId}/`)) {
    fullPath = `users/${_userId}/${normalizeFolderPath}`;
  }
  
  console.log(`列出文件夹内容: ${fullPath}`);
  
  const allFilesStream = minioClient.listObjects(bucketName, fullPath, true);
  const files: {name: string, size: number, etag: string, lastModified: Date}[] = [];
  
  return new Promise((resolve, reject) => {
    allFilesStream.on('data', (obj) => {
      if (obj.name && obj.name.startsWith(fullPath)) {
        // 跳过文件夹自身的占位符对象
        if (obj.name === fullPath) return;
        
        files.push({
          name: obj.name,
          size: obj.size || 0,
          etag: obj.etag || '',
          lastModified: obj.lastModified || new Date()
        });
      }
    });

    allFilesStream.on('error', (err) => {
      console.error('获取文件夹内容错误:', err);
      reject(err);
    });

    allFilesStream.on('end', () => {
      console.log(`文件夹 ${fullPath} 中找到 ${files.length} 个文件`);
      resolve(files);
    });
  });
}

export default {
  uploadFile,
  uploadFileWithPath,
  getFileStream,
  getFileUrl,
  deleteFile,
  listUserFiles,
  listFolderFiles,
  ensureBucketExists
};

// =========================
// Raw helpers (no user prefix)
// For shared paths like "resume/" under the bucket
// =========================

// List files by a raw prefix in bucket (recursive)
export async function listFilesByPrefixRaw(prefix: string): Promise<{name: string, size: number, etag: string, lastModified: Date}[]> {
  const normalized = prefix.endsWith('/') ? prefix : `${prefix}/`;
  const stream = minioClient.listObjects(bucketName, normalized, true);
  const files: {name: string, size: number, etag: string, lastModified: Date}[] = [];

  return new Promise((resolve, reject) => {
    stream.on('data', (obj) => {
      if (!obj.name || obj.name === normalized) return; // skip folder placeholder
      files.push({
        name: obj.name,
        size: obj.size || 0,
        etag: obj.etag || '',
        lastModified: obj.lastModified || new Date(),
      });
    });
    stream.on('error', (err) => reject(err));
    stream.on('end', () => resolve(files));
  });
}

// Get presigned URL for a raw object path in the bucket (no user prefix)
export async function getFileUrlRaw(objectName: string): Promise<string> {
  return minioClient.presignedGetObject(bucketName, objectName, 60 * 60);
}

// Put object to default bucket by raw object key (no user prefix)
export async function putObjectRaw(objectName: string, buffer: Buffer, contentType = 'application/octet-stream') {
  await ensureBucketExists();
  await minioClient.putObject(bucketName, objectName, buffer, buffer.length, { 'Content-Type': contentType });
  return objectName;
}

// Delete object by raw key (no user prefix)
export async function deleteObjectRaw(objectName: string): Promise<void> {
  await ensureBucketExists();
  await minioClient.removeObject(bucketName, objectName);
}

// Read raw object fully into Buffer (no user prefix)
export async function getObjectBufferRaw(objectName: string): Promise<Buffer | null> {
  try {
    await ensureBucketExists();
    const stream = await minioClient.getObject(bucketName, objectName);
    const chunks: Buffer[] = [];
    return await new Promise((resolve, reject) => {
      stream.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', (err) => resolve(null));
    });
  } catch {
    return null;
  }
}

// List objects by raw prefix in bucket (optionally non-recursive).
// When recursive=false, returns both direct files and "folder" placeholders (keys ending with '/').
export async function listObjectsByPrefixRaw(
  prefix: string,
  recursive = false
): Promise<{ name: string; size: number; etag: string; lastModified: Date }[]> {
  const normalized = prefix.endsWith('/') ? prefix : `${prefix}/`;
  const stream = minioClient.listObjects(bucketName, normalized, recursive);
  const objects: { name: string; size: number; etag: string; lastModified: Date }[] = [];

  return new Promise((resolve, reject) => {
    stream.on('data', (obj) => {
      const name = (obj as any)?.name || (obj as any)?.prefix;
      if (!name || name === normalized) return;
      objects.push({
        name,
        size: (obj as any)?.size || 0,
        etag: (obj as any)?.etag || '',
        lastModified: (obj as any)?.lastModified || new Date(),
      });
    });
    stream.on('error', (err) => reject(err));
    stream.on('end', () => resolve(objects));
  });
}

export async function statObjectRaw(objectName: string): Promise<boolean> {
  try {
    await ensureBucketExists();
    await minioClient.statObject(bucketName, objectName);
    return true;
  } catch {
    return false;
  }
}
// =========================
// Advanced helpers for custom buckets (e.g., report_images)
// =========================
