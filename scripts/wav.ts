// Small PCM WAV helpers for making synthetic audio: read, trim, join, write.

export interface Pcm {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  data: Buffer;
}

const bytesPerFrame = (pcm: Pick<Pcm, 'channels' | 'bitsPerSample'>) => (pcm.channels * pcm.bitsPerSample) / 8;

export function durationOf(pcm: Pcm): number {
  return pcm.data.length / bytesPerFrame(pcm) / pcm.sampleRate;
}

/**
 * Read a PCM WAV by walking its chunks. Writers may put other chunks before
 * the audio (macOS `say` adds an FLLR padding chunk), so the data does not
 * always start at byte 44.
 */
export function readWav(buf: Buffer): Pcm {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('not a WAV file');
  }
  let fmt: { format: number; channels: number; sampleRate: number; bitsPerSample: number } | undefined;
  let data: Buffer | undefined;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = buf.subarray(offset + 8, Math.min(buf.length, offset + 8 + size));
    if (id === 'fmt ') {
      fmt = { format: body.readUInt16LE(0), channels: body.readUInt16LE(2), sampleRate: body.readUInt32LE(4), bitsPerSample: body.readUInt16LE(14) };
    } else if (id === 'data') {
      data = body;
    }
    offset += 8 + size + (size % 2); // chunks are padded to an even size
  }
  if (!fmt || !data) throw new Error('the WAV file has no fmt or data chunk');
  if (fmt.format !== 1 || fmt.bitsPerSample !== 16) throw new Error('only 16-bit PCM WAV is supported');
  return { sampleRate: fmt.sampleRate, channels: fmt.channels, bitsPerSample: fmt.bitsPerSample, data: Buffer.from(data) };
}

/** A plain 44-byte-header WAV. */
export function writeWav(pcm: Pcm): Buffer {
  const header = Buffer.alloc(44);
  const frame = bytesPerFrame(pcm);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.data.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(pcm.channels, 22);
  header.writeUInt32LE(pcm.sampleRate, 24);
  header.writeUInt32LE(pcm.sampleRate * frame, 28);
  header.writeUInt16LE(frame, 32);
  header.writeUInt16LE(pcm.bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.data.length, 40);
  return Buffer.concat([header, pcm.data]);
}

export function silence(like: Omit<Pcm, 'data'>, seconds: number): Pcm {
  const frames = Math.round(seconds * like.sampleRate);
  return { ...like, data: Buffer.alloc(frames * bytesPerFrame(like)) };
}

/** Cut quiet frames from both ends, keeping `margin` seconds of them. */
export function trim(pcm: Pcm, threshold = 300, margin = 0.03): Pcm {
  const frame = bytesPerFrame(pcm);
  const frames = pcm.data.length / frame;
  const loud = (i: number) => {
    for (let c = 0; c < pcm.channels; c++) if (Math.abs(pcm.data.readInt16LE(i * frame + c * 2)) > threshold) return true;
    return false;
  };
  let first = 0;
  while (first < frames && !loud(first)) first++;
  if (first === frames) return { ...pcm, data: Buffer.alloc(0) };
  let last = frames - 1;
  while (last > first && !loud(last)) last--;
  const keep = Math.round(margin * pcm.sampleRate);
  const start = Math.max(0, first - keep);
  const end = Math.min(frames, last + 1 + keep);
  return { ...pcm, data: Buffer.from(pcm.data.subarray(start * frame, end * frame)) };
}

/**
 * Join clips with the given pauses between them, plus `lead` seconds of
 * silence before the first and `tail` after the last. Returns where each clip
 * lands, in seconds, rounded to milliseconds.
 */
export function joinClips(clips: Pcm[], gaps: number[], lead: number, tail: number): { audio: Pcm; spans: { start: number; end: number }[] } {
  if (!clips.length) throw new Error('nothing to join');
  const format = { sampleRate: clips[0].sampleRate, channels: clips[0].channels, bitsPerSample: clips[0].bitsPerSample };
  for (const clip of clips) {
    if (clip.sampleRate !== format.sampleRate || clip.channels !== format.channels || clip.bitsPerSample !== format.bitsPerSample) {
      throw new Error('all clips must have the same format');
    }
  }
  const parts: Buffer[] = [silence(format, lead).data];
  const spans: { start: number; end: number }[] = [];
  let at = parts[0].length;
  const seconds = (bytes: number) => Math.round((bytes / bytesPerFrame(format) / format.sampleRate) * 1000) / 1000;
  clips.forEach((clip, i) => {
    if (i > 0) {
      const gap = silence(format, gaps[i - 1] ?? 0.4).data;
      parts.push(gap);
      at += gap.length;
    }
    spans.push({ start: seconds(at), end: seconds(at + clip.data.length) });
    parts.push(clip.data);
    at += clip.data.length;
  });
  parts.push(silence(format, tail).data);
  return { audio: { ...format, data: Buffer.concat(parts) }, spans };
}

/** Repeatable pauses: the same seed always gives the same numbers in [0, 1). */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
