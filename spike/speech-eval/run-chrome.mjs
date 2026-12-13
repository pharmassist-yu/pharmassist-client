#!/usr/bin/env node
// P-19a (SCRUM-122): run clips through Chrome's built-in speech recognition (Web Speech API, tr-TR)
// by playing each WAV file into the computer's default microphone input. Writes results.csv for score.mjs.
//
// AUDIO_MODE=system (default): Chrome's speech recognition listens to the system default input device, and
//   Chrome's fake-microphone flags do NOT reach it (it listened to the real microphone). So route audio in:
//   install a virtual audio cable (Windows: VB-CABLE), set Windows default PLAYBACK = "CABLE Input" and default
//   RECORDING = "CABLE Output", then this script plays each clip with the system player while Chrome listens.
//   Without a virtual cable you can play through the speakers and let the microphone hear it (lower quality).
//   Override the player with PLAY_CMD, e.g. PLAY_CMD='ffplay -nodisp -autoexit -loglevel quiet {file}'.
// AUDIO_MODE=fake: use Chrome's fake microphone flags (did not work for the Web Speech API on Windows).
// Usage (from spike/speech-eval, after `npm install`):
//   node run-chrome.mjs manifest.csv results-chrome.csv [clipsDir]
// Needs real Google Chrome installed and internet (Chrome sends the audio to Google). Set CHROME_PATH to the
// chrome executable if Playwright cannot find it; set CHROME_HEADLESS=1 to try headless (often fails for speech).
// Chrome has no vocabulary-hint option here, so only hints=no is produced. Latency is start() to final result.
// A new browser is launched per clip so that every clip starts playing from its first sample.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const [manifestPath, outPath, clipsDirArg] = process.argv.slice(2);
if (!manifestPath || !outPath) {
  console.error('Usage: node run-chrome.mjs <manifest.csv> <results.csv> [clipsDir]');
  process.exit(1);
}
const baseDir = clipsDirArg ? resolve(clipsDirArg) : dirname(resolve(manifestPath));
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

// Runs inside the page: one recognition session, resolves with text, timing and any error.
const recognizeInPage = () =>
  new Promise((done) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return done({ text: '', ms: 0, note: 'SpeechRecognition not available' });
    const rec = new SR();
    rec.lang = 'tr-TR';
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let text = '';
    let note = '';
    const t0 = performance.now();
    let tFinal = 0;
    const timer = setTimeout(() => {
      note = note || 'timeout';
      rec.abort();
    }, 20000);
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        if (e.results[i].isFinal) {
          text += ` ${e.results[i][0].transcript}`;
          tFinal = performance.now();
        }
      }
    };
    rec.onerror = (e) => {
      note = `${e.error}${e.message ? `: ${e.message}` : ''}`;
    };
    rec.onend = () => {
      clearTimeout(timer);
      done({ text: text.trim(), ms: Math.round((tFinal || performance.now()) - t0), note });
    };
    rec.start();
  });

const MODE = process.env.AUDIO_MODE || 'system';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function playFile(wavPath) {
  const custom = process.env.PLAY_CMD;
  let cmd;
  let args;
  if (custom) {
    [cmd, ...args] = custom.replaceAll('{file}', wavPath).split(' ');
  } else if (process.platform === 'win32') {
    cmd = 'powershell';
    args = ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${wavPath}').PlaySync()`];
  } else if (process.platform === 'darwin') {
    cmd = 'afplay';
    args = [wavPath];
  } else {
    cmd = 'aplay';
    args = ['-q', wavPath];
  }
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: 'ignore' });
    child.on('error', () => resolve());
    child.on('exit', () => resolve());
  });
}

async function runClip(wavPath) {
  const args = ['--use-fake-ui-for-media-stream'];
  if (MODE === 'fake') {
    args.push(
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${wavPath}%noloop`,
    );
  }
  const browser = await chromium.launch({
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    executablePath: process.env.CHROME_PATH || undefined,
    headless: process.env.CHROME_HEADLESS === '1',
    args,
  });
  try {
    const context = await browser.newContext({ locale: 'tr-TR' });
    await context.grantPermissions(['microphone'], { origin: 'https://speech.test' });
    // Serve a blank secure page (https origin) so the microphone and speech APIs are allowed.
    await context.route('https://speech.test/', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>speech</title>' }),
    );
    const page = await context.newPage();
    await page.goto('https://speech.test/');
    if (MODE === 'fake') return await page.evaluate(recognizeInPage);
    // System mode: start listening first, give it a moment, then play the clip into the input device.
    await page.evaluate(`window.__p = (${recognizeInPage.toString()})(); true`);
    await sleep(1200);
    await playFile(wavPath);
    return await page.evaluate('window.__p');
  } finally {
    await browser.close();
  }
}

const lines = ['file,engine,hints,transcript,latency_ms,note'];
for (const file of manifestFiles(readFileSync(manifestPath, 'utf8'))) {
  let r;
  try {
    r = await runClip(resolve(baseDir, file));
  } catch (e) {
    r = { text: '', ms: 0, note: `launch error: ${String(e.message).split('\n')[0]}` };
  }
  console.log(`${file} -> "${r.text}" (${r.ms} ms) ${r.note}`);
  lines.push(
    [file, 'web-chrome', 'no', r.text, String(r.ms), r.note].map((v) => csv(String(v))).join(','),
  );
}
writeFileSync(outPath, lines.join('\n') + '\n');
console.log(
  `Wrote ${outPath}. Score it with: node score.mjs prompts-short.csv ${manifestPath} ${outPath}`,
);
