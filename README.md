# Routine Tracker

A small web app for the iPhone home screen that answers one question: what do I use tonight?
It tracks a skincare routine (nightly serum, COSRX every 7 nights), a chin cream treatment and
a 3:1 hair mask cycle. Suggestions come from what was logged. Everything is saved on the phone.

It follows the routine entered in it and doesn't replace a dermatologist.

## Files

| File | What it does |
|---|---|
| `index.html` | Page structure, and loading updates |
| `style.css` | Dark theme and layout |
| `rules.js` | Products, rules and saving (no screen code, so it can be tested) |
| `app.js` | Screens and the sheet flows |
| `service-worker.js` | Offline support; updates all files as one set |
| `tests/rules.test.js` | Checks the rules, saved data and file versions |

## Products and rules

The routines are saved data, not code. Each routine has a permanent `id`, a name, an area
(`face`, `chin` or `hair`) and one of four rule types with its settings:

| Rule | Example |
|---|---|
| `nightly` | Serum |
| `interval`: once every N nights, alone | COSRX, 7 nights |
| `cycle`: X of one product, then 1 of another | Hair masks: 3 moisture, then 1 repair |
| `treatment`: N days, started manually | Chin cream, 30 days |

Any rule type works in any area, and areas never affect each other. In each area:

- **Every night**: if it's the area's only one, it's tonight's product for that area, logged
  on tonight's sheet (Used it / Skipped / Used something else). With two or more in the same
  area, each gets its own checkbox.
- **Once every N nights, alone**: shares tonight's sheet with the area's every-night product
  and replaces it on its night. When the area's every-night routines are checkboxes, they step
  aside that night (unless already ticked). Its questions only look at its own area.
- **Cycle**: a "Next:" row with + to log it, whenever it's used. Several can run at once.
- **Treatment**: its own checkbox, with the day count.

Entries record how they were logged: `slot` (tonight's sheet for an area, one per area each
night), `check` (a checkbox, one per product each night) or `cycle`. Face and chin share the
Skincare card, hair has the Haircare card. A cycle is one routine that holds both of its
products; every other routine is one product.

`DEFAULT_ROUTINES` in `rules.js` is only the starting set. It's copied into the phone's saved
data the first time, and the saved copy is used from then on. Never change an `id`: entries,
answers and treatments point to it.

## Settings

The gear at the top opens Settings:

- **Export my log** saves everything as a `.json` file (on the iPhone, through the share
  sheet, for example to Files). There's no import yet.
- Each routine can be **edited** (names; N nights, cycle length or treatment length),
  **paused** or **deleted**. Its id, area and rule type don't change.
- A paused routine isn't suggested, asked about or shown in Track. Its past entries stay.
  A treatment's days keep counting while it's paused.
- A deleted routine is removed for good. Its entries stay in History.
- Every entry saves the name, short name, area and marker it was logged with, so editing or
  deleting a routine never changes History.
- **New routine** asks for the kind, then the area (face, chin or hair) and settings. A new
  "once every N nights" routine asks when it was last used, like the COSRX. The short name is
  optional. Each new routine gets the next free marker shape (one used in the log is never
  reused).
- Questions wait while Settings is open and appear when you go back.

## Key rules

- A night ends at 4:00 am. Anything logged before 4 am counts for the evening before.
- Tonight's sheet opens only from 7 pm to 4 am. Needed questions can appear at any time.
- The serum is suggested until 7 nights have passed since the last COSRX. Then the COSRX is
  suggested, alone, until it's logged.
- Logging the COSRX too early shows a warning. For a past night, it checks before and after.
- A skipped night is a fact. It never changes the COSRX count or forces a rest night. A missing
  entry is unknown and is never treated as a skip.
- The count uses the last COSRX in the log, without asking. Only if there's none at all, the
  app asks when it was last used and won't suggest it until that's answered. "I don't
  remember" waits 7 nights from that day. The latest definite use always counts.
- If an older version saved "not sure" or "more than a week ago / never" when the COSRX was
  already in the log, that answer is ignored. A saved date still counts.
- If the COSRX is due and the last 1 or 2 nights have no skincare entry, the app asks about
  them. "Yes, or not sure" waits 7 nights from the latest of those nights.
- After 3 or more nights in a row without a skincare entry, it doesn't ask. The last of those
  nights counts as a possible COSRX night, so the app waits 7 nights from it.
- The date strip shows 7 days ending today; swipe for earlier ones. Dates are always in
  English, so the app uses its own calendar instead of the phone's date field.
- Answers to these questions aren't log entries and have no markers. They appear as notes in
  History with Undo, and a real entry for that night replaces a last-night answer.
- Track only shows what's still pending tonight. Once something is logged it leaves Track and
  appears only in History (with its time and Undo). When everything on the Skincare card is
  done, it becomes a short "All done for tonight" line; the Haircare card just disappears.
- Track has one Skincare card: a checkbox for each chin routine, saved as soon as it's tapped, and
  tonight's face product, logged through tonight's sheet (from 7 pm). The sheet is only about
  the face. History shows both in one Skincare card, with separate markers in the strip.
- Chin cream is logged separately from the face, on COSRX nights too. Day 1 is the day it's
  started, and missed nights still count as days. From day 30 the app asks "Keep going" or
  "Treatment finished"; it never ends the treatment itself.
- The hair mask suggestion is moisture until there have been 3 since the last repair.

## Saved data

Data is saved in the browser under `routineTracker.v6`. Logs from older versions are converted
once, and the originals (`routineTracker.v5`, `routineTracker.v4`, `routineTracker.v3`,
`routineTracker.v2` and
`routineTracker.skincare.log`) are kept as backups. If the saved data can't be read, the app
stops and shows a message instead of starting empty.

## Running the checks

```
node tests/rules.test.js
```

## Releasing an update

Change the version (`routine-tracker-v11`) to the next number in `index.html`, `style.css`,
`rules.js`, `app.js` and `service-worker.js`. **Without a new version, phones keep the old
files.** The checks fail if the versions don't match. Then push to `main`.

Phones look for updates when the app is opened. A new version is used only once all its files
have arrived.

## Putting it on the iPhone

Open the app's HTTPS link in Safari, then Share → Add to Home Screen. Don't delete the icon to
force an update, because that can erase the log.
