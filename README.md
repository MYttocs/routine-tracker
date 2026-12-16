# Routine Tracker

A small web app for the iPhone home screen that answers one question: what do I use tonight?
Anyone can enter their own routines: every night, once every N nights, a cycle or a treatment,
for the face, the chin or the hair. A new person starts with no routines. Suggestions come from
what was logged. Everything is saved on the phone, and people who sign in (optional) also keep
it online and on other devices. The examples below use one person's
routine (a nightly serum, a COSRX BHA every 7 nights, a chin cream and a 3:1 hair mask cycle).

It follows the routine entered in it and doesn't replace medical advice.

## Files

| File | What it does |
|---|---|
| `index.html` | Page structure, and loading updates |
| `style.css` | Dark theme and layout |
| `rules.js` | Products, rules and saving (no screen code, so it can be tested) |
| `app.js` | Screens and the sheet flows |
| `sync.js` | Optional account: email sign-in and saving online (Supabase) |
| `service-worker.js` | Offline support; updates all files as one set |
| `tests/rules.test.js` | Checks the rules, saved data, import, sync logic and file versions |
| `supabase/` | The online database: tables and security (`schema.sql`), a security check, setup steps |

## Products and rules

The routines are saved data, not code. Each routine has a permanent `id`, a name, an area
(`face`, `chin` or `hair`) and one of four rule types with its settings:

| Rule | Example |
|---|---|
| `nightly` | Serum |
| `interval`: once every N nights, alone (with careful mode on or off) | COSRX, 7 nights |
| `cycle`: X of one product, then 1 of another | Hair masks: 3 moisture, then 1 repair |
| `treatment`: N days from a start date you choose | Chin cream, 30 days |

Any rule type works in any area, and areas never affect each other. In each area:

- **Every night**: if it's the area's only one, it's tonight's product for that area, logged
  on tonight's sheet (Used it / Skipped / Used something else). With two or more in the same
  area, each gets its own checkbox.
- **Once every N nights, alone**: shares tonight's sheet with the area's every-night product
  and replaces it on its night. When the area's every-night routines are checkboxes, they step
  aside that night (unless already ticked). Its questions only look at its own area. When two
  or more are due in one area, the one waiting longest past its due night comes first (the one
  added first if tied); the others come on the next nights.
- **Cycle**: a "Next:" row with + to log it, whenever it's used. Several can run at once.
- **Treatment**: its own checkbox from its start date, with the day count. Before that, Track
  offers "Start today" or "Choose a start date" (a past day, today or up to a year ahead).
  Settings shows its planned days, like "30-day treatment · Dec 7 to Jan 5".

Entries record how they were logged: `slot` (tonight's sheet for an area, one per area each
night), `check` (a checkbox, one per product each night) or `cycle`. Face and chin share the
Skincare card, hair has the Haircare card. A cycle is one routine that holds both of its
products; every other routine is one product.

Nothing about anyone's products is built in. `LEGACY_ROUTINES` in `rules.js` is used only to
read a log saved by the first versions, which didn't save their routines. Never change an
`id`: entries, answers and treatments point to it.

**Markers.** Each routine has a marker from a library of 8 shapes (`MARKERS` in `rules.js`):
dot, ring, triangle, diamond, square, bar, plus and upside-down triangle. The colour comes from
the area: rose for face and chin, plum for hair. No two routines share a shape; a paused routine
keeps its own. The date strip and the legend under it use each routine's current marker, so
changing one updates past days too. Entries of a deleted routine stay in History but have no
marker, and its shape is free again. With all 8 taken, a new routine has no marker until one is
freed.

## Settings

The gear at the top opens Settings:

- **Export my log** saves everything as a `.json` file (on the iPhone, through the share
  sheet, for example to Files).
- **Import a log** reads such a file (from any version) and adds only what isn't in the app yet,
  after showing what it will add. Nothing already in the app changes, and importing the same
  file twice adds nothing.
- **Account** (optional): sign in with your email and a 6-digit code from the email. While
  signed in, every change is saved online when there's a connection, and other devices signed
  into the same account get it. The app always works from the phone's copy, offline too, and
  sends waiting changes later; Settings says whether everything is saved online. Signing out
  removes the log from the phone (it stays in the account), after warning about any changes
  not saved online yet.
- Each routine can be **edited** (names; N nights and careful mode, cycle length or treatment
  length and start date; marker), **paused** or **deleted**. Its id, area and rule type don't change. In the
  marker picker, shapes used by other routines are faded and can't be chosen.
- A paused routine isn't suggested, asked about or shown in Track. Its past entries stay.
  A treatment's days keep counting while it's paused.
- A deleted routine is removed for good. Its entries stay in History.
- Every entry saves the name, short name and area it was logged with, so editing or
  deleting a routine never changes History.
- **New routine** asks for the kind, then the area (face, chin or hair) and settings. A new
  "once every N nights" routine asks when it was last used. The short name is optional. The
  first unused marker is chosen, and can be changed. Careful mode starts off.
- Questions wait while Settings is open and appear when you go back.

## Key rules

- A night ends at 4:00 am. Anything logged before 4 am counts for the evening before.
- Tonight's sheet opens only from 7 pm to 4 am. Needed questions can appear at any time.
- The serum is suggested until 7 nights have passed since the last COSRX. Then the COSRX is
  suggested, alone, until it's logged. (Any "once every N nights" routine works this way.)
- Logging the COSRX too early shows a warning. For a past night, it checks before and after.
- A skipped night is a fact. It never changes the COSRX count or forces a rest night. A missing
  entry is unknown and is never treated as a skip.
- The count uses the last COSRX in the log, without asking. Only if there's none at all, the
  app asks when it was last used and won't suggest it until that's answered. "I don't
  remember" waits 7 nights from that day. The latest definite use always counts.
- If an older version saved "not sure" or "more than a week ago / never" when the COSRX was
  already in the log, that answer is ignored. A saved date still counts.
- **Careful mode** (on for the COSRX, off by default for new routines): when the routine is due
  and last night has no entry in its area, the app asks "Did you use X last night?" before
  tonight's suggestion. "No" means it tonight; "Yes, or not sure" counts last night as a
  possible use, so it waits N nights from last night. It only ever asks about last night.
- With careful mode off, it never asks and goes on from the last logged entry.
- The app never assumes a product was used on a night with nothing logged, however long the
  gap. (Older answers that covered two nights still count.)
- The date strip shows 7 days ending today; swipe for earlier ones. Dates are always in
  English, so the app uses its own calendar instead of the phone's date field.
- Answers to these questions aren't log entries and have no markers. They appear as notes in
  History with Undo, and a real entry for that night replaces a last-night answer. They save
  the product's name as it was, so renaming a routine doesn't change them.
- Track only shows what's still pending tonight. Once something is logged it leaves Track and
  appears only in History (with its time and Undo). When everything on the Skincare card is
  done, it becomes a short "All done for tonight" line; the Haircare card just disappears.
- A new person sees an "Add a routine" card on Track, which opens New routine.
- Track has one Skincare card: a checkbox for each chin routine, saved as soon as it's tapped, and
  tonight's face product, logged through tonight's sheet (from 7 pm). The sheet is only about
  the face. History shows both in one Skincare card, with separate markers in the strip.
- Chin cream is logged separately from the face, on COSRX nights too. Day 1 is the start date,
  and missed nights still count as days. From the last planned day (day 30) the app asks
  "Keep going" or "Treatment finished"; it never ends the treatment itself.
- The hair mask suggestion is moisture until there have been 3 since the last repair.

## Saved data

Data is saved in the browser under `routineTracker.v8`. Logs from older versions are converted
once, and the originals (`routineTracker.v7`, `routineTracker.v6`, `routineTracker.v5`, `routineTracker.v4`, `routineTracker.v3`,
`routineTracker.v2` and
`routineTracker.skincare.log`) are kept as backups. If the saved data can't be read, the app
stops and shows a message instead of starting empty.

When signed in, the session is kept under `routineTracker.session` and what's waiting to be sent
under `routineTracker.sync`. Online, each item is one row in the table of its kind
(`routines`, `entries`, `answers`, `starts`, `treatments`), and row-level security lets each
person reach only their own rows. Only names, settings, dates, times and answers are stored.
An undo is saved as `deleted = true` so it reaches every device, and when the same item changes
on two devices, the most recent change wins. The app holds only the project URL and the
publishable key, which are public by design; see `supabase/README.md` for the setup.

## Running the checks

```
node tests/rules.test.js
```

## Releasing an update

Change the version (`routine-tracker-v16`) to the next number in `index.html`, `style.css`,
`rules.js`, `app.js`, `sync.js` and `service-worker.js`. **Without a new version, phones keep the old
files.** The checks fail if the versions don't match. Then push to `main`.

Phones look for updates when the app is opened. A new version is used only once all its files
have arrived.

## Putting it on the iPhone

Open the app's HTTPS link in Safari, then Share → Add to Home Screen. Don't delete the icon to
force an update, because that can erase the log.
