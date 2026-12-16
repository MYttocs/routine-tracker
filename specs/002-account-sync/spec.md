# Feature Specification: Account, Sync and Import a Log

**Feature Branch**: `002-account-sync` (spec folder only; work stays on `main`)

**Created**: 2026-12-15

**Status**: Draft

**Input**: The product brief (Dec 11, 2026), "Where the data lives", steps 2 and 3: "Email
sign-in, tables that match routines and log entries, and row-level security so each person sees
only their own rows. The app keeps working offline from the phone's copy, which stays the source
of truth until a sync succeeds." Plus "Import a log" from an "Export my log" file, so nothing is
lost. Written for any user.

Today each person's log lives only in one browser on one phone. Clearing the browser or changing
phones erases it, and the app's address is moving (from GitHub Pages to Vercel), which starts it
empty because a phone keeps data separately for each address. This feature gives each person a
private account, keeps their data safe online, and lets them bring an existing log with them.

## Clarifications

### Session 2026-12-15

- Q: Is signing in required to use the app? → A: No, it's optional. The app works on the phone
  alone, as today; signing in adds the online copy.
- Q: Should this step include "Delete my account and data"? → A: Not yet. It comes before the app
  is shared outside the owner's close circle, so those people can delete their data.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Bring my existing log to the new address (Priority: P1)

The person exports their log from the old address ("Export my log", already built), opens the
app at the new address and chooses "Import a log". Their routines, entries, answers and treatment
plans appear exactly as before, and tonight's suggestion is the same as it was at the old address.

**Why this priority**: the owner can't switch to the new address without it, and "data is never
lost" is a product constraint.

**Independent Test**: export from a copy with real data, import into an empty copy, and compare
Track, History and Settings side by side; tonight's suggestions must match.

**Acceptance Scenarios**:

1. **Given** an empty app, **When** the person imports an export file, **Then** every routine,
   entry, answer, "last used" date and treatment plan appears, and History shows the same names
   and times.
2. **Given** an app that already has data, **When** the person imports a file, **Then** items
   already there (same identity) are kept once, new items are added, and nothing already in the
   app is deleted or changed.
3. **Given** the same file imported twice, **Then** nothing is duplicated.
4. **Given** a file that isn't a Routine Tracker export, or is damaged, **When** the person
   imports it, **Then** the app says it can't read the file and changes nothing.
5. **Given** a file from an older version of the app, **When** imported, **Then** it is updated to
   the current format the same way the app updates its own saved data.
6. **Given** an import, **Then** the app shows a short summary first ("12 routines and 140 log
   entries") and adds them only after the person confirms.

---

### User Story 2 - Sign in with my email (Priority: P1)

The person opens Settings, chooses "Sign in", types their email and receives a short code by
email, which they type into the app. They stay signed in on that phone until they sign out.

**Why this priority**: an account is what lets the data live somewhere safer than one browser.

**Independent Test**: sign in on the phone's home-screen app with a real email and check that the
person stays signed in after closing and reopening the app.

**Acceptance Scenarios**:

1. **Given** the person is signed out, **When** they enter their email and then the code they
   received, **Then** they are signed in inside the same home-screen app (not in a separate
   browser tab).
2. **Given** a wrong or expired code, **Then** the app says so and lets them ask for a new one.
3. **Given** the person is signed in, **When** they close the app and reopen it days later,
   **Then** they are still signed in.
4. **Given** no account exists for that email, **Then** signing in creates one; there is no
   separate sign-up step.

---

### User Story 3 - My data is saved online and keeps working offline (Priority: P1)

Once signed in, everything the person logs or changes is saved to their account. The app keeps
working with no connection, using the phone's copy, and sends the changes when the connection
comes back.

**Why this priority**: this is the reason for the move; a lost phone or cleared browser should
no longer mean a lost log.

**Independent Test**: sign in, log tonight with the phone in airplane mode, turn the connection
back on, then sign in on a second device and see the entry there.

**Acceptance Scenarios**:

1. **Given** the person signs in for the first time on a phone that already has data, **Then**
   that data is saved to their account and nothing on the phone changes.
2. **Given** no connection, **When** the person logs, undoes or edits a routine, **Then** the app
   works exactly as it does today, and the change is sent when the connection returns.
3. **Given** a change that hasn't been saved online yet, **Then** the phone's copy is what the
   app uses; it is never replaced by an older online copy.
4. **Given** the person signs in on a second device, **Then** it shows the same routines and log
   within a minute of opening with a connection.
5. **Given** both devices logged different things while offline, **When** both reconnect,
   **Then** both entries are kept. An undo on one device removes the entry on the other.
6. **Given** the same routine was edited on two devices, **Then** the most recent edit wins.
7. **Given** saving online keeps failing, **Then** the app keeps working from the phone and shows
   a quiet "Not saved online yet" in Settings, never a blocking message.

---

### User Story 4 - Only I can see my data (Priority: P1)

Each person sees and changes only their own routines and log. No one else, signed in or not, can
read or change them.

**Why this priority**: the app holds personal routines, and it will later be shared with other
people.

**Independent Test**: with two test accounts, try to read and change the other account's rows
directly; every attempt must fail.

**Acceptance Scenarios**:

1. **Given** two accounts, **When** one tries to read, add, change or delete the other's data in
   any way, **Then** it fails.
2. **Given** someone who isn't signed in, **Then** they can't read or change anyone's data.

---

### User Story 5 - Sign out (Priority: P2)

The person signs out from Settings, for example before giving the phone to someone else.

**Why this priority**: needed for a shared or replaced phone, but not for daily use.

**Acceptance Scenarios**:

1. **Given** everything is saved online, **When** the person signs out, **Then** the app removes
   their data from this phone and opens empty.
2. **Given** some changes aren't saved online yet, **When** they choose "Sign out", **Then** the
   app warns that those changes would be lost and lets them cancel.
3. **Given** they sign in again, **Then** their data comes back from their account.

---

### Edge Cases

- **Using the app without an account**: everything works as today, on the phone only, including
  "Import a log". Nothing is sent online until the person signs in.
- **Signing in on a phone that has data, into an account that also has data**: both are combined
  the same way as two devices (FR-013); nothing on either side is deleted.
- **Importing while signed in**: imported items are saved online like any other change.
- **A file exported before the marker change**: entries keep their routine; the old per-entry
  marker is ignored.
- **The old backup copies** (older saved versions kept on the phone): they stay on the phone and
  are never sent online or imported. Signing out removes them along with the current copy.
- **Email code arrives late or not at all**: the person can ask for a new code after a short wait.
- **Signed in on a new phone with an empty copy**: the account's data appears; nothing is asked.
- **Night boundary across devices**: "tonight" is worked out on each device the same way as today
  (anything before 4 am counts for the night before), using the time each entry was logged.
- **The app updates while changes are waiting to be saved online**: they are kept and sent later.

## Requirements *(mandatory)*

### Functional Requirements

**Import a log**

- **FR-001**: Settings MUST offer "Import a log", which reads a file made by "Export my log" from
  this or any older version of the app.
- **FR-002**: Before adding anything, the app MUST show what the file contains (counts of
  routines and log entries) and add it only after the person confirms.
- **FR-003**: Import MUST add only what isn't already in the app (matched by identity), and MUST
  NOT delete or change anything already there. Importing the same file twice MUST change nothing
  the second time.
- **FR-004**: A file that can't be read MUST leave the app unchanged and say so in plain words.
- **FR-005**: Imported history MUST keep the product names and times exactly as they were logged.

**Account**

- **FR-005a**: Signing in MUST be optional. Without an account, the app MUST work exactly as it
  does today, on the phone only.
- **FR-006**: People MUST be able to sign in with their email and a one-time code sent to it,
  without leaving the home-screen app. The first sign-in creates the account.
- **FR-007**: The app MUST keep the person signed in until they sign out.
- **FR-008**: Signing out MUST remove the person's data from that device, after warning them if
  any changes aren't saved online yet.
- **FR-009**: The email address MUST be used only for signing in. It MUST NOT appear in the log,
  in exports, or anywhere other than Settings.

**Saving online**

- **FR-010**: When signed in, every change (log, undo, added-later entry, answer, routine edit,
  pause, delete, treatment start or finish) MUST be saved to the person's account.
- **FR-011**: The app MUST work fully offline from the phone's copy, which stays the source of
  truth until a save online succeeds. An older online copy MUST NEVER overwrite newer changes on
  the phone.
- **FR-012**: Changes made offline MUST be sent automatically when the connection returns,
  without the person doing anything.
- **FR-013**: Entries logged on different devices MUST all be kept; an undo MUST remove the entry
  everywhere; for the same routine edited in two places, the most recent edit MUST win.
- **FR-014**: Problems saving online MUST never block logging. Settings MUST show whether
  everything is saved online, in a calm way (Constitution I: no warnings that blame).

**Privacy and what is stored**

- **FR-015**: Each person MUST be able to read and change only their own data; anyone else,
  signed in or not, MUST be refused.
- **FR-016**: Online, the app MUST store only routine names, routine settings, log dates and
  times, the person's answers and treatment dates (Constitution V). Nothing medical.
- **FR-017**: Log entries MUST NOT store their own marker; the marker always comes from the
  routine. The older backup copies on the phone MUST NOT be sent online.

### Key Entities

- **Account**: one person, identified by their email; owns everything below. The email is not
  part of any routine or entry.
- **Routine**: as in spec 001 (name, short name, area, marker, paused, rule), now belonging to
  one account.
- **Entry**: as in spec 001, without its own marker, belonging to one account.
- **Answer**, **"last used" date** and **Treatment plan**: as in spec 001, belonging to one
  account.
- **Export file**: the file "Export my log" makes; "Import a log" reads it.
- **Pending change**: something changed on the phone that hasn't been saved online yet.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The owner moves their whole log to the new address with no lost or duplicated
  entries, checked by comparing History for every logged night before and after.
- **SC-002**: Signing in takes under two minutes, from tapping "Sign in" to being signed in.
- **SC-003**: Logging still takes one tap and under five seconds, with or without a connection.
- **SC-004**: An entry logged offline appears on a second signed-in device within one minute of
  both being online.
- **SC-005**: In a test with two accounts, 100% of attempts to read or change the other
  account's data are refused.
- **SC-006**: Over two weeks of use, no entry is lost because of syncing.

## Assumptions

- The sign-in code is typed into the app rather than tapping a link, because a link in an email
  opens the web browser, not the app on the home screen, and the two keep separate data.
- One account per person. Several devices can use the same account.
- Sign-in emails are sent through the owner's own email account, because the online service only
  lets the email text be changed (to show the code) when its own sender isn't used. That is
  enough for a close circle; sending to many people would need a dedicated email service.
- The phone's existing data format and the export file format stay readable (spec 001,
  contracts/saved-data.md); the export format may gain a version bump but old files must import.
- Push notifications, sharing data between people and a web dashboard are out of scope.
- "Delete my account and data" is out of scope for this step. It MUST be built before the app is
  shared outside the owner's close circle.
- The constitution's "Current form" line (no accounts until the move) is satisfied by this being
  that planned move; updating its wording is the owner's call.
