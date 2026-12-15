---
description: "Tasks to close the gaps between the spec and the live app (v14)"
---

# Tasks: Nightly Routine Tracker

**Input**: Design documents from `specs/001-nightly-routine-tracker/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/saved-data.md](contracts/saved-data.md)

**Tests**: Included. The constitution ("Tested before it ships") and research.md §3 require a
check for every rule change and a browser check for every screen change.

**Organization**: The app already covers the spec, so only the stories with gaps have tasks:
US1 (FR-003, which "alone" routine comes first) and US5 (Constitution IV on Track's treatment
rows). The other stories (US2, US3, US4, US6, US7) are built and covered by existing tests.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to

## Phase 1: Setup

- [x] T001 Bump the version string `routine-tracker-v14` to `routine-tracker-v15` in index.html, style.css, rules.js, app.js and service-worker.js (the version test in tests/rules.test.js checks they match)

## Phase 2: Foundational

No blocking prerequisites: storage format stays `routineTracker.v7` (contracts/saved-data.md), so
no migration is needed.

## Phase 3: User Story 1 - See and log tonight's product (Priority: P1) 🎯

**Goal**: When two or more "once every N nights, alone" routines in one area are due, suggest the
one waiting longest past its due night; ties go to the one added first (FR-003, research.md §1).

**Independent Test**: two "alone" routines on the face with different N, both due; the one that
became due earlier is suggested; after logging it, the other is suggested the next night.

### Tests for User Story 1

- [x] T002 [US1] Add checks in tests/rules.test.js for `slotSuggestion`: (a) two due routines with different N → the one that became due earlier wins; (b) tied → the one listed first in `routines` wins; (c) a routine whose last possible use ("Yes, or not sure" answer or "I don't remember" start) is later counts from that night; (d) after the winner is logged tonight, the other is suggested the next night; (e) a single due routine behaves as before

### Implementation for User Story 1

- [x] T003 [US1] In rules.js, add `dueSince(data, productId, night)`: N nights after the later of the last confirmed use and the last possible use (from `intervalStatus`'s `lastUsed` and `possible`), or the start answer's day when neither exists; see data-model.md Routine.rule (interval N)
- [x] T004 [US1] In rules.js, change `slotSuggestion` to pick, among the area's due interval products, the one with the earliest `dueSince`, keeping routine order for ties; update its comment
- [x] T005 [US1] Run `node tests/rules.test.js` and confirm all checks pass, including T002

**Checkpoint**: US1 works with several "alone" routines per area.

## Phase 4: User Story 5 - Follow a treatment of N days (Priority: P2)

**Goal**: Track never shows more than one colored button because of treatments (Constitution IV,
research.md §2).

**Independent Test**: two treatments not started (one skincare, one hair); Track shows "Start
today" and "Choose a start date" on each, none colored.

- [x] T006 [US5] In app.js `checkRow`, give "Start today" the normal button style instead of `'primary'`
- [x] T007 [US5] Add a browser step: two treatments not started → no colored button on Track; "Start today" still starts the treatment ("Day 1 of N")

**Checkpoint**: Track follows Constitution IV in every state.

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T008 [P] In rules.js, update the rule comment `{ type: 'treatment', days } N days, started manually` to say the start date is chosen by the person (data-model.md Treatment plan)
- [x] T009 [P] In README.md, describe the FR-003 tie rule under "Once every N nights, alone"
- [x] T010 Run the full browser test at iPhone size, check the screenshots, and confirm no page errors
- [x] T011 Commit, push to `main`, and confirm the live files match (quickstart.md)

## Dependencies & Execution Order

- T001 first (the version test fails until all files match).
- US1 (T002 → T003 → T004 → T005) and US5 (T006 → T007) are independent of each other.
- T008 and T009 can run any time; T010 needs T004 and T006; T011 is last.

## Parallel Example

```text
T006 (app.js) can run alongside T003–T004 (rules.js).
T008 (rules.js comment) and T009 (README.md) touch different places and can run together.
```

## Implementation Strategy

1. T001, then US1 (the rule change and its checks).
2. US5 (one button style and a browser step).
3. Polish, full browser test, push, verify live, then stop for a phone check.
