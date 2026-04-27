import fs from 'node:fs';
import path from 'node:path';
import { Session } from '../store/session.js';
import { T2APayload } from '../api/t2a.js';

export interface BuildArgs {
  session: Session;
  text?: string;
  textFromFile?: string;
  textFileId?: number;
  opts: Record<string, string | boolean>;
  configFile?: string;
}

function readFileAsString(p: string): string {
  return fs.readFileSync(path.resolve(p), 'utf8');
}

export function buildT2APayload(args: BuildArgs): T2APayload {
  let base: Partial<T2APayload> = {};
  if (args.configFile) {
    base = JSON.parse(readFileAsString(args.configFile)) as Partial<T2APayload>;
  }
  const o = args.opts;
  const voice = String(o.voice ?? base.voice_setting?.voice_id ?? args.session.voice ?? '');
  if (!voice) throw new Error('需要 voice：传 --voice、在 config 中指定或先 /use voice <id>');

  const model = String(o.model ?? base.model ?? args.session.model ?? 'speech-2.8-hd');
  const text = args.text ?? (args.textFromFile ? readFileAsString(args.textFromFile) : base.text);
  if (text == null && args.textFileId == null && base.text_file_id == null) {
    throw new Error('需要 text、--text-file 或 --text-file-id');
  }

  const voice_setting: T2APayload['voice_setting'] = {
    ...(base.voice_setting || {}),
    voice_id: voice,
  };
  if (o.speed !== undefined) voice_setting.speed = Number(o.speed);
  else if (args.session.speed !== undefined) voice_setting.speed = args.session.speed;
  if (o.vol !== undefined) voice_setting.vol = Number(o.vol);
  if (o.pitch !== undefined) voice_setting.pitch = Number(o.pitch);
  if (o.emotion !== undefined) voice_setting.emotion = String(o.emotion);
  else if (args.session.emotion) voice_setting.emotion = args.session.emotion;

  const audio_setting: T2APayload['audio_setting'] = { ...(base.audio_setting || {}) };
  if (o.format !== undefined) audio_setting.format = String(o.format);
  else if (args.session.format) audio_setting.format = args.session.format;
  if (o.rate !== undefined) audio_setting.audio_sample_rate = Number(o.rate);
  if (o.bitrate !== undefined) audio_setting.bitrate = Number(o.bitrate);
  if (o.channels !== undefined) audio_setting.channel = Number(o.channels);

  const payload: T2APayload = {
    model, voice_setting,
    ...(text != null ? { text } : {}),
    ...(args.textFileId != null ? { text_file_id: args.textFileId } : {}),
    ...(Object.keys(audio_setting).length ? { audio_setting } : {}),
    ...(o['language-boost'] ? { language_boost: String(o['language-boost']) }
      : args.session.language ? { language_boost: args.session.language } : {}),
  };
  return payload;
}
