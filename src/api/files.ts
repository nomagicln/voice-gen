import fs from 'node:fs';
import path from 'node:path';
import { ApiClient } from './client.js';

export interface UploadedFile {
  file_id: string | number;
  bytes: number;
  filename?: string;
}

export async function uploadFile(client: ApiClient, filePath: string, purpose: string): Promise<UploadedFile> {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) throw new Error(`文件不存在: ${abs}`);
  const fd = new FormData();
  fd.append('purpose', purpose);
  const buf = await fs.promises.readFile(abs);
  fd.append('file', new Blob([buf]), path.basename(abs));
  const res = (await client.post('/v1/files/upload', { body: fd })) as { file?: UploadedFile };
  if (!res?.file?.file_id) throw new Error(`上传响应缺少 file.file_id: ${JSON.stringify(res)}`);
  return res.file;
}

export async function downloadFileContent(
  client: ApiClient, fileId: string | number, outputPath: string,
): Promise<{ path: string; bytes: number }> {
  const res = (await client.get('/v1/files/retrieve_content', {
    query: { file_id: String(fileId) }, raw: true,
  })) as Response;
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`下载失败 HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.promises.writeFile(outputPath, buf);
  return { path: outputPath, bytes: buf.length };
}
