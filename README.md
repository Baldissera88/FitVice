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
  <img alt="Version 1.2.0" src="https://img.shields.io/badge/version-1.2.0-f2622e">
  <a href="../../actions/workflows/build.yml"><img alt="Build" src="../../actions/workflows/build.yml/badge.svg"></a>
  <img alt="Android 8.0 or later" src="https://img.shields.io/badge/Android-8.0%2B-3ddc84">
  <a href="LICENSE"><img alt="Vice Tools License" src="https://img.shields.io/badge/license-Vice%20Tools%20License-6b4fbb"></a>
</p>

## Install

1. Open **Releases** on the phone and download `FitVice.apk`.
2. Open the file. Android asks you to allow installs from the browser or file app the first time.
3. Start FitVice and answer the setup questions. The last step, **Dit startbillede**, takes your first photos and analyses them; it needs your API key, see [Photo analysis](#photo-analysis). **Spring over og byg uden billeder** builds the program without it.

A new APK installs over the old one and keeps your data. Make a backup first all the same: **Indstillinger > Eksportér backup**.

## What's new in 1.2

**1.2.0 "Coach".** FitVice now explains every change it makes, lets you fix every mistake, and judges progress on more than the scale.

- Logging a planned set is one tap on **Som planlagt**. Warm-up sets, a plate line for barbell lifts, a note per exercise, undo and a typo check are on the session screen.
- **For let / Passende / Hårdt** after an exercise steers the next weight, and each suggestion comes with a sentence that says why.
- **Historik** shows every session. Edit or delete anything, and the progression is worked out again.
- A photo focus no longer takes other muscles to zero, and **Program** shows what the extra sets cost.
- **Kost** learns your real energy use from your weight trend and the days you mark **Dagen er færdig**.
- **Mål** adds waist measurements and a verdict that knows recomposition can work while the weight stands still.
- **Ugen der gik** sums up the week and gives one thing to do.

See the [changelog](CHANGELOG.md) for the full list.

## Features

The app is in Danish. The page names below are the names in the app.

- **A rolling program (Program).** There is always one next session. Miss a day and the queue simply continues. You choose 1 to 7 days a week and can change it at any time. **Rediger** on a day swaps, adds, removes and reorders exercises, and your edits survive **Byg om**.
- **One program, four places.** When you start a session you say where you are: fitness centre, home with gear, home with bodyweight, or outdoors. Each exercise is picked for the gear you have there and for your level, and **Byt øvelse** swaps it for another that trains the same thing.
- **Fast logging (I dag).** **Som planlagt** ticks the next set with the suggested numbers. **+ Opvarmning** adds warm-up sets that do not count against you. The rest timer has its own place at the top, and the screen stays on during a session.
- **Progression you can follow.** Each suggested weight has a reason under the exercise name. Weights go up when you reach the top of the rep range, wait when a jump would be too big for your plates, and come down after a break or two real misses. **Dagsform > Træt** makes the session lighter and never counts as a miss.
- **History and records (Historik).** Every session can be opened, edited and deleted. Tap an exercise name for its records, a strength chart and its last sessions.
- **Photos steer the program (Billeder).** The first check-in is the start photo in setup. Later check-ins are compared with the one before, area by area. **Brug i mit program** shows the extra sets and what they are taken from before you accept. When the photos are too unclear, FitVice says so and leaves the program alone.
- **Energy that adapts (Kost).** Targets start from a formula. After ten days marked **Dagen er færdig**, FitVice works out your real energy use from your weight trend and what you ate. **Gemte måltider** adds a usual meal in one tap.
- **A verdict, not just a number (Mål).** A smoothed weight trend, waist measurements and strength together decide whether you are on track. The advice never goes below a safe energy floor.
- **The week in one screen (Ugen der gik).** Sessions, sets per muscle against the plan, strength, weight, waist, protein, what the app changed and why, and one thing to do.
- **Backup (Indstillinger).** One file with everything, restore from it, and **Eksportér pas som CSV** for a spreadsheet. **I dag** reminds you when the last backup is more than two weeks old.

<p>
  <img src="docs/images/onboarding-focus.png" alt="Dit fokus: the result of the start photo" width="240">
  <img src="docs/images/program-light.png" alt="The Program page" width="240">
  <img src="docs/images/review-light.png" alt="Ugen der gik: the weekly review" width="240">
</p>
<p>
  <img src="docs/images/history.png" alt="Historik: a session opened for editing" width="240">
  <img src="docs/images/exercise.png" alt="An exercise page with records and strength chart" width="240">
  <img src="docs/images/photos-light.png" alt="The Photos page with the before and after slider" width="240">
</p>

## Photo analysis

The analysis needs your own Anthropic API key, which is paid by use. Enter it on the **Dit startbillede** step in setup, or later under **Indstillinger > API-nøgle**, where **Test nøgle** checks it. Without a key everything else works, and the photos are still there for comparing.

The body-fat range and the focus areas are a rough visual estimate. Light, angle and pose change them. The range is never used to calculate anything, and none of it is medical advice.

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
