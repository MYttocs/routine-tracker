# Feature Specification: Nightly Routine Tracker

**Feature Branch**: `001-nightly-routine-tracker` (spec folder only; work stays on `main`)

**Created**: 2026-12-11

**Status**: Draft

**Input**: The product brief (updated Dec 11, 2026): "A small web app for the iPhone home screen
that answers one question: what do I use tonight? Written for any user, with my routines as one
example."

This spec describes the app as it should work for anyone who rotates skincare actives, hair masks
or short treatments. The owner's routines appear only as an example:

| Rule type | Example (the owner's routines) |
|---|---|
| Every night | A retinoid serum on the face |
| Once every N nights, alone (careful mode on) | A BHA exfoliant on the face, every 7 nights |
| A cycle: X of one product, then 1 of another | Hair masks: 3 moisture masks, then 1 repair mask |
| A treatment of N days from a start date | A chin cream, 30 days |

## Clarifications

### Session 2026-12-15

- Q: When two "once every N nights, alone" routines in the same area are due on the same night,
  which one should the app suggest? → A: The one that has been waiting longest past its due
  night; the other comes the next night.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See and log tonight's product (Priority: P1)

In the evening, the person opens the app and immediately sees what to use tonight in each area
(face, chin, hair), with the context that prevents mistakes, such as "Last BHA: 4 nights ago".
They confirm with one tap: "Used it", "Skipped / rest night" or "Used something else".

**Why this priority**: this is the one question the app exists to answer. Without it nothing else
matters.

**Independent Test**: with one every-night routine and one "once every N nights" routine in the
same area, open the app on several evenings, log each night, and check that the suggestion is
right each time.

**Acceptance Scenarios**:

1. **Given** an every-night serum and a BHA every 7 nights, last BHA 3 nights ago, **When** the
   person opens the app in the evening, **Then** tonight's sheet suggests the serum and shows "Last
   BHA: 3 nights ago".
2. **Given** the last BHA was 7 or more nights ago, **When** the app opens, **Then** it suggests the
   BHA alone, and keeps suggesting it each night until it is logged.
3. **Given** the BHA is not due, **When** the person tries to log the BHA, **Then** the app warns
   "You used the BHA X days ago", with "Use the serum instead" as the main button and "Log it
   anyway" as the secondary one.
4. **Given** last night was logged as skipped, **When** the app opens tonight, **Then** it keeps
   tonight's normal suggestion and never forces a rest night.
5. **Given** a "once every N nights" routine with nothing in the log, **When** the app opens,
   **Then** it asks once "When did you last use the BHA?", with a date picker ("Save this date")
   and "I don't remember". "I don't remember" means the count starts today.
6. **Given** everything for tonight is logged, **When** the person looks at Track, **Then** it
   shows "All done for tonight", and the entries appear in History.

---

### User Story 2 - Careful mode: never double up by mistake (Priority: P1)

For products where using them twice in a row would be risky (like an exfoliating acid), the person
turns on careful mode. When the routine is due and last night has no entry, the app first asks
"Did you use the BHA last night?" before suggesting anything.

**Why this priority**: preventing an accidental double use is the reason the app was built.

**Independent Test**: a careful-mode routine that is due, with nothing logged last night: the
question appears alone, and each answer leads to the right suggestion.

**Acceptance Scenarios**:

1. **Given** careful mode is on, the routine is due and last night has no entry, **When** the app
   opens, **Then** it shows only "Did you use the BHA last night?" with "No" and "Yes, or not sure".
   Tonight's buttons wait until it is answered.
2. **Given** that question, **When** the person answers "No", **Then** tonight's suggestion is the
   BHA.
3. **Given** that question, **When** the person answers "Yes, or not sure", **Then** last night
   counts as a possible use, tonight is the every-night product, and the next BHA comes N nights
   after last night.
4. **Given** careful mode is on but the routine is not due, **When** last night has no entry,
   **Then** the app asks nothing.
5. **Given** careful mode is off, **When** the routine is due and last night has no entry, **Then**
   the app asks nothing and continues from the last logged entry.
6. **Given** several nights in a row have no entry, **When** the app opens, **Then** it asks only
   about last night and never assumes a use on any of those nights.

---

### User Story 3 - Set up and change your own routines (Priority: P1)

A new person opens the app empty and adds what they use. Later, when a dermatologist changes the
plan, they edit, pause or delete routines without losing their history.

**Why this priority**: routines change (the owner's changed weeks after launch), and the app is for
anyone, so nothing can be built in.

**Independent Test**: start from an empty app, add one routine of each type, edit and pause them,
and check Track and History each time.

**Acceptance Scenarios**:

1. **Given** a first open, **When** the app loads, **Then** Track is empty with "Add what you use,
   and Track will show what's due each night" and an "Add a routine" button. No product names
   appear anywhere.
2. **Given** "New routine", **When** the person chooses a type (every night, once every N nights,
   a cycle, a treatment) and an area (face, chin or hair), **Then** they fill in its name, an
   optional short name and its settings, and it appears in Track.
3. **Given** a new routine, **When** it is created, **Then** it gets the first unused marker shape
   from a library of 8, which can be changed. Shapes used by other routines are shown as
   unavailable.
4. **Given** a new "once every N nights" routine, **When** it is created, **Then** careful mode is
   off unless the person turns it on.
5. **Given** an existing routine, **When** the person edits its names or settings, **Then** past
   entries keep the name they were logged with, and a new marker shows on past days too.
6. **Given** an existing routine, **When** it is paused, **Then** it is not suggested, asked about
   or shown in Track, and its history stays. A treatment's days keep counting while paused.
7. **Given** an existing routine, **When** it is deleted, **Then** it disappears from Track and
   Settings for good, everything logged with it stays in History, and its marker becomes free.

---

### User Story 4 - Rotate through a cycle (Priority: P2)

The person rotates hair masks: 3 moisture masks, then 1 repair mask. Whenever they have time, they
see which one is next and where they are in the cycle, and log it.

**Why this priority**: the second rotation in the brief. It has no fixed night, so it only needs
a clear "what's next".

**Independent Test**: log a cycle several times and check that the "next" product and the count
are right after each log.

**Acceptance Scenarios**:

1. **Given** fewer than 3 moisture masks since the last repair, **When** the person looks at
   Track, **Then** it shows "Next: moisture mask" and where they are, for example "2 of 3 done".
2. **Given** 3 moisture masks since the last repair, **When** the person looks at Track, **Then**
   it suggests the repair mask.
3. **Given** a cycle, **When** it has been used, **Then** the person can see the date of the last
   one without guessing.

---

### User Story 5 - Follow a treatment of N days (Priority: P2)

The person follows a treatment of a fixed length, like a 30-day cream. They choose when it starts,
tick it each night, and decide themselves when it ends.

**Why this priority**: treatments come and go with dermatologist visits, and the person needs to
know which day they are on.

**Independent Test**: add a treatment, set its start date in the past, today and in the future,
and check Track and Settings each time.

**Acceptance Scenarios**:

1. **Given** a treatment with no start date, **When** the person looks at Track, **Then** it shows
   "Not started" with "Start today" and "Choose a start date" (a past day, today or up to a year
   ahead).
2. **Given** a start date, **When** that day comes, **Then** Track shows a checkbox "Cream · Day X
   of 30". Day 1 is the start date, and missed nights still count as days.
3. **Given** a start date ahead, **When** the person looks at Track before that day, **Then** the
   treatment doesn't appear, and Settings shows "starts Dec 15".
4. **Given** the last planned day, **When** it comes, **Then** the app says "Day 30 is the last
   planned day. Keep going, or mark it finished." It never ends the treatment by itself.
5. **Given** a treatment, **When** the person looks at Settings, **Then** it shows the planned
   days, like "30-day treatment · Dec 7 to Jan 5".

---

### User Story 6 - Look back and fix the log (Priority: P2)

The person taps a past day in the date strip to see what they logged, adds something they forgot,
or undoes a wrong tap.

**Why this priority**: the log is only useful if it reflects what really happened.

**Independent Test**: log, undo and add entries on past days, and check the strip and History.

**Acceptance Scenarios**:

1. **Given** the date strip, **When** the person taps a past day, **Then** History shows that day's
   entries by area, for example "Chin · Cream" and "Face · Serum", with the time of each.
2. **Given** a past day, **When** the person adds something they forgot, **Then** it is saved for
   that day and marked "Added later".
3. **Given** a wrong tap, **When** the person undoes it, **Then** the entry is removed.
4. **Given** the date strip, **When** a day has entries, **Then** each routine used shows its own
   marker shape, and a legend lists each marker with its routine's short name. Skipped and missed
   nights show no marker.
5. **Given** an answer to a question, **When** the person views that day, **Then** a "Your answer"
   note shows the product's name as it was when answered.

---

### User Story 7 - Keep a copy of the log (Priority: P3)

The person saves everything as a file, for example to keep a copy before changing phones.

**Why this priority**: today the log exists only on the phone.

**Independent Test**: export, then open the file and check it contains the routines and entries.

**Acceptance Scenarios**:

1. **Given** Settings, **When** the person taps "Export my log", **Then** a file with all routines,
   entries, answers and treatments is saved through the phone's share sheet.

---

### Edge Cases

- **Long gaps** (a week of travel): no questions about past nights. The app picks up from the last
  real entry and asks only about last night, and only in careful mode when the routine is due.
- **Two or more every-night routines in one area**: each gets its own checkbox instead of the
  "Used it" sheet. On a "once every N nights" night, they step aside unless already ticked.
- **Two "alone" routines due on the same night in one area**: only one is suggested, the one
  waiting longest past its due night (FR-003). The other is suggested the next night.
- **Areas are independent**: a routine on the chin never changes what is suggested for the face.
  Face and chin show together in one Skincare card, each with its own row.
- **Night boundary**: anything logged before 4 am counts for the night before. Tonight's sheet
  opens from 7 pm.
- **All 8 marker shapes taken**: a new routine can still be added, without a marker, until one is
  freed.
- **Logging twice**: an area's slot or a checkbox can't be logged twice for the same night; undo
  it first.
- **A treatment's start date moved past its finish**: the treatment starts again.
- **The app updates**: the existing log is kept, and the older copy is kept as a backup.

## Requirements *(mandatory)*

### Functional Requirements

**Suggestions and logging**

- **FR-001**: The app MUST suggest tonight's product in each area from what was logged, never from
  the date (Constitution II).
- **FR-002**: An area with one every-night routine MUST log it with one tap: "Used it", "Skipped /
  rest night" or "Used something else".
- **FR-003**: A "once every N nights, alone" routine MUST replace its area's every-night product
  on its night, and stay suggested each night until logged. When two or more are due in the same
  area, the app MUST suggest the one that has been waiting longest past its due night (the one
  added first if they're tied); the others stay due for the next night.
- **FR-004**: Logging a "once every N nights" routine early MUST show a warning with the safer
  choice as the main button.
- **FR-005**: "Skipped" MUST be saved as a fact; a missing entry MUST be treated as unknown
  (Constitution III).
- **FR-006**: The app MUST ask "When did you last use X?" once, only when the log has no entry for
  that routine.
- **FR-007**: Track MUST show only what is still pending tonight, and "All done for tonight" when
  nothing is.

**Careful mode**

- **FR-008**: Each "once every N nights" routine MUST have a careful mode setting, off by default.
- **FR-009**: With careful mode on, when the routine is due and last night has no entry, the app
  MUST ask only "Did you use X last night?" before tonight's suggestion.
- **FR-010**: With careful mode off, the app MUST ask nothing and continue from the last logged
  entry.
- **FR-011**: The app MUST NOT assume a use on any night with no entry (Constitution II).

**Routines**

- **FR-012**: A new person MUST start with no routines, and no wording or default may mention
  anyone's products.
- **FR-013**: People MUST be able to add routines of the four types in any area, and edit names,
  short names, settings and markers. Area and rule type are fixed once created.
- **FR-014**: People MUST be able to pause, resume and delete routines; History MUST keep
  everything logged.
- **FR-015**: Each routine MUST have a marker from a library of 8 shapes, no two routines sharing
  one, colored by area (rose for skincare, plum for haircare) (Constitution IV).
- **FR-016**: A cycle MUST show the next product and progress, for example "2 of 3 done".
- **FR-017**: A treatment MUST have a length and an optional start date (past, today or up to a
  year ahead), show "Day X of N" from its start date, and ask "Keep going" or "Treatment finished"
  from its last planned day.

**History**

- **FR-018**: The date strip MUST let people view past days, add forgotten entries (marked "Added
  later") and undo entries.
- **FR-019**: Entries and answers MUST keep the product name as it was, so editing or deleting a
  routine never changes History.

**Data**

- **FR-020**: The app MUST store only routine names, routine settings, log dates and times, and
  the person's answers; nothing medical (Constitution V). Since names are typed freely, the Name
  field MUST say "Just the product name. Don't add health details."
- **FR-021**: Everything MUST be saved on the phone and work offline.
- **FR-022**: People MUST be able to export everything as a file.
- **FR-023**: Every update MUST keep the existing log and keep a backup of the older copy.

### Key Entities

- **Routine**: something the person uses on a rule. It has a name, a short name for sentences, an
  area (face, chin or hair), a marker, a paused state and one rule: every night; once every N
  nights (with careful mode on or off); a cycle of X uses of one product then 1 of another; or a
  treatment of N days.
- **Entry**: one thing logged for one night: used or skipped, which product (by name at the time),
  the area, the time it was logged and whether it was added later.
- **Answer**: the person's reply to "Did you use X last night?" or "When did you last use X?",
  with the night it covers, when it was answered and the product's name at the time.
- **Treatment plan**: for a treatment routine, its start date, whether the person chose "Keep
  going", and the day it finished.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Logging tonight takes one tap and under five seconds, with the phone in the bathroom.
- **SC-002**: Over two weeks of use, a careful-mode product is never used twice within its N nights
  by accident.
- **SC-003**: The person can answer "when did I last do a hair mask?" from the app without
  guessing.
- **SC-004**: The person still opens the app most nights after two weeks.
- **SC-005**: A new person can add their first routine and see it in Track within two minutes,
  without help.
- **SC-006**: After a gap of a week or more with nothing logged, the app asks at most one question
  before showing tonight's suggestion.

## Assumptions

- One person per phone; no accounts, sign-in or syncing in this version. The planned move to
  Vercel and Supabase (with "Import a log") is a separate feature with its own spec.
- Areas are face, chin and hair. Face and chin are skincare; hair is haircare.
- The app is in English, whatever the phone's language.
- There are no notifications; the only reminders live inside the app.
- Morning routines, sunscreen and anything beyond these rotations are out of scope.
- A first-time setup and a "doesn't replace medical advice" line wait until the app is shared with
  other people.
- Open questions from the brief that don't block this spec: whether the chin cream is used every
  night of the treatment, which hydrating mask replaces the nutrition mask, and updating the
  routine after the follow-up dermatologist visit. Each is a change to the owner's data, not to the
  rules.
