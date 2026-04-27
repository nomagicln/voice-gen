import { ApiClient } from './client.js';

export type VoiceType = 'all' | 'system_voice' | 'voice_cloning' | 'voice_generation';

export interface VoiceEntry {
  voice_id: string;
  voice_name?: string;
  description?: string[];
  created_time?: string;
}

export interface ListVoicesResponse {
  system_voice?: VoiceEntry[];
  voice_cloning?: VoiceEntry[];
  voice_generation?: VoiceEntry[];
}

export async function listVoices(client: ApiClient, type: VoiceType = 'all'): Promise<ListVoicesResponse> {
  return (await client.post('/v1/get_voice', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice_type: type }),
  })) as ListVoicesResponse;
}

export interface CloneVoiceArgs {
  fileId: string | number;
  voiceId: string;
  model?: string;
  previewText?: string;
  noiseReduction?: boolean;
  volumeNormalization?: boolean;
}

export interface CloneVoiceResponse {
  voice_id?: string;
  demo_audio?: string;
  [k: string]: unknown;
}

export async function cloneVoice(client: ApiClient, args: CloneVoiceArgs): Promise<CloneVoiceResponse> {
  const payload: Record<string, unknown> = {
    file_id: Number(args.fileId),
    voice_id: args.voiceId,
    need_noise_reduction: args.noiseReduction !== false,
    need_volume_normalization: args.volumeNormalization !== false,
  };
  if (args.previewText) {
    payload.text = args.previewText;
    payload.model = args.model || 'speech-2.8-hd';
  }
  return (await client.post('/v1/voice_clone', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })) as CloneVoiceResponse;
}
