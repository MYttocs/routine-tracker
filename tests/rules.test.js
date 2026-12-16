// Checks every rule from the product brief. Run with: node tests/rules.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../rules.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failed++;
    console.log(`  FAIL ${name}\n       ${err.message}`);
  }
}

// Local time helper: at(5, 22) = Dec 5 2026, 22:00
const at = (day, hour, min = 0) => new Date(2026, 11, day, hour, min);
const night = (day) => R.dateStr(new Date(2026, 11, day));

// The app starts with no routines. Most tests use the owner's routines as an
// example: they're one person's data, not something built into the app.
const MINE = [
  { id: 'serum', name: 'Dr. Reju-All Advanced Retino-Mela serum', nick: 'serum',
    area: 'face', marker: 'ring', paused: false, rule: { type: 'nightly' } },
  { id: 'cosrx', name: 'COSRX BHA Blackhead Power Liquid', nick: 'COSRX',
    area: 'face', marker: 'dot', paused: false, rule: { type: 'interval', nights: 7, careful: true } },
  { id: 'chin-cream', name: 'Chin cream', nick: 'chin cream',
    area: 'chin', marker: 'triangle', paused: false, rule: { type: 'treatment', days: 30 } },
  { id: 'hair-masks', name: 'Hair masks', nick: 'hair mask', area: 'hair', marker: 'diamond', paused: false,
    rule: { type: 'cycle', uses: 3,
      repeat: { id: 'mask-moisture', name: 'Garnier Fructis Hair Food Avocado Mask', nick: 'avocado mask' },
      then: { id: 'mask-repair', name: 'Yellow Reparative Mask', nick: 'repair mask' } } },
];
const mine = () => ({ ...R.emptyData(), routines: JSON.parse(JSON.stringify(MINE)) });

// Adds [day, product id or 'skipped'] rows.
function log(rows, data = mine()) {
  rows.forEach(([day, what], i) => {
    const fields = what === 'skipped' ? { kind: 'skipped' } : { kind: 'used', productId: what };
    data = R.addEntry(data, { ...fields, night: night(day), now: at(day, 22, i) });
  });
  return data;
}

// Started on Dec 1 with the COSRX on Nov 10, then the given rows.
const start = (rows = [], answer = { kind: 'date', lastUsed: '2026-11-10' }, day = 1) =>
  log(rows, R.setStart(mine(), { productId: 'cosrx', now: at(day, 12), ...answer }));

const serum = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, 'serum']);
const suggested = (data, day) => R.slotSuggestion(data, 'face', night(day)).id;
const status = (data, day) => R.intervalStatus(data, 'cosrx', night(day));
const answer = (data, days, kind, day) =>
  R.addAnswer(data, { productId: 'cosrx', nights: days.map(night), kind, now: at(day, 21) });

console.log('Nights');
test('3 am counts as the night before', () => assert.equal(R.nightOf(at(6, 3, 59)), night(5)));
test('4 am starts a new day', () => assert.equal(R.nightOf(at(6, 4)), night(6)));
test('10 pm is that night', () => assert.equal(R.nightOf(at(5, 22)), night(5)));
test('evening window is 7 pm to 4 am', () => {
  assert.equal(R.isEvening(at(5, 18, 59)), false);
  assert.equal(R.isEvening(at(5, 19)), true);
  assert.equal(R.isEvening(at(6, 3, 59)), true);
  assert.equal(R.isEvening(at(6, 4)), false);
});

console.log('COSRX once every 7 nights');
test('serum on nights 1 to 6, COSRX on night 7', () => {
  const d = start([[1, 'cosrx'], ...serum(2, 7)]);
  for (let day = 2; day <= 7; day++) assert.equal(suggested(d, day), 'serum');
  assert.equal(suggested(d, 8), 'cosrx');
});
test('COSRX stays due after a skip or a serum night, until it is logged', () => {
  let d = start([[1, 'cosrx'], ...serum(2, 7), [8, 'skipped']]);
  assert.equal(suggested(d, 9), 'cosrx');
  d = log([[9, 'serum']], d);
  assert.equal(suggested(d, 10), 'cosrx');
  d = log([[10, 'cosrx']], d);
  assert.equal(suggested(d, 11), 'serum');
  d = log(serum(11, 16), d);
  assert.equal(suggested(d, 16), 'serum');
  assert.equal(suggested(d, 17), 'cosrx');
});
test('a skipped night never changes the suggestion or forces a rest night', () => {
  const d = start([[1, 'cosrx'], [2, 'skipped'], [3, 'skipped'], [4, 'skipped'], [5, 'skipped']]);
  assert.equal(suggested(d, 6), 'serum');
  assert.equal(status(d, 6).possible, null);
});
test('logging it early anyway restarts the count', () => {
  const d = start([[1, 'cosrx'], [2, 'serum'], [3, 'serum'], [4, 'cosrx'], ...serum(5, 10)]);
  assert.equal(suggested(d, 8), 'serum');
  assert.equal(suggested(d, 10), 'serum');
  assert.equal(suggested(d, 11), 'cosrx');
});
test('undo brings the earlier count back', () => {
  let d = start([[1, 'cosrx'], ...serum(2, 7), [8, 'cosrx']]);
  d = R.removeEntry(d, R.slotEntryFor(d, 'face', night(8)).id);
  assert.equal(suggested(d, 8), 'cosrx');
});
test('a forgotten COSRX added later updates the count', () => {
  let d = start([...serum(1, 3), ...serum(5, 7)]);
  assert.equal(suggested(d, 8), 'cosrx');
  d = R.addEntry(d, { kind: 'used', productId: 'cosrx', night: night(4), now: at(8, 12), addedLater: true });
  assert.equal(suggested(d, 8), 'serum');
  assert.equal(status(d, 8).lastUsed, night(4));
});
test('the number of nights comes from the saved data', () => {
  const d = start([[1, 'cosrx'], ...serum(2, 4)]);
  const routines = d.routines.map((r) => (r.id === 'cosrx' ? { ...r, name: 'New', rule: { type: 'interval', nights: 3 } } : r));
  assert.equal(suggested({ ...d, routines }, 3), 'serum');
  assert.equal(suggested({ ...d, routines }, 4), 'cosrx');
});

console.log('First open: when did you last use the COSRX?');
test('COSRX in the log: no question. Nov 29 -> serum until Dec 5, due Dec 6', () => {
  let d = log([[-1, 'cosrx']]); // Nov 29
  assert.equal(night(-1), '2026-11-29');
  assert.deepEqual(R.openingSheet(d, at(0, 21)), { kind: 'tonight', area: 'face' }); // Nov 30
  assert.equal(R.openingSheet(d, at(1, 10)), null);
  assert.deepEqual(R.openingSheet(d, at(1, 21)), { kind: 'tonight', area: 'face' });
  d = log(serum(0, 5), d);
  for (let day = 0; day <= 5; day++) assert.equal(suggested(d, day), 'serum');
  assert.equal(suggested(d, 6), 'cosrx');
});
test('COSRX in the log: an unlogged last night is asked about, never assumed', () => {
  const d = log([[-1, 'cosrx'], ...serum(0, 4)]); // Dec 5 missing
  assert.equal(R.openingSheet(d, at(6, 21)).kind, 'ask');
  assert.equal(suggested(d, 6), 'serum');
  const gap = log([[-20, 'cosrx']]);
  assert.equal(status(gap, 1).possible, null);
  assert.deepEqual(status(gap, 1).ask, [night(0)]);
});
test('the question is skipped even if the only COSRX is tonight\'s', () => {
  const d = log([[1, 'cosrx']]);
  assert.equal(R.openingSheet(d, at(1, 22)), null);
  assert.equal(R.openingSheet(R.removeEntry(d, d.entries[0].id), at(1, 22)).kind, 'start');
});
test('an earlier "Not sure" or "long ago" is ignored if the COSRX was already logged', () => {
  for (const kind of ['unsure', 'long-ago']) {
    const d = { ...log([[-1, 'cosrx'], ...serum(0, 5)]),
      starts: { cosrx: { kind, lastUsed: null, answeredOn: night(0) } } };
    assert.equal(R.startFor(d, 'cosrx'), null);
    assert.equal(suggested(d, 5), 'serum');
    assert.equal(suggested(d, 6), 'cosrx');
  }
});
test('a later date saved before still counts', () => {
  const d = start(serum(1, 6), { kind: 'date', lastUsed: night(0) });
  const both = log([[-5, 'cosrx']], d);
  assert.equal(status(both, 6).lastUsed, night(0));
  assert.equal(suggested(both, 6), 'serum');
});
test('an old COSRX added after "I don\'t remember" doesn\'t shorten the wait', () => {
  let d = start(serum(1, 7), { kind: 'unsure' });
  d = R.addEntry(d, { kind: 'used', productId: 'cosrx', night: night(-12), now: at(1, 13), addedLater: true });
  assert.equal(suggested(d, 7), 'serum');
  assert.equal(suggested(d, 8), 'cosrx');
});
test('no COSRX in the log: asks at any time of day, serum until answered', () => {
  const d = log([[-3, 'serum'], [-2, 'skipped']]);
  assert.deepEqual(R.openingSheet(d, at(1, 10)), { kind: 'start', productId: 'cosrx' });
  assert.deepEqual(R.openingSheet(d, at(1, 22)), { kind: 'start', productId: 'cosrx' });
  assert.equal(suggested(d, 1), 'serum');
});
test('a date starts the 7-night count', () => {
  const d = start(serum(1, 4), { kind: 'date', lastUsed: night(-2) });
  assert.equal(suggested(d, 4), 'serum');
  assert.equal(suggested(d, 5), 'cosrx');
});
test('a later COSRX in the log counts instead of an earlier date', () => {
  const before = log([[-2, 'cosrx'], [-1, 'serum'], [0, 'serum']]);
  const d = R.setStart(before, { productId: 'cosrx', now: at(1, 12), kind: 'date', lastUsed: night(-10) });
  assert.equal(status(d, 1).lastUsed, night(-2));
  assert.equal(suggested(d, 1), 'serum');
});
test('a date 7 or more nights ago makes it due now', () => assert.equal(suggested(start(), 1), 'cosrx'));
test('"More than a week ago / never" can no longer be saved', () => {
  assert.throws(() => start([], { kind: 'long-ago' }));
});
test('"I don\'t remember" waits 7 nights from the day it was answered', () => {
  const d = start(serum(1, 7), { kind: 'unsure' });
  assert.equal(suggested(d, 1), 'serum');
  assert.equal(suggested(d, 7), 'serum');
  assert.equal(status(d, 7).possible.reason, 'unsure');
  assert.equal(suggested(d, 8), 'cosrx');
});
test('only accepts a real date up to last night', () => {
  for (const lastUsed of [night(1), night(5), '', '2026-02-31', null]) {
    assert.throws(() => start([], { kind: 'date', lastUsed }));
  }
  assert.equal(start([], { kind: 'date', lastUsed: night(0) }).starts.cosrx.lastUsed, night(0));
});
test('unlogged nights before the answer (the trip) are covered by it', () => {
  const d = R.setStart(log([[-15, 'cosrx']]), { productId: 'cosrx', kind: 'date', lastUsed: night(-15), now: at(1, 12) });
  assert.equal(suggested(d, 1), 'cosrx');
  assert.deepEqual(R.openingSheet(d, at(1, 21)), { kind: 'tonight', area: 'face' });
});
test('undoing the answer asks again', () => {
  assert.equal(R.openingSheet(R.removeStart(start(), 'cosrx'), at(1, 12)).kind, 'start');
});
test('the starting answer adds no entry', () => assert.equal(start().entries.length, 0));

console.log('Did you use the COSRX last night?');
const dueWithHole = () => start([[1, 'cosrx'], ...serum(2, 7), [8, 'skipped']]); // Dec 9 missing
test('asks when the COSRX is due and last night has no entry, day or evening', () => {
  const expected = { kind: 'ask', productId: 'cosrx', nights: [night(9)] };
  assert.deepEqual(R.openingSheet(dueWithHole(), at(10, 10)), expected);
  assert.deepEqual(R.openingSheet(dueWithHole(), at(10, 21)), expected);
});
test('until it is answered, the suggestion is the serum', () => assert.equal(suggested(dueWithHole(), 10), 'serum'));
test('asks nothing when the COSRX is not due', () => {
  const d = start([[1, 'cosrx'], [2, 'serum']]); // Dec 3 missing
  assert.deepEqual(R.openingSheet(d, at(4, 21)), { kind: 'tonight', area: 'face' });
  assert.equal(R.openingSheet(d, at(4, 10)), null);
  assert.equal(suggested(d, 4), 'serum');
});
test('asks nothing once tonight is logged', () => {
  assert.equal(R.openingSheet(log([[10, 'serum']], dueWithHole()), at(10, 22)), null);
});
test('asks nothing when last night was skipped', () => {
  const d = log([[9, 'skipped']], dueWithHole());
  assert.deepEqual(R.openingSheet(d, at(10, 21)), { kind: 'tonight', area: 'face' });
  assert.equal(suggested(d, 10), 'cosrx');
});
test('"No" suggests the COSRX tonight, without saving a skip', () => {
  const d = answer(dueWithHole(), [9], 'no', 10);
  assert.equal(suggested(d, 10), 'cosrx');
  assert.deepEqual(R.openingSheet(d, at(10, 21)), { kind: 'tonight', area: 'face' });
  assert.equal(R.slotEntryFor(d, 'face', night(9)), null);
});
test('"Yes, or not sure" waits 7 nights from last night, not until tomorrow', () => {
  const d = log(serum(10, 15), answer(dueWithHole(), [9], 'maybe', 10));
  assert.equal(suggested(d, 10), 'serum');
  assert.equal(suggested(d, 11), 'serum');
  assert.equal(suggested(d, 15), 'serum');
  assert.equal(suggested(d, 16), 'cosrx');
  assert.equal(R.slotEntryFor(d, 'face', night(9)), null);
});
test('a real entry for that night replaces the answer', () => {
  let d = answer(dueWithHole(), [9], 'maybe', 10);
  assert.equal(R.answersForNight(d, night(9)).length, 1);
  d = log([[9, 'serum']], d);
  assert.equal(R.answersForNight(d, night(9)).length, 0);
  assert.equal(suggested(d, 10), 'cosrx');
});
test('undoing the answer asks again', () => {
  const d = answer(dueWithHole(), [9], 'maybe', 10);
  assert.equal(R.openingSheet(R.removeAnswer(d, d.answers[0].id), at(10, 21)).kind, 'ask');
});
test('the answer saves the name, so renaming the routine never changes it', () => {
  let d = answer(dueWithHole(), [9], 'no', 10);
  assert.deepEqual([d.answers[0].product, d.answers[0].nick, d.answers[0].area],
    ['COSRX BHA Blackhead Power Liquid', 'COSRX', 'face']);
  d = R.deleteRoutine(R.editRoutine(d, 'cosrx', { name: 'BHA', nick: 'BHA' }), 'cosrx');
  assert.equal(R.answersForNight(d, night(9))[0].nick, 'COSRX');
  const started = start();
  assert.deepEqual([started.starts.cosrx.nick, started.starts.cosrx.area], ['COSRX', 'face']);
});

console.log('Gaps: only last night is asked about, nothing is assumed');
test('two missing nights: asks only about last night', () => {
  const d = dueWithHole(); // Dec 9 and 10 missing
  assert.deepEqual(R.openingSheet(d, at(11, 21)), { kind: 'ask', productId: 'cosrx', nights: [night(10)] });
  assert.equal(suggested(answer(d, [10], 'no', 11), 11), 'cosrx');
  const maybe = log(serum(11, 16), answer(d, [10], 'maybe', 11));
  assert.equal(suggested(maybe, 16), 'serum');
  assert.equal(suggested(maybe, 17), 'cosrx');
});
test('3 or more missing nights: still only the question about last night', () => {
  const d = dueWithHole(); // Dec 9, 10 and 11 missing
  assert.deepEqual(R.openingSheet(d, at(12, 21)), { kind: 'ask', productId: 'cosrx', nights: [night(11)] });
  assert.equal(status(d, 12).possible, null);
  assert.equal(suggested(answer(d, [11], 'no', 12), 12), 'cosrx');
});
test('a week of travel: picks up from the last real entry', () => {
  const d = start([[1, 'cosrx'], [2, 'serum']]); // Dec 3 to 9 missing
  assert.deepEqual(status(d, 10).ask, [night(9)]);
  assert.equal(suggested(answer(d, [9], 'no', 10), 10), 'cosrx');
});
test('missing nights while the COSRX was not due change nothing', () => {
  const d = start([[1, 'cosrx'], [2, 'serum'], ...serum(6, 11)]); // Dec 3 to 5 missing
  assert.equal(suggested(d, 7), 'serum');
  assert.equal(suggested(d, 8), 'cosrx');
});
test('hair masks and chin cream don\'t tell anything about the face', () => {
  const d = log([[9, 'mask-moisture'], [9, 'chin-cream']], R.startTreatment(dueWithHole(), 'chin-cream', at(1, 12)));
  assert.deepEqual(status(d, 10).ask, [night(9)]);
});

console.log('Careful mode off');
const relaxed = (d) => R.editRoutine(d, 'cosrx', { careful: false });
test('asks nothing and goes on from the last logged entry', () => {
  const d = relaxed(dueWithHole()); // Dec 9 missing
  assert.equal(R.openingSheet(d, at(10, 10)), null);
  assert.deepEqual(R.openingSheet(d, at(10, 21)), { kind: 'tonight', area: 'face' });
  assert.equal(suggested(d, 10), 'cosrx');
  assert.equal(suggested(relaxed(start([[1, 'cosrx'], [2, 'serum']])), 10), 'cosrx');
});
test('still never due within N nights of the last logged use', () => {
  const d = relaxed(start([[1, 'cosrx']]));
  assert.equal(suggested(d, 7), 'serum');
  assert.equal(suggested(d, 8), 'cosrx');
});
test('"When did you last use it?" is still asked when it isn\'t in the log', () => {
  assert.equal(R.openingSheet(relaxed(mine()), at(1, 12)).kind, 'start');
});

test('never due within 7 nights of a confirmed or possible COSRX, in 3,000 random logs', () => {
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let run = 0; run < 3000; run++) {
    let d = start();
    const risky = [];
    for (let day = 1; day <= 30; day++) {
      const opening = R.openingSheet(d, at(day, 21));
      if (random() < 0.45) continue;
      if (opening.kind === 'ask') {
        const kind = random() < 0.5 ? 'no' : 'maybe';
        d = answer(d, opening.nights.map((n) => R.parseNight(n).getDate()), kind, day);
        if (kind === 'maybe') risky.push(day - 1);
      }
      const pick = suggested(d, day);
      if (pick === 'cosrx') {
        risky.forEach((r) => assert.ok(day - r >= 7, `run ${run}: Dec ${r} then Dec ${day}`));
      }
      const r = random();
      const used = r < 0.2 ? 'skipped' : r < 0.25 ? 'cosrx' : pick;
      if (used === 'cosrx') risky.push(day);
      d = log([[day, used]], d);
    }
  }
});

console.log('Logging');
test('too early tonight is known, for the warning', () => {
  const s = status(start([[1, 'cosrx'], [2, 'serum'], [3, 'serum']]), 4);
  assert.equal(s.due, false);
  assert.equal(s.lastUsed, night(1));
});
test('a past COSRX is checked before and after', () => {
  const d = start([[1, 'cosrx'], [12, 'cosrx']]);
  assert.equal(R.nearbyUse(d, 'cosrx', night(5)), night(1));
  assert.equal(R.nearbyUse(d, 'cosrx', night(8)), night(12));
  assert.equal(R.nearbyUse(d, 'cosrx', night(19)), null);
  assert.equal(R.nearbyUse(d, 'serum', night(2)), null);
});
test('logging the starting date itself gives no warning', () => {
  const d = start([], { kind: 'date', lastUsed: night(-3) });
  assert.equal(R.nearbyUse(d, 'cosrx', night(-3)), null);
  assert.equal(R.nearbyUse(d, 'cosrx', night(-4)), night(-3));
});
test('serum two nights in a row is normal', () => {
  assert.equal(suggested(start([[1, 'cosrx'], [2, 'serum']]), 3), 'serum');
});
test('only one face entry per night', () => {
  assert.throws(() => log([[5, 'cosrx'], [5, 'skipped']]));
});
test('undo removes only that entry', () => {
  const d = log([[5, 'cosrx'], [5, 'mask-moisture']]);
  assert.deepEqual(R.removeEntry(d, d.entries[0].id).entries, [d.entries[1]]);
});

console.log('Chin cream');
const chin = (d, day) => R.treatmentStatus(d, 'chin-cream', night(day));
test('starts as not started', () => assert.equal(chin(mine(), 1).state, 'notStarted'));
test('the day it is started is day 1, and missed nights still count', () => {
  const d = R.startTreatment(mine(), 'chin-cream', at(1, 12));
  assert.equal(chin(d, 1).day, 1);
  assert.equal(chin(d, 9).day, 9);
  assert.throws(() => R.startTreatment(d, 'chin-cream', at(2, 12)));
});
test('started at 2 am counts for the evening before', () => {
  assert.equal(R.startTreatment(mine(), 'chin-cream', at(2, 2)).treatments['chin-cream'].startedOn, night(1));
});
test('logged on its own, in any order, on COSRX and skipped nights too', () => {
  const d = log([[1, 'chin-cream'], [1, 'cosrx'], [2, 'skipped'], [2, 'chin-cream']]);
  assert.equal(d.entries.length, 4);
  assert.throws(() => log([[1, 'chin-cream']], d));
});
test('chin cream alone does not answer for the face', () => {
  const d = log([[1, 'chin-cream']], start());
  assert.deepEqual(R.openingSheet(d, at(1, 22)), { kind: 'tonight', area: 'face' });
});
test('from day 30 it asks, but never ends by itself', () => {
  const d = R.startTreatment(mine(), 'chin-cream', at(1, 12));
  assert.equal(chin(d, 29).checkIn, false);
  assert.equal(chin(d, 30).checkIn, true);
  assert.deepEqual([chin(d, 40).state, chin(d, 40).checkIn, chin(d, 40).day], ['active', true, 40]);
});
test('"Keep going" keeps counting past 30', () => {
  let d = R.startTreatment(mine(), 'chin-cream', at(1, 12));
  d = R.keepTreatmentGoing(d, 'chin-cream');
  assert.deepEqual([chin(d, 31).state, chin(d, 31).checkIn, chin(d, 31).day], ['active', false, 31]);
});
test('"Treatment finished" ends it and keeps the history', () => {
  let d = R.startTreatment(mine(), 'chin-cream', at(1, 12));
  d = R.finishTreatment(log([[1, 'chin-cream']], d), 'chin-cream', at(30, 12));
  assert.equal(chin(d, 31).state, 'finished');
  assert.equal(d.entries.length, 1);
  assert.deepEqual([0, 1, 30, 31].map((n) => R.treatmentCovers(d, 'chin-cream', night(n))), [false, true, true, false]);
});
test('a wrong tap on "Start today" can be undone on day 1 only', () => {
  const d = R.startTreatment(mine(), 'chin-cream', at(1, 12));
  assert.equal(R.canUndoStart(d, 'chin-cream', night(1)), true);
  assert.equal(R.canUndoStart(d, 'chin-cream', night(2)), false);
  assert.equal(R.canUndoStart(log([[1, 'chin-cream']], d), 'chin-cream', night(1)), false);
  assert.equal(chin(R.undoStartTreatment(d, 'chin-cream'), 1).state, 'notStarted');
});

console.log('Hair masks');
const masks = (d, n) => R.cycleStatus(d, 'hair-masks', n);
test('fewer than 3 moisture masks since the last repair -> moisture', () => {
  const s = masks(log([[1, 'mask-moisture'], [3, 'mask-moisture']]), night(5));
  assert.deepEqual([s.next, s.done, s.lastNight], ['mask-moisture', 2, night(3)]);
});
test('3 moisture masks since the last repair -> repair', () => {
  const d = log([[1, 'mask-moisture'], [2, 'mask-moisture'], [3, 'mask-moisture']]);
  assert.equal(R.cycleStatus(d, 'hair-masks', night(5)).next, 'mask-repair');
});
test('logging the repair resets to 0 of 3', () => {
  const s = masks(log([
    [1, 'mask-moisture'], [2, 'mask-moisture'], [3, 'mask-moisture'], [4, 'mask-repair'],
  ]), night(5));
  assert.deepEqual([s.next, s.done, s.of], ['mask-moisture', 0, 3]);
});
test('a forgotten mask added to a past day updates the count', () => {
  let d = log([[1, 'mask-moisture'], [4, 'mask-moisture']]);
  d = R.addEntry(d, { kind: 'used', productId: 'mask-moisture', night: night(2), now: at(5, 10), addedLater: true });
  assert.equal(R.cycleStatus(d, 'hair-masks', night(5)).next, 'mask-repair');
});
test('hair card is done for the day once logged', () => {
  const d = log([[5, 'mask-moisture']]);
  assert.equal(R.cycleStatus(d, 'hair-masks', night(5)).doneOn, true);
  assert.equal(R.cycleStatus(d, 'hair-masks', night(6)).doneOn, false);
});

console.log('Storage');
const fakeStorage = (store = {}) => ({
  store,
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; },
});
const v2Entry = (id, day, routine, kind, slot, product, addedLater = false) =>
  ({ id, night: night(day), routine, kind, slot, product, loggedAt: at(day, 22).toISOString(), addedLater });
const v2Log = JSON.stringify({ version: 2, entries: [
  v2Entry('a', -5, 'skin', 'used', 'exfoliant', 'Old BHA name'),
  v2Entry('b', -4, 'skin', 'used', 'retinoid', 'Dr. Reju-All Advanced Retino-Mela serum'),
  v2Entry('c', -3, 'skin', 'skipped', null, null, true),
  v2Entry('d', -2, 'skin', 'unsure', null, null, true),
  v2Entry('e', -2, 'hair', 'used', 'moisture', 'Garnier Fructis Hair Food Avocado Mask'),
  v2Entry('f', -1, 'hair', 'used', 'protein', 'Yellow Reparative Mask'),
] });
test('every version 2 entry is kept, and the old copy is untouched', () => {
  const s = fakeStorage({ [R.V2_STORAGE_KEY]: v2Log });
  const d = R.loadData(s);
  const old = JSON.parse(v2Log).entries;
  assert.equal(d.entries.length, old.length);
  old.forEach(({ slot, ...rest }, i) => {
    const { productId, nick, area, marker, ...entry } = d.entries[i];
    assert.deepEqual(entry, { ...rest, routine: { skin: 'slot', hair: 'cycle' }[rest.routine] });
  });
  assert.deepEqual(d.entries.map((e) => [e.nick, e.area]),
    [['COSRX', 'face'], ['serum', 'face'], [null, 'face'], [null, 'face'], ['avocado mask', 'hair'], ['repair mask', 'hair']]);
  assert.deepEqual(d.entries.map((e) => e.productId),
    ['cosrx', 'serum', null, null, 'mask-moisture', 'mask-repair']);
  assert.equal(s.store[R.V2_STORAGE_KEY], v2Log);
  assert.deepEqual(R.loadData(s), d);
});
test('an old "Not sure" stays in History without forcing a rest night', () => {
  const d = R.setStart(R.loadData(fakeStorage({ [R.V2_STORAGE_KEY]: v2Log })),
    { productId: 'cosrx', kind: 'date', lastUsed: night(-5), now: at(-1, 12) });
  assert.equal(R.slotSuggestion(d, 'face', night(-1)).id, 'serum');
  assert.equal(R.slotEntryFor(d, 'face', night(-2)).kind, 'unsure');
});
test('the first version\'s log is converted, last entry per day wins', () => {
  const t = at(4, 22).getTime();
  const v1 = JSON.stringify([
    { id: t, date: night(3), type: 'used-bha' },
    { id: t + 1, date: night(4), type: 'skipped' },
    { id: t + 2, date: night(4), type: 'used-retinoid' },
  ]);
  const s = fakeStorage({ [R.V1_STORAGE_KEY]: v1 });
  assert.deepEqual(R.loadData(s).entries.map((e) => e.productId), ['cosrx', 'serum']);
  assert.equal(s.store[R.V1_STORAGE_KEY], v1);
});
test('everything survives saving and loading', () => {
  const s = fakeStorage();
  let d = answer(start([[1, 'cosrx']]), [2], 'maybe', 3);
  d = R.startTreatment(d, 'chin-cream', at(1, 12));
  R.saveData(d, s);
  assert.deepEqual(R.loadData(s), d);
});
test('an unreadable log stops instead of starting empty, and nothing is written', () => {
  const broken = [
    { [R.STORAGE_KEY]: '{oops', [R.V2_STORAGE_KEY]: v2Log },
    { [R.STORAGE_KEY]: '{"version":4}' },
    { [R.V3_STORAGE_KEY]: '{"version":3}' },
    { [R.V3_STORAGE_KEY]: '{oops' },
    { [R.STORAGE_KEY]: '' },
    { [R.V2_STORAGE_KEY]: '{oops' },
    { [R.V2_STORAGE_KEY]: '{"version":2}' },
    { [R.V2_STORAGE_KEY]: v2Log.replace('exfoliant', 'mystery') },
  ];
  for (const store of broken) {
    const before = { ...store };
    assert.throws(() => R.loadData(fakeStorage(store)));
    assert.deepEqual(store, before);
  }
});
test('a failed copy stops, and the old log is untouched', () => {
  const full = fakeStorage({ [R.V2_STORAGE_KEY]: v2Log });
  full.setItem = () => { throw new Error('full'); };
  assert.throws(() => R.loadData(full));
  const ignored = fakeStorage({ [R.V2_STORAGE_KEY]: v2Log });
  ignored.setItem = () => {};
  assert.throws(() => R.loadData(ignored));
  assert.equal(full.store[R.V2_STORAGE_KEY], v2Log);
});
test('a new phone starts empty, with no routines', () => {
  const d = R.loadData(fakeStorage());
  assert.deepEqual([d.entries, d.routines, d.answers], [[], [], []]);
  assert.equal(R.openingSheet(d, at(1, 21)), null);
  assert.deepEqual(R.slotAreas(d), []);
  assert.equal(R.nextMarker(d), 'dot');
});

// Exactly what version 6 saved: the five products and a log using all of them.
const v3Products = [
  { id: 'serum', name: 'Dr. Reju-All Advanced Retino-Mela serum', nick: 'serum', category: 'skincare', marker: 'ring', rule: { type: 'nightly' } },
  { id: 'cosrx', name: 'COSRX BHA Blackhead Power Liquid', nick: 'COSRX', category: 'skincare', marker: 'dot', rule: { type: 'interval', nights: 7 } },
  { id: 'chin-cream', name: 'Chin cream', nick: 'chin cream', area: 'chin', category: 'skincare', marker: 'triangle', rule: { type: 'treatment', days: 30 } },
  { id: 'mask-moisture', name: 'Garnier Fructis Hair Food Avocado Mask', nick: 'avocado mask', category: 'haircare', marker: 'diamond', rule: { type: 'cycle', role: 'repeat', uses: 3, partner: 'mask-repair' } },
  { id: 'mask-repair', name: 'Yellow Reparative Mask', nick: 'repair mask', category: 'haircare', marker: 'diamond', rule: { type: 'cycle', role: 'once', partner: 'mask-moisture' } },
];
const v3Entry = (id, day, routine, kind, productId, product) =>
  ({ id, night: night(day), routine, kind, productId, product, loggedAt: at(day, 22).toISOString(), addedLater: false });
const v3Data = {
  version: 3,
  products: v3Products,
  entries: [
    v3Entry('a', 1, 'skin', 'used', 'cosrx', 'COSRX BHA Blackhead Power Liquid'),
    v3Entry('b', 2, 'skin', 'used', 'serum', 'Dr. Reju-All Advanced Retino-Mela serum'),
    v3Entry('c', 2, 'treatment', 'used', 'chin-cream', 'Chin cream'),
    v3Entry('d', 2, 'hair', 'used', 'mask-moisture', 'Garnier Fructis Hair Food Avocado Mask'),
    v3Entry('e', 3, 'skin', 'skipped', null, null),
    v3Entry('f', 3, 'hair', 'used', 'mask-moisture', 'Garnier Fructis Hair Food Avocado Mask'),
    v3Entry('g', 4, 'hair', 'used', 'mask-moisture', 'Garnier Fructis Hair Food Avocado Mask'),
  ],
  starts: { cosrx: { kind: 'date', lastUsed: night(-20), answeredOn: night(1) } },
  answers: [{ id: 'q', productId: 'cosrx', nights: [night(5)], kind: 'no', answeredAt: at(6, 21).toISOString() }],
  treatments: { 'chin-cream': { startedOn: night(2), keepGoing: false, finishedOn: null } },
};
const v3Text = JSON.stringify(v3Data);

test('version 3 data is converted with every entry and answer, and kept as a backup', () => {
  const s = fakeStorage({ [R.V3_STORAGE_KEY]: v3Text });
  const d = R.loadData(s);
  assert.equal(d.version, 8);
  const names = { skin: 'slot', treatment: 'check', hair: 'cycle' };
  assert.deepEqual(d.entries.map(({ nick, area, marker, ...e }) => e), v3Data.entries.map((e) => ({ ...e, routine: names[e.routine] })));
  assert.deepEqual(d.entries.map((e) => [e.productId, e.nick, e.area]), [
    ['cosrx', 'COSRX', 'face'], ['serum', 'serum', 'face'], ['chin-cream', 'chin cream', 'chin'],
    ['mask-moisture', 'avocado mask', 'hair'], [null, null, 'face'],
    ['mask-moisture', 'avocado mask', 'hair'], ['mask-moisture', 'avocado mask', 'hair'],
  ]);
  assert.ok(d.entries.every((e) => !('marker' in e)));
  assert.deepEqual(d.starts, { cosrx: { ...v3Data.starts.cosrx, nick: 'COSRX', area: 'face' } });
  assert.deepEqual(d.answers, v3Data.answers.map((a) => ({ ...a, product: 'COSRX BHA Blackhead Power Liquid', nick: 'COSRX', area: 'face' })));
  assert.deepEqual(d.treatments, v3Data.treatments);
  assert.deepEqual(d.routines, mine().routines);
  assert.equal(s.store[R.V3_STORAGE_KEY], v3Text);
  assert.deepEqual(JSON.parse(s.store[R.STORAGE_KEY]), d);
  assert.deepEqual(R.loadData(s), d);
});
test('converted products are the same as before', () => {
  const d = R.loadData(fakeStorage({ [R.V3_STORAGE_KEY]: v3Text }));
  for (const old of v3Products) {
    const p = R.productById(d, old.id);
    for (const key of ['name', 'nick', 'category', 'marker']) assert.equal(p[key], old[key], `${old.id} ${key}`);
    assert.deepEqual(p.rule, old.id === 'cosrx' ? { ...old.rule, careful: true } : old.rule, old.id);
  }
});
test('converted data gives the same suggestions as before', () => {
  const d = R.loadData(fakeStorage({ [R.V3_STORAGE_KEY]: v3Text }));
  assert.equal(R.slotSuggestion(d, 'face', night(7)).id, 'serum');
  assert.deepEqual(R.intervalStatus(d, 'cosrx', night(8)).ask, [night(7)]);
  assert.equal(R.cycleStatus(d, 'hair-masks', night(5)).next, 'mask-repair');
  assert.equal(R.treatmentStatus(d, 'chin-cream', night(5)).day, 4);
  assert.deepEqual(R.productsIn(d, 'slot').map((p) => p.id), ['serum', 'cosrx']);
  assert.deepEqual(R.productsIn(d, 'check').map((p) => p.id), ['chin-cream']);
  assert.deepEqual(R.productsIn(d, 'cycle').map((p) => p.id), ['mask-moisture', 'mask-repair']);
});
test('new entries still point to the same products', () => {
  let d = R.loadData(fakeStorage({ [R.V3_STORAGE_KEY]: v3Text }));
  d = R.addEntry(d, { kind: 'used', productId: 'mask-repair', night: night(5), now: at(5, 22) });
  d = R.addEntry(d, { kind: 'used', productId: 'chin-cream', night: night(5), now: at(5, 22, 1) });
  assert.deepEqual(d.entries.slice(-2).map((e) => [e.routine, e.productId, e.product]),
    [['cycle', 'mask-repair', 'Yellow Reparative Mask'], ['check', 'chin-cream', 'Chin cream']]);
  assert.equal(R.cycleStatus(d, 'hair-masks', night(6)).next, 'mask-moisture');
});
test('a saved routine with wrong settings stops instead of loading', () => {
  const d = mine();
  const bad = [
    { ...d.routines[1], rule: { type: 'interval', nights: 0 } },
    { ...d.routines[0], area: 'neck' },
    { ...d.routines[2], rule: { type: 'treatment' } },
    { ...d.routines[3], rule: { ...d.routines[3].rule, then: d.routines[3].rule.repeat } },
  ];
  for (const r of bad) {
    const routines = d.routines.map((x) => (x.id === r.id ? r : x));
    assert.throws(() => R.saveData({ ...d, routines }, fakeStorage()));
  }
  assert.throws(() => R.saveData({ ...d, routines: [...d.routines, d.routines[0]] }, fakeStorage()));
  const markers = [
    { ...d.routines[0], marker: 'dot' }, // the COSRX's
    { ...d.routines[0], marker: 'star' },
    { ...d.routines[1], rule: { type: 'interval', nights: 7 } }, // no careful mode
  ];
  for (const r of markers) {
    const routines = d.routines.map((x) => (x.id === r.id ? r : x));
    assert.throws(() => R.saveData({ ...d, routines }, fakeStorage()), JSON.stringify(r.marker));
  }
});

// Exactly what version 6 (app v7 to v11) saved.
const toV6 = (d) => ({
  ...d, version: 6,
  routines: d.routines.map((r) => (r.rule.type === 'interval'
    ? { ...r, rule: { type: 'interval', nights: r.rule.nights } } : r)),
  answers: d.answers.map(({ product, nick, area, ...a }) => a),
  starts: Object.fromEntries(Object.entries(d.starts).map(([id, { nick, area, ...s }]) => [id, s])),
});
test('version 6 data is converted, and kept as a backup', () => {
  const fromV3 = R.loadData(fakeStorage({ [R.V3_STORAGE_KEY]: v3Text }));
  const v6Text = JSON.stringify(toV6(fromV3));
  const s = fakeStorage({ [R.V6_STORAGE_KEY]: v6Text, [R.V5_STORAGE_KEY]: '{oops' });
  const d = R.loadData(s);
  assert.deepEqual(d, fromV3);
  assert.equal(R.routineById(d, 'cosrx').rule.careful, true);
  assert.equal(s.store[R.V6_STORAGE_KEY], v6Text);
  assert.deepEqual(JSON.parse(s.store[R.STORAGE_KEY]), d);
});
test('version 6 markers: each keeps its shape, a shared one gets the first free shape', () => {
  const base = toV6(mine());
  const extra = (id, area, marker) => ({ id, name: id, nick: id, area, marker, paused: false, rule: { type: 'nightly' } });
  const v6 = { ...base, routines: [...base.routines,
    extra('a', 'hair', 'dot-hair'), extra('b', 'chin', 'square-ring'), extra('c', 'hair', 'diamond-ring'), extra('d', 'face', 'bar')] };
  const d = R.loadData(fakeStorage({ [R.V6_STORAGE_KEY]: JSON.stringify(v6) }));
  assert.deepEqual(d.routines.map((r) => r.marker),
    ['ring', 'dot', 'triangle', 'diamond', 'plus', 'square', 'triangle-down', 'bar']);
});
test('version 6 answers about two nights still count', () => {
  const v6 = toV6(log([[1, 'cosrx'], ...serum(2, 7), ...serum(10, 15)], start()));
  v6.answers = [{ id: 'q', productId: 'cosrx', nights: [night(8), night(9)], kind: 'maybe', answeredAt: at(10, 21).toISOString() }];
  const d = R.loadData(fakeStorage({ [R.V6_STORAGE_KEY]: JSON.stringify(v6) }));
  assert.deepEqual(R.answersForNight(d, night(8)).map((a) => a.nick), ['COSRX']);
  assert.equal(suggested(d, 15), 'serum');
  assert.equal(suggested(d, 16), 'cosrx');
});

test('version 5 data is converted, and kept as a backup', () => {
  const fromV3 = R.loadData(fakeStorage({ [R.V3_STORAGE_KEY]: v3Text }));
  const back = { skin: 'slot', treatment: 'check', hair: 'cycle' };
  const old = Object.fromEntries(Object.entries(back).map(([k, v]) => [v, k]));
  const v5Text = JSON.stringify({ ...fromV3, version: 5, entries: fromV3.entries.map((e) => ({ ...e, routine: old[e.routine] })) });
  const s = fakeStorage({ [R.V5_STORAGE_KEY]: v5Text, [R.V4_STORAGE_KEY]: '{oops' });
  assert.deepEqual(R.loadData(s), fromV3);
  assert.equal(s.store[R.V5_STORAGE_KEY], v5Text);
  assert.throws(() => R.loadData(fakeStorage({ [R.V5_STORAGE_KEY]: v5Text.replace('"slot"', '"x"').replace('"skin"', '"mystery"') })));
});
test('version 4 data is converted, and kept as a backup', () => {
  const v3 = fakeStorage({ [R.V3_STORAGE_KEY]: v3Text });
  const fromV3 = R.loadData(v3);
  const { nick, area, marker, ...plain } = fromV3.entries[0];
  const v4 = { ...fromV3, version: 4, routines: fromV3.routines.map(({ paused, ...r }) => r),
    entries: fromV3.entries.map(({ nick, area, marker, ...e }) => ({ ...e, routine: { slot: 'skin', check: 'treatment', cycle: 'hair' }[e.routine] })) };
  const v4Text = JSON.stringify(v4);
  const s = fakeStorage({ [R.V4_STORAGE_KEY]: v4Text, [R.V3_STORAGE_KEY]: '{oops' });
  assert.deepEqual(R.loadData(s), fromV3);
  assert.equal(s.store[R.V4_STORAGE_KEY], v4Text);
  assert.ok(plain.product);
});

console.log('Editing routines');
const routine = (d, id) => R.routineById(d, id);
test('a rename changes the routine, not past entries', () => {
  let d = log([[1, 'serum'], [2, 'chin-cream']], R.startTreatment(mine(), 'chin-cream', at(1, 12)));
  d = R.editRoutine(d, 'serum', { name: 'New serum', nick: 'new serum' });
  d = R.editRoutine(d, 'chin-cream', { name: 'Azelaic cream', nick: 'chin gel' });
  assert.equal(R.productById(d, 'serum').name, 'New serum');
  assert.deepEqual(d.entries.map((e) => [e.product, e.nick]),
    [['Dr. Reju-All Advanced Retino-Mela serum', 'serum'], ['Chin cream', 'chin cream']]);
  d = log([[3, 'serum']], d);
  assert.deepEqual([d.entries[2].product, d.entries[2].nick], ['New serum', 'new serum']);
});
test('names are trimmed; ids, area and rule type never change', () => {
  const d = R.editRoutine(mine(), 'cosrx', { name: '  BHA  ', nick: ' BHA ', nights: 5, days: 9, area: 'hair', id: 'x' });
  assert.deepEqual(routine(d, 'cosrx'), { ...routine(mine(), 'cosrx'), name: 'BHA', nick: 'BHA', rule: { type: 'interval', nights: 5, careful: true } });
});
test('careful mode can be turned off and on', () => {
  const off = R.editRoutine(mine(), 'cosrx', { careful: false });
  assert.equal(routine(off, 'cosrx').rule.careful, false);
  assert.equal(routine(R.editRoutine(off, 'cosrx', { careful: true }), 'cosrx').rule.careful, true);
  assert.throws(() => R.editRoutine(mine(), 'cosrx', { careful: 'yes' }), /careful/);
});
test('changing a marker: from the library, never one another routine uses', () => {
  let d = log([[1, 'serum']]);
  d = R.editRoutine(d, 'serum', { marker: 'plus' });
  assert.equal(R.productById(d, 'serum').marker, 'plus');
  assert.equal(R.nextMarker(d), 'ring');
  assert.throws(() => R.editRoutine(d, 'serum', { marker: 'dot' }), /COSRX BHA Blackhead Power Liquid/);
  assert.throws(() => R.editRoutine(d, 'serum', { marker: 'star' }), /markers/);
  assert.equal(R.markerOwner(d, 'dot').id, 'cosrx');
  assert.equal(R.markerOwner(d, 'dot', 'cosrx'), null);
  // A paused routine keeps its marker.
  d = R.setPaused(d, 'cosrx', true);
  assert.throws(() => R.editRoutine(d, 'serum', { marker: 'dot' }));
});
test('changing N nights changes when it is due', () => {
  const d = log([[1, 'cosrx'], ...serum(2, 9)], start());
  assert.equal(suggested(d, 6), 'serum');
  assert.equal(suggested(R.editRoutine(d, 'cosrx', { nights: 5 }), 6), 'cosrx');
  assert.equal(suggested(R.editRoutine(d, 'cosrx', { nights: 10 }), 8), 'serum');
});
test('changing the treatment length moves the check-in', () => {
  const d = R.startTreatment(mine(), 'chin-cream', at(1, 12));
  assert.equal(chin(d, 20).checkIn, false);
  const short = R.editRoutine(d, 'chin-cream', { days: 20 });
  assert.equal(chin(short, 20).checkIn, true);
  assert.equal(chin(short, 20).days, 20);
});
test('cycle: length and product names; the products keep their ids', () => {
  let d = log([[1, 'mask-moisture'], [2, 'mask-moisture']]);
  assert.equal(R.cycleStatus(d, 'hair-masks', night(3)).next, 'mask-moisture');
  d = R.editRoutine(d, 'hair-masks', { uses: 2, repeatName: 'Avocado', thenName: 'Protein mask' });
  assert.equal(R.cycleStatus(d, 'hair-masks', night(3)).next, 'mask-repair');
  assert.equal(R.productById(d, 'mask-repair').name, 'Protein mask');
  assert.equal(R.productById(d, 'mask-moisture').name, 'Avocado');
  assert.deepEqual(d.entries.map((e) => e.product), ['Garnier Fructis Hair Food Avocado Mask', 'Garnier Fructis Hair Food Avocado Mask']);
});
test('wrong settings are refused with a reason', () => {
  const d = mine();
  const refused = [
    ['serum', { name: '  ' }, /name/], ['serum', { nick: '' }, /short name/],
    ['serum', { name: 'x'.repeat(61) }, /name/],
    ['cosrx', { nights: 1 }, /from 2 to 60/], ['cosrx', { nights: 2.5 }, /nights/], ['cosrx', { nights: NaN }, /nights/],
    ['chin-cream', { days: 0 }, /days/], ['chin-cream', { days: 400 }, /days/],
    ['hair-masks', { uses: 0 }, /in a row/], ['hair-masks', { thenName: ' ' }, /both products/],
  ];
  for (const [id, changes, reason] of refused) assert.throws(() => R.editRoutine(d, id, changes), reason, id);
  assert.throws(() => R.editRoutine(d, 'nope', { name: 'x' }));
});
test('a paused routine is not suggested, asked about or shown', () => {
  let d = log([[1, 'cosrx'], ...serum(2, 9)], start());
  d = R.setPaused(d, 'cosrx', true);
  assert.equal(suggested(d, 10), 'serum');
  assert.equal(R.openingSheet(R.removeStart(R.removeEntry(d, d.entries[0].id), 'cosrx'), at(10, 21)).kind, 'tonight');
  assert.equal(R.productById(d, 'cosrx').name, 'COSRX BHA Blackhead Power Liquid');
  assert.equal(suggested(R.setPaused(d, 'cosrx', false), 10), 'cosrx');
  d = R.setPaused(R.setPaused(R.startTreatment(d, 'chin-cream', at(1, 12)), 'chin-cream', true), 'hair-masks', true);
  assert.deepEqual(R.productsIn(d, 'check'), []);
  assert.deepEqual(R.cyclesIn(d), []);
});
test('a deleted routine leaves its entries and names in the log', () => {
  let d = log([[1, 'cosrx'], [2, 'serum']], start());
  d = R.deleteRoutine(d, 'cosrx');
  assert.equal(R.productById(d, 'cosrx'), null);
  assert.deepEqual(d.entries.map((e) => [e.product, e.nick]),
    [['COSRX BHA Blackhead Power Liquid', 'COSRX'], ['Dr. Reju-All Advanced Retino-Mela serum', 'serum']]);
  assert.equal(suggested(d, 20), 'serum');
  assert.equal(R.openingSheet(d, at(20, 21)).kind, 'tonight');
  const s = fakeStorage();
  R.saveData(d, s);
  assert.deepEqual(R.loadData(s), d);
});
test('with no face routine there is no tonight sheet', () => {
  const d = R.deleteRoutine(R.deleteRoutine(mine(), 'serum'), 'cosrx');
  assert.equal(R.slotSuggestion(d, 'face', night(5)), null);
  assert.equal(R.openingSheet(d, at(5, 21)), null);
});

console.log('New routines, any kind in any area');
const add = (d, fields) => R.addRoutine(d, fields);
const slot = (d, area, day) => (R.slotSuggestion(d, area, night(day)) || {}).id || null;
const logIn = (rows, d) => {
  rows.forEach(([day, what, area], i) => {
    const fields = what === 'skipped' ? { kind: 'skipped', area } : { kind: 'used', productId: what };
    d = R.addEntry(d, { ...fields, night: night(day), now: at(day, 22, i) });
  });
  return d;
};

test('a new "once every N nights" face routine asks when it was last used, then counts', () => {
  const { data, id } = add(log(serum(2, 3), start([[1, 'cosrx']])), { type: 'interval', area: 'face', name: ' Glycolic toner ', nick: 'toner', nights: 4 });
  const r = R.routineById(data, id);
  assert.deepEqual([r.name, r.nick, r.area, r.paused, r.rule], ['Glycolic toner', 'toner', 'face', false, { type: 'interval', nights: 4, careful: false }]);
  assert.equal(r.marker, 'square');
  assert.deepEqual(R.openingSheet(data, at(4, 12)), { kind: 'start', productId: id });
  let d = R.setStart(data, { productId: id, kind: 'date', lastUsed: night(1), now: at(4, 12) });
  assert.equal(suggested(d, 4), 'serum');
  d = log([[4, 'serum']], d);
  assert.equal(suggested(d, 5), id);
  d = log([[5, id]], d);
  assert.equal(d.entries.at(-1).routine, 'slot');
  assert.equal(suggested(d, 6), 'serum');
});
test('"I don\'t remember" for a new routine waits its N nights', () => {
  let { data: d, id } = add(log(serum(2, 3), start([[1, 'cosrx']])), { type: 'interval', area: 'face', name: 'Toner', nights: 3 });
  d = R.setStart(d, { productId: id, kind: 'unsure', now: at(4, 12) });
  d = log(serum(4, 6), d);
  assert.equal(suggested(d, 6), 'serum');
  assert.equal(suggested(d, 7), id);
});
test('the short name is optional', () => {
  const { data, id } = add(mine(), { type: 'treatment', area: 'face', name: 'Azelaic gel', nick: '  ', days: 14 });
  assert.equal(R.routineById(data, id).nick, 'Azelaic gel');
});
test('every kind works in every area; no limits', () => {
  let d = mine();
  for (const area of R.AREAS) {
    for (const fields of [
      { type: 'nightly', name: 'N' }, { type: 'interval', name: 'I', nights: 5 },
      { type: 'cycle', name: 'C', uses: 2, repeatName: 'A', thenName: 'B' }, { type: 'treatment', name: 'T', days: 9 },
    ]) d = add(d, { ...fields, area }).data;
  }
  assert.equal(d.routines.length, 16);
  assert.equal(R.cyclesIn(d).length, 4);
  assert.equal(R.cyclesIn(d, 'face').length, 1);
});
test('wrong settings are still refused with a reason', () => {
  const d = mine();
  const refused = [
    [{ type: 'interval', area: 'face', name: 'X', nights: 1 }, /from 2 to 60/],
    [{ type: 'treatment', area: 'hair', name: 'X' }, /days/],
    [{ type: 'cycle', area: 'chin', name: 'X', uses: 0, repeatName: 'A', thenName: 'B' }, /in a row/],
    [{ type: 'nightly', area: 'chin', name: '   ' }, /name/],
    [{ type: 'nightly', area: 'neck', name: 'X' }, /face, chin or hair/],
    [{ type: 'weekly', area: 'face', name: 'X' }, /kind of routine/],
  ];
  for (const [fields, reason] of refused) assert.throws(() => add(d, fields), reason, JSON.stringify(fields));
});

console.log('Areas');
test('your routine is logged the same way as before', () => {
  const d = mine();
  assert.deepEqual(R.products(d).map((p) => [p.id, R.logOf(d, p)]),
    [['serum', 'slot'], ['cosrx', 'slot'], ['chin-cream', 'check'], ['mask-moisture', 'cycle'], ['mask-repair', 'cycle']]);
  assert.deepEqual(R.slotAreas(d), ['face']);
});
test('one every-night chin routine works like the face: suggested, skipped, its own night', () => {
  let { data: d, id } = add(mine(), { type: 'nightly', area: 'chin', name: 'Chin serum' });
  assert.deepEqual(R.slotAreas(d), ['face', 'chin']);
  assert.equal(slot(d, 'chin', 3), id);
  assert.equal(slot(d, 'face', 3), 'serum');
  d = logIn([[3, 'serum'], [3, 'skipped', 'chin']], d);
  assert.deepEqual(d.entries.map((e) => [e.routine, e.area, e.kind]), [['slot', 'face', 'used'], ['slot', 'chin', 'skipped']]);
  assert.throws(() => logIn([[3, id]], d), /already has a chin entry/);
  assert.throws(() => logIn([[3, 'skipped', 'face']], d), /already has a face entry/);
  assert.throws(() => R.addEntry(d, { kind: 'skipped', area: 'neck', night: night(4) }), /area/);
});
test('tonight\'s sheet: face first, then the next area not logged yet', () => {
  let { data: d, id } = add(mine(), { type: 'nightly', area: 'chin', name: 'Chin serum' });
  d = R.setStart(d, { productId: 'cosrx', kind: 'date', lastUsed: night(1), now: at(2, 12) });
  assert.deepEqual(R.openingSheet(d, at(3, 21)), { kind: 'tonight', area: 'face' });
  assert.deepEqual(R.openingSheet(d, at(3, 21), 'chin'), { kind: 'tonight', area: 'chin' });
  d = logIn([[3, 'serum']], d);
  assert.deepEqual(R.openingSheet(d, at(3, 21)), { kind: 'tonight', area: 'chin' });
  d = logIn([[3, id]], d);
  assert.equal(R.openingSheet(d, at(3, 21)), null);
  assert.equal(R.openingSheet(d, at(3, 12)), null);
});
test('two every-night face routines: a checkbox each; the COSRX still replaces them', () => {
  let { data: d, id } = add(log(serum(2, 7), start([[1, 'cosrx']])), { type: 'nightly', area: 'face', name: 'Moisturizer' });
  assert.deepEqual(R.productsIn(d, 'check', 'face').map((p) => p.id), ['serum', id]);
  assert.deepEqual(R.productsIn(d, 'slot', 'face').map((p) => p.id), ['cosrx']);
  assert.equal(slot(d, 'face', 7), null);
  assert.equal(R.aloneTonight(d, 'face', night(7)), false);
  d = logIn([[7, id]], R.removeEntry(d, d.entries.find((e) => e.night === night(7)).id));
  assert.equal(d.entries.at(-1).routine, 'check');
  assert.equal(slot(d, 'face', 8), 'cosrx');
  assert.equal(R.aloneTonight(d, 'face', night(8)), true);
  assert.equal(R.aloneTonight(d, 'chin', night(8)), false);
  d = logIn([[8, 'cosrx']], d);
  assert.equal(R.aloneTonight(d, 'face', night(8)), true);
  assert.equal(slot(d, 'face', 9), null);
  assert.equal(R.aloneTonight(d, 'face', night(9)), false);
  // Pausing the second one brings the serum back to the face's sheet.
  d = R.setPaused(d, id, true);
  assert.equal(R.logOf(d, R.productById(d, 'serum')), 'slot');
  assert.equal(slot(d, 'face', 9), 'serum');
});
test('a ticked every-night checkbox counts as a known night for the questions', () => {
  let { data: d, id } = add(log([...serum(2, 5)], start([[1, 'cosrx']])), { type: 'nightly', area: 'face', name: 'Moisturizer' });
  d = logIn([[6, id], [7, 'serum']], d);
  assert.equal(slot(d, 'face', 8), 'cosrx');
});
test('"once every N nights" on hair: replaces the hair every-night one, with its own questions', () => {
  let d = add(mine(), { type: 'nightly', area: 'hair', name: 'Hair oil', nick: 'oil' }).data;
  const added = add(d, { type: 'interval', area: 'hair', name: 'Clarifying shampoo', nick: 'shampoo', nights: 4 });
  d = added.data;
  const oil = d.routines.find((r) => r.name === 'Hair oil').id;
  const shampoo = added.id;
  assert.deepEqual(R.openingSheet(d, at(1, 12)), { kind: 'start', productId: 'cosrx' });
  d = R.setStart(d, { productId: 'cosrx', kind: 'date', lastUsed: night(-10), now: at(1, 12) });
  assert.deepEqual(R.openingSheet(d, at(1, 12)), { kind: 'start', productId: shampoo });
  d = R.setStart(d, { productId: shampoo, kind: 'date', lastUsed: night(0), now: at(1, 12) });
  d = logIn([[1, 'serum'], [1, oil], [2, 'serum'], [2, oil], [3, 'serum'], [3, oil]], d);
  assert.equal(slot(d, 'hair', 3), oil);
  assert.equal(slot(d, 'hair', 4), shampoo);
  assert.equal(slot(d, 'face', 4), 'cosrx');
  // Face entries don't tell anything about the hair.
  d = logIn([[4, shampoo], [5, 'serum'], [6, 'serum']], d);
  assert.deepEqual(R.intervalStatus(d, shampoo, night(9)).lastUsed, night(4));
  assert.deepEqual(R.openingSheet(d, at(7, 12), 'hair'), null);
  d = logIn([[7, 'serum'], [8, 'serum']], d);
  // Careful mode is off for new routines: no question, no guess.
  assert.deepEqual(R.intervalStatus(d, shampoo, night(9)), { due: true, lastUsed: night(4), possible: null, ask: null, needsStart: false });
});
test('"once every N nights" on the chin is independent of the face', () => {
  let { data: d, id } = add(mine(), { type: 'interval', area: 'chin', name: 'Chin peel', nights: 3, careful: true });
  d = R.setStart(d, { productId: 'cosrx', kind: 'date', lastUsed: night(1), now: at(2, 12) });
  d = R.setStart(d, { productId: id, kind: 'date', lastUsed: night(1), now: at(2, 12) });
  d = logIn([[2, 'serum'], [2, 'skipped', 'chin'], [3, 'serum']], d);
  assert.deepEqual(R.openingSheet(d, at(4, 12)), { kind: 'ask', productId: id, nights: [night(3)] });
  d = R.addAnswer(d, { productId: id, nights: [night(3)], kind: 'no', now: at(4, 12) });
  assert.deepEqual(R.answersForNight(d, night(3)).map((a) => a.productId), [id]);
  assert.equal(slot(d, 'chin', 4), id);
  assert.equal(slot(d, 'face', 4), 'serum');
  assert.equal(R.aloneTonight(d, 'chin', night(4)), true);
  assert.equal(R.aloneTonight(d, 'face', night(4)), false);
});
test('several cycles at once, in any area, each counting its own products', () => {
  let d = log([[1, 'mask-moisture'], [2, 'mask-moisture'], [3, 'mask-moisture']]);
  const hair = add(d, { type: 'cycle', area: 'hair', name: 'Oils', uses: 2, repeatName: 'Argan', thenName: 'Castor' });
  d = hair.data;
  const face = add(d, { type: 'cycle', area: 'face', name: 'Masks', uses: 1, repeatName: 'Clay', thenName: 'Sheet' });
  d = face.data;
  const oils = R.routineById(d, hair.id);
  const masks = R.routineById(d, face.id);
  assert.deepEqual([oils.marker, masks.marker], ['square', 'bar']);
  assert.deepEqual(R.cyclesIn(d).map((r) => r.id), ['hair-masks', hair.id, face.id]);
  assert.equal(R.cycleStatus(d, 'hair-masks', night(4)).next, 'mask-repair');
  assert.deepEqual([R.cycleStatus(d, hair.id, night(4)).next, R.cycleStatus(d, hair.id, night(4)).done], [oils.rule.repeat.id, 0]);
  d = logIn([[4, oils.rule.repeat.id], [4, masks.rule.repeat.id], [5, oils.rule.repeat.id]], d);
  assert.equal(d.entries.find((e) => e.productId === masks.rule.repeat.id).area, 'face');
  assert.equal(R.cycleStatus(d, hair.id, night(6)).next, oils.rule.then.id);
  assert.equal(R.cycleStatus(d, face.id, night(6)).next, masks.rule.then.id);
  assert.equal(R.cycleStatus(d, 'hair-masks', night(6)).next, 'mask-repair');
  assert.equal(R.cycleStatus(d, face.id, night(4)).doneOn, true);
  assert.equal(slot(d, 'face', 5), 'serum');
});
test('a treatment on the hair: its own checkbox with days', () => {
  let { data: d, id } = add(mine(), { type: 'treatment', area: 'hair', name: 'Scalp lotion', days: 5 });
  assert.deepEqual(R.productsIn(d, 'check', 'hair').map((p) => p.id), [id]);
  d = R.startTreatment(d, id, at(1, 12));
  d = logIn([[1, id]], d);
  assert.deepEqual([d.entries[0].routine, d.entries[0].area], ['check', 'hair']);
  assert.equal(R.treatmentStatus(d, id, night(5)).checkIn, true);
});
test('new routines get the first unused marker, in any area; with all taken, none', () => {
  let d = mine();
  const markers = [];
  for (const [name, area] of [['A', 'chin'], ['B', 'face'], ['C', 'hair'], ['D', 'hair'], ['E', 'chin']]) {
    const added = add(d, { type: 'treatment', area, name, days: 5 });
    d = added.data;
    markers.push(R.routineById(d, added.id).marker);
  }
  assert.deepEqual(markers, ['square', 'bar', 'plus', 'triangle-down', null]);
  assert.equal(R.MARKERS.length, 8);
  const s = fakeStorage();
  R.saveData(d, s);
  assert.deepEqual(R.loadData(s), d);
});
test('a new routine can be given a free marker, not a used one', () => {
  const { data, id } = add(mine(), { type: 'nightly', area: 'hair', name: 'Oil', marker: 'plus' });
  assert.equal(R.routineById(data, id).marker, 'plus');
  assert.throws(() => add(mine(), { type: 'nightly', area: 'hair', name: 'Oil', marker: 'ring' }), /serum/);
});
test('deleting a routine frees its marker; its entries keep their names', () => {
  let d = log([[1, 'chin-cream']], R.startTreatment(mine(), 'chin-cream', at(1, 12)));
  d = R.deleteRoutine(d, 'chin-cream');
  assert.equal(R.nextMarker(d), 'triangle');
  assert.equal(d.entries[0].product, 'Chin cream');
});

console.log('Treatment start dates');
test('a chosen start date in the past counts from that day', () => {
  const d = R.setTreatmentStart(mine(), 'chin-cream', night(3), at(10, 12));
  assert.deepEqual([chin(d, 10).state, chin(d, 10).day, chin(d, 10).startsOn, chin(d, 10).endsOn],
    ['active', 8, night(3), R.addDays(night(3), 29)]);
});
test('a start date ahead waits, then starts on its day', () => {
  const d = R.setTreatmentStart(mine(), 'chin-cream', night(5), at(1, 12));
  assert.equal(chin(d, 4).state, 'upcoming');
  assert.equal(R.treatmentCovers(d, 'chin-cream', night(4)), false);
  assert.deepEqual([chin(d, 5).state, chin(d, 5).day], ['active', 1]);
});
test('start dates must be real and within a year ahead; null means not started', () => {
  assert.throws(() => R.setTreatmentStart(mine(), 'chin-cream', '2026-02-30', at(1, 12)), /start date/);
  assert.throws(() => R.setTreatmentStart(mine(), 'chin-cream', R.addDays(night(1), 366), at(1, 12)), /within a year/);
  assert.throws(() => R.setTreatmentStart(mine(), 'serum', night(1), at(1, 12)));
  const d = R.setTreatmentStart(R.startTreatment(mine(), 'chin-cream', at(1, 12)), 'chin-cream', null);
  assert.equal(chin(d, 1).state, 'notStarted');
});
test('moving the start past the finish begins it again', () => {
  let d = R.finishTreatment(R.startTreatment(mine(), 'chin-cream', at(1, 12)), 'chin-cream', at(30, 12));
  assert.equal(R.setTreatmentStart(d, 'chin-cream', night(2), at(31, 12)).treatments['chin-cream'].finishedOn, night(30));
  d = R.setTreatmentStart(d, 'chin-cream', night(40), at(31, 12));
  assert.deepEqual([chin(d, 40).state, chin(d, 40).day], ['active', 1]);
});
test('finishing a treatment that has not begun just unplans it', () => {
  const d = R.setTreatmentStart(mine(), 'chin-cream', night(9), at(1, 12));
  assert.equal(chin(R.finishTreatment(d, 'chin-cream', at(2, 12)), 9).state, 'notStarted');
});
test('a new treatment can be added with its start date', () => {
  const { data, id } = R.addRoutine(R.emptyData(), { type: 'treatment', area: 'face', name: 'Cream', days: 14, startedOn: night(2), now: at(1, 12) });
  assert.deepEqual([R.treatmentStatus(data, id, night(1)).state, R.treatmentStatus(data, id, night(15)).day], ['upcoming', 14]);
  assert.equal(R.addRoutine(R.emptyData(), { type: 'treatment', area: 'face', name: 'Cream', days: 14 }).data.treatments
    && Object.keys(R.addRoutine(R.emptyData(), { type: 'treatment', area: 'face', name: 'Cream', days: 14 }).data.treatments).length, 0);
});

console.log('Two "alone" routines due in one area');
// A face peel every N nights, added after the COSRX, careful mode off.
const withPeel = (nights, d = mine()) => R.addRoutine(d, { type: 'interval', area: 'face', name: 'Peel', nights }).data;
const peelId = (d) => d.routines.find((r) => r.name === 'Peel').id;
test('the one waiting longest past its due night is suggested', () => {
  let d = withPeel(10);
  d = log([[1, 'cosrx'], ...serum(2, 8)], log([[-5, peelId(d)]], d)); // peel due Dec 5, COSRX due Dec 8
  assert.equal(R.slotSuggestion(d, 'face', night(9)).id, peelId(d));
});
test('tied: the one added first is suggested', () => {
  let d = withPeel(8);
  d = log([[0, peelId(d)], [1, 'cosrx'], ...serum(2, 8)], d); // both due Dec 8
  assert.equal(R.dueSince(d, 'cosrx', night(9)), R.dueSince(d, peelId(d), night(9)));
  assert.equal(R.slotSuggestion(d, 'face', night(9)).id, 'cosrx');
});
test('a later possible use ("not sure") counts from that night', () => {
  let d = withPeel(10);
  d = R.setStart(d, { productId: peelId(d), kind: 'unsure', now: at(-2, 12) }); // counts from Nov 28 → due Dec 8
  d = log([[-1, 'cosrx'], ...serum(0, 8)], d); // COSRX last Nov 30 → due Dec 7
  assert.equal(R.dueSince(d, peelId(d), night(9)), night(8));
  assert.equal(R.slotSuggestion(d, 'face', night(9)).id, 'cosrx');
});
test('the other one is suggested the next night', () => {
  let d = withPeel(10);
  d = log([[1, 'cosrx'], ...serum(2, 8)], log([[-5, peelId(d)]], d));
  d = log([[9, peelId(d)]], d);
  assert.equal(R.slotSuggestion(d, 'face', night(10)).id, 'cosrx');
});
test('one due routine is suggested as before', () => {
  const d = log([[1, 'cosrx'], ...serum(2, 8)]);
  assert.equal(R.slotSuggestion(d, 'face', night(9)).id, 'cosrx');
});

console.log('Saved data version 8');
test('version 7 data loses the entry markers, and v7 is kept as a backup', () => {
  const v7 = { ...log([[1, 'cosrx'], [2, 'serum']], start()), version: 7 };
  v7.entries = v7.entries.map((e) => ({ ...e, marker: 'dot' }));
  const text = JSON.stringify(v7);
  const s = fakeStorage({ [R.V7_STORAGE_KEY]: text });
  const d = R.loadData(s);
  assert.equal(d.version, 8);
  assert.ok(d.entries.every((e) => !('marker' in e)));
  assert.deepEqual(d.entries.map((e) => e.productId), ['cosrx', 'serum']);
  assert.equal(s.store[R.V7_STORAGE_KEY], text);
  assert.deepEqual(R.loadData(s), d);
});
test('new entries have no marker', () => {
  const d = log([[1, 'cosrx']]);
  assert.ok(!('marker' in d.entries[0]));
});
test('clearing removes the log and every backup, and starts empty', () => {
  const s = fakeStorage({ [R.V7_STORAGE_KEY]: JSON.stringify({ ...mine(), version: 7 }), [R.V2_STORAGE_KEY]: v2Log });
  R.loadData(s);
  R.clearData(s);
  assert.deepEqual(R.loadData(s), R.emptyData());
  assert.equal(s.store[R.V7_STORAGE_KEY], undefined);
  assert.equal(s.store[R.V2_STORAGE_KEY], undefined);
});

console.log('Import a log');
const exportOf = (data) => JSON.stringify({ app: 'Routine Tracker', exportedAt: '2026-12-15T10:00:00.000Z', data });
test('importing into an empty app brings everything', () => {
  const mineData = log([[1, 'cosrx'], [2, 'serum'], [3, 'mask-moisture']], start());
  const withAnswer = R.addAnswer(mineData, { productId: 'cosrx', nights: [night(8)], kind: 'no', now: at(9, 21) });
  const full = R.startTreatment(withAnswer, 'chin-cream', at(4, 21));
  const { data, added } = R.importData(R.emptyData(), exportOf(full));
  assert.deepEqual(data, full);
  assert.deepEqual(added, { routines: 4, entries: 3, answers: 1, starts: 1, treatments: 1 });
});
test('importing adds only what is new and changes nothing else', () => {
  const old = log([[1, 'cosrx'], [2, 'serum']], start());
  const now = log([[3, 'serum']], R.editRoutine(old, 'serum', { name: 'Renamed serum' }));
  const { data, added } = R.importData(now, exportOf(old));
  assert.deepEqual(added, { routines: 0, entries: 0, answers: 0, starts: 0, treatments: 0 });
  assert.deepEqual(data, now);
  const more = log([[4, 'serum']], old);
  const merged = R.importData(now, exportOf(more));
  assert.equal(merged.added.entries, 1);
  assert.equal(merged.data.routines.find((r) => r.id === 'serum').name, 'Renamed serum');
  assert.equal(merged.data.entries.length, 4);
});
test('importing the same file twice changes nothing the second time', () => {
  const file = exportOf(log([[1, 'cosrx']], start()));
  const once = R.importData(R.emptyData(), file).data;
  const twice = R.importData(once, file);
  assert.deepEqual(twice.data, once);
  assert.equal(Object.values(twice.added).reduce((a, b) => a + b), 0);
});
test('an imported routine whose marker is taken gets the next free one', () => {
  const here = R.addRoutine(R.emptyData(), { type: 'nightly', area: 'face', name: 'Toner', marker: 'ring' }).data;
  const { data } = R.importData(here, exportOf(mine()));
  const serum = data.routines.find((r) => r.id === 'serum');
  assert.notEqual(serum.marker, 'ring');
  assert.equal(new Set(data.routines.map((r) => r.marker)).size, data.routines.length);
});
test('older exports (version 7, with markers on entries) import', () => {
  const v7 = { ...log([[1, 'cosrx']], start()), version: 7 };
  v7.entries = v7.entries.map((e) => ({ ...e, marker: 'dot' }));
  const { data } = R.importData(R.emptyData(), exportOf(v7));
  assert.equal(data.version, 8);
  assert.ok(!('marker' in data.entries[0]));
});
test('a file that is not an export, or is damaged, changes nothing', () => {
  for (const text of ['{oops', '[]', JSON.stringify({ app: 'Other', data: mine() }),
    JSON.stringify({ app: 'Routine Tracker', data: { version: 99 } }),
    exportOf({ ...mine(), routines: 'nope' })]) {
    assert.throws(() => R.importData(mine(), text), /Nothing was changed/);
  }
});

console.log('Saving online (sync logic)');
const S = require('../sync.js');
const synced = (data) => {
  // A state where everything in data is already saved online.
  let st = S.findChanges(data, S.emptyState('u1'), new Date('2026-12-15T10:00:00Z'));
  for (const t of S.TABLES) st = S.markPushed(st, t, st.pending[t]);
  return st;
};
const asRow = (data, st, table, id, at, extra = {}) => {
  const s2 = { ...st, pending: { ...st.pending, [table]: { [id]: { at, json: JSON.stringify(S.normalize(table, S.itemsOf(data)[table][id], id)) } } } };
  return { ...S.rowsToPush(data, s2, table, 'u1')[0], ...extra };
};
test('every item survives the trip to a row and back', () => {
  let d = log([[1, 'cosrx'], [2, 'skipped'], [3, 'mask-moisture']], start());
  d = R.addAnswer(d, { productId: 'cosrx', nights: [night(8)], kind: 'maybe', now: at(9, 21) });
  d = R.startTreatment(d, 'chin-cream', at(4, 21));
  const st = S.findChanges(d, S.emptyState('u1'));
  for (const t of S.TABLES) {
    const rows = S.rowsToPush(d, st, t, 'u1');
    assert.equal(rows.length, Object.keys(S.itemsOf(d)[t]).length, t);
    const back = S.applyRows(R.emptyData(), S.emptyState('u1'), t, rows.map((r) => ({ ...r, synced_at: 'x' })));
    assert.deepEqual(S.itemsOf(back.data)[t], S.itemsOf(d)[t], t);
  }
});
test('rows carry no marker on entries and nothing outside the table columns', () => {
  const d = log([[1, 'cosrx']], start());
  const [row] = S.rowsToPush(d, S.findChanges(d, S.emptyState('u1')), 'entries', 'u1');
  assert.deepEqual(Object.keys(row).sort(), ['added_later', 'area', 'changed_at', 'deleted', 'id', 'kind',
    'logged_at', 'nick', 'night', 'product', 'product_id', 'routine', 'user_id']);
});
test('only real changes are pending, and an undo becomes a delete', () => {
  const d = log([[1, 'cosrx'], [2, 'serum']], start());
  let st = synced(d);
  assert.equal(S.hasPending(st), false);
  const undone = R.removeEntry(d, d.entries[1].id);
  st = S.findChanges(undone, st);
  assert.deepEqual(Object.keys(st.pending.entries), [d.entries[1].id]);
  assert.equal(st.pending.entries[d.entries[1].id].json, null);
  const [row] = S.rowsToPush(undone, st, 'entries', 'u1');
  assert.equal(row.deleted, true);
  assert.equal(row.product_id, 'serum');
  st = S.markPushed(st, 'entries', st.pending.entries);
  assert.equal(S.hasPending(st), false);
  assert.equal(st.base.entries[d.entries[1].id], undefined);
});
test('a change keeps the time it was first made until it changes again', () => {
  const d = mine();
  let st = synced(d);
  const e1 = R.editRoutine(d, 'serum', { name: 'Serum A' });
  st = S.findChanges(e1, st, new Date('2026-12-15T11:00:00Z'));
  st = S.findChanges(e1, st, new Date('2026-12-15T12:00:00Z'));
  assert.equal(st.pending.routines.serum.at, '2026-12-15T11:00:00.000Z');
  st = S.findChanges(R.editRoutine(e1, 'serum', { name: 'Serum B' }), st, new Date('2026-12-15T13:00:00Z'));
  assert.equal(st.pending.routines.serum.at, '2026-12-15T13:00:00.000Z');
});
test('a change made while sending stays pending', () => {
  const d = mine();
  let st = S.findChanges(R.editRoutine(d, 'serum', { name: 'A' }), synced(d), new Date('2026-12-15T11:00:00Z'));
  const sent = { ...st.pending.routines };
  st = S.findChanges(R.editRoutine(d, 'serum', { name: 'B' }), st, new Date('2026-12-15T11:00:05Z'));
  st = S.markPushed(st, 'routines', sent);
  assert.equal(JSON.parse(st.pending.routines.serum.json).name, 'B');
});
test('entries from another device are added in order; an undo there removes it here', () => {
  const d = log([[1, 'cosrx'], [3, 'serum']], start());
  const st = synced(d);
  const other = log([[2, 'serum']], d);
  const newEntry = other.entries.find((e) => e.night === night(2));
  const row = asRow(other, st, 'entries', newEntry.id, '2026-12-15T12:00:00.000Z');
  let r = S.applyRows(d, st, 'entries', [row]);
  assert.deepEqual(r.data.entries.map((e) => e.night), [night(1), night(2), night(3)]);
  assert.equal(S.hasPending(S.findChanges(r.data, r.state)), false);
  r = S.applyRows(r.data, r.state, 'entries', [{ ...row, deleted: true, changed_at: '2026-12-15T13:00:00.000Z' }]);
  assert.deepEqual(r.data.entries.map((e) => e.night), [night(1), night(3)]);
});
test('the most recent edit of a routine wins, whichever arrives last', () => {
  const d = mine();
  const base = synced(d);
  const there = R.editRoutine(d, 'serum', { name: 'Edited there' });
  const here = R.editRoutine(d, 'serum', { name: 'Edited here' });
  // Edited here later than there: the phone keeps its edit.
  let st = S.findChanges(here, base, new Date('2026-12-15T12:00:00Z'));
  let r = S.applyRows(here, st, 'routines', [asRow(there, base, 'routines', 'serum', '2026-12-15T11:00:00.000Z')]);
  assert.equal(r.data.routines.find((x) => x.id === 'serum').name, 'Edited here');
  assert.ok(r.state.pending.routines.serum);
  // Edited there later: the other device's edit wins.
  st = S.findChanges(here, base, new Date('2026-12-15T10:30:00Z'));
  r = S.applyRows(here, st, 'routines', [asRow(there, base, 'routines', 'serum', '2026-12-15T11:00:00.000Z')]);
  assert.equal(r.data.routines.find((x) => x.id === 'serum').name, 'Edited there');
  assert.equal(r.state.pending.routines.serum, undefined);
});
test('routines from the account come in their order', () => {
  const d = mine();
  const st = S.findChanges(d, S.emptyState('u1'));
  const rows = S.rowsToPush(d, st, 'routines', 'u1').reverse();
  const r = S.applyRows(R.emptyData(), S.emptyState('u1'), 'routines', rows);
  assert.deepEqual(r.data.routines.map((x) => x.id), d.routines.map((x) => x.id));
});
test('two routines given the same marker on two devices are told apart', () => {
  const d = mine();
  const clash = { ...d, routines: [...d.routines, { ...d.routines[0], id: 'other', name: 'Other', marker: 'ring' }] };
  const fixed = S.repairMarkers(clash);
  assert.equal(new Set(fixed.routines.map((x) => x.marker)).size, fixed.routines.length);
  assert.equal(fixed.routines[0].marker, 'ring');
  R.checkData(fixed);
});

console.log('Updates');
test('every app file has the same version', () => {
  for (const file of ['index.html', 'style.css', 'rules.js', 'app.js', 'sync.js', 'service-worker.js']) {
    const found = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').match(/routine-tracker-v\d+/g);
    assert.deepEqual([...new Set(found)], [R.VERSION], file);
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
