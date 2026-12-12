# SCRUM-120 — Medication OCR Feasibility Study

- **Project:** PharmAssist
- **Task:** SCRUM-120
- **Author:** Kübra Pay
- **Date:** 12 December 2026

## 1. Objective

The objective of this study is to evaluate the technical feasibility of recognizing medication names from package images using Optical Character Recognition (OCR) within the existing PharmAssist mobile architecture.

The study covers technology comparison, mobile compatibility, a proof of concept (PoC), recognition accuracy, processing time, privacy, and potential recognition risks.

Full application integration, barcode recognition, web-based camera recognition, backend medication search, and production-ready medication identification are outside the scope of this study.

## 2. OCR Technology Comparison

Two OCR solutions were investigated:

- Expo Text Extractor, using Apple Vision on iOS and Google ML Kit on Android.
- Tesseract OCR, an open-source OCR engine.

| Criterion | Expo Text Extractor | Tesseract OCR |
|---|---|---|
| React Native compatibility | Supported through an Expo native module | Requires a compatible native wrapper or custom bridge |
| Expo compatibility | Requires a development build | Requires native integration and a development build |
| iOS | Apple Vision | Native integration required |
| Android | Google ML Kit | Native integration required |
| Expo Go | Not supported | Not supported for native integration |
| License | MIT for the wrapper; underlying SDK terms apply separately | Apache 2.0 for the OCR engine |
| OCR usage cost | No per-image API charge | No per-image API charge |
| Integration complexity | Low to moderate | Moderate to high |
| Processing location | On-device | On-device |
| Internet requirement | Android model download may require internet; recognition runs locally | Offline when required language models are installed |
| Turkish language | Evaluated experimentally on iOS | Turkish language data is available |
| Experimental validation | Tested on a physical iPhone | Documentation-based evaluation |

Expo Text Extractor was selected for the PoC because its existing Expo module reduces native integration effort.

Tesseract remains a potential alternative where greater control over recognition settings and language models is required.

Tesseract was not benchmarked experimentally. Therefore, no direct accuracy or performance superiority is claimed.

## 3. Proof of Concept

### 3.1 Development Environment

- Framework: React Native 0.88.1
- Expo SDK: 58
- Expo package version: 58.0.26
- OCR library: expo-text-extractor 2.0.0
- Image acquisition: expo-image-picker 58.0.10
- Development client: expo-dev-client
- Development environment: Expo Development Build
- Test device: iPhone 11
- Operating system: iOS 26.6.1
- Android dependency: Google Play Services ML Kit Text Recognition 19.0.1

### 3.2 Implementation

A separate OCR feasibility test screen was implemented to minimize changes to the existing medication search functionality.

The prototype supports:

- Capturing medication package photographs.
- Selecting existing photographs from the gallery.
- Displaying the selected image.
- Extracting text using on-device OCR.
- Displaying raw OCR results.
- Measuring OCR processing time in milliseconds.
- Displaying image resolution.

The OCR test button and route are restricted to supported
mobile development builds. The shared availability check
verifies development mode, platform, Expo Go status,
and native OCR module availability.

Unsupported environments are redirected to the medication
search screen when attempting to access the OCR route.
The prototype uses Apple Vision through Expo Text Extractor on iOS.

No medication database matching or backend OCR integration was implemented.

The implementation is available in:

- `src/app/(app)/ocr-test.tsx`
- `src/app/(app)/medication-search.tsx`

## 4. Evaluation Methodology

Ten different medication packages were included in the primary evaluation, using one image per package.

Four images were captured directly using the camera, and six were selected from the gallery.

The images included different package designs, lighting conditions, viewing angles, text sizes, shadows, reflections, handwritten markings, and image quality levels.

Four additional photographs of the same Parol package were evaluated under different conditions.

Two exploratory observations, involving an additional Parol photograph and a RAWFLOR supplement package, were excluded from the primary statistics.

In total, 16 recorded OCR observations were evaluated:

- 10 primary medication samples.
- 4 additional condition tests.
- 2 exploratory observations.

### 4.1 Recognition Metrics

Target-name presence is defined as the expected medication name appearing in the raw OCR output after normalization of capitalization, whitespace, punctuation, trademark symbols, and Turkish dotted and dotless letter I variants.

Results were manually classified as follows:

- Correct: The expected medication name is present without a competing or conflicting medication name.
- Ambiguous: The expected medication name is present, but another medication name or a conflicting name variant is also detected.
- Incorrect: The expected medication name is missing or incorrectly recognized.

Repeated occurrences of the same correctly recognized name and unrelated text noise were not classified as ambiguous medication names.

These metrics evaluate raw text recognition and do not represent automatic medication identification accuracy.

### 4.2 Processing Time Measurement

Processing time was measured using `performance.now()` immediately before and after the OCR extraction call.

The measurement includes the OCR call and native processing overhead.

Image acquisition, gallery selection, network communication, and subsequent medication search were excluded.

One measurement was recorded per image. Cold-start and subsequent execution times were not separately benchmarked.

## 5. Primary Evaluation Results

### 5.1 Test Conditions and Results

| ID | Medication | Source | Lighting | Angle | Image quality | Name recognition | Time (ms) |
|---|---|---|---|---|---|---|---:|
| T01 | Parol | Camera | Indoor, partial shadow | Frontal | Clear | Correct | 764 |
| T02 | Panadol Extra | Camera | Indoor, warm light | Frontal | Clear, handwritten markings | Ambiguous | 598 |
| T03 | Cipro | Camera | Indoor, partial shadow | Slightly angled | Clear | Correct | 798 |
| T04 | Apranax | Camera | Indoor, partial reflection | Frontal | Clear, handwritten markings | Correct | 792 |
| T05 | Simflat | Gallery | Low light, shadow | Frontal | Distant, small text | Correct | 617 |
| T06 | Ibucold C | Gallery | Low light | Frontal | Distant, small text | Correct | 264 |
| T07 | Meteospasmyl | Gallery | Low light, shadow | Slightly angled | Readable | Correct | 325 |
| T08 | Iliadin | Gallery | Indoor, shadow | Rotated approximately 90 degrees | Readable | Ambiguous | 632 |
| T09 | Aseket | Gallery | Adequate lighting | Slightly angled | Clear | Correct | 558 |
| T10 | Klavunat-BID | Gallery | Reflection and shadow | Rotated approximately 90 degrees | Slightly blurred | Correct | 556 |

Lighting, angle, and image quality were assessed qualitatively from the images. Lighting intensity and exact camera angles were not instrumentally measured.

The resolutions of the initial ten images were not recorded because resolution reporting was added after the primary evaluation.

### 5.2 Accuracy Results

| Metric | Result |
|---|---:|
| Different medication packages | 10 |
| Target name present | 10/10 (100%) |
| Correct (unambiguous) | 8/10 (80%) |
| Ambiguous | 2/10 (20%) |
| Incorrect | 0/10 (0%) |

The 100% target-name presence rate indicates that the expected name appeared somewhere in every primary OCR output.

However, ambiguous outputs demonstrate that raw OCR text cannot safely be interpreted as a confirmed medication identity.

**Important safety observation:** The classification evaluates medication names only. A potentially clinically significant strength recognition error was observed in T10, where 875 mg was misread as 175 mg.

Consequently, correct medication name recognition does not guarantee correct recognition of medication strength, active ingredients, or dosage form.

### 5.3 Processing Performance

| Metric | Result |
|---|---:|
| Average processing time | 590.4 ms |
| Median processing time | 607.5 ms |
| Minimum processing time | 264 ms |
| Maximum processing time | 798 ms |

All primary OCR calls completed in less than one second on the tested device.

These results are preliminary and cannot be generalized to all devices or considered an end-to-end medication search benchmark.

## 6. Additional Condition Tests

The same Parol package was photographed again under different conditions to investigate the effects of lighting, camera perspective, and image quality.

| ID | Condition | Resolution (px) | Time (ms) | Name recognition | Observation |
|---|---|---|---:|---|---|
| C01 | Normal lighting, frontal, clear | 3024 x 4032 | 652 | Correct | Main package information recognized |
| C02 | Low lighting, frontal, clear | 3024 x 4032 | 577 | Correct | Main package information recognized |
| C03 | Angled perspective, clear | 4032 x 3024 | 698 | Correct | Additional side-panel text recognized |
| C04 | Motion blur and rotated orientation | 3024 x 4032 | 620 | Correct | Active ingredient misrecognized and some text missing |

### 6.1 Additional Test Findings

- Medication name recognition: 4/4 (100%).
- Average processing time: 636.75 ms.
- All four images contained approximately 12.2 megapixels.
- Low lighting did not prevent recognition in the tested image.
- Angled photography introduced additional package information into the OCR output.
- The blurred image contained more recognition errors and missing text than the clear reference image.

In C04, the word "Parasetamol" was incorrectly recognized as "Parasslamel". The manufacturer and tablet count were also missing from the output.

Although the medication name and strength were recognized correctly, the remaining errors illustrate the potential impact of poor image quality.

An earlier exploratory Parol photograph produced a processing time of 320 ms. Its resolution was not recorded, so it was excluded from the four-condition comparison.

The condition tests used a single observation per condition. Therefore, differences in processing time cannot establish a causal relationship between individual conditions and OCR performance.

## 7. Recognition Failures and Limitations

### 7.1 Observed Recognition Issues

| Example | Observed issue |
|---|---|
| Panadol Extra | Another medication name, Parol, was detected in the background |
| Cipro | Repeated text was detected from multiple package surfaces |
| Apranax | Handwritten markings produced unrelated text |
| Simflat | Additional erroneous characters appeared |
| Ibucold C | Small text and spelling errors were observed |
| Meteospasmyl | Repeated text and ingredient spelling inconsistencies occurred |
| Iliadin | Both "Iliadine" and "Iliadin" were detected |
| Aseket | Manufacturer information and small side-panel text contained errors |
| Klavunat-BID | The 875 mg component was incorrectly recognized as 175 mg |
| Parol, blurred image | Active ingredient was incorrectly recognized |

An additional exploratory test was performed using a RAWFLOR supplement package.

The expected name RAWFLOR was recognized as BAWFLOR in 454 ms. The image showed low lighting, a relatively distant package, and handwritten markings. These conditions may have contributed to the error.

The supplement was excluded from the primary medication dataset.

### 7.2 Turkish Character Recognition

Several Turkish characters were successfully recognized in the outputs, including examples such as:

- Ç: Çözelti
- ş: Yumuşak
- ı: Kaplı
- ö: Psödoefedrin
- ü: Kapsül

However, inconsistencies were observed, including incorrect capitalization, missing characters, and spelling variations.

No explicit recognition language was configured in the prototype.

A complete character-level Turkish accuracy evaluation, including dedicated testing of all Turkish characters, was not performed.

### 7.3 Medication Identification Risks

| Scenario | Potential consequence | Recommended mitigation |
|---|---|---|
| Multiple medication packages in one image | Wrong medication selected | Crop the target package and require user confirmation |
| Similar medication names | Incorrect medication match | Generate candidate matches and validate against the medication database |
| Incorrect strength recognition | Wrong medication variant selected | Validate strength separately and require confirmation |
| Blurred images | Missing or incorrect text | Request a clearer photograph |
| Handwritten markings | False recognition results | Apply image cropping and text filtering |
| Repeated package text | Duplicate candidates | Normalize and deduplicate recognized text |
| No reliable match | Incorrect automatic selection | Display a failure message and allow manual search |

Fuzzy matching should only be used to generate possible candidates. It should not automatically confirm medication identity.

OCR output must not be used as the sole source of medication identity, strength, or clinical decisions.

## 8. Mobile Compatibility and Technical Limitations

### 8.1 iOS

The PoC was successfully installed and tested on a physical iPhone 11.

Native framework signing issues were encountered during development build installation and resolved through manual code signing.

This demonstrates successful iOS feasibility but also identifies native build and signing configuration as an integration consideration.

### 8.2 Android

Expo Text Extractor declares Android support through Google ML Kit.

The installed package was inspected and its Android dependency was identified as:

`com.google.android.gms:play-services-mlkit-text-recognition:19.0.1`

This dependency uses the unbundled model distribution mechanism. The model is managed and downloaded through Google Play Services.

Internet access may be necessary before initial recognition if the model has not already been downloaded.

Recognition can subsequently run locally.

Android execution was not experimentally validated during this study. Android build compatibility, model initialization, recognition performance, and device-specific behavior require further testing.

### 8.3 Expo Development Environment

The OCR module requires a custom development build because it contains native code.

The prototype was connected to the Metro development server through Expo's tunnel mode.

The development server connection is separate from the OCR recognition process. Fully offline application execution was not independently tested.

### 8.4 Study Limitations

- Small sample size.
- Only one physical device tested.
- No Android runtime benchmark.
- No experimental Tesseract comparison.
- No repeated measurements for individual conditions.
- No separate cold-start benchmark.
- No formal character-level accuracy measurement.
- Test conditions were assessed qualitatively.

The reported accuracy and performance figures should therefore be interpreted as preliminary feasibility results.

### 8.5 Regression Testing

- iOS development build: OCR functionality verified.
- Expo Go: Login and medication search verified.
  The OCR button is hidden.
- Web: Login and medication search verified.
  The OCR button is hidden.
- Clean dependency installation: Passed.
- TypeScript check: Passed.
- ESLint check: Passed.

## 9. Privacy and Data Protection

On-device OCR reduces the need to transfer medication package images to external OCR services.

The prototype does not explicitly upload images or OCR results to the PharmAssist backend or to an external OCR API.

Image references and recognized text are held in application state. Existing gallery images remain in the device's gallery unless removed by the user.

Temporary image files may be created by the image acquisition library or operating system. Their retention duration was not independently verified, and explicit file deletion was not implemented in the PoC.

Google ML Kit may transmit SDK usage and performance metrics according to its terms and privacy documentation.

Medication-related images associated with identifiable individuals may reveal sensitive health information. Future implementation should consider applicable data protection requirements, including KVKK.

The test images and screenshots are excluded from the repository for privacy reasons. Test results and observations are documented in this report.

Recommended privacy measures include:

- Avoid uploading or permanently retaining raw images unnecessarily.
- Remove temporary image files after processing.
- Avoid collecting prescription labels or personal identifiers.
- Avoid logging sensitive OCR output.
- Exclude unredacted personal information from repository test assets.
- Inform users about relevant data processing practices.

## 10. Recommended Solution and Future Integration

Expo Text Extractor is recommended as the initial OCR solution for PharmAssist because of its Expo integration, on-device processing, lack of per-image OCR charges, and promising preliminary iOS results.

The proposed future workflow is:

1. Capture or select a medication package image.
2. Crop the relevant package area and assess image quality.
3. Extract text locally using OCR.
4. Normalize recognized text.
5. Generate possible medication name candidates.
6. Validate candidates against the medication database.
7. Validate medication strength and dosage form.
8. Present possible matches for user confirmation.
9. Provide manual search when reliable identification is unavailable.

Before production integration, the following activities are recommended:

- Validate Android compatibility on physical devices.
- Evaluate the bundled Android model option for offline availability.
- Expand the medication image dataset.
- Perform repeated performance measurements.
- Evaluate similar medication names and different strengths.
- Implement robust image quality checks.
- Define image retention and deletion policies.
- Consider an experimental Tesseract benchmark if additional OCR control becomes necessary.

## 11. Conclusion

The feasibility study demonstrates that medication package text recognition can be implemented within the existing React Native and Expo architecture.

The proof of concept successfully recognized the target medication name in all ten primary medication samples, with eight unambiguous recognition results and two ambiguous outputs.

The average OCR processing time was approximately 0.59 seconds on the tested iPhone.

Medication name recognition was successful in the tested images under low lighting, angled photography, and motion blur.

However, incorrect ingredient names, strength recognition errors, missing text, and competing medication names were also observed.

Expo Text Extractor is therefore recommended for further development, subject to Android validation and the implementation of medication database verification and user confirmation mechanisms.

## 12. Running the Proof of Concept

### Prerequisites

- iOS: macOS with Xcode and a physical iPhone
- Android: Android Studio / Android SDK and a physical device
- A test account for signing in to PharmAssist

### Steps

1. Install dependencies: `npm ci`
2. iOS only: set a local `ios.bundleIdentifier` in `app.json` and select
   your Apple development team in Xcode. Do not commit personal signing values.
3. Build and install the development build:
   - iOS: `npx expo run:ios --device`
   - Android (unverified): `npx expo run:android --device`
4. When reopening the app later, start the development server with
   `npx expo start --dev-client`. Add `--tunnel` if the device and
   computer are not on the same network.
5. Sign in, open the medication search screen, and select **OCR Test**.
6. Capture or select a medication package image.

### Notes

- Expo Go does not support the native OCR module.
- The OCR Test button is shown only in development builds.
- Android execution was not verified in this study.
- iOS device installation may require manual code signing (see Section 8).

## 13. References

- Expo Text Extractor:
  https://github.com/pchalupa/expo-text-extractor

- Expo Text Extractor package:
  https://www.npmjs.com/package/expo-text-extractor

- Expo Development Builds:
  https://docs.expo.dev/develop/development-builds/introduction/

- Google ML Kit:
  https://developers.google.com/ml-kit/guides

- Google ML Kit Text Recognition:
  https://developers.google.com/ml-kit/vision/text-recognition/v2/android

- Google ML Kit Terms and Privacy:
  https://developers.google.com/ml-kit/terms

- Apple Vision:
  https://developer.apple.com/documentation/vision

- Tesseract OCR:
  https://github.com/tesseract-ocr/tesseract

- Tesseract Turkish language data:
  https://github.com/tesseract-ocr/tessdata/blob/main/tur.traineddata

- Turkish Personal Data Protection Authority:
  https://www.kvkk.gov.tr/

- [OCR proof of concept](../src/app/(app)/ocr-test.tsx)

- [Medication search entry point](../src/app/(app)/medication-search.tsx)

- Pull request: Pending submission and review.