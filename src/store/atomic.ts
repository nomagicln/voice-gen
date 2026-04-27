import fs from 'node:fs';
import path from 'node:path';

export async function atomicWrite(filePath: string, data: string | Buffer): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = filePath + '.tmp';
  await fs.promises.writeFile(tmp, data);
  await fs.promises.rename(tmp, filePath);
}
