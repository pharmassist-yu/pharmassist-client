#!/usr/bin/env node
// P-19a: create manifest.csv with the exact file names to record.
// Usage: node make-manifest.mjs <prompts.csv> <manifest.csv> <condition,condition,...> <speaker> [speaker ...]
// Example: node make-manifest.mjs prompts-short.csv manifest.csv quiet,noise S1 S2
// File names: clips/<speaker>_<condition>_<prompt_id>.wav  (16 kHz mono 16-bit WAV)
import { readFileSync, writeFileSync } from 'node:fs';

const [promptsPath, outPath, conditionsArg, ...speakers] = process.argv.slice(2);
if (!promptsPath || !outPath || !conditionsArg || speakers.length === 0) {
  console.error(
    'Usage: node make-manifest.mjs <prompts.csv> <manifest.csv> <cond1,cond2> <speaker> [speaker ...]',
  );
  process.exit(1);
}
const [header, ...rows] = readFileSync(promptsPath, 'utf8')
  .split(/\r?\n/)
  .filter((l) => l.trim());
const idCol = header.split(',').indexOf('prompt_id');
const ids = rows.map((r) => r.split(',')[idCol].trim());
const lines = ['file,prompt_id,speaker,condition,device'];
for (const speaker of speakers) {
  for (const condition of conditionsArg.split(',')) {
    for (const id of ids)
      lines.push(`clips/${speaker}_${condition}_${id}.wav,${id},${speaker},${condition},phone`);
  }
}
writeFileSync(outPath, lines.join('\n') + '\n');
console.log(`Wrote ${outPath} with ${lines.length - 1} clips.`);
