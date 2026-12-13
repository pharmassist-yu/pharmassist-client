# No microphone? Use synthetic clips

If you can't record, generate the clips with Turkish text-to-speech voices instead:
```sh
pip install edge-tts      # needs Python 3 and ffmpeg (winget install ffmpeg)
python synth_clips.py prompts-short.csv manifest.csv
```
This creates 90 clips in `clips/` (3 voices: a man, a woman and a faster man; each in quiet and with pink noise at about 10 dB below the speech) plus a matching `manifest.csv`. Pronunciation variants such as "ogmentin" come from the `spoken_text` column. Then skip to step 4 below.

Built-in recognizers without a microphone recording: play a clip (or the text-to-speech voice) from your laptop speakers near the phone or laptop microphone, and watch the PoC screen.

**Limit to state in the report:** synthetic voices are clean and uniform, so the accuracy is a synthetic benchmark and will be better than for real people. Say that plainly and treat real-voice tests as future work.

# Recording checklist (short set)

Goal: about 30 clips per speaker (15 prompts × quiet and noise). One speaker is enough for the minimum; two is better.

## 1. Make the manifest
```sh
node make-manifest.mjs prompts-short.csv manifest.csv quiet,noise S1
# two speakers: ... quiet,noise S1 S2
```
This writes `manifest.csv` listing the exact file names to record, such as `clips/S1_quiet_Q01.wav`.

## 2. Record
- Use the phone's voice recorder, one short clip per prompt (say only the word, about 1 second of silence before and after). Read each prompt from `prompts-short.csv` (`expected_text`; the `variant_note` says how to pronounce Q03, Q06 and Q07).
- Do all prompts once in a **quiet room** and once with **background noise**: play a TV, café or street video from a second device at normal volume, about an arm's length from the phone.
- Keep the same phone and distance for every clip.

## 3. Convert to WAV (16 kHz, mono, 16-bit) and name the files
Put the raw recordings in `raw/` named exactly like the manifest (for example `S1_quiet_Q01.m4a`), then in PowerShell:
```powershell
mkdir clips -Force
Get-ChildItem raw\*.m4a | ForEach-Object { ffmpeg -y -i $_.FullName -ar 16000 -ac 1 -c:a pcm_s16le "clips\$($_.BaseName).wav" }
```
(`ffmpeg` is needed: `winget install ffmpeg`.)

## 4. Run the cloud engine and score
```sh
node --env-file=.env run-groq.mjs manifest.csv results-groq.csv
node score.mjs prompts-short.csv manifest.csv results-groq.csv summary-groq.csv
```

## 5. Built-in recognizers (no saved clips needed)
Speak each prompt into the PoC screen (Chrome, Safari, Android), once with hints off and once on, in quiet and in noise. For every attempt add a row to a `results-live.csv`:
`file,engine,hints,transcript,latency_ms` where `file` is the matching manifest name, `engine` is for example `web-chrome` or `android`, `transcript` is the final text, and `latency_ms` is the "after stop" value shown on the screen. Then score it the same way with `score.mjs`.
