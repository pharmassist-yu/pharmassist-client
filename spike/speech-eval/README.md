# P-19a speech recognition evaluation (SCRUM-122)

Spike material, not production code. Scores speech-to-text results from any engine on the same recorded clips.

## Files
- `prompts.csv`: what to say (14 names, 3 name+strength phrases, 4 decoys that are not in the dataset).
- `manifest.template.csv`: copy to `manifest.csv` and add one row per recorded clip (`file,prompt_id,speaker,condition,device`). Conditions: `quiet`, `noise`, ...
- `score.mjs`: reads prompts, manifest and a `results.csv`, prints and optionally writes a summary.

## results.csv
One row per clip per engine run: `file,engine,hints,transcript,latency_ms` (`hints` = `yes`/`no`). Any engine can produce it (platform recognizer notes from the PoC screen, or a cloud API script once a vendor is chosen). Audio files and results with real voices should not be committed without the speakers' consent.

## Run
```sh
node spike/speech-eval/score.mjs spike/speech-eval/prompts.csv spike/speech-eval/manifest.csv results.csv summary.csv
```
Needs Node 22.18+ (it loads the app's TypeScript matcher directly). The scoring reuses `src/services/speechMatching.ts`, so results match what the app does.

Metrics per engine, hints and condition: `name_hit_pct` (name appears in transcript), `top1_pct` / `top3_pct` (fuzzy match to the 15-entry local list, at or above `UNCERTAIN_THRESHOLD`), `decoy_rejected_pct` (decoy correctly gives no match), `mean_cer`, median and p90 latency.

## PoC app screen
`src/app/(app)/speech-poc.tsx`, reachable from the dev-only link on the medication search screen. It needs a development build, not Expo Go:
```sh
npx expo run:android   # or: npx expo run:ios (needs a Mac), or an EAS development build
npx expo start --dev-client
```
Web: `npm run web` in Chrome or Safari (not Firefox).
