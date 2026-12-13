import { describe, expect, it } from 'vitest';
import { durationOf, joinClips, readWav, seededRandom, silence, trim, writeWav, type Pcm } from '../scripts/wav';

const FORMAT = { sampleRate: 1000, channels: 1, bitsPerSample: 16 };
/** A mono clip from sample values. */
const clip = (samples: number[]): Pcm => {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(v, i * 2));
  return { ...FORMAT, data };
};
const samples = (pcm: Pcm) => Array.from({ length: pcm.data.length / 2 }, (_, i) => pcm.data.readInt16LE(i * 2));

describe('WAV helpers', () => {
  it('writes a WAV that reads back the same', () => {
    const pcm = clip([0, 1000, -1000, 32767, -32768]);
    const buf = writeWav(pcm);
    expect(buf.length).toBe(44 + 10);
    expect(samples(readWav(buf))).toEqual([0, 1000, -1000, 32767, -32768]);
    expect(readWav(buf).sampleRate).toBe(1000);
  });

  it('finds the audio after other chunks, including odd-sized ones', () => {
    const plain = writeWav(clip([5, 6, 7]));
    // RIFF header, then an odd-sized chunk (padded to even), then fmt and data as written.
    const extra = Buffer.concat([Buffer.from('FLLR', 'ascii'), Buffer.from([3, 0, 0, 0]), Buffer.from([1, 2, 3, 0])]);
    const buf = Buffer.concat([plain.subarray(0, 12), extra, plain.subarray(12)]);
    buf.writeUInt32LE(buf.length - 8, 4);
    expect(samples(readWav(buf))).toEqual([5, 6, 7]);
  });

  it('refuses files it cannot read', () => {
    expect(() => readWav(Buffer.from('not audio at all'))).toThrow('not a WAV file');
    const eightBit = writeWav(clip([1]));
    eightBit.writeUInt16LE(8, 34);
    expect(() => readWav(eightBit)).toThrow('only 16-bit PCM WAV is supported');
  });

  it('trims quiet ends but keeps a margin', () => {
    const pcm = clip([0, 10, 0, 0, 900, 50, -900, 0, 0, 0]);
    expect(samples(trim(pcm, 300, 0))).toEqual([900, 50, -900]);
    expect(samples(trim(pcm, 300, 0.002))).toEqual([0, 0, 900, 50, -900, 0, 0]);
    expect(trim(clip([0, 1, 2]), 300).data.length).toBe(0);
  });

  it('joins clips and reports where each one lands', () => {
    const a = clip(new Array(500).fill(1000));
    const b = clip(new Array(250).fill(-1000));
    const { audio, spans } = joinClips([a, b], [0.3], 0.2, 0.1);
    expect(spans).toEqual([
      { start: 0.2, end: 0.7 },
      { start: 1, end: 1.25 },
    ]);
    expect(durationOf(audio)).toBeCloseTo(1.35);
    expect(() => joinClips([a, { ...b, sampleRate: 2000 }], [0.3], 0, 0)).toThrow('all clips must have the same format');
    expect(durationOf(silence(FORMAT, 0.25))).toBe(0.25);
  });

  it('gives the same pauses for the same seed', () => {
    const one = seededRandom('call-01');
    const two = seededRandom('call-01');
    const first = [one(), one(), one()];
    expect([two(), two(), two()]).toEqual(first);
    expect(first.every((n) => n >= 0 && n < 1)).toBe(true);
    expect(seededRandom('call-02')()).not.toBe(first[0]);
  });
});
