# Implementation Plan: Account, Sync and Import a Log

**Branch**: `002-account-sync` (spec folder; work stays on `main`) | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-account-sync/spec.md`

## Summary

Add three things to the existing app without changing how logging works:

1. **Import a log** (P1): reads an "Export my log" file through the app's own migrations and adds
   only what's new.
2. **Optional sign-in** with a 6-digit email code, typed into the home-screen app.
3. **Sync**: a separate layer (`sync.js`) that compares the saved record with the last synced
   copy, pulls and pushes changes when online, and never blocks logging. The phone stays the
   source of truth until a push succeeds.

The database (five tables with row-level security) is created by a SQL script the owner runs
once in Supabase. Saved data moves to version 8 (entries lose `marker`).

## Technical Context

**Language/Version**: Plain HTML, CSS and JavaScript (ES2020), no build step

**Primary Dependencies**: None in the app. Supabase (hosted Postgres, Auth, REST) called with
`fetch` ([research R1](research.md)). Node.js and headless Chrome for tests

**Storage**: localStorage on the phone (`routineTracker.v8`, plus session and sync state);
Supabase Postgres online ([data-model.md](data-model.md))

**Testing**: `node tests/rules.test.js` (rules, migrations, import, sync logic) and the browser
test with a fake online database ([research R10](research.md))

**Target Platform**: iPhone Safari home-screen app (PWA); hosted on Vercel (and GitHub Pages
until the owner switches)

**Project Type**: Single-page mobile web app with a hosted backend

**Performance Goals**: Logging stays one tap and under five seconds, online or not (SC-003); a
change reaches another device within a minute (SC-004)

**Constraints**: Works fully offline; the publishable key is the only key in the app; no
outside scripts; the 375 px layout and one colored button per screen

**Scale/Scope**: A few people; each with a handful of routines and a few thousand entries

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Evidence |
|---|---|---|
| I. No streaks or guilt | Pass | Sync status is a calm line in Settings ("Not saved online yet"), never a blocking or blaming message |
| II. Decide from the log | Pass | Rules are unchanged; sync only moves items. Entries from two devices are both kept, nothing is invented |
| III. Skipped is a fact | Pass | No new questions about nights |
| IV. One colored button; shapes | Pass | Account and import controls are plain buttons; the import sheet has one main button. Imported routines keep unique markers (R8) |
| V. Nothing medical stored | Pass | Typed columns only, with length checks; no free-text column (R3). Email lives only in the auth system and the phone's session |
| Built for anyone | Pass | Sign-in is optional; empty start unchanged; nothing owner-specific |
| Data never lost | Pass | v8 migration keeps the v7 backup; sign-out warns about unsaved changes and the data stays in the account; import never deletes |
| Small steps, tested before shipping | Pass | Server setup, app release and the owner's switch are separate checks in [quickstart.md](quickstart.md) |

The "Current form" constraint ("no accounts until the planned move… in its own steps") is
satisfied: this is that step. Gate result: passes; re-checked after design with no change.

## Project Structure

### Documentation (this feature)

```text
specs/002-account-sync/
├── spec.md
├── plan.md              # This file
├── research.md          # R1–R10 decisions
├── data-model.md        # Phone keys and online tables
├── quickstart.md        # Setup and phone checks
├── contracts/
│   ├── online-api.md    # Auth and REST calls, database guarantees
│   └── import-file.md   # What "Import a log" reads and adds
├── checklists/requirements.md
└── tasks.md             # Next step
```

### Source Code (repository root)

```text
index.html          # + Account and Import sections in Settings; loads sync.js
style.css           # + small styles for the account section
rules.js            # + v8 migration, importData (pure); addEntry stops writing marker
sync.js             # NEW: pure sync logic (diff, apply pulled rows, row mapping) and the
                    #   online part (session, pull, push, schedule)
app.js              # + Settings: sign in/out, status, Import a log; sync after each save
service-worker.js   # + sync.js in the file set
supabase/
├── schema.sql          # NEW: tables, checks, triggers, row-level security, grants
├── check-security.sql  # NEW: cross-account checks with two throwaway users
└── README.md           # NEW: setup steps, including the email templates
tests/rules.test.js # + migration, import and sync tests
```

**Structure Decision**: keep rules pure in `rules.js`; put everything online in `sync.js`,
whose pure half is tested in Node like `rules.js`. `app.js` calls `Sync` after each save and
shows its status.

## Complexity Tracking

No constitution violations need justifying.
