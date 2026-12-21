/**
 * 音频与校验工具：
 * - crc32Hex：在浏览器侧计算音频 CRC32，让 Cloudflare Worker 零循环流式上传。
 * - toMonoWavBlob：把 MiniMax / 鱼声 / ElevenLabs 返回的语音解码为单声道 16-bit WAV 干声供海绵克隆。
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

export function crc32Hex(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

export async function toMonoWavBlob(blob: Blob): Promise<Blob> {
  const OfflineCtx = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!OfflineCtx) throw new Error('当前浏览器不支持音频解码，无法自动转为 WAV。');
  const decoded = await new OfflineCtx(1, 1, 44100).decodeAudioData(await blob.arrayBuffer());
  const frames = decoded.length;
  const mono = new Float32Array(frames);
  const first = decoded.getChannelData(0);
  for (let frame = 0; frame < frames; frame += 1) {
    let sum = first[frame];
    for (let channel = 1; channel < decoded.numberOfChannels; channel += 1) {
      sum += decoded.getChannelData(channel)[frame];
    }
    mono[frame] = sum / decoded.numberOfChannels;
  }
  const bytes = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(bytes);
  const write = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + frames * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, decoded.sampleRate, true);
  view.setUint32(28, decoded.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, frames * 2, true);
  for (let frame = 0; frame < frames; frame += 1) {
    const sample = Math.max(-1, Math.min(1, mono[frame]));
    view.setInt16(44 + frame * 2, Math.round(sample < 0 ? sample * 0x8000 : sample * 0x7fff), true);
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

export async function readWavDuration(blob: Blob): Promise<number> {
  if (blob.size <= 44) return 0;
  const buffer = await blob.slice(24, 28).arrayBuffer();
  const sampleRate = new DataView(buffer).getUint32(0, true);
  return sampleRate ? (blob.size - 44) / 2 / sampleRate : 0;
}

export function readAudioDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (value: number) => {
      audio.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(value);
    };
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : 0);
    audio.onerror = () => done(0);
    audio.src = url;
  });
}

export function audioExtensionFor(mimeType: string, url: string): string {
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('wav')) return '.wav';
  if (mime.includes('ogg')) return '.ogg';
  if (mime.includes('flac')) return '.flac';
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return '.m4a';
  const fromUrl = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase();
  if (fromUrl && ['wav', 'mp3', 'ogg', 'flac', 'm4a'].includes(fromUrl)) return `.${fromUrl}`;
  return '.mp3';
}
