// 高层封装，直接使用本目录下的 TS 版生成器
import { generateDocxBuffer } from "./generator";

export async function generateDocxFromTemplate(templatePath: string, data: any): Promise<Buffer> {
  return generateDocxBuffer(templatePath, data);
}
