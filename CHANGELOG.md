# Changelog

| Version | Date | Summary |
| --- | --- | --- |
| 1.2.0 | 2026-12-31 | Faster logging, history, explained progression, adaptive energy, weekly review |
| 1.1.0 | 2026-12-28 | Start photo and first analysis in setup |
| 1.0.0 | 2026-12-28 | First release |

## 1.2.0

"Coach".

Training
- **Som planlagt** logs the next set in one tap. **+ Opvarmning** adds warm-up sets, which no longer count as missed reps.
- **For let / Passende / Hårdt** after an exercise steers the next weight. **Dagsform > Træt** gives a lighter session that never counts as a miss.
- Every suggested weight has a reason. A raise is at most about 10 %; when your plates or dumbbells cannot make a small enough step, the rep target grows first.
- The next weight follows the weight you used for most sets. One heavy single no longer becomes the target for every set.
- After two weeks or more away from an exercise, the suggestion starts lower.
- A typo check asks before saving a weight far above your best. Sets can be removed and ticks undone.
- A note per exercise, a plate line for barbell lifts, and a badge when a set is a record.
- The rest timer has its own place at the top of the session, with a sound, vibration and an optional notification. The screen stays on during a session, and Android's Back button works inside the app.

Program
- A photo focus can no longer take other muscles to zero or tip the balance between pushing and pulling. **Program** shows the sets that were added and where they were taken from.
- Gear you own is used before bodyweight exercises, and exercises follow your level. Bodyweight exercises move on to a harder variant when you outgrow them.
- **Rediger** on a day: swap, add, remove and reorder exercises and change sets. Edits and swaps survive **Byg om** and a change of days per week.
- Session times are estimated from the real rest times, and the chosen session length is used better.

History
- **Historik**: every session, newest first. Open one to edit or delete sets or the whole session; the progression is worked out again from the log.
- Tap an exercise name for its records, a strength chart, the last sessions, its note and its weight step.

Food and goal
- **Dagen er færdig** marks a fully logged day. After ten such days, the energy target follows your real energy use, worked out from your weight trend and what you ate.
- **Gemte måltider**, a free protein amount, and editing of the last 14 days.
- The weight chart shows a smoothed trend. Weigh-ins can be back-dated, edited and deleted, and an entry far from the trend asks first.
- Waist measurements, **Delmål** with dates, and a verdict that combines weight, waist and strength.
- Protein is based on a reference weight, so it no longer grows without limit with body weight.
- Safety: no energy deficit for users under 18 or with a low BMI, and no advice to eat below the energy floor.

Overview
- **Ugen der gik**: sessions, sets per muscle against the plan, strength, weight, waist, protein, what the app changed, and one thing to do.
- A reminder on **I dag** when the last backup is more than two weeks old or the last photos more than four.

Photos
- A new check-in is compared with the one before, area by area, with a confidence and notes on photo quality. With low confidence the program is left alone unless you choose **Brug alligevel**.

Settings and data
- Plate set, bar weight and dumbbell step. Sound and notification for the rest timer. **Eksportér pas som CSV**.
- Data from 1.0 and 1.1, and backups made with them, are converted when opened.

## 1.1.0

"Start photo".

- Setup ends with a new step, **Dit startbillede**: take or choose photos from the front, the side and the back, and enter your API key.
- **Analysér og byg mit program** analyses the photos together with your weight, height, age and goal. **Dit fokus** shows strengths, focus areas, posture notes and what to do, and the first program gives the focus areas more sets.
- The start photos are saved as your first check-in, so later check-ins have something to compare with.
- **Spring over og byg uden billeder** builds the program without photos, as before.

## 1.0.0

First release.

- A rolling training program built from your goal, experience, days per week, session length and the gear you have. The same program works in the gym, at home with gear, with bodyweight and with running.
- Training log with a rest timer. Weights go up when you reach the top of the rep range, and drop 10 % after two missed sessions on an exercise.
- Photo check-ins (front, side, back) with a before/after slider.
- Photo analysis with your own API key: strengths, focus areas and posture notes, and one tap to give the focus areas more sets in the program.
- Protein and energy targets with quick logging.
- Weight trend and a realistic date range for your goal.
- Backup to a file, and restore from it.
