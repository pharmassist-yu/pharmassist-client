#!/usr/bin/env node
// P-19a (SCRUM-122): engine-agnostic scoring of recognition results.
// Usage: node score.mjs <prompts.csv> <manifest.csv> <results.csv> [summary.csv]
//   results.csv columns: file,engine,hints,transcript,latency_ms   (hints = yes|no)
// Reuses the app's Turkish normalization and matcher so offline scoring equals in-app behavior.
// Needs Node 22.18+ (runs the .ts file directly) or: node --experimental-strip-types score.mjs ...
import { readFileSync, writeFileSync } from 'node:fs';
import { SPEECH_VOCABULARY } from '../../src/constants/speechVocabulary.ts';
import {
  characterErrorRate,
  containsName,
  rankMatches,
  UNCERTAIN_THRESHOLD,
} from '../../src/services/speechMatching.ts';

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const [promptsPath, manifestPath, resultsPath, outPath] = process.argv.slice(2);
if (!promptsPath || !manifestPath || !resultsPath) {
  console.error('Usage: node score.mjs <prompts.csv> <manifest.csv> <results.csv> [summary.csv]');
  process.exit(1);
}
const read = (p) => parseCsv(readFileSync(p, 'utf8'));
const prompts = new Map(read(promptsPath).map((p) => [p.prompt_id, p]));
const manifest = new Map(read(manifestPath).map((m) => [m.file, m]));
const results = read(resultsPath);

const percentile = (values, p) => {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);

const forms = (p) => {
  const entry = SPEECH_VOCABULARY.find((v) => v.id === p.expected_id);
  return [entry?.name ?? p.expected_text, ...(entry?.aliases ?? [])];
};

const groups = new Map();
for (const r of results) {
  const m = manifest.get(r.file);
  const p = m && prompts.get(m.prompt_id);
  if (!m || !p) {
    console.warn(`skipping ${r.file}: not in manifest/prompts`);
    continue;
  }
  const ranked = rankMatches(r.transcript, SPEECH_VOCABULARY);
  const top = ranked[0];
  const isDecoy = p.kind === 'decoy';
  const row = {
    nameHit: isDecoy ? null : forms(p).some((f) => containsName(r.transcript, f)),
    top1: isDecoy
      ? null
      : ranked[0]?.id === p.expected_id && ranked[0].score >= UNCERTAIN_THRESHOLD,
    top3: isDecoy
      ? null
      : ranked.slice(0, 3).some((x) => x.id === p.expected_id && x.score >= UNCERTAIN_THRESHOLD),
    decoyRejected: isDecoy ? !top || top.score < UNCERTAIN_THRESHOLD : null,
    cer: characterErrorRate(p.expected_text, r.transcript),
    latency: Number(r.latency_ms),
  };
  for (const cond of [m.condition, 'ALL']) {
    const key = [r.engine, r.hints, cond].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
}

const rate = (rows, k) => {
  const v = rows.filter((x) => x[k] !== null);
  return v.length ? (100 * v.filter((x) => x[k]).length) / v.length : NaN;
};
const fmt = (n, d = 1) => (Number.isNaN(n) ? '' : n.toFixed(d));
const lines = [
  'engine,hints,condition,n,name_hit_pct,top1_pct,top3_pct,decoy_rejected_pct,mean_cer,latency_median_ms,latency_p90_ms',
];
for (const [key, rows] of [...groups].sort()) {
  const [engine, hints, cond] = key.split('|');
  const lat = rows.map((x) => x.latency).filter((x) => !Number.isNaN(x));
  lines.push(
    [
      engine,
      hints,
      cond,
      rows.length,
      fmt(rate(rows, 'nameHit')),
      fmt(rate(rows, 'top1')),
      fmt(rate(rows, 'top3')),
      fmt(rate(rows, 'decoyRejected')),
      fmt(mean(rows.map((x) => x.cer)), 3),
      fmt(percentile(lat, 50), 0),
      fmt(percentile(lat, 90), 0),
    ].join(','),
  );
}
const out = lines.join('\n') + '\n';
if (outPath) writeFileSync(outPath, out);
process.stdout.write(out);
