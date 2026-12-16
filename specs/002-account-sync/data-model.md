# Data Model: Account, Sync and Import a Log

## On the phone

| Key | What it holds |
|---|---|
| `routineTracker.v8` | The saved record, as in spec 001 but version 8: entries have no `marker` |
| `routineTracker.v7` … `routineTracker.skincare.log` | Older copies, kept as backups; never sent online; removed on sign-out |
| `routineTracker.session` | Only when signed in: `{ accessToken, refreshToken, expiresAt, userId, email }` |
| `routineTracker.sync` | Only when signed in: `{ userId, cursor, base, pending }` (below) |

`routineTracker.sync`:

```json
{
  "userId": "uuid",
  "cursor": "ISO date-time | null",
  "base":    { "routines": { "<id>": "<item as JSON text>" }, "entries": {}, "answers": {},
               "starts": {}, "treatments": {} },
  "pending": { "routines": { "<id>": "<changedAt ISO>" }, "entries": {}, "answers": {},
               "starts": {}, "treatments": {} }
}
```

The email in `routineTracker.session` is shown in Settings only (FR-009).

## Online (Supabase, schema `public`)

Every table has:

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid | references `auth.users`, `ON DELETE CASCADE`; part of the primary key |
| `changed_at` | timestamptz | when the change was made on the device |
| `synced_at` | timestamptz | set by the server on every insert or update (pull cursor) |
| `deleted` | boolean | `true` once the item is undone or deleted |

Row-level security is on for every table: a person can select, insert and update only rows where
`user_id = auth.uid()`. No one can delete rows through the API (deletes are `deleted = true`).
`anon` has no access.

### `routines` (key `user_id, id`)

| Column | Type | Check |
|---|---|---|
| `id` | text | 1–64 chars |
| `position` | integer | ≥ 0 |
| `name` | text | 1–200 chars (the app allows 60; older data may be longer) |
| `nick` | text | 1–100 chars |
| `area` | text | `face`, `chin` or `hair` |
| `marker` | text, null | one of the 8 shapes |
| `paused` | boolean | |
| `rule` | jsonb | `type` is `nightly`, `interval`, `cycle` or `treatment` (shapes in spec 001's contract) |

### `entries` (key `user_id, id`)

| Column | Type | Check |
|---|---|---|
| `id` | text | |
| `night` | date | |
| `routine` | text | `slot`, `check` or `cycle` |
| `kind` | text | `used`, `skipped` or `unsure` |
| `product_id` | text, null | required when `kind = used` |
| `product`, `nick` | text, null | ≤ 200 / 100 chars; names as logged |
| `area` | text | `face`, `chin` or `hair` |
| `logged_at` | timestamptz | |
| `added_later` | boolean | |

### `answers` (key `user_id, id`)

`id`, `product_id`, `nights date[]`, `kind` (`no` or `maybe`), `answered_at timestamptz`,
`product`, `nick`, `area`.

### `starts` (key `user_id, product_id`)

`product_id`, `kind` (`date` or `unsure`), `last_used date` (required when `kind = date`),
`answered_on date`, `nick`, `area`.

### `treatments` (key `user_id, product_id`)

`product_id`, `started_on date`, `keep_going boolean`, `finished_on date` (null until finished).

## Mapping

Each item maps one-to-one between the phone (camelCase) and its row (snake_case), for example
`entry.loggedAt` ↔ `entries.logged_at`, `starts[productId]` ↔ a `starts` row. No field exists in
one place and not the other, except `position` (online only) and the sync columns.

## State changes

- **Pending → saved online**: after a successful push, the item's JSON goes into `base` and its
  pending mark is removed (if it hasn't changed again meanwhile).
- **Deleted**: an item in `base` that's no longer in the record is pushed with `deleted = true`
  and removed from `base`.
- **Pulled**: a row with no pending change replaces the item on the phone (or removes it if
  `deleted`); with a pending change, the newer `changed_at` wins.
