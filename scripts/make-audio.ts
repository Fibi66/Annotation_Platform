// Make the synthetic call recordings of an audio project with the macOS `say` command.
//
//   npm run make-audio -- projects/call-transcripts
//
// Reads <project>/dialogues.yaml and writes, for each dialogue:
//   media/<id>.wav           the call, 16 kHz mono, speakers taking turns
//   data/items.yaml          one item per call (id, audio, topic, seconds)
//   data/answer-key.json     where each turn really starts and ends, and its text
// The generated files are committed, so running this is only needed to change the calls.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import { durationOf, joinClips, readWav, seededRandom, trim, writeWav } from './wav';

interface Dialogues {
  /** Speaker label -> macOS voice name. */
  voices: Record<string, string>;
  calls: { id: string; topic: string; turns: [speaker: string, text: string][] }[];
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const projectDir = path.resolve(process.argv[2] ?? fail('Usage: npm run make-audio -- projects/<project>'));
if (process.platform !== 'darwin') fail('This script uses the macOS "say" command. The generated files are already in the repo.');
const source = path.join(projectDir, 'dialogues.yaml');
const spec = parse(readFileSync(source, 'utf8')) as Dialogues;

const work = mkdtempSync(path.join(os.tmpdir(), 'make-audio-'));
mkdirSync(path.join(projectDir, 'media'), { recursive: true });
mkdirSync(path.join(projectDir, 'data'), { recursive: true });

const items: { id: string; audio: string; topic: string; seconds: number }[] = [];
const key: { id: string; turns: { speaker: string; start: number; end: number; text: string }[] }[] = [];
try {
  for (const call of spec.calls) {
    const clips = call.turns.map(([speaker, text], i) => {
      const voice = spec.voices[speaker] ?? fail(`${call.id}: no voice for speaker "${speaker}"`);
      const file = path.join(work, `${call.id}-${i}.wav`);
      execFileSync('say', ['-v', voice, '--file-format=WAVE', '--data-format=LEI16@16000', '-o', file, text]);
      return trim(readWav(readFileSync(file)));
    });
    const random = seededRandom(call.id);
    const gaps = clips.slice(1).map(() => Math.round((0.3 + random() * 0.3) * 100) / 100);
    const { audio, spans } = joinClips(clips, gaps, 0.4, 0.5);
    writeFileSync(path.join(projectDir, 'media', `${call.id}.wav`), writeWav(audio));
    const seconds = Math.round(durationOf(audio) * 10) / 10;
    items.push({ id: call.id, audio: `media/${call.id}.wav`, topic: call.topic, seconds });
    key.push({ id: call.id, turns: call.turns.map(([speaker, text], i) => ({ speaker, ...spans[i], text })) });
    console.log(`${call.id}  ${seconds.toFixed(1)} s  ${call.turns.length} turns`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

writeFileSync(
  path.join(projectDir, 'data', 'items.yaml'),
  `# Made by scripts/make-audio.ts from dialogues.yaml (synthetic speech). Do not edit by hand.\n${stringify(items)}`,
);
writeFileSync(path.join(projectDir, 'data', 'answer-key.json'), `${JSON.stringify(key, null, 2)}\n`);
console.log(`Wrote ${items.length} calls to ${path.relative(process.cwd(), projectDir)}`);
