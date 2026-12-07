# P-19a (SCRUM-122) Turkish Speech Recognition Feasibility Report

**Status: draft.** Sections 1 to 4 and 8 are based on documentation and the proof of concept (PoC) code. Cells marked **TODO** need measurements from real devices and recordings. Nothing in the results sections has been measured yet, so the recommendation in section 10 is provisional.

## 1. Goal and scope
Find out whether Turkish speech-to-text can support voice medication search in PharmAssist (React Native + Expo SDK 58) on Android, iOS and web, and prove it with a small PoC.
Out of scope: full voice search integration, backend search, text-to-speech, reminders, production-ready speech recognition.

## 2. Options investigated
| | A. Platform recognizers (`expo-speech-recognition`) | B. Cloud speech-to-text | C. On-device Whisper (`whisper.rn`) |
|---|---|---|---|
| Status | **Built into the PoC** | **Vendor not chosen yet** (Azure AI Speech, Google Cloud STT v2 and OpenAI `gpt-transcribe` are candidates) | Optional, not started |
| Mechanism | iOS `SFSpeechRecognizer`, Android `SpeechRecognizer`, browser Web Speech API behind one JS API | Record audio, send to vendor API, get text | whisper.cpp model running on the phone |
| Android / iOS / web | Android yes. iOS 17+. Web in Chrome (desktop and Android) and Safari 16+ (Siri enabled). Not Firefox, Brave or Chrome on iOS | All three through audio upload or vendor SDKs | Mobile only |
| Turkish | `tr-TR` on iOS and Chrome; Android depends on the installed recognizer (check `getSupportedLocales()`) | Azure and OpenAI list Turkish. Google Chirp 3 streaming and phrase boosting are documented, but `tr-TR` must be confirmed on Google's language table | Multilingual models; small ones are weak on Turkish |
| Vocabulary hints | `contextualStrings` (the library notes it works better on iOS) | Azure phrase list, Google phrase sets (up to 1,000 phrases), OpenAI keyword hints | Initial prompt only |
| Offline | `requiresOnDeviceRecognition` where the device supports it; Android needs a downloaded offline model; web needs internet | No | Yes |
| Cost | Free | Azure F0: 5 audio hours/month free. OpenAI `gpt-transcribe`: $0.0045 per minute. Google: see its pricing page | Free, but large model download |
| Licensing | MIT-style open source library, platform terms of Apple and Google apply | Vendor terms and per-use pricing | Open source |

## 3. Compatibility with the current client
- No speech or audio package was installed before this spike. Every native option needs a **development build** (`npx expo run:android` or `npx expo run:ios`, or EAS Build). It does not run in Expo Go, which the README currently tells developers to use.
- The iOS build requires a Mac (or EAS Build). Windows developers can build Android and web only.
- Packages added: `expo-speech-recognition` 58.2, `expo-dev-client`, `expo-audio` (for later recording work).

## 4. Proof of concept
- Screen: `src/app/(app)/speech-poc.tsx`, reached from a dev-only link on the medication search screen.
- Recognition language `tr-TR`, interim results, 3 alternatives, `iosTaskHint: 'search'`.
- Switches for vocabulary hints (`contextualStrings` from `src/constants/speechVocabulary.ts`) and on-device mode.
- "Check support" shows recognizer availability, on-device support, and whether `tr-TR` is supported and installed.
- Shows partial and final transcript, confidence, alternatives, and three timings: start to first partial, start to final, stop to final.
- Matches the final transcript against the 15-entry local product list (Turkish-aware normalization, fuzzy matching). Below a score of 0.7 it shows "no match / uncertain".
- Error handling: permission denied, permanently denied, and the recognizer's error codes (`no-speech`, `network`, `language-not-supported`, `busy`, `audio-capture`) are shown in the UI and the event log.
- Offline scoring: `spike/speech-eval/score.mjs` scores any engine's results on the same clips using the same matcher.
- Verified so far: type check, lint, web export; the web PoC was reported working by the developer. Android and iOS: **TODO**.

## 5. Method
- **Vocabulary:** 15 entries from the sample products in pharmassist-data (brands PAROL, PAROL PLUS, PAROL-K, AUGMENTİN, PEDİFEN, ABİLİFY, KLACID and eight active ingredients), 3 name-plus-strength phrases, and 4 names not in the data as "no match" cases (`spike/speech-eval/prompts.csv`).
- **Pronunciation variants:** Turkish and foreign readings (for example Augmentin as "ogmentin"), slow and fast.
- **Conditions:** quiet room and background noise (TV or café audio about 60 dB from a second device).
- **Speakers:** at least 3 team members. **TODO:** record names and devices.
- **Metrics:** name hit rate, top-1 and top-3 match rate against the local list, no-match correctness for the 4 unknown names, character error rate, response time (median and p90).
- **Comparison:** the same recorded files for every engine where the engine accepts files; the Web Speech API cannot, so web is tested live with the same speakers.

## 6. Results (all TODO)
### 6.1 Accuracy
| Engine | Platform | Hints | Condition | n | Name hit % | Top-1 % | Top-3 % | No-match OK % | Mean CER |
|---|---|---|---|---|---|---|---|---|---|
| Platform | Web (Chrome) | no / yes | quiet / noise | TODO | TODO | TODO | TODO | TODO | TODO |
| Platform | Web (Safari) | no / yes | quiet / noise | TODO | TODO | TODO | TODO | TODO | TODO |
| Platform | Android | no / yes | quiet / noise | TODO | TODO | TODO | TODO | TODO | TODO |
| Platform | iOS | no / yes | quiet / noise | TODO | TODO | TODO | TODO | TODO | TODO |
| Cloud (vendor TBD) | script | no / yes | quiet / noise | TODO | TODO | TODO | TODO | TODO | TODO |

### 6.2 Response time
| Engine | Platform | First partial (ms) | Final result (ms) | Stop to final (ms, median / p90) |
|---|---|---|---|---|
| TODO | TODO | TODO | TODO | TODO |

### 6.3 Effect of on-device mode and airplane mode
TODO (Android offline model installed or not; iOS on-device Turkish).

## 7. Microphone permissions and error scenarios
| Scenario | Expected from the library | Observed |
|---|---|---|
| First use, permission prompt | `requestPermissionsAsync()` asks for microphone and speech recognition (iOS) or `RECORD_AUDIO` (Android) | TODO |
| Permission denied once | `granted: false`, `canAskAgain: true`; UI shows a message | TODO |
| Permanently denied | `canAskAgain: false`; user must open device settings | TODO |
| No speech | `no-speech` or `speech-timeout` error | TODO |
| Network lost during recognition | `network` error (online recognizers) | TODO |
| Turkish not installed or unsupported | `language-not-supported` | TODO |
| Recognizer busy or unavailable | `busy`, `service-not-allowed` | TODO |
| Unsupported browser (Firefox) | `isRecognitionAvailable()` false; offer text input | TODO |

Permission texts are configured in `app.json` (Turkish). On iOS the app needs both microphone and speech recognition permission.

## 8. Known platform limits (from the library documentation, to be confirmed on our devices)
- Continuous mode and persisted recording work only on Android 13+ and iOS.
- `getSupportedLocales()` returns an empty list on Android 12 and below.
- Android 13+ plays a start and stop beep unless continuous mode is used.
- Android punctuation needs on-device recognition. Language detection needs Android 14+.
- Web: Chrome and Safari only. Chrome sends audio to Google even on web, so web recognition always needs internet.
- iOS: recognition needs iOS 17+ for this library; `contextualStrings` has more effect on iOS than on Android.
- Common failure to expect: brand names (Abilify, Klacid, Augmentin) heard as ordinary Turkish words. The fuzzy matcher and hints are meant to catch these. **TODO:** list the failures actually observed.

## 9. Privacy, cost and licensing (preliminary)
- Platform recognizers send audio to Apple or Google unless on-device mode is available and enabled. Voice queries about medicines are health-related data, so KVKK obligations (consent, transfer abroad) must be reviewed before production. Cloud vendors add a third party and a region choice (an EU region is preferable).
- A cloud key must never be in the client. A production integration would need a backend endpoint that proxies audio or issues short-lived tokens.
- Cost of the platform option is zero. Cloud cost is per audio minute after free tiers; for a student project the free tiers or credits should cover testing.

## 10. Recommendation (provisional)
Use the platform recognizers (option A) as the first integration for P-19: one JS API for Android, iOS and web, free, and the PoC already works on web. Add hints from the medication list and always run the transcript through fuzzy matching with an explicit "uncertain" state. Keep a cloud engine as the fallback or upgrade path if the measured accuracy for medicine names is too low. Confirm or change this after sections 6 and 7 are filled in.

Future integration outline:
1. Move recognition into a reusable `useVoiceSearch` hook on the search screen, with the mic button next to the text field and a text-search fallback on any error or unsupported browser.
2. Send the recognized text to the existing text search endpoint (SCRUM-112) instead of the local list; keep the fuzzy match only for choosing among results.
3. Add development builds to the team workflow and update the README (no Expo Go for voice).
4. If a cloud engine is added, add a backend token endpoint and keep the key server-side.

## 11. Open items
- Choose and test a cloud vendor so that two solutions are compared.
- Record clips and fill in sections 6 and 7.
- Test on iOS (Mac or EAS Build) or state it as untested.
- Decide whether on-device Whisper is worth testing.

## Sources
- expo-speech-recognition: https://github.com/jamsch/expo-speech-recognition
- Google Chirp 3: https://docs.cloud.google.com/speech-to-text/docs/models/chirp-3
- Azure Speech pricing: https://azure.microsoft.com/en-us/pricing/details/speech/
- OpenAI gpt-transcribe: https://developers.openai.com/api/docs/models/gpt-transcribe
- whisper.rn: https://github.com/mybigday/whisper.rn
