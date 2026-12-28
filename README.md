<h1 align="center">FitVice</h1>

<p align="center">
  A training app for Android where your progress photos steer the program. FitVice has no server and no account: your log and your photos stay on the phone.
</p>

<p align="center">
  <img src="docs/images/today-dark.png" alt="The Today page with the next session" width="240">
  <img src="docs/images/session.png" alt="A live session with sets and the rest timer" width="240">
  <img src="docs/images/goal-dark.png" alt="The Goal page with weight trend and timeline" width="240">
</p>

**[Download the latest release](../../releases/latest)**: `FitVice.apk`. It needs Android 8.0 or later.

<p>
  <img alt="Version 1.1.0" src="https://img.shields.io/badge/version-1.1.0-f2622e">
  <a href="../../actions/workflows/build.yml"><img alt="Build" src="../../actions/workflows/build.yml/badge.svg"></a>
  <img alt="Android 8.0 or later" src="https://img.shields.io/badge/Android-8.0%2B-3ddc84">
  <a href="LICENSE"><img alt="Vice Tools License" src="https://img.shields.io/badge/license-Vice%20Tools%20License-6b4fbb"></a>
</p>

## Install

1. Open **Releases** on the phone and download `FitVice.apk`.
2. Open the file. Android asks you to allow installs from the browser or file app the first time.
3. Start FitVice and answer the setup questions. The last step, **Dit startbillede**, takes your first photos and analyses them; it needs your API key, see [Photo analysis](#photo-analysis). **Spring over og byg uden billeder** builds the program without it.

A new APK installs over the old one and keeps your data. Make a backup first all the same: **Indstillinger > Eksportér backup**.

## What's new in 1.1

**1.1.0 "Start photo".** Setup now ends with a start photo. FitVice analyses it together with your weight, height, age and goal, tells you what to focus on, and builds the first program around it. You can skip the step and add photos later. See the [changelog](CHANGELOG.md).

## Features

The app is in Danish. The page names below are the names in the app.

- **A rolling program (Program).** There is always one next session. Miss a day and the queue simply continues. You choose 1 to 7 days a week and can change it at any time; the split is rebuilt to fit.
- **One program, four places.** When you start a session you say where you are: fitness centre, home with gear, home with bodyweight, or outdoors. Each exercise is picked for the gear you have there, and **Byt øvelse** swaps it for another that trains the same thing.
- **It adapts from your log (I dag).** Reach the top of the rep range on every set and the weight goes up next time. Fall under the range two sessions in a row and it drops 10 %. A rest timer starts when you tick a set.
- **Photos steer the program (Billeder).** The first check-in is the start photo in setup: **Dit fokus** shows what the analysis found and what it changed in your program. A check-in is three photos: front, side and back. Compare two check-ins with a slider. **Analysér** gives strengths, focus areas and posture notes, and **Brug i mit program** gives the focus areas more sets each week.
- **Protein and energy (Kost).** Targets from your numbers and goal, with one-tap logging of common protein sources.
- **An honest timeline (Mål).** A realistic date range for your target weight, then the date at your actual trend once you have three weeks of weigh-ins, and the one change that helps most.
- **Backup (Indstillinger).** One file with everything, and restore from it.

<p>
  <img src="docs/images/onboarding-focus.png" alt="Dit fokus: the result of the start photo" width="240">
  <img src="docs/images/program-light.png" alt="The Program page" width="240">
  <img src="docs/images/photos-light.png" alt="The Photos page with the before and after slider" width="240">
  <img src="docs/images/analysis-applied.png" alt="The program after a photo analysis" width="240">
</p>

## Photo analysis

The analysis needs your own Anthropic API key, which is paid by use. Enter it on the **Dit startbillede** step in setup, or later under **Indstillinger > API-nøgle**, where **Test nøgle** checks it. Without a key everything else works, and the photos are still there for comparing.

The body-fat range and the focus areas are a rough visual estimate. Light, angle and pose change them. They are not medical advice.

## Privacy and data

Nothing leaves the phone unless you press **Analysér** or export a backup. See [Privacy and data](docs/PRIVACY.md).

## Build from source

The app is a plain web app in `www/`, wrapped for Android with Capacitor. Every push to `main` runs the tests and builds the APK in GitHub Actions. When the version in `package.json` has no release yet, the workflow publishes one with `FitVice.apk` and `SHA256SUMS.txt`.

To build on your own PC you need Node.js 24, JDK 21 and the Android SDK:

```
npm ci
npm test
npx cap sync android
cd android
./gradlew assembleRelease
```

The APK is in `android/app/build/outputs/apk/release/`. `python3 tests/smoke.py` runs the whole app in a browser and needs Python Playwright.

The signing key is not in the repository. The workflow reads it from four repository secrets: `FITVICE_KEYSTORE_BASE64` (the keystore file as base64), `FITVICE_STORE_PASSWORD`, `FITVICE_KEY_ALIAS` and `FITVICE_KEY_PASSWORD`. A local build reads `FITVICE_KEYSTORE` (the path to the keystore) and the last three. Without them the build is signed with a temporary key, and that APK cannot be installed over another build.

## License

FitVice is covered by the [Vice Tools License](LICENSE). Copyright (c) 2026 Daniel L. Baldissera.
