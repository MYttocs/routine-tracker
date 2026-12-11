# Routine Tracker Constitution

The principles below never break. Every spec, plan, task and change must follow them. They come
from the "How we work" section of the product brief.

## Core Principles

### I. No streaks, missed-day counters or guilt messages

- The app MUST NOT show streaks, counts of missed days, scores or messages that blame the person
  for not logging.
- Skipped and missed nights MUST simply have no marker in the date strip.

Rationale: people are not always consistent, and that is the real use case. The app has to stay
pleasant to open after a gap, like a week of travel.

### II. Decide from the log, never from the calendar

- Suggestions MUST come from what the person logged (what they used last), not from the date.
  Routines are sequences, not schedules.
- The app MUST NOT "catch up" after a missed night.
- The app MUST NOT assume a product was used on a night with no entry, however long the gap.

Rationale: after a skipped night a calendar gives the wrong answer, while a "what's next" tracker
stays correct. Assuming a use that didn't happen can turn a forgotten log into a wrong suggestion.

### III. "Skipped" is a fact and "no entry" is unknown

- A night logged as skipped MUST be treated as a fact. It is never a question and never forces a
  rest night.
- A night with no entry is unknown. The app MUST ask about it only when the answer changes
  tonight's suggestion. Any question in another situation is a bug.

Rationale: in testing, treating "skipped" as "not sure" made the app suggest rest nights that
weren't needed. Questions that don't change anything are noise.

### IV. One colored button per screen; markers differ by shape

- Each screen or sheet MUST have at most one colored (primary) button. It is rose for skincare and
  plum for haircare.
- Markers in the date strip and legend MUST differ by shape, not only by color. No two routines
  share a shape.

Rationale: one clear main action per screen, and markers that stay readable for people who can't
tell the colors apart.

### V. Only names, settings, dates, times and answers are stored; nothing medical

- The app MUST store only routine names, routine settings, log dates and times, and the person's
  answers to the app's questions.
- It MUST NOT store a diagnosis, doctor details or free-text medical notes, on the phone or in any
  future database.

Rationale: the app tracks routines, not health records. Storing less keeps people's data safe,
especially once it moves to a server.

## Product constraints

- **Built for anyone.** Specs are written for any user, with the owner's routines as one example. A new
  person opens the app empty and adds their own routines. No label, default or rule may mention a
  specific person's products. A person's routines exist only in their own saved data.
- **One question.** The app answers "what do I use tonight?" quickly: logging takes one tap and
  under five seconds.
- **Current form.** A web app added to the iPhone home screen, in English, with data saved on the
  phone. There are no accounts and no notifications until the planned move to Vercel and
  Supabase, which happens in its own steps.
- **Data is never lost.** Every change to how data is saved MUST keep the person's existing log and
  keep a backup of the older copy.

## How we work

- **The brief is the source of truth.** The owner keeps the product brief up to date, and Dev Claude
  builds from it. A change to a rule, a screen structure or a decision goes into the brief first.
  Small fixes, like a cut-off label, only need a short message.
- **The spec follows the brief.** Dev Claude updates the spec from the brief whenever the brief
  changes, then follows the Spec Kit steps: constitution, specify, clarify, plan, tasks, implement.
- **Small steps, checked on the phone.** Work happens in the steps the owner asks for, stopping after
  each so they can test it on their iPhone before the next one starts.
- **Tested before it ships.** Before a change goes live, the automated tests MUST pass. The change
  is then pushed to `main`, and the live files are checked to match what was pushed.
- **Design checks.** heydamir/unslop is a candidate design check for new screens. It is used only
  after the owner agrees to install it.

## Governance

- This constitution overrides the brief, specs and plans wherever they conflict. A conflict is
  raised with the owner, never resolved silently.
- Only the owner can amend it. An amendment updates this file, raises the version and records the date.
  The version follows the usual rules: MAJOR when a principle is removed or redefined, MINOR when
  one is added or materially expanded, PATCH for wording.
- Every spec and plan includes a check against these principles, and every review confirms the
  change follows them.

**Version**: 1.0.0 | **Ratified**: 2026-12-11 | **Last Amended**: 2026-12-11
