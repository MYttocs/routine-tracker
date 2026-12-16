# Quickstart: Checking Account, Sync and Import

## Automated checks

```text
node tests/rules.test.js      # rules, migrations, import, and the sync logic
```

Plus the browser test (headless Chrome at iPhone size, with the online database faked).

## One-time setup in Supabase (owner)

1. **SQL Editor → New query**: paste `supabase/schema.sql`, click **Run**. It should end with
   "Success".
2. **SQL Editor → New query**: paste `supabase/check-security.sql`, click **Run**. The result must
   say `All security checks passed`.
3. **Authentication → Emails → Templates**: in "Magic Link" and "Confirm signup", put the code in
   the message (`{{ .Token }}`), as in `supabase/README.md`.
4. **Authentication → URL Configuration**: Site URL = the Vercel address.

## On the phone

| # | Check | Expected |
|---|---|---|
| 1 | Old address: Settings → Export my log, save to Files | A file `routine-log-<date>.json` |
| 2 | Vercel address (empty): Settings → Import a log → choose the file | "Add N routines and M log entries?"; after adding, Track and History match the old address |
| 3 | Import the same file again | "Everything in this file is already in the app." |
| 4 | Settings → Sign in → email → code from the email | "Signed in as …" and "Everything is saved online" |
| 5 | Close the app fully, reopen | Still signed in |
| 6 | Airplane mode, log tonight | Works as always; Settings says "Not saved online yet" |
| 7 | Connection back, open the app | "Everything is saved online" within a minute |
| 8 | Sign in on a computer with the same email | Same routines and History |
| 9 | Undo an entry on one device, open the other | Gone on both |
| 10 | Sign out (on the computer) | The app opens empty; signing in again brings everything back |
