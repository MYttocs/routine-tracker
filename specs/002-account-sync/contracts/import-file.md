# Contract: The File "Import a log" Reads

The same file "Export my log" makes (spec 001, `contracts/saved-data.md`):

```json
{ "app": "Routine Tracker", "exportedAt": "ISO date-time", "data": { "version": 5|6|7|8, … } }
```

- `app` must be `"Routine Tracker"` and `data.version` one the app knows (5 to 8). Anything else
  is "not a Routine Tracker export".
- `data` is read exactly like the app's own saved record of that version, through the same
  migrations, and must pass the same checks. A file that fails changes nothing.
- From now on "Export my log" writes version 8 (entries without `marker`). Files written by
  older versions keep importing.

What import adds to the current record:

| Item | Added when |
|---|---|
| Routine | no routine with that id exists; a marker already in use is replaced by the next free one |
| Entry, answer | no item with that id exists |
| "Last used" date, treatment plan | the product has none yet |

Nothing already in the app is changed or removed. The person sees the counts of what will be
added ("3 routines and 140 log entries") before confirming. If nothing is new, the app says
"Everything in this file is already in the app."
