# Privacy and data

FitVice has no server and no account. Everything you enter stays in the app's own storage on your phone: your profile, the training log, weights, food log and photos.

## What leaves the phone

Nothing, with two exceptions that you start yourself:

- **Photo analysis.** When you press **Analysér og byg mit program** on the **Dit startbillede** step in setup, or **Analysér** on a check-in under **Billeder**, the photos of that check-in, the photos of the check-in before it (for the comparison) and your numbers (sex, birth year, height, weight history, goal, training days) are sent to the Anthropic API with your own API key. The answer is saved on the phone. The setup step says so above the button, and **Billeder** asks before the first time if you skipped that step. Anthropic's handling of what it receives follows the terms of your API account.
- **Backup and export.** **Indstillinger > Eksportér backup** makes one file with your data and photos, and **Eksportér pas som CSV** makes a file with your sessions. Both open Android's share sheet, and you choose where the file goes. The API key is never in either file.

## Notifications

**Indstillinger > Besked når pausen er slut** asks Android for permission to show notifications. The notification is made on the phone when a rest ends. Nothing is sent anywhere.

## The API key

The key is saved only on the phone and is sent only to `api.anthropic.com`. **Indstillinger > Slet nøgle** removes it.

## Android backup

FitVice is left out of Android's automatic cloud backup, so your photos are not copied to a Google account. Use the app's own backup before you change phone.

## Deleting

**Indstillinger > Slet alle data** empties the app. Uninstalling the app removes everything too.

## Not medical advice

The photo analysis, the body-fat range and the energy and protein targets are estimates for training. They are not medical advice.

## License

FitVice is covered by the [Vice Tools License](../LICENSE).
