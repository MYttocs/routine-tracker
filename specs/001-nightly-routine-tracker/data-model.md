# Data Model: Nightly Routine Tracker

Everything is one record saved on the phone. The exact format is in
[contracts/saved-data.md](contracts/saved-data.md). This page describes the entities and their
rules.

## Routine

| Field | Meaning | Rules |
|---|---|---|
| id | Permanent identifier | Never changes; entries, answers and treatment plans point to it |
| name | Full name | Required, up to 60 letters; "Just the product name. Don't add health details." |
| nick | Short name for sentences | Up to 30 letters; defaults to the name |
| area | face, chin or hair | Fixed once created |
| marker | One of 8 shapes, or none | Unique across routines; none only when all 8 are taken |
| paused | Hidden from Track | History and treatment days keep going |
| rule | One of four types | Type fixed once created |

Rules:

- **Every night**: no settings.
- **Once every N nights, alone**: N from 2 to 60; careful mode on or off (off for new routines).
- **Cycle**: X uses (1 to 20) of one product, then 1 of another; each product has its own id and
  name.
- **Treatment**: N days (1 to 365).

## Entry

One thing logged for one night.

| Field | Meaning |
|---|---|
| night | The night it belongs to (before 4 am counts as the night before) |
| how | Tonight's sheet for an area, a checkbox, or a cycle |
| kind | Used or skipped |
| product, name, short name | Which product, with its names at the time |
| area | Face, chin or hair |
| logged at | Date and time it was logged |
| added later | Added from a past day in History |

Rules: one sheet entry per area per night; one checkbox entry per product per night. A skip is a
fact. No entry means unknown.

## Answer

| Kind | Saved |
|---|---|
| "Did you use X last night?" | The night, "No" or "Yes, or not sure", when it was answered, the product's name and area at the time |
| "When did you last use X?" | The date or "I don't remember", the day it was answered, the product's name and area |

## Treatment plan

For a treatment routine: its start date (day 1), whether the person chose "Keep going", and the
day it finished.

States: **not started** (no start date) → **upcoming** (start date ahead) → **active** (day X of
N; from day N it asks "Keep going" or "Treatment finished") → **finished**. Setting the start date
past the finish date starts it again. Clearing the start date returns it to not started.

## Planned for the Supabase step (not this feature)

- Drop the marker copied into each entry (no longer read since v12).
- Leave the older backup copies on the phone.
