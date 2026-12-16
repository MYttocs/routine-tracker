# Contract: Saved Data and Export File

The app's only external interface is the data it saves on the phone and the file "Export my log"
produces. Both must stay readable by later versions: any change bumps the version, migrates the
old record and keeps the old copy as a backup.

## Saved record (localStorage key `routineTracker.v7`)

```json
{
  "version": 7,
  "routines": [
    { "id": "r-…", "name": "…", "nick": "…", "area": "face|chin|hair",
      "marker": "dot|ring|triangle|diamond|square|bar|plus|triangle-down|null",
      "paused": false,
      "rule": { "type": "nightly" } }
  ],
  "entries": [
    { "id": "…", "night": "YYYY-MM-DD", "routine": "slot|check|cycle", "kind": "used|skipped",
      "productId": "…|null", "product": "…|null", "nick": "…|null", "area": "face|chin|hair",
      "marker": "…|null", "loggedAt": "ISO date-time", "addedLater": false }
  ],
  "starts": { "<productId>": { "kind": "date|unsure", "lastUsed": "YYYY-MM-DD|null",
                               "answeredOn": "YYYY-MM-DD", "nick": "…", "area": "…" } },
  "answers": [
    { "id": "…", "productId": "…", "nights": ["YYYY-MM-DD"], "kind": "no|maybe",
      "answeredAt": "ISO date-time", "product": "…", "nick": "…", "area": "…" }
  ],
  "treatments": { "<productId>": { "startedOn": "YYYY-MM-DD", "keepGoing": false,
                                   "finishedOn": "YYYY-MM-DD|null" } }
}
```

Other rule shapes:

- `{ "type": "interval", "nights": 7, "careful": true }`
- `{ "type": "cycle", "uses": 3, "repeat": { "id", "name", "nick" }, "then": { "id", "name", "nick" } }`
- `{ "type": "treatment", "days": 30 }`

Rules the app checks on load: version 7; ids unique; markers unique; every entry, answer and
start has a valid date and area. A record that fails is never overwritten.

## Export file

```json
{ "app": "Routine Tracker", "exportedAt": "ISO date-time", "data": { …the saved record… } }
```

"Import a log" reads this format (spec 002). Since v16 the record is version 8, saved under
`routineTracker.v8`: the same as below except that entries have no `marker`. See
`specs/002-account-sync/contracts/import-file.md`.
