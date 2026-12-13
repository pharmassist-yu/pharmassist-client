#!/usr/bin/env node
// P-19a (SCRUM-122): run recorded clips through Groq's hosted Whisper (Turkish) and write results.csv for score.mjs.
// Usage (from spike/speech-eval):
//   node --env-file=.env run-groq.mjs manifest.csv results.csv [model] [clipsDir]
//   model: whisper-large-v3 (default) or whisper-large-v3-turbo
// .env must contain GROQ_API_KEY (never commit it). No npm install needed (uses Node's built-in fetch).
// Each clip is sent twice: without ("no") and with ("yes") a prompt that lists the product names.
// Whisper has no phrase list; the `prompt` parameter is its vocabulary hint.
// latency_ms is the full HTTP round trip (upload + transcription), a fair estimate of cloud response time
// once the audio exists. Free-tier files must be under 25 MB; WAV 16 kHz mono clips are far smaller.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { CONTEXTUAL_STRINGS } from '../../src/constants/speechVocabulary.ts';

const [manifestPath, outPath, modelArg, clipsDirArg] = process.argv.slice(2);
const key = process.env.GROQ_API_KEY;
if (!manifestPath || !outPath || !key) {
  console.error(
    'Usage: node --env-file=.env run-groq.mjs <manifest.csv> <results.csv> [model] [clipsDir]',
  );
  console.error('Needs GROQ_API_KEY in .env');
  process.exit(1);
}
const model = modelArg || 'whisper-large-v3';
const baseDir = clipsDirArg ? resolve(clipsDirArg) : dirname(resolve(manifestPath));
const HINT_PROMPT = [...new Set(CONTEXTUAL_STRINGS)].join(', ');
const MIN_GAP_MS = Number(process.env.GROQ_MIN_GAP_MS ?? 3500); // free tier allows 20 requests per minute
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const csv = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function manifestFiles(text) {
  const [header, ...rows] = text.split(/\r?\n/).filter((l) => l.trim());
  const idx = header
    .split(',')
    .map((c) => c.trim())
    .indexOf('file');
  if (idx < 0) throw new Error('manifest.csv needs a "file" column');
  return rows.map((r) => r.split(',')[idx].trim());
}

async function transcribe(wavPath, useHints) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const form = new FormData();
    form.append(
      'file',
      new Blob([readFileSync(wavPath)], { type: 'audio/wav' }),
      basename(wavPath),
    );
    form.append('model', model);
    form.append('language', 'tr');
    form.append('temperature', '0');
    form.append('response_format', 'json');
    if (useHints) form.append('prompt', HINT_PROMPT);
    const started = Date.now();
    let res;
    try {
      res = await fetch(
        `${process.env.GROQ_BASE_URL ?? 'https://api.groq.com/openai/v1'}/audio/transcriptions`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}` },
          body: form,
        },
      );
    } catch (e) {
      return { text: '', latency: Date.now() - started, note: `network error: ${e.message}` };
    }
    const latency = Date.now() - started;
    if (res.status === 429 && attempt < 4) {
      const wait = Number(res.headers.get('retry-after')) || 20;
      console.warn(`rate limited, waiting ${wait}s (attempt ${attempt})`);
      await sleep(wait * 1000);
      continue;
    }
    if (!res.ok)
      return { text: '', latency, note: `http ${res.status}: ${(await res.text()).slice(0, 120)}` };
    const body = await res.json();
    return { text: (body.text ?? '').trim(), latency, note: '' };
  }
  return { text: '', latency: 0, note: 'rate limited, gave up' };
}

const files = manifestFiles(readFileSync(manifestPath, 'utf8'));
const lines = ['file,engine,hints,transcript,latency_ms,note'];
for (const file of files) {
  for (const hints of ['no', 'yes']) {
    const r = await transcribe(resolve(baseDir, file), hints === 'yes');
    console.log(`${file} hints=${hints} -> "${r.text}" (${r.latency} ms) ${r.note}`);
    lines.push(
      [file, `groq-${model}`, hints, r.text, r.latency, r.note]
        .map((v) => csv(String(v)))
        .join(','),
    );
    await sleep(MIN_GAP_MS);
  }
}
writeFileSync(outPath, lines.join('\n') + '\n');
console.log(
  `Wrote ${outPath}. Score it with: node score.mjs prompts.csv ${manifestPath} ${outPath}`,
);
