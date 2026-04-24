import { NextRequest } from 'next/server';
import { ok, fail, serverError } from '@/app/lib/api/helpers';
import { uploadFileWithPath } from '@/app/lib/minio-client';
import { processUploadedFile } from '@/app/lib/ai/files/extractor';

export const runtime = 'nodejs';

/**
 * POST /api/agent/upload
 * 共享文件上传端点：存储到 MinIO 并提取文本
 * FormData: file (File), appName (string)
 */
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const appName = formData.get('appName') as string | null;

    if (!file) return fail('缺少文件');
    if (!appName) return fail('缺少 appName');

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileName = file.name;
    const mimeType = file.type || 'application/octet-stream';

    // 存储到 MinIO
    const sourcePath = `agent/${appName}`;
    const objectName = await uploadFileWithPath(
      buffer,
      fileName,
      sourcePath,
      mimeType,
    );

    // 提取文本
    const fileContent = await processUploadedFile(
      buffer,
      fileName,
      mimeType,
      objectName,
    );

    return ok({ file: fileContent });
  } catch (e) {
    console.error('[agent/upload] error', e);
    return serverError(e);
  }
}
