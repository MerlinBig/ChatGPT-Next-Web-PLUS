import { Client } from 'minio';

let client;

function getClient() {
  if (client) return client;
  const endPoint = process.env.MINIO_ENDPOINT || 'minio';
  const port = parseInt(process.env.MINIO_PORT || '9000', 10);
  const useSSL = (process.env.MINIO_USE_SSL || 'false') === 'true';
  const accessKey = process.env.MINIO_ACCESS_KEY || 'minioadmin';
  const secretKey = process.env.MINIO_SECRET_KEY || 'minioadmin';

  client = new Client({ endPoint, port, useSSL, accessKey, secretKey });
  return client;
}

export async function ensureMinio() {
  const c = getClient();
  const bucket = process.env.MINIO_BUCKET || 'report-images';
  const exists = await c.bucketExists(bucket).catch(() => false);
  if (!exists) {
    await c.makeBucket(bucket, 'us-east-1');
  }
}

export async function uploadToMinio(bucket, objectName, filePath, meta = {}) {
  const c = getClient();
  await c.fPutObject(bucket, objectName, filePath, meta);
}

export async function getPresignedGetUrl(bucket, objectName, expirySeconds = 86400) {
  const c = getClient();
  return c.presignedGetObject(bucket, objectName, expirySeconds);
}

export async function getObjectBuffer(bucket, objectName) {
  const c = getClient();
  const stream = await c.getObject(bucket, objectName);
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (d) => chunks.push(d));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}
