# Tasks: Account, Sync and Import a Log

**Input**: Design documents from `specs/002-account-sync/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

Tests are part of the project's way of working ("Tested before it ships"), so each story has
test tasks.

## Phase 1: Setup

- [x] T001 Write the database script (tables, checks, `changed_at`/`synced_at` trigger, row-level security, grants) per data-model.md `routines`, `entries`, `answers`, `starts`, `treatments` and contracts/online-api.md in supabase/schema.sql
- [x] T002 [P] Write the cross-account security check with two throwaway users per contracts/online-api.md "Guarantees" in supabase/check-security.sql
- [x] T003 [P] Write the owner's setup steps (run both scripts, email templates with `{{ .Token }}`, Site URL) in supabase/README.md

## Phase 2: Foundational

- [x] T004 Move saved data to version 8: `migrateV7` drops entry `marker`, `addEntry` stops writing it, new key `routineTracker.v8`, v7 kept as backup (research R7) in rules.js
- [x] T005 Tests for the v8 migration and loading every older key in tests/rules.test.js

## Phase 3: User Story 1 - Import a log (P1)

**Goal**: an export file from any version adds only what's new.
**Independent test**: import into an empty app and into one with data; importing twice changes nothing.

- [x] T006 [US1] `importData(current, fileText)` returning `{ data, added }` per contracts/import-file.md and research R8 in rules.js
- [x] T007 [US1] Tests: empty import, merge, twice, marker clash, old versions, bad file in tests/rules.test.js
- [x] T008 [US1] Settings "Import a log" button, file picker, confirm sheet with counts (one main button), messages in index.html and app.js

## Phase 4: User Stories 2–4 - Sign in, sync, privacy (P1)

**Goal**: optional sign-in; changes saved online when possible; each person sees only their own rows.
**Independent test**: browser test with the fake database; security script on the real one.

- [x] T009 [US3] Pure sync logic: item ↔ row mapping, diff against base, apply pulled rows (newer `changed_at` wins), sort routines by `position` (data-model.md "Mapping" and "State changes") in sync.js
- [x] T010 [US3] Tests for mapping round-trip, diff, tombstones, conflicts and order in tests/rules.test.js
- [x] T011 [US2] Session: send code, verify, refresh, sign out (contracts/online-api.md "Sign in") in sync.js
- [x] T012 [US3] Online sync: pull pages since the cursor, push pending per table, save state; runs on open, return to the app, coming online and after each save; never throws into logging in sync.js
- [x] T013 [US2] Settings Account section: email → code → signed in; status line; plain buttons only in index.html, app.js and style.css
- [x] T014 [US3] Call sync after each save and on start; re-render when pulled changes arrive in app.js

## Phase 5: User Story 5 - Sign out (P2)

- [x] T015 [US5] Sign out: warn if anything is pending; then clear the record, backups, session and sync state (research R9) in app.js and sync.js

## Phase 6: Polish

- [x] T016 Version v16 in index.html, style.css, rules.js, app.js, sync.js and service-worker.js (add sync.js to the file set); update the version test in tests/rules.test.js
- [x] T017 [P] README: files table, account and sync section, import; spec 001's saved-data contract notes v8 in README.md and specs/001-nightly-routine-tracker/contracts/saved-data.md
- [x] T018 Browser test at iPhone size with the fake database: import, sign in, offline log, sync, undo across devices, sign out; no page errors
- [ ] T019 Run the automated checks, push to `main`, check the live files on Vercel and GitHub Pages match

## Dependencies

T001 → owner setup (outside the code). T004 → T006 → T008. T009 → T011 → T012 → T013/T014 → T015.
T016–T019 last. T002, T003 and T017 can run alongside.

## Implementation Strategy

MVP is US1 (import) plus sign-in and sync together, since the owner's switch to Vercel needs
import, and "keep it safe online" needs sync. Sign-out completes the step. Delete-my-account is
out of scope (spec Assumptions).
