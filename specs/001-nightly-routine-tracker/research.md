# Research: Nightly Routine Tracker

No open technical questions remained in the plan. These are the decisions behind the gaps.

## 1. Which "alone" routine is suggested when several are due (FR-003)

- **Decision**: For each due routine in the area, find the night it became due: N nights after the
  later of its last confirmed use and its last possible use (a "Yes, or not sure" answer, or "I
  don't remember" on the start question). Suggest the one with the earliest such night, so the
  one waiting longest. Ties go to the routine added first (its order in Settings).
- **Rationale**: It is fair across different N values and predictable: the other routine stays
  due and is suggested the next night. It uses only what was logged or answered (Constitution II).
- **Alternatives considered**: First added (today's behavior; arbitrary, a new routine can wait
  forever behind an older one); ask the person each time (an extra question that doesn't prevent
  a risk, against Constitution III's "ask only when it changes tonight").

## 2. Several "Start today" buttons on Track (Constitution IV)

- **Decision**: "Start today" on Track uses the normal (uncolored) button style, the same as
  "Choose a start date". Track then has no colored button from treatments.
- **Rationale**: Track can hold any number of treatments not started yet, in both colors. Making
  all of them quiet keeps Track within one colored button and treats both choices equally.
- **Alternatives considered**: Color only the first one (inconsistent between rows); keep them
  colored (breaks Constitution IV).

## 3. Testing

- **Decision**: Every rule change gets checks in `tests/rules.test.js`. Screen changes are
  checked by the browser test at iPhone size, with screenshots, before pushing.
- **Rationale**: This is how every version since v1 shipped without losing data.
- **Note**: the browser test currently lives outside the repository, on the developer's machine.
  Moving it into `tests/` is worth doing before other people contribute, but isn't needed for
  this feature.
