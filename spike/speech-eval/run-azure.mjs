#!/usr/bin/env node
// P-19a (SCRUM-122): run recorded clips through Azure AI Speech (tr-TR) and write results.csv for score.mjs.
// Usage (from spike/speech-eval, after `npm install`):
//   node --env-file=.env run-azure.mjs manifest.csv results.csv [clipsDir]
// .env must contain AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (never commit it).
// Each clip is recognized twice: without ("no") and with ("yes") the product-name phrase list.
// Clips must be WAV, 16 kHz, mono, 16-bit PCM. Convert with: ffmpeg -i in.m4a -ar 16000 -ac 1 -c:a pcm_s16le out.wav
// latency_ms here is the duration of the recognize call for a file. The SDK may stream a file at real-time
// pace, so it includes the clip length. Use the live web/mobile test for true end-of-speech latency.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import * as sdk from 'microsoft-cognitiveservices-speech-sdk';
import { CONTEXTUAL_STRINGS } from '../../src/constants/speechVocabulary.ts';

const [manifestPath, outPath, clipsDirArg] = process.argv.slice(2);
const key = process.env.AZURE_SPEECH_KEY;
const region = process.env.AZURE_SPEECH_REGION;
if (!manifestPath || !outPath || !key || !region) {
  console.error(
    'Usage: node --env-file=.env run-azure.mjs <manifest.csv> <results.csv> [clipsDir]',
  );
  console.error('Needs AZURE_SPEECH_KEY and AZURE_SPEECH_REGION in .env');
  process.exit(1);
}
const baseDir = clipsDirArg ? resolve(clipsDirArg) : dirname(resolve(manifestPath));

function parseManifestFiles(text) {
  const [header, ...rows] = text.split(/\r?\n/).filter((l) => l.trim());
  const cols = header.split(',').map((c) => c.trim());
  const fileIdx = cols.indexOf('file');
  if (fileIdx < 0) throw new Error('manifest.csv needs a "file" column');
  return rows.map((r) => r.split(',')[fileIdx].trim());
}

const csv = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function recognize(wavPath, useHints) {
  return new Promise((resolvePromise) => {
    const speechConfig = sdk.SpeechConfig.fromSubscription(key, region);
    speechConfig.speechRecognitionLanguage = 'tr-TR';
    const audio = sdk.AudioConfig.fromWavFileInput(readFileSync(wavPath));
    const recognizer = new sdk.SpeechRecognizer(speechConfig, audio);
    if (useHints) {
      const grammar = sdk.PhraseListGrammar.fromRecognizer(recognizer);
      for (const phrase of CONTEXTUAL_STRINGS) grammar.addPhrase(phrase);
    }
    const started = Date.now();
    recognizer.recognizeOnceAsync(
      (result) => {
        const latency = Date.now() - started;
        recognizer.close();
        const text = result.reason === sdk.ResultReason.RecognizedSpeech ? result.text : '';
        const note = result.reason === sdk.ResultReason.NoMatch ? 'NoMatch' : '';
        resolvePromise({ text, latency, note });
      },
      (err) => {
        recognizer.close();
        resolvePromise({ text: '', latency: Date.now() - started, note: `error: ${err}` });
      },
    );
  });
}

const files = parseManifestFiles(readFileSync(manifestPath, 'utf8'));
const lines = ['file,engine,hints,transcript,latency_ms,note'];
// Sequential on purpose: the free (F0) tier allows one concurrent request.
for (const file of files) {
  for (const hints of ['no', 'yes']) {
    const r = await recognize(resolve(baseDir, file), hints === 'yes');
    console.log(`${file} hints=${hints} -> "${r.text}" (${r.latency} ms) ${r.note}`);
    lines.push(
      [file, 'azure', hints, r.text, r.latency, r.note].map((v) => csv(String(v))).join(','),
    );
  }
}
writeFileSync(outPath, lines.join('\n') + '\n');
console.log(
  `Wrote ${outPath}. Score it with: node score.mjs prompts.csv ${manifestPath} ${outPath}`,
);
