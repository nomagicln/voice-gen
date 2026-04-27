import { describe, it, expect } from 'vitest';
import { parseDeviceList } from '../../src/audio/devices';

describe('parseDeviceList', () => {
  it('parses ffmpeg avfoundation listing', () => {
    const sample = `
[AVFoundation indev @ 0x7] AVFoundation video devices:
[AVFoundation indev @ 0x7] [0] FaceTime HD Camera
[AVFoundation indev @ 0x7] AVFoundation audio devices:
[AVFoundation indev @ 0x7] [0] MacBook Pro Microphone
[AVFoundation indev @ 0x7] [1] External USB Mic
`;
    const r = parseDeviceList(sample);
    expect(r.video).toEqual([{ index: 0, name: 'FaceTime HD Camera' }]);
    expect(r.audio.map((d) => d.name)).toEqual(['MacBook Pro Microphone', 'External USB Mic']);
  });
});
