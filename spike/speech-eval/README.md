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

## Azure AI Speech runner (option B)
1. In the Azure portal create a **Speech** resource (pricing tier **F0** = free, 5 audio hours/month; pick an EU region such as West Europe). Copy **Key 1** and the **region** from "Keys and Endpoint".
2. In this folder: `cp .env.example .env`, fill in the two values (`.env` is git-ignored; never paste the key into chat or commit it), then `npm install`.
3. Put the recorded clips (WAV, 16 kHz, mono, 16-bit) next to `manifest.csv`. Convert with `ffmpeg -i in.m4a -ar 16000 -ac 1 -c:a pcm_s16le out.wav`.
4. Run: `node --env-file=.env run-azure.mjs manifest.csv results.csv`. Every clip is sent twice, without and with the product-name phrase list.
5. Score: `node score.mjs prompts.csv manifest.csv results.csv summary.csv`.

`latency_ms` from the file runner includes the clip length, so use the live web or phone test for end-of-speech response time.

## Groq Whisper runner (free cloud option)
1. Create a free account at https://console.groq.com and make an API key (no card needed on the free tier; check the current limits in the console).
2. Put it in `.env` as `GROQ_API_KEY=...` (git-ignored; never paste it into chat or commit it).
3. Run: `node --env-file=.env run-groq.mjs manifest.csv results-groq.csv` (add `whisper-large-v3-turbo` as the third argument to try the faster model). No `npm install` is needed for this one.
4. Score: `node score.mjs prompts.csv manifest.csv results-groq.csv summary-groq.csv`.

Each clip is sent without and with a prompt that lists the product names (Whisper's way to bias vocabulary). Calls are spaced about 3.5 s apart to stay under the free limit of 20 requests per minute, so 130 clips take roughly 15 minutes. `latency_ms` is the full round trip, which is a fair estimate of cloud response time. You can concatenate the Azure and Groq result files (keep one header) to score them together.

## Short recording set
For the minimum needed by the ticket (about 15 min of recording) use `prompts-short.csv`, `make-manifest.mjs` and `RECORDING.md`.

## No microphone
`synth_clips.py` generates synthetic Turkish clips and the manifest (see `RECORDING.md`). Results from it are a synthetic benchmark, not real-user accuracy.

## Live tests of the built-in recognizers (semi-automated)
**Android 13+ / iPhone (file input, real platform recognizer, no microphone):**
1. Build the dev app (`npx expo run:android`), copy the WAV clips to the phone (USB or cloud drive).
2. Turn the dev screens on first: add `EXPO_PUBLIC_ENABLE_SPEECH_POC=true` to your local `.env` and restart Expo (they are hidden otherwise). Then open the medication search screen > [DEV] link > "Batch test with WAV files".
3. Choose all clips, tap "Run". Each clip is transcribed twice (without and with hints). Tap "Share results CSV" and send it to yourself, save it as `results-live.csv`.
4. Score: `node score.mjs prompts-short.csv manifest.csv results-live.csv summary-live.csv`.
Notes: `latency_ms` includes the time it takes to stream the file, so it is not real end-of-speech latency. Android 12 and below, and the web, do not support file input.

**Chrome on your computer (clips played into the microphone input):**
Chrome's fake-microphone flags do not reach its speech recognition (it listened to the real microphone), so the script plays each clip through the system audio and Chrome listens to the default input device.
1. Install a virtual audio cable so nothing needs a real microphone: on Windows, VB-CABLE (https://vb-audio.com/Cable/). In Windows Sound settings set the default **playback** device to "CABLE Input" and the default **recording** device to "CABLE Output". (You won't hear the clips while this is on. Set both back to normal afterwards.)
2. `npm install` in this folder (adds `playwright-core`) and install real Google Chrome.
3. `node run-chrome.mjs manifest.csv results-chrome.csv` (set `CHROME_PATH` to `chrome.exe` if it is not found). A Chrome window opens for every clip, so it takes a while; keep the machine awake and online. Without a virtual cable, play through the speakers and let the microphone pick it up (lower quality; keep the room quiet).
4. Score the same way. Chrome has no vocabulary hints in this mode, so only `hints=no` rows are produced.
Not verified end to end: the script launched Chrome and started recognition in the build sandbox, but that machine has no audio device or internet access to Google's service. Test one or two clips first (a short manifest with 2 rows).

Safari and the permission/error cases (denied, permanently denied, offline, Firefox) stay manual.
