import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_BASE = 'https://api.minimaxi.com';

function getConfig() {
  const apiKey = process.env.MINIMAX_API_KEY;
  if (!apiKey || apiKey === 'replace_me') {
    throw new Error('MINIMAX_API_KEY 未设置。请编辑项目根目录的 .env 文件。');
  }
  return {
    apiKey,
    baseUrl: (process.env.MINIMAX_BASE_URL || DEFAULT_BASE).replace(/\/$/, ''),
  };
}

async function request(method, urlPath, { body, headers, query, raw } = {}) {
  const { apiKey, baseUrl } = getConfig();
  const url = new URL(baseUrl + urlPath);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
  }
  const finalHeaders = { Authorization: `Bearer ${apiKey}`, ...(headers || {}) };
  const res = await fetch(url, { method, headers: finalHeaders, body });
  if (raw) return res;

  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = null; }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} — ${text.slice(0, 500)}`);
  }
  if (json && json.base_resp && json.base_resp.status_code !== 0) {
    throw new Error(`MiniMax error ${json.base_resp.status_code}: ${json.base_resp.status_msg}`);
  }
  return json ?? text;
}

export async function uploadFile(filePath, purpose) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) throw new Error(`文件不存在: ${abs}`);
  const fd = new FormData();
  const buf = await fs.promises.readFile(abs);
  fd.append('purpose', purpose);
  fd.append('file', new Blob([buf]), path.basename(abs));
  const json = await request('POST', '/v1/files/upload', { body: fd });
  if (!json?.file?.file_id) throw new Error(`上传响应缺少 file.file_id: ${JSON.stringify(json)}`);
  return json.file;
}

export async function cloneVoice({ fileId, voiceId, model, previewText, noiseReduction = true, volumeNormalization = true }) {
  const payload = {
    file_id: Number(fileId),
    voice_id: voiceId,
    need_noise_reduction: noiseReduction,
    need_volume_normalization: volumeNormalization,
  };
  if (previewText) {
    payload.text = previewText;
    payload.model = model || 'speech-2.8-hd';
  }
  return request('POST', '/v1/voice_clone', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function listVoices(voiceType = 'all') {
  return request('POST', '/v1/get_voice', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice_type: voiceType }),
  });
}

export async function createT2ATask(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('createT2ATask 需要 payload 对象');
  if (!payload.model) throw new Error('payload.model 必填');
  if (!payload.voice_setting?.voice_id) throw new Error('payload.voice_setting.voice_id 必填');
  if (payload.text == null && payload.text_file_id == null) {
    throw new Error('payload 需要 text 或 text_file_id');
  }
  return request('POST', '/v1/t2a_async_v2', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function queryT2ATask(taskId) {
  return request('GET', '/v1/query/t2a_async_query_v2', { query: { task_id: taskId } });
}

export async function downloadFileContent(fileId, outputPath) {
  const res = await request('GET', '/v1/files/retrieve_content', { query: { file_id: fileId }, raw: true });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`下载失败 HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.promises.writeFile(outputPath, buf);
  return { path: outputPath, bytes: buf.length };
}

export async function waitForTask(taskId, { intervalMs = 2000, timeoutMs = 10 * 60 * 1000, onTick } = {}) {
  const start = Date.now();
  while (true) {
    const r = await queryT2ATask(taskId);
    if (onTick) onTick(r);
    const s = String(r.status || '').toLowerCase();
    if (s === 'success') return r;
    if (s === 'failed' || s === 'expired') {
      throw new Error(`任务 ${taskId} ${r.status}: ${JSON.stringify(r)}`);
    }
    if (Date.now() - start > timeoutMs) throw new Error(`任务 ${taskId} 等待超时`);
    await new Promise((res) => setTimeout(res, intervalMs));
  }
}
