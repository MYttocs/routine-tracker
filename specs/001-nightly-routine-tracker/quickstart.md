# Quickstart: Checking the Nightly Routine Tracker

## Automated checks

From the repository root:

```sh
node tests/rules.test.js
```

Expected: every check passes (`0 failed`). Then run the browser test at iPhone size and look at
its screenshots. All steps must pass with no page errors.

## On the phone

Open https://myttocs.github.io/routine-tracker/ from the home-screen icon (close it fully first so
the update loads).

| Check | Expected |
|---|---|
| New person (empty data) | Track shows "Add a routine"; no product names anywhere |
| Every-night routine, evening | Tonight's sheet: "Used it", "Skipped / rest night", "Used something else" |
| "Once every N nights" not due | The every-night product is suggested, with "Last X: N nights ago" |
| Due, careful mode on, last night empty | Only "Did you use X last night?" |
| Due, careful mode off | No question; X is suggested |
| Two "alone" routines due in one area | The one waiting longest is suggested; the other the next night |
| Treatment not started | "Not started" with "Start today" and "Choose a start date", no colored button |
| Treatment active | "Day X of N" checkbox; from day N, "Keep going" / "Treatment finished" |
| Past day in the strip | Entries by area with times; "Add something I forgot" |
| Settings → Export my log | A file through the share sheet |

The rules behind each check are in [spec.md](spec.md); the saved format is in
[contracts/saved-data.md](contracts/saved-data.md).
