# Research: Account, Sync and Import a Log

Each decision below records what was chosen, why, and what else was considered.

## R1. Talk to Supabase with plain `fetch`, no client library

- **Decision**: `sync.js` calls Supabase's Auth (`/auth/v1/...`) and REST (`/rest/v1/...`)
  endpoints directly with `fetch`.
- **Rationale**: the app has no build step and no runtime dependencies. We need only five calls
  (send code, verify code, refresh session, read changed rows, save rows), about 150 lines. No
  third-party code runs inside the app, and nothing extra has to be cached for offline use.
- **Alternatives**: `supabase-js` from a CDN (adds an outside script the app depends on to start,
  and the service worker would have to cache another origin); a copy of `supabase-js` in the repo
  (about 100 KB we'd have to keep updated).

## R2. Sign in with a 6-digit code typed into the app

- **Decision**: email OTP. The app asks for the email (`POST /auth/v1/otp`, `create_user: true`),
  then the code (`POST /auth/v1/verify`, `type: "email"`). The "Magic Link" and "Confirm signup"
  email templates are changed to show `{{ .Token }}`.
- **Rationale**: a link in an email opens the web browser, not the app on the home screen, and the
  two keep separate storage, so a link would sign in the wrong copy (spec FR-006). Supabase only
  allows editing the email templates once a custom SMTP sender is set up, so the project sends
  through the owner's email account (for example Gmail with an app password).
- **Alternatives**: magic link (fails as above); password (one more thing to remember, and a
  reset flow to build).
- **Note**: Supabase's built-in email sender only sends to the project team's own addresses, a
  few emails an hour, and can't use edited templates. A personal email account (a few hundred a
  day) is enough for a close circle; a dedicated email service is needed before wider sharing.

## R3. One table per kind of item, with typed columns

- **Decision**: tables `routines`, `entries`, `answers`, `starts` and `treatments`, with a column
  for each field the app stores, `CHECK` constraints on areas, kinds and markers, and length
  limits on names. See [data-model.md](data-model.md).
- **Rationale**: matches the brief ("tables that match routines and log entries"), and typed
  columns make Constitution V enforceable by the database: there is no free-text column to put
  anything else in.
- **Alternatives**: one row per person holding the whole record as JSON (simplest, but every
  change re-sends everything, two devices overwrite each other, and the database can't check
  what's stored).

## R4. Sync by comparing with the last synced copy

- **Decision**: `sync.js` keeps, per account, a copy of every item as last saved online
  ("base") and a list of pending changes with the time each was made. After each save on the
  phone it compares the record with the base: new or different items become pending upserts,
  items missing from the record become pending deletes. A sync then:
  1. **pulls** rows changed online since the last pull (with a one-minute overlap, since applying
     a row twice changes nothing);
  2. for each pulled row: if the item has no pending change, it is applied to the phone (a
     deleted row removes the item); if it has one, the newer of the two (by `changed_at`) wins;
  3. **pushes** the remaining pending changes as upserts;
  4. on success, updates the base and clears those pending changes.
- **Rationale**: `rules.js` and `app.js` keep working on the same record as today; sync is a
  separate layer that never blocks logging (FR-011, FR-014). The phone stays the source of truth
  until a push succeeds. Deletes are kept as `deleted = true` rows so an undo reaches every device
  (FR-013).
- **Alternatives**: adding `updatedAt` and tombstones to every item in the saved record (touches
  every rule function and the export format); always downloading everything (a few years of log
  on every open).

## R5. "Most recent edit wins" enforced in the database too

- **Decision**: a `BEFORE UPDATE` trigger skips an update whose `changed_at` is older than the
  row's, and every insert or update sets `synced_at` to the server's clock (the pull cursor).
- **Rationale**: two devices can push in either order; the trigger keeps the newer edit even if
  the older one arrives last.

## R6. Routine order

- **Decision**: routines get a `position` (their index when pushed). Pulled routines are sorted
  by `position`, then id. `position` is not compared when looking for changes.
- **Rationale**: order matters (Settings list, and FR-003's "added first" tie rule). Deleting a
  routine doesn't renumber the others, but their relative order stays right.

## R7. Saved data version 8: entries lose `marker`

- **Decision**: `migrateV7` drops `marker` from every entry; `addEntry` stops writing it; the
  record moves to `routineTracker.v8` and the v7 copy is kept as a backup.
- **Rationale**: the owner decided in step 4 that entries don't need it. The app already draws
  past markers from the routine (so a changed marker shows on past days).

## R8. Import reuses the app's own loading and migrations

- **Decision**: `Rules.importData(current, fileText)` reads the export file, puts its `data` into
  an in-memory storage under the key for its version, and calls `loadData` on it, so any older
  export goes through the same migrations as the app's own saved data. The result is merged:
  routines, entries and answers whose ids aren't there yet are added; starts and treatments are
  added only for products that have none; an imported routine whose marker is taken gets the
  next free one. Nothing existing is changed. The merged record must pass `checkData` or nothing
  is saved.
- **Rationale**: one code path for old formats; importing twice changes nothing (FR-003).

## R9. Signing out clears the phone, including backups

- **Decision**: signing out (after the warning if anything is pending) saves an empty record
  under the current key and removes the older backup keys, the sync state and the session.
- **Rationale**: `loadData` would otherwise rebuild the log from a backup on the next start, and
  someone else using the phone shouldn't find the log. The data is safe in the account.

## R10. Testing without a real inbox

- **Decision**: the browser test intercepts requests to `*.supabase.co` (Chrome DevTools
  `Fetch` domain) and answers from a small fake that keeps rows per user. Row-level security is
  checked against the real database by `supabase/check-security.sql`, which the owner runs in the
  SQL Editor: it creates two throwaway users, tries every cross-account read and write, and
  deletes them.
- **Rationale**: no test-only switch in the app (a hidden "use another server" setting could be
  abused to capture sign-in codes), and the security check runs against the real rules.
