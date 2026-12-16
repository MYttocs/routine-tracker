# Contract: Calls to the Online Database

All calls go to the project URL with the header `apikey: <publishable key>`. Calls made while
signed in add `Authorization: Bearer <access token>`. The publishable key is public by design;
row-level security is what protects the data. The secret (service role) key is never used by the
app and never stored in the repo.

## Sign in

| Step | Call | Body | Result |
|---|---|---|---|
| Send a code | `POST /auth/v1/otp` | `{ "email", "create_user": true }` | 200; the email arrives with a 6-digit code |
| Check the code | `POST /auth/v1/verify` | `{ "type": "email", "email", "token" }` | `{ access_token, refresh_token, expires_at, user: { id, email } }` |
| Stay signed in | `POST /auth/v1/token?grant_type=refresh_token` | `{ "refresh_token" }` | a new session; done when the access token has under 5 minutes left |
| Sign out | `POST /auth/v1/logout` | | best effort; the phone is cleared either way |

Errors the app explains in plain words: wrong or expired code (400/403), too many emails (429),
no connection.

## Pull changes

`GET /rest/v1/<table>?select=*&synced_at=gte.<cursor − 1 minute>&order=synced_at.asc`, in pages
of 1000 (`limit`/`offset`), for `routines`, `entries`, `answers`, `starts` and `treatments`.
The first pull has no cursor and reads everything. The new cursor is the latest `synced_at` seen.

## Push changes

`POST /rest/v1/<table>?on_conflict=<key>` with `Prefer: resolution=merge-duplicates,
return=minimal` and an array of rows (keys: `user_id,id`, or `user_id,product_id` for `starts`
and `treatments`). Each row carries every column plus `user_id`, `changed_at` and `deleted`.
`synced_at` is set by the server.

A push is all-or-nothing per table. If it fails, the pending changes stay and the next sync tries
again.

## Guarantees from the database (checked by `supabase/check-security.sql`)

- A signed-in person can read, insert and update only rows with their own `user_id`.
- An insert or update with another `user_id` is refused.
- No one can delete rows through the API.
- Someone not signed in can't read or write anything.
- An update with an older `changed_at` than the stored row is ignored.
- Values outside the allowed areas, kinds, markers or lengths are refused.
