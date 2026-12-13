#!/usr/bin/env python3
"""P-19a: generate synthetic Turkish test clips (no microphone needed) and a matching manifest.csv.

Usage (from spike/speech-eval):
    pip install edge-tts
    python synth_clips.py prompts-short.csv manifest.csv

Needs ffmpeg on PATH and internet (edge-tts uses Microsoft Edge's online voices; free, no account or key).
Creates clips/<speaker>_<condition>_<prompt_id>.wav (16 kHz mono 16-bit), matching make-manifest.mjs names.
Speakers are different voices and speeds; "noise" mixes in pink noise at roughly 10 dB below the speech.
Say-it-differently prompts use the `spoken_text` column (e.g. "ogmentin"). Set SYNTH_FAKE=1 to test the
audio pipeline with a tone instead of speech (no network).

Limits: synthetic voices are clean and consistent, so accuracy will be optimistic versus real people.
Report them as a synthetic benchmark, not as real-user accuracy.
"""
import asyncio, csv, os, subprocess, sys, tempfile

SPEAKERS = {  # speaker id -> (edge-tts voice, rate)
    "S1": ("tr-TR-AhmetNeural", "+0%"),
    "S2": ("tr-TR-EmelNeural", "+0%"),
    "S3": ("tr-TR-AhmetNeural", "+25%"),
}
CONDITIONS = ["quiet", "noise"]
FAKE = os.environ.get("SYNTH_FAKE") == "1"


def run(cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


async def tts(text, voice, rate, out_mp3):
    if FAKE:
        run(["ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", out_mp3])
        return
    import edge_tts
    await edge_tts.Communicate(text, voice, rate=rate).save(out_mp3)


def to_wav(src, dst, noisy):
    base = "adelay=500|500,apad=pad_dur=0.5"
    if not noisy:
        run(["ffmpeg", "-y", "-i", src, "-af", base, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", dst])
        return
    # amix halves each input, so volume=2 restores the sum; noise at 0.3 is roughly 10 dB below speech.
    graph = (
        f"[0:a]{base}[s];"
        "anoisesrc=color=pink:amplitude=0.3:sample_rate=16000[n];"
        "[s][n]amix=inputs=2:duration=first:dropout_transition=0,volume=2"
    )
    run(["ffmpeg", "-y", "-i", src, "-filter_complex", graph, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", dst])


async def main(prompts_path, manifest_path):
    prompts = list(csv.DictReader(open(prompts_path, encoding="utf-8")))
    os.makedirs("clips", exist_ok=True)
    lines = ["file,prompt_id,speaker,condition,device"]
    with tempfile.TemporaryDirectory() as tmp:
        for speaker, (voice, rate) in SPEAKERS.items():
            for p in prompts:
                text = p.get("spoken_text") or p["expected_text"]
                mp3 = os.path.join(tmp, f"{speaker}_{p['prompt_id']}.mp3")
                await tts(text, voice, rate, mp3)
                for cond in CONDITIONS:
                    wav = f"clips/{speaker}_{cond}_{p['prompt_id']}.wav"
                    to_wav(mp3, wav, cond == "noise")
                    lines.append(f"{wav},{p['prompt_id']},{speaker},{cond},synthetic")
                print(f"{speaker} {p['prompt_id']} {text!r}")
    open(manifest_path, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"Wrote {manifest_path} with {len(lines) - 1} clips.")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    asyncio.run(main(sys.argv[1], sys.argv[2]))
