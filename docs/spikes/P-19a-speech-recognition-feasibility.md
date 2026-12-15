# P-19a (SCRUM-122) Turkish Speech Recognition Feasibility Report

Measured: Groq Whisper and Chrome's built-in recognizer on synthetic Turkish clips (sections 5 and 6). **Not tested:** Android, iOS, Safari, Azure, permission and error scenarios on real devices, and real human voices; those parts are from documentation only and are marked "not tested". The recommendation in section 10 is therefore provisional.

## 1. Goal and scope
Find out whether Turkish speech-to-text can support voice medication search in PharmAssist (React Native + Expo SDK 58) on Android, iOS and web, and prove it with a small PoC.
Out of scope: full voice search integration, backend search, text-to-speech, reminders, production-ready speech recognition.

## 2. Options investigated
| | A. Platform recognizers (`expo-speech-recognition`) | B. Cloud speech-to-text | C. On-device Whisper (`whisper.rn`) |
|---|---|---|---|
| Status | **Built into the PoC** | **Groq-hosted Whisper** (large-v3 and turbo, free tier, no card) is the cloud option being tested. Azure AI Speech is optional: a runner exists, but the student subscription is disabled. Google and OpenAI were reviewed on paper only | Optional, not started |
| Mechanism | iOS `SFSpeechRecognizer`, Android `SpeechRecognizer`, browser Web Speech API behind one JS API | Record audio, send to vendor API, get text | whisper.cpp model running on the phone |
| Android / iOS / web | Android yes. iOS 17+. Web in Chrome (desktop and Android) and Safari 16+ (Siri enabled). Not Firefox, Brave or Chrome on iOS | All three through audio upload or vendor SDKs | Mobile only |
| Turkish | `tr-TR` on iOS and Chrome; Android depends on the installed recognizer (check `getSupportedLocales()`) | Azure and OpenAI list Turkish. Google Chirp 3 streaming and phrase boosting are documented, but `tr-TR` must be confirmed on Google's language table | Multilingual models; small ones are weak on Turkish |
| Vocabulary hints | `contextualStrings` (the library notes it works better on iOS) | Azure phrase list, Google phrase sets (up to 1,000 phrases), OpenAI keyword hints | Initial prompt only |
| Offline | `requiresOnDeviceRecognition` where the device supports it; Android needs a downloaded offline model; web needs internet | No | Yes |
| Cost | Free | Groq Whisper: free tier (rate limited), then $0.04 to $0.111 per audio hour. Azure F0: 5 audio hours/month free. OpenAI `gpt-transcribe`: $0.0045 per minute. Google V2: $0.016 per minute | Free, but large model download |
| Licensing | MIT-style open source library, platform terms of Apple and Google apply | Vendor terms and per-use pricing | Open source |

## 3. Compatibility with the current client
- No speech or audio package was installed before this spike. Every native option needs a **development build** (`npx expo run:android` or `npx expo run:ios`, or EAS Build). It does not run in Expo Go, which the README currently tells developers to use.
- The iOS build requires a Mac (or EAS Build). Windows developers can build Android and web only.
- Packages added: `expo-speech-recognition` 58.2, `expo-dev-client`, `expo-audio` (for later recording work).

## 4. Proof of concept
- Screen: `src/dev/SpeechPocScreen.tsx` (route `src/app/(app)/speech-poc.tsx`), reached from a developer-only link on the medication search screen. It is hidden unless `EXPO_PUBLIC_ENABLE_SPEECH_POC=true` is set in a development build (`src/constants/devFeatures.ts`); the routes redirect to the home screen otherwise.
- Recognition language `tr-TR`, interim results, 3 alternatives, `iosTaskHint: 'search'`.
- Switches for vocabulary hints (`contextualStrings` from `src/constants/speechVocabulary.ts`) and on-device mode.
- "Check support" shows recognizer availability, on-device support, and whether `tr-TR` is supported and installed.
- Shows partial and final transcript, confidence, alternatives, and three timings: start to first partial, start to final, stop to final.
- Matches the final transcript against the 15-entry local product list (Turkish-aware normalization, fuzzy matching). Below a score of 0.7 it shows "no match / uncertain".
- Error handling: permission denied, permanently denied, and the recognizer's error codes (`no-speech`, `network`, `language-not-supported`, `busy`, `audio-capture`) are shown in the UI and the event log.
- Offline scoring: `spike/speech-eval/score.mjs` scores any engine's results on the same clips using the same matcher.
- Cloud runners: `run-groq.mjs` (Groq Whisper, Turkish, with and without a prompt listing the product names, full round-trip time recorded) and `run-azure.mjs` (Azure AI Speech with a phrase list; file latency includes clip length). Both are tested only against fake servers so far.
- Test audio: `synth_clips.py` generates synthetic Turkish clips (see section 5).
- Verified so far: type check, lint, web export; the web PoC was reported working by the developer; the Groq and Chrome runners were run on the full synthetic set. The Android/iOS batch screen (`speech-batch.tsx`) is written but not run on a phone. Android and iOS: not tested.

## 5. Method
- **Vocabulary:** 15 entries from the sample products in pharmassist-data (brands PAROL, PAROL PLUS, PAROL-K, AUGMENTİN, PEDİFEN, ABİLİFY, KLACID and eight active ingredients), 3 name-plus-strength phrases, and 4 names not in the data as "no match" cases (`spike/speech-eval/prompts.csv`).
- **Pronunciation variants:** Turkish and foreign readings (for example Augmentin as "ogmentin"), slow and fast.
- **Test audio:** no one on the team could record clips, so the main test set is **synthetic**. `spike/speech-eval/synth_clips.py` creates Turkish text-to-speech clips with three Microsoft Edge voices (a man, a woman and a faster man) for 15 prompts (11 names, 2 variant pronunciations such as "ogmentin", one name-plus-strength phrase and 2 names not in the data), in quiet and with pink noise about 10 dB below the speech: 90 clips, 16 kHz mono WAV. Real-voice recordings (`RECORDING.md`) remain optional and are listed as future work.
- **Limit of synthetic audio:** voices are clean and uniform, with no real accents, hesitations, microphone differences or room noise, so scores will be **optimistic** compared with real users. The results are a benchmark for comparing engines and hint settings, not an estimate of real-user accuracy.
- **Conditions:** clean, and synthetic noise. Live tests play the same clips from laptop speakers near the phone or laptop microphone, which adds real microphone and room effects.
- **Speakers:** 3 synthetic voices (Turkish Edge voices: a male, a female and the male at +25% speed). Chrome run: Google Chrome on a Windows PC with each clip played into the computer's microphone input.
- **Metrics:** name hit rate, top-1 and top-3 match rate against the local list, no-match correctness for the 4 unknown names, character error rate, response time (median and p90).
- **Comparison:** the same recorded files for every engine where the engine accepts files; the Web Speech API cannot, so web is tested live with the same speakers.

## 6. Results (Groq Whisper and Chrome on synthetic clips; the rest not tested)
All accuracy numbers come from the synthetic clip set unless a row says otherwise. Mark real-voice rows clearly if any are added.
### 6.1 Accuracy
| Engine | Platform | Hints | Condition | n | Name hit % | Top-1 % | Top-3 % | No-match OK % | Mean CER |
|---|---|---|---|---|---|---|---|---|---|
| Chrome built-in (Web Speech) | script (synthetic, played into the mic input) | no (no hint option) | all | 90 | 52.6 | 66.7 | 66.7 | 100.0 | 0.270 |
| Chrome built-in (Web Speech) | script (synthetic, played into the mic input) | no | quiet | 45 | 61.5 | 79.5 | 79.5 | 100.0 | 0.190 |
| Chrome built-in (Web Speech) | script (synthetic, played into the mic input) | no | noise | 45 | 43.6 | 53.8 | 53.8 | 100.0 | 0.351 |
| Platform recognizer | Web (Safari) | not tested | | | | | | | |
| Platform recognizer | Android | not tested | | | | | | | |
| Platform recognizer | iOS | not tested | | | | | | | |
| Groq whisper-large-v3 | script (synthetic) | no | all | 90 | 26.9 | 61.5 | 61.5 | 100.0 | 0.372 |
| Groq whisper-large-v3 | script (synthetic) | no | quiet | 45 | 43.6 | 84.6 | 84.6 | 100.0 | 0.190 |
| Groq whisper-large-v3 | script (synthetic) | no | noise | 45 | 10.3 | 38.5 | 38.5 | 100.0 | 0.554 |
| Groq whisper-large-v3 | script (synthetic) | yes | all | 90 | 80.8 | 92.3 | 92.3 | 100.0 | 0.127 |
| Groq whisper-large-v3 | script (synthetic) | yes | quiet | 45 | 92.3 | 97.4 | 97.4 | 100.0 | 0.074 |
| Groq whisper-large-v3 | script (synthetic) | yes | noise | 45 | 69.2 | 87.2 | 87.2 | 100.0 | 0.179 |
| Azure AI Speech | script (synthetic) | no / yes | quiet / noise | not run (subscription disabled) | | | | | |

Notes: n counts clips (3 synthetic voices × 15 prompts × the condition); the accuracy columns use only the name prompts (78 of the 90 clips overall, 39 per condition), and "No-match OK" uses the 12 clips with names not in the data. "Name hit" means the transcript contains the expected name (or a listed alias); "Top-1" means the fuzzy match against the 15-entry local list picks the right entry above the 0.7 threshold. Hints means a prompt listing the product names was sent to Whisper.

### 6.2 Response time
| Engine | Platform | First partial (ms) | Final result (ms) | Stop to final (ms, median / p90) |
|---|---|---|---|---|
| Groq whisper-large-v3, no hints | script, full HTTP round trip per short clip | n/a (not streaming) | 286 median / 317 p90 | n/a |
| Groq whisper-large-v3, with hints | script, full HTTP round trip per short clip | n/a (not streaming) | 317 median / 351 p90 | n/a |
| Chrome built-in (Web Speech), script | web, clip played into the mic input | not recorded (final results only) | 4676 median / 4915 p90 (see note) | n/a |
| Platform recognizers (Android, iOS, Safari) | not tested | not tested | not tested | not tested |

Chrome note: the 4.7 s includes a fixed 1.2 s wait before playback, the clip itself (about 2 to 3 s with padding) and Chrome's end-of-speech wait, so it is not the response time a user would feel. Measure that on the live screen (the "after stop" value).

The Groq times are measured from the developer's machine and network for clips of about 1 to 3 seconds, uploaded after recording. A real app would add the recording time and the upload over a mobile network.

### 6.3 Findings so far (Groq Whisper, synthetic clips)
- **Vocabulary hints matter most.** Sending the product names as a prompt raised the name-hit rate from 27% to 81% and the correct top-1 match from 62% to 92%. Without hints, Whisper often wrote brand names as ordinary Turkish words (for example "Harol" for Parol). Any engine we choose should be given the product list.
- **Noise hurts.** With hints, name hits fell from 92% in quiet to 69% with noise, and top-1 matches from 97% to 87%. Without hints, noise was much worse (top-1 38%).
- **Fuzzy matching adds value.** Top-1 is much higher than name hit (92% vs 81% with hints), so matching the transcript against the local product list recovers many near misses.
- **Hardest names:** Klacid was the weakest even with hints ("klasid" matched 5 of 6 times, "klakid" only 3 of 6). Pedifen and Amoksisilin each failed once, in noise. Parol and Pedifen were often not written exactly (name hit 3 of 6) but fuzzy matching still found Parol every time. Augmentin spoken the Turkish way ("ogmentin") matched 6 of 6 with hints.
- **No-match handling worked.** The names that are not in the data (Majezik, Nurofen) were transcribed correctly and all 12 clips were rejected as "no match", so hints did not push unknown names onto a known product.
- **Speed:** about 0.3 s per clip round trip, which is fast enough for voice search.
- **Chrome's built-in recognizer (no hint option available):** 53% name hits and 67% correct top-1 overall (quiet 80%, noise 54% top-1); 5 of 90 clips came back empty, mostly in noise. It wrote Parol, Augmentin and Parasetamol well, but not Aripiprazol (1 of 6 correct), and Klacid spoken as "klakid" never matched (0 of 6). Its misses were often real words ("Bilecik", "plaket"), which fuzzy matching cannot fix.
- **Chrome vs Groq:** without hints Chrome beat Whisper (top-1 67% vs 62%, name hits 53% vs 27%), but Whisper with the product-name prompt was clearly best (top-1 92%, name hits 81%). The web recognizer cannot take hints, so adding hints to a Whisper-class cloud engine is the biggest accuracy gain seen so far.
- **No-match handling** was 100% for both engines.
- **Caveat:** all of this is synthetic audio with three clean voices, so real-user accuracy will be lower, especially for accents and real microphone noise.

### 6.4 Effect of on-device mode and airplane mode
Not tested (Android offline model, iOS on-device Turkish, offline behavior).

## 7. Microphone permissions and error scenarios (documented behavior, not tested on devices)
| Scenario | Expected from the library documentation | Tested? |
|---|---|---|
| First use, permission prompt | `requestPermissionsAsync()` asks for microphone and speech recognition (iOS) or `RECORD_AUDIO` (Android) | Not tested |
| Permission denied once | `granted: false`, `canAskAgain: true`; UI shows a message | Not tested |
| Permanently denied | `canAskAgain: false`; user must open device settings | Not tested |
| No speech | `no-speech` or `speech-timeout` error | Not tested |
| Network lost during recognition | `network` error (online recognizers) | Not tested |
| Turkish not installed or unsupported | `language-not-supported` | Not tested |
| Recognizer busy or unavailable | `busy`, `service-not-allowed` | Not tested |
| Unsupported browser (Firefox) | `isRecognitionAvailable()` false; offer text input | Not tested |

Permission texts are configured in `app.json` (Turkish). On iOS the app needs both microphone and speech recognition permission. The PoC screen (`speech-poc.tsx`) handles each of these cases and shows the error code, so they can be exercised on a device later. During the Chrome test run no permission or network error occurred; 5 of 90 clips returned no text (no speech recognized).

## 8. Known platform limits (from the library documentation, to be confirmed on our devices)
- Continuous mode and persisted recording work only on Android 13+ and iOS.
- `getSupportedLocales()` returns an empty list on Android 12 and below.
- Android 13+ plays a start and stop beep unless continuous mode is used.
- Android punctuation needs on-device recognition. Language detection needs Android 14+.
- Web: Chrome and Safari only. Chrome sends audio to Google even on web, so web recognition always needs internet.
- iOS: recognition needs iOS 17+ for this library; `contextualStrings` has more effect on iOS than on Android.
- Common failures seen in the synthetic tests: the recognizer writes brand names as ordinary words (Whisper without hints: "Harol" for Parol; Chrome: "Bilecik", "plaket" for Klacid, "Haydi biraz" for Aripiprazol), returns nothing for some clips in noise, and handles long drug names (Aripiprazol, Klaritromisin) worst. Hints (Whisper prompt) and fuzzy matching fix most of these; Chrome offers no hints.

## 9. Privacy, cost and licensing (preliminary)
- Platform recognizers send audio to Apple or Google unless on-device mode is available and enabled. Voice queries about medicines are health-related data, so KVKK obligations (consent, transfer abroad) must be reviewed before production. Cloud vendors add a third party and a region choice. Groq's free tier processes audio on Groq's servers (mainly in the US), so it is acceptable for synthetic test clips but needs a data-protection review before real user voice is sent. Azure offers EU regions.
- A cloud key must never be in the client. A production integration would need a backend endpoint that proxies audio or issues short-lived tokens.
- Cost of the platform option is zero. Cloud cost is per audio minute after free tiers; for a student project the free tiers or credits should cover testing.

## 10. Recommendation (provisional)
Status: provisional. Chrome and Groq are measured on synthetic clips; Android, iOS and Safari (the main targets of option A) are not.

What the numbers say so far: the web recognizer alone found the right product 67% of the time and cannot be given our product list. Whisper on Groq with the product-name prompt found it 92% of the time (97% in quiet). Accuracy for medicine names, where a wrong match matters, favors a cloud engine that accepts vocabulary hints. The platform recognizers on Android and iOS do accept hints (`contextualStrings`), so they may close much of the gap, which the Android/iOS batch test will show.

Working recommendation:
1. Build the first version of voice search on the platform recognizers (free, one API for Android, iOS and web), always passing the product list as hints and always running the transcript through fuzzy matching with an explicit "uncertain" state and a text-search fallback.
2. Plan a cloud Whisper-class engine with a product-name prompt (for example Groq, or Azure) behind a backend endpoint as the upgrade path, in particular for web, where the browser recognizer has no hints and does not work in Firefox.
3. Decide between them after the Android and iOS numbers: if their top-1 accuracy with hints is close to Whisper's 92%, stay with option A; if it is clearly lower, use the cloud engine as the main path.

Future integration outline:
1. Move recognition into a reusable `useVoiceSearch` hook on the search screen, with the mic button next to the text field and a text-search fallback on any error or unsupported browser.
2. Send the recognized text to the existing text search endpoint (SCRUM-112) instead of the local list; keep the fuzzy match only for choosing among results.
3. Add development builds to the team workflow and update the README (no Expo Go for voice).
4. If a cloud engine is added, add a backend token endpoint and keep the key server-side.

## 11. Limitations
- All accuracy numbers use **synthetic** Turkish voices (3 Microsoft Edge voices, clean audio, generated noise). Real people, accents, microphones and rooms will score lower. Treat the results as a way to compare engines and settings, not as user-facing accuracy.
- Only one engine per option was measured: Chrome's Web Speech API (option A, web only) and Groq `whisper-large-v3` (option B). Android, iOS and Safari recognizers, Azure, Google and OpenAI were not measured; for those only documentation, pricing pages and cost were reviewed.
- Chrome was tested by playing the clips into the computer's microphone input, which adds no real room acoustics; its time of about 4.7 s per clip is not a user-felt response time. Groq's roughly 0.3 s is the HTTP round trip for short clips on a fast connection.
- Permission and error scenarios were not exercised on devices.
- The test vocabulary is 15 names from the 16 sample products, far smaller than the full TİTCK database; accuracy and the fuzzy-match threshold must be re-checked at full size.

## 12. Open items
- Test the platform recognizers on Android (batch screen) and, with a Mac or EAS Build, iOS; test Safari. These decide whether option A is enough.
- Exercise the permission and error scenarios from section 7 on a device.
- Record real human voices and re-score (`RECORDING.md`).
- Optionally run `run-azure.mjs` once an active Azure subscription is available.
- Measure real end-of-speech latency on the live PoC screen.
- Decide whether on-device Whisper is worth testing.

## Sources
- expo-speech-recognition: https://github.com/jamsch/expo-speech-recognition
- Google Chirp 3: https://docs.cloud.google.com/speech-to-text/docs/models/chirp-3
- Azure Speech pricing: https://azure.microsoft.com/en-us/pricing/details/speech/
- OpenAI gpt-transcribe: https://developers.openai.com/api/docs/models/gpt-transcribe
- whisper.rn: https://github.com/mybigday/whisper.rn
- Groq speech-to-text: https://console.groq.com/docs/speech-to-text
- Vosk models: https://alphacephei.com/vosk/models
