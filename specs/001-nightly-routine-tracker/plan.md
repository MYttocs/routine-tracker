# Implementation Plan: Nightly Routine Tracker

**Branch**: `001-nightly-routine-tracker` (spec folder; work stays on `main`) | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-nightly-routine-tracker/spec.md`

## Summary

The app described by the spec is already built and live (v14). This plan records how it is built,
checks it against the constitution, and lists the gaps between the spec and the app so
`/speckit-tasks` can turn them into tasks:

1. **FR-003 (from the 2026-12-15 clarification)**: when two or more "once every N nights, alone"
   routines in one area are due, suggest the one waiting longest past its due night (ties: the one
   added first). Today the app suggests the one added first.
2. **Constitution IV**: Track can show more than one colored button when two or more treatments
   are not started yet (each has a rose or plum "Start today"). Track must keep at most one.
3. **Housekeeping**: a code comment still says treatments are "started manually"; the README and
   comments should match the spec's wording.

Nothing else in the spec is missing from the app. Hosting (Vercel) and the data move (Supabase,
"Import a log") are separate features with their own spec.

## Technical Context

**Language/Version**: Plain HTML, CSS and JavaScript (ES2020), no build step

**Primary Dependencies**: None at runtime. Node.js for the automated tests; headless Chrome for
the browser test

**Storage**: The browser's localStorage on the phone, one record under `routineTracker.v7`, with
older copies kept as backups (see [data-model.md](data-model.md))

**Testing**: `node tests/rules.test.js` (rules, 118 checks) plus a browser test that drives the
real app at iPhone size (70 steps)

**Target Platform**: iPhone Safari, added to the home screen (PWA with a service worker, works
offline); hosted on GitHub Pages

**Project Type**: Single-page mobile web app

**Performance Goals**: Logging in one tap and under five seconds (SC-001); the app opens
instantly from the home screen, offline

**Constraints**: Offline-capable; English only; 375 px wide screens with no sideways scrolling;
touch targets at least 44 px; data never lost on update

**Scale/Scope**: One person per phone; a handful of routines; a few years of nightly entries
(a few thousand records)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Evidence |
|---|---|---|
| I. No streaks or guilt | Pass | No streaks, counters or blame anywhere; missed nights have no marker |
| II. Decide from the log | Pass | Suggestions come from logged uses and answers only; unlogged nights are never counted as uses (v12) |
| III. Skipped is a fact | Pass | Skips are saved entries; the only questions are "When did you last use it?" (no entry at all) and careful mode's last-night question (only when due) |
| IV. One colored button; shapes | **Gap 2** | Every sheet has one primary button and markers differ by shape, but Track can show two "Start today" buttons at once |
| V. Nothing medical stored | Pass | Only names, settings, dates, times and answers; the Name field asks for no health details (v14) |
| Built for anyone | Pass | Empty start; no product names in wording or defaults |
| Data never lost | Pass | Each storage change migrates the log and keeps the older copy |

Gate result: passes, with Gap 2 listed as a task to fix. No violations need justifying.

## Project Structure

### Documentation (this feature)

```text
specs/001-nightly-routine-tracker/
├── spec.md              # The specification
├── plan.md              # This file
├── research.md          # Decisions behind the gaps
├── data-model.md        # What the app saves
├── quickstart.md        # How to check that it works
├── contracts/
│   └── saved-data.md    # The saved record and export file format
├── checklists/
│   └── requirements.md  # Spec quality checklist
└── tasks.md             # Next step (/speckit-tasks)
```

### Source Code (repository root)

```text
index.html          # The screens: Track, History, Settings, the sheet
style.css           # Look and feel: rose for skincare, plum for haircare, marker shapes
rules.js            # All rules, no screen code: suggestions, careful mode, cycles,
                    # treatments, markers, saving and migrations (global `Rules`)
app.js              # Builds the screens from the rules and handles taps
service-worker.js   # Offline copy and safe updates
manifest.json       # Home-screen app settings
icons/              # App icons
tests/
└── rules.test.js   # Automated checks for rules.js
```

**Structure Decision**: Keep the single-project layout. Rules stay in `rules.js` as pure functions
so they can be tested without a browser; `app.js` only reads them. Gap 1 is a change to
`rules.js` (`slotSuggestion`) with new tests; Gap 2 is a change to `app.js` (Track's treatment row).

## Complexity Tracking

No constitution violations need justifying.
