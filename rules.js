// Data and routine rules for Routine Tracker.
// Pure functions only (no DOM), so they can be tested with Node:
//   node tests/rules.test.js
// In the browser this file defines a global `Rules`.

(function (root) {
  // Must match the version in index.html, app.js, style.css and
  // service-worker.js, so old and new files never run together.
  const VERSION = 'routine-tracker-v9';

  // A "night" runs from 4:00 am to 3:59 am the next day, so logging at
  // 3 am after a late night still counts for the evening before.
  const NIGHT_END_HOUR = 4;
  // Tonight's skincare sheet only opens between 7 pm and 4 am.
  const EVENING_START_HOUR = 19;
  // After this many nights in a row with no skincare entry, the app can't
  // know what was used, so it counts the last one as a possible use of any
  // "once every N nights" product and waits N nights from there.
  const GAP_NIGHTS = 3;

  const STORAGE_KEY = 'routineTracker.v5';
  const V4_STORAGE_KEY = 'routineTracker.v4';
  const V3_STORAGE_KEY = 'routineTracker.v3';
  const V2_STORAGE_KEY = 'routineTracker.v2';
  const V1_STORAGE_KEY = 'routineTracker.skincare.log';

  const AREAS = ['face', 'chin', 'hair'];
  const RULE_TYPES = ['nightly', 'interval', 'cycle', 'treatment'];
  // Where each rule type can be used. The face gets one product a night
  // (nightly, or a due interval one); a chin routine and any treatment get
  // their own checkbox; hair follows its cycle.
  const AREAS_FOR_TYPE = {
    nightly: ['face', 'chin'],
    interval: ['face'],
    cycle: ['hair'],
    treatment: ['face', 'chin'],
  };
  // Marker shapes for new routines, in the order they're given out.
  const MARKERS = {
    skincare: ['ring', 'dot', 'triangle', 'square', 'square-ring', 'triangle-down', 'bar'],
    haircare: ['diamond', 'diamond-ring', 'bar-hair'],
  };

  // The starting routines. They're copied into the saved data the first time;
  // after that, the saved copy is the one that counts.
  //
  // id:     permanent; entries point to it, so names can change freely
  // name:   full name; `nick` is how it's called in sentences
  // area:   'face' | 'chin' | 'hair'. Face routines share one product a night;
  //         a chin routine is logged on its own, independent of the face.
  // marker: 'dot' | 'ring' | 'triangle' | 'diamond'
  // paused: true while it's paused in Settings (hidden, history kept)
  // rule, one of four types:
  //   { type: 'nightly' }                        every night
  //   { type: 'interval', nights }               once every N nights, alone
  //                                              (replaces the nightly one)
  //   { type: 'cycle', uses, repeat, then }      X of `repeat`, then 1 of `then`;
  //                                              each is { id, name, nick }
  //   { type: 'treatment', days }                N days, started manually
  const DEFAULT_ROUTINES = [
    {
      id: 'serum', name: 'Dr. Reju-All Advanced Retino-Mela serum', nick: 'serum',
      area: 'face', marker: 'ring', paused: false, rule: { type: 'nightly' },
    },
    {
      id: 'cosrx', name: 'COSRX BHA Blackhead Power Liquid', nick: 'COSRX',
      area: 'face', marker: 'dot', paused: false, rule: { type: 'interval', nights: 7 },
    },
    {
      id: 'chin-cream', name: 'Chin cream', nick: 'chin cream',
      area: 'chin', marker: 'triangle', paused: false, rule: { type: 'treatment', days: 30 },
    },
    {
      id: 'hair-masks', name: 'Hair masks', nick: 'hair mask', area: 'hair', marker: 'diamond', paused: false,
      rule: {
        type: 'cycle', uses: 3,
        repeat: { id: 'mask-moisture', name: 'Garnier Fructis Hair Food Avocado Mask', nick: 'avocado mask' },
        then: { id: 'mask-repair', name: 'Yellow Reparative Mask', nick: 'repair mask' },
      },
    },
  ];

  // Everything saved on the phone:
  //   routines    see above (products are worked out from them)
  //   entries     what was used or skipped
  //   starts      { [productId]: { kind: 'date' | 'unsure', lastUsed, answeredOn } }
  //               the answer to "When did you last use it?", asked only when
  //               it isn't in the log ('long-ago' only in older answers)
  //   answers     [{ id, productId, nights, kind: 'no' | 'maybe', answeredAt }]
  //               answers to "Did you use it last night?" (not log entries)
  //   treatments  { [productId]: { startedOn, keepGoing, finishedOn } }
  function emptyData() {
    return {
      version: 5,
      routines: JSON.parse(JSON.stringify(DEFAULT_ROUTINES)),
      entries: [],
      starts: {},
      answers: [],
      treatments: {},
    };
  }

  // ---------- Products ----------
  // A product is something that can be logged. Each routine is one product,
  // except a cycle, which has two. Products are worked out from the routines:
  //   { id, routineId, name, nick, area, category, marker, paused, rule }
  //   category: 'skincare' (face and chin) | 'haircare'
  //   a cycle's rule becomes, for each of its two products:
  //     { type: 'cycle', role: 'repeat', uses, partner }   X uses of this one...
  //     { type: 'cycle', role: 'once', partner }           ...then 1 of this one

  function productsOfRoutines(routines) {
    return routines.flatMap((r) => {
      const base = {
        routineId: r.id, area: r.area, category: r.area === 'hair' ? 'haircare' : 'skincare',
        marker: r.marker, paused: r.paused,
      };
      if (r.rule.type !== 'cycle') return [{ ...base, id: r.id, name: r.name, nick: r.nick, rule: r.rule }];
      const { uses, repeat, then } = r.rule;
      return [
        { ...base, ...repeat, rule: { type: 'cycle', role: 'repeat', uses, partner: then.id } },
        { ...base, ...then, rule: { type: 'cycle', role: 'once', partner: repeat.id } },
      ];
    });
  }

  const productCache = new WeakMap();
  function products(data) {
    if (!productCache.has(data.routines)) productCache.set(data.routines, productsOfRoutines(data.routines));
    return productCache.get(data.routines);
  }

  function productById(data, id) {
    return products(data).find((p) => p.id === id) || null;
  }

  // Which log a product belongs to. Each one is independent of the others:
  //   'skin'       the face: one product a night
  //   'treatment'  its own checkbox (a treatment, or anything on the chin)
  //   'hair'
  function routineOf(product) {
    if (product.rule.type === 'treatment' || product.area === 'chin') return 'treatment';
    return product.area === 'hair' ? 'hair' : 'skin';
  }

  // Only routines that aren't paused. productById still finds paused ones, so
  // their past entries show normally.
  function productsIn(data, routine) {
    return products(data).filter((p) => !p.paused && routineOf(p) === routine);
  }

  // ---------- Editing routines ----------

  const LIMITS = {
    name: 60, nick: 30,
    nights: [2, 60], uses: [1, 20], days: [1, 365],
  };

  function routineById(data, id) {
    return data.routines.find((r) => r.id === id) || null;
  }

  // What's wrong with a routine's settings, in words, or null if nothing.
  function routineProblem(r) {
    const text = (value, max) => typeof value === 'string' && value.trim() && value.length <= max;
    const within = (n, [min, max]) => Number.isInteger(n) && n >= min && n <= max;
    if (!text(r.name, LIMITS.name)) return `Give it a name (up to ${LIMITS.name} letters).`;
    if (!text(r.nick, LIMITS.nick)) return `Give it a short name (up to ${LIMITS.nick} letters).`;
    if (!AREAS.includes(r.area)) return 'Choose face, chin or hair.';
    const { rule } = r;
    if (!RULE_TYPES.includes(rule.type)) return 'Choose a kind of routine.';
    if (!AREAS_FOR_TYPE[rule.type].includes(r.area)) {
      return `This kind of routine can only be for: ${AREAS_FOR_TYPE[rule.type].join(' or ')}.`;
    }
    if (rule.type === 'interval' && !within(rule.nights, LIMITS.nights)) {
      return `The number of nights must be from ${LIMITS.nights[0]} to ${LIMITS.nights[1]}.`;
    }
    if (rule.type === 'treatment' && !within(rule.days, LIMITS.days)) {
      return `The length must be from ${LIMITS.days[0]} to ${LIMITS.days[1]} days.`;
    }
    if (rule.type === 'cycle') {
      if (!within(rule.uses, LIMITS.uses)) return `"How many in a row" must be from ${LIMITS.uses[0]} to ${LIMITS.uses[1]}.`;
      if (!text(rule.repeat.name, LIMITS.name) || !text(rule.then.name, LIMITS.name)) {
        return `Give both products a name (up to ${LIMITS.name} letters).`;
      }
    }
    return null;
  }

  // Changes a routine's names and settings. Its id, area, rule type and
  // products' ids never change, so the log keeps pointing to it. Past entries
  // keep the names they were logged with. Throws if a setting isn't valid.
  //   changes: { name, nick, nights, days, uses, repeatName, thenName }
  function editRoutine(data, id, changes) {
    const old = routineById(data, id);
    if (!old) throw new Error(`Unknown routine: ${id}`);
    const trim = (value, fallback) => (typeof value === 'string' ? value.trim() : fallback);
    const routine = { ...old, name: trim(changes.name, old.name), nick: trim(changes.nick, old.nick), rule: { ...old.rule } };
    const { rule } = routine;
    if (rule.type === 'interval' && 'nights' in changes) rule.nights = changes.nights;
    if (rule.type === 'treatment' && 'days' in changes) rule.days = changes.days;
    if (rule.type === 'cycle') {
      if ('uses' in changes) rule.uses = changes.uses;
      const item = (product, name) => {
        const named = trim(name, product.name);
        return named === product.name ? { ...product } : { ...product, name: named, nick: named.toLowerCase() };
      };
      rule.repeat = item(rule.repeat, changes.repeatName);
      rule.then = item(rule.then, changes.thenName);
    }
    const problem = routineProblem(routine);
    if (problem) throw new Error(problem);
    return { ...data, routines: data.routines.map((r) => (r.id === id ? routine : r)) };
  }

  // Two active routines that would compete for the same spot, or null. The
  // face has one "every night" product and hair follows one cycle.
  function routineConflict(data, routine) {
    if (routine.paused) return null;
    const single = (routine.area === 'face' && routine.rule.type === 'nightly') || routine.rule.type === 'cycle';
    if (!single) return null;
    const other = data.routines.find((r) => r.id !== routine.id && !r.paused
      && r.area === routine.area && r.rule.type === routine.rule.type);
    if (!other) return null;
    return routine.rule.type === 'cycle'
      ? `Hair follows one cycle at a time. Pause or delete ${other.name} first.`
      : `The face has one every-night product. Pause or delete ${other.name} first.`;
  }

  function setPaused(data, id, paused) {
    const routine = routineById(data, id);
    if (!routine) throw new Error(`Unknown routine: ${id}`);
    const problem = routineConflict(data, { ...routine, paused });
    if (problem) throw new Error(problem);
    return { ...data, routines: data.routines.map((r) => (r.id === id ? { ...r, paused } : r)) };
  }

  // The first marker shape that no routine or entry uses yet.
  function nextMarker(data, area) {
    const shapes = MARKERS[area === 'hair' ? 'haircare' : 'skincare'];
    const used = new Set([...products(data).map((p) => p.marker), ...data.entries.map((e) => e.marker)]);
    return shapes.find((m) => !used.has(m)) || shapes[shapes.length - 1];
  }

  // Adds a new routine. Throws, with the reason in words, if anything's wrong.
  //   { type, area, name, nick, nights, days, uses, repeatName, thenName, now }
  // The short name is optional: without one, the name is used in sentences.
  // Returns { data, id }.
  function addRoutine(data, fields) {
    const { type, area } = fields;
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    if (!RULE_TYPES.includes(type)) throw new Error('Choose a kind of routine.');
    const id = `r-${newId()}`;
    const name = text(fields.name);
    const routine = {
      id, name, nick: text(fields.nick) || name, area, marker: null, paused: false, rule: { type },
    };
    if (type === 'interval') routine.rule.nights = fields.nights;
    if (type === 'treatment') routine.rule.days = fields.days;
    if (type === 'cycle') {
      routine.nick = name.toLowerCase();
      const item = (suffix, value) => ({ id: `${id}-${suffix}`, name: text(value), nick: text(value).toLowerCase() });
      routine.rule.uses = fields.uses;
      routine.rule.repeat = item('a', fields.repeatName);
      routine.rule.then = item('b', fields.thenName);
    }
    const problem = routineProblem(routine) || routineConflict(data, routine);
    if (problem) throw new Error(problem);
    routine.marker = nextMarker(data, area);
    return { data: { ...data, routines: [...data.routines, routine] }, id };
  }

  // Removes the routine. Its entries stay in History with their saved names.
  function deleteRoutine(data, id) {
    if (!routineById(data, id)) throw new Error(`Unknown routine: ${id}`);
    return { ...data, routines: data.routines.filter((r) => r.id !== id) };
  }

  // ---------- Dates and nights ----------

  function pad(n) { return String(n).padStart(2, '0'); }

  function dateStr(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function parseNight(night) {
    const [y, m, d] = night.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  // True only for a real date written as YYYY-MM-DD.
  function isNight(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && dateStr(parseNight(value)) === value;
  }

  // Which night a moment belongs to: before 4 am counts as the previous day.
  function nightOf(now) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (now.getHours() < NIGHT_END_HOUR) d.setDate(d.getDate() - 1);
    return dateStr(d);
  }

  function addDays(night, n) {
    const d = parseNight(night);
    d.setDate(d.getDate() + n);
    return dateStr(d);
  }

  function nightsBetween(earlier, later) {
    const [a, b] = [earlier, later].map((s) => {
      const [y, m, d] = s.split('-').map(Number);
      return Date.UTC(y, m - 1, d);
    });
    return Math.round((b - a) / 86400000);
  }

  function isEvening(now) {
    const h = now.getHours();
    return h >= EVENING_START_HOUR || h < NIGHT_END_HOUR;
  }

  // ---------- Entries ----------
  // {
  //   id, night: 'YYYY-MM-DD', routine: 'skin' | 'treatment' | 'hair',
  //   kind: 'used' | 'skipped' ('unsure' only in entries from older versions),
  //   productId, product: name at the time of logging (both null unless used),
  //   nick: short name at the time (null unless used), area: 'face' | 'chin' | 'hair',
  //   marker: the product's marker at the time (null unless used),
  //   loggedAt: ISO string, addedLater: boolean
  // Saving the names means editing or deleting a routine never changes History.
  // }
  // "Skipped" is a saved entry. "No entry" is the absence of one and is
  // never treated as a skip.

  function newId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function byTime(a, b) {
    if (a.night !== b.night) return a.night < b.night ? -1 : 1;
    return a.loggedAt < b.loggedAt ? -1 : a.loggedAt > b.loggedAt ? 1 : 0;
  }

  function sorted(entries) {
    return [...entries].sort(byTime);
  }

  function entriesForNight(data, night) {
    return sorted(data.entries).filter((e) => e.night === night);
  }

  function skinEntryFor(data, night) {
    return data.entries.find((e) => e.routine === 'skin' && e.night === night) || null;
  }

  function treatmentEntryFor(data, productId, night) {
    return data.entries.find(
      (e) => e.routine === 'treatment' && e.productId === productId && e.night === night
    ) || null;
  }

  // Returns new data with the entry added. A skip is always for the face.
  // Throws if the entry is invalid, or if that night already has a face
  // entry or the same treatment (undo it first).
  function addEntry(data, { kind, productId = null, night, now = new Date(), addedLater = false }) {
    if (kind !== 'used' && kind !== 'skipped') throw new Error(`Unknown kind: ${kind}`);
    const product = kind === 'used' ? productById(data, productId) : null;
    if (kind === 'used' && !product) throw new Error(`Unknown product: ${productId}`);
    const routine = product ? routineOf(product) : 'skin';
    if (routine === 'skin' && skinEntryFor(data, night)) {
      throw new Error(`Night ${night} already has a skincare entry`);
    }
    if (routine === 'treatment' && treatmentEntryFor(data, productId, night)) {
      throw new Error(`Night ${night} already has ${productId}`);
    }
    const entry = {
      id: newId(),
      night,
      routine,
      kind,
      productId: product ? product.id : null,
      product: product ? product.name : null,
      nick: product ? product.nick : null,
      area: product ? product.area : 'face',
      marker: product ? product.marker : null,
      loggedAt: now.toISOString(),
      addedLater,
    };
    return { ...data, entries: sorted([...data.entries, entry]) };
  }

  function removeEntry(data, id) {
    return { ...data, entries: data.entries.filter((e) => e.id !== id) };
  }

  // ---------- Answers about "once every N nights" products ----------

  // Latest date that can be picked for "When did you last use it?": last
  // night. Tonight's use is logged on tonight's sheet.
  function latestStartDate(now) {
    return addDays(nightOf(now), -1);
  }

  function setStart(data, { productId, kind, lastUsed = null, now = new Date() }) {
    if (!['date', 'unsure'].includes(kind)) throw new Error(`Unknown answer: ${kind}`);
    if (kind === 'date' && (!isNight(lastUsed) || lastUsed > latestStartDate(now))) {
      throw new Error(`Not a valid date: ${lastUsed}`);
    }
    const start = { kind, lastUsed: kind === 'date' ? lastUsed : null, answeredOn: nightOf(now) };
    return { ...data, starts: { ...data.starts, [productId]: start } };
  }

  // The starting answer, if it counts. An older version also asked when the
  // product was already in the log. Then the log counts, not "not sure" or
  // "long ago". A date is kept because it's a definite use. An entry added
  // after "I don't remember" doesn't cancel that answer's wait.
  function startFor(data, productId) {
    const start = data.starts[productId];
    if (!start || start.kind === 'date') return start || null;
    const alreadyLogged = data.entries.some((e) => e.kind === 'used' && e.productId === productId
      && nightOf(new Date(e.loggedAt)) < start.answeredOn);
    return alreadyLogged ? null : start;
  }

  // Ask only when there's no answer and the product isn't in the log at all.
  function needsStart(data, productId) {
    return !startFor(data, productId) && !confirmedUses(data, productId).length;
  }

  function removeStart(data, productId) {
    const starts = { ...data.starts };
    delete starts[productId];
    return { ...data, starts };
  }

  function addAnswer(data, { productId, nights, kind, now = new Date() }) {
    if (kind !== 'no' && kind !== 'maybe') throw new Error(`Unknown answer: ${kind}`);
    const answer = { id: newId(), productId, nights: [...nights], kind, answeredAt: now.toISOString() };
    return { ...data, answers: [...data.answers, answer] };
  }

  function removeAnswer(data, id) {
    return { ...data, answers: data.answers.filter((a) => a.id !== id) };
  }

  // Answers to show on a day. A real entry for that night replaces them.
  function answersForNight(data, night) {
    if (skinEntryFor(data, night)) return [];
    return data.answers.filter((a) => a.nights.includes(night));
  }

  // ---------- Skincare rules ----------

  // Nights the product was definitely used: logged, plus the starting date.
  function confirmedUses(data, productId) {
    const nights = data.entries
      .filter((e) => e.kind === 'used' && e.productId === productId)
      .map((e) => e.night);
    const start = data.starts[productId];
    if (start && start.kind === 'date') nights.push(start.lastUsed);
    return nights.sort();
  }

  // Runs of nights in a row before `night` that the app knows nothing about.
  // Nights up to the last definite use don't matter, and the starting answer
  // covers everything before the day it was given.
  function unknownRuns(data, productId, night) {
    const known = new Set(data.entries.filter((e) => e.routine === 'skin').map((e) => e.night));
    for (const a of data.answers) {
      if (a.productId === productId) a.nights.forEach((n) => known.add(n));
    }
    const uses = confirmedUses(data, productId).filter((n) => n < night);
    const start = startFor(data, productId);
    const from = [];
    if (uses.length) from.push(addDays(uses[uses.length - 1], 1));
    if (start) from.push(start.answeredOn);
    if (!from.length) return [];

    const runs = [];
    let run = [];
    for (let n = from.sort().pop(); n < night; n = addDays(n, 1)) {
      if (!known.has(n)) {
        run.push(n);
      } else if (run.length) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length) runs.push(run);
    return runs;
  }

  // The latest night the product might have been used without being logged:
  // { night, reason: 'unsure' | 'maybe' | 'gap' }, or null.
  function lastPossibleUse(data, productId, night) {
    const found = [];
    const start = startFor(data, productId);
    if (start && start.kind === 'unsure') found.push({ night: start.answeredOn, reason: 'unsure' });
    for (const a of data.answers) {
      if (a.productId !== productId || a.kind !== 'maybe') continue;
      const open = a.nights.filter((n) => n < night && !skinEntryFor(data, n)).sort();
      if (open.length) found.push({ night: open[open.length - 1], reason: 'maybe' });
    }
    for (const run of unknownRuns(data, productId, night)) {
      if (run.length >= GAP_NIGHTS) found.push({ night: run[run.length - 1], reason: 'gap' });
    }
    return found.reduce((latest, f) => (!latest || f.night > latest.night ? f : latest), null);
  }

  // Where a "once every N nights" product stands on `night`:
  //   due         suggest it
  //   lastUsed    last night it was definitely used, or null
  //   possible    a later possible use that it's waiting on, or null
  //   ask         unlogged nights to ask about before suggesting it, or null
  //   needsStart  not in the log, and "When did you last use it?" isn't answered
  function intervalStatus(data, productId, night) {
    const { nights } = productById(data, productId).rule;
    const tooSoon = (n) => nightsBetween(n, night) < nights;
    const uses = confirmedUses(data, productId).filter((n) => n < night);
    const lastUsed = uses.length ? uses[uses.length - 1] : null;
    const status = { due: false, lastUsed, possible: null, ask: null, needsStart: false };

    if (!lastUsed && !startFor(data, productId)) return { ...status, needsStart: true };

    const possible = lastPossibleUse(data, productId, night);
    if (possible && tooSoon(possible.night) && (!lastUsed || possible.night > lastUsed)) {
      return { ...status, possible };
    }
    if (lastUsed && tooSoon(lastUsed)) return status;

    const runs = unknownRuns(data, productId, night);
    const latest = runs[runs.length - 1];
    if (latest && latest[latest.length - 1] === addDays(night, -1) && latest.length < GAP_NIGHTS) {
      return { ...status, ask: latest };
    }
    return { ...status, due: true };
  }

  // The product to suggest: a due "once every N nights" product, otherwise
  // the nightly one. While anything is unknown, it stays with the nightly one.
  function skinSuggestion(data, night) {
    const face = productsIn(data, 'skin');
    return face.find((p) => p.rule.type === 'interval' && intervalStatus(data, p.id, night).due)
      || face.find((p) => p.rule.type === 'nightly')
      || null;
  }

  // Which sheet to show when the app opens, or null for none:
  //   { kind: 'start', productId }       "When did you last use it?", only
  //                                      when it isn't in the log
  //   { kind: 'ask', productId, nights } "Did you use it last night?", asked
  //                                      only when it could change tonight
  //   { kind: 'tonight' }                7 pm–4 am, tonight not logged yet
  function openingSheet(data, now) {
    const tonight = nightOf(now);
    const intervals = productsIn(data, 'skin').filter((p) => p.rule.type === 'interval');
    const unanswered = intervals.find((p) => needsStart(data, p.id));
    if (unanswered) return { kind: 'start', productId: unanswered.id };
    if (skinEntryFor(data, tonight)) return null;
    for (const p of intervals) {
      const { ask } = intervalStatus(data, p.id, tonight);
      if (ask) return { kind: 'ask', productId: p.id, nights: ask };
    }
    return isEvening(now) && skinSuggestion(data, tonight) ? { kind: 'tonight' } : null;
  }

  // For adding a past night: the closest definite use that is too close to
  // `night`, before or after it. Null if there's none, or for other rules.
  function nearbyUse(data, productId, night) {
    const { rule } = productById(data, productId);
    if (rule.type !== 'interval') return null;
    const distance = (n) => Math.abs(nightsBetween(n, night));
    const close = confirmedUses(data, productId)
      .filter((n) => n !== night && distance(n) < rule.nights)
      .sort((a, b) => distance(a) - distance(b));
    return close[0] || null;
  }

  // ---------- Treatments ----------

  // Day 1 is the day it was started. Days follow the calendar, so a missed
  // night never stops or resets the count.
  //   state: 'pickup' | 'active' | 'finished'
  //   checkIn: the last day has arrived and neither button was chosen yet
  function treatmentStatus(data, productId, night) {
    const { days } = productById(data, productId).rule;
    const t = data.treatments[productId];
    if (!t) return { state: 'pickup', days };
    if (t.finishedOn) return { state: 'finished', days };
    const day = nightsBetween(t.startedOn, night) + 1;
    return {
      state: 'active',
      day,
      days,
      keepGoing: t.keepGoing,
      checkIn: day >= days && !t.keepGoing,
      done: Boolean(treatmentEntryFor(data, productId, night)),
    };
  }

  // Whether a checkbox routine applies that night: a treatment while it was
  // running, an every-night one always.
  function coversNight(data, productId, night) {
    const product = productById(data, productId);
    if (!product) return false;
    return product.rule.type === 'treatment' ? treatmentCovers(data, productId, night) : true;
  }

  // Whether the treatment was running that night (for past days too).
  function treatmentCovers(data, productId, night) {
    const t = data.treatments[productId];
    return Boolean(t) && night >= t.startedOn && (!t.finishedOn || night <= t.finishedOn);
  }

  function updateTreatment(data, productId, changes) {
    const current = data.treatments[productId];
    if (!current) throw new Error(`${productId} hasn't been started`);
    return { ...data, treatments: { ...data.treatments, [productId]: { ...current, ...changes } } };
  }

  function startTreatment(data, productId, now = new Date()) {
    if (data.treatments[productId]) throw new Error(`${productId} was already started`);
    const treatment = { startedOn: nightOf(now), keepGoing: false, finishedOn: null };
    return { ...data, treatments: { ...data.treatments, [productId]: treatment } };
  }

  // Only for a wrong tap on the first day, before anything is logged.
  function canUndoStart(data, productId, night) {
    const t = data.treatments[productId];
    return Boolean(t) && t.startedOn === night && !t.finishedOn
      && !data.entries.some((e) => e.productId === productId);
  }

  function undoStartTreatment(data, productId) {
    const treatments = { ...data.treatments };
    delete treatments[productId];
    return { ...data, treatments };
  }

  function keepTreatmentGoing(data, productId) {
    return updateTreatment(data, productId, { keepGoing: true });
  }

  function finishTreatment(data, productId, now = new Date()) {
    return updateTreatment(data, productId, { finishedOn: nightOf(now) });
  }

  // ---------- Hair rules ----------

  // { next, other, done, of, lastNight, doneOn }, or null with no hair cycle.
  //   next/other: product ids; done: uses of the repeated mask since the last
  //   repair (capped for display); lastNight: night of the most recent mask.
  function hairStatus(data, night) {
    const repeat = productsIn(data, 'hair')
      .find((p) => p.rule.type === 'cycle' && p.rule.role === 'repeat');
    if (!repeat) return null;
    const { uses, partner } = repeat.rule;
    const hair = sorted(data.entries).filter((e) => e.routine === 'hair' && e.kind === 'used'
      && (e.productId === repeat.id || e.productId === partner));
    let count = 0;
    for (const e of hair) count = e.productId === partner ? 0 : count + 1;
    const last = hair.length ? hair[hair.length - 1] : null;
    const partnerIsNext = count >= uses;
    return {
      next: partnerIsNext ? partner : repeat.id,
      other: partnerIsNext ? repeat.id : partner,
      done: Math.min(count, uses),
      of: uses,
      lastNight: last ? last.night : null,
      doneOn: hair.some((e) => e.night === night),
    };
  }

  // ---------- Storage ----------

  const SLOT_TO_PRODUCT = {
    exfoliant: 'cosrx',
    retinoid: 'serum',
    moisture: 'mask-moisture',
    protein: 'mask-repair',
  };

  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  // Version 1's log ({ id, date, type }) as version 2 data. It allowed
  // several entries per day; the last one per day wins.
  function migrateV1(oldLog) {
    if (!Array.isArray(oldLog)) throw new Error("The first version's log is not a list");
    const map = { 'used-bha': 'exfoliant', 'used-retinoid': 'retinoid' };
    const perNight = new Map();
    for (const old of oldLog) {
      const slot = map[old.type] || null;
      if (!slot && old.type !== 'skipped') continue;
      perNight.set(old.date, {
        id: `old-${old.id}`,
        night: old.date,
        routine: 'skin',
        kind: slot ? 'used' : 'skipped',
        slot,
        product: slot ? productsOfRoutines(DEFAULT_ROUTINES).find((p) => p.id === SLOT_TO_PRODUCT[slot]).name : null,
        loggedAt: new Date(old.id).toISOString(),
        addedLater: false,
      });
    }
    return { version: 2, entries: [...perNight.values()] };
  }

  // Version 2 entries pointed to slots; now they point to products. Every
  // entry is kept, with its id, times and the name it was logged with.
  function migrateV2(old) {
    if (!isObject(old) || !Array.isArray(old.entries)) {
      throw new Error('The saved log has no entries list');
    }
    const entries = old.entries.map(({ slot, ...entry }) => {
      const productId = entry.kind === 'used' ? SLOT_TO_PRODUCT[slot] : null;
      if (entry.kind === 'used' && !productId) throw new Error(`Unknown slot: ${slot}`);
      return { ...entry, productId };
    });
    return { ...emptyData(), version: 4, entries: sorted(entries) };
  }

  // Version 3 kept a flat list of products, with a cycle as two products
  // pointing to each other. Now each routine is one item with an area, and a
  // cycle holds both of its products. Ids stay the same, so every entry,
  // answer and treatment still points to the right product.
  function migrateV3(old) {
    if (!isObject(old) || old.version !== 3 || !Array.isArray(old.products)) {
      throw new Error("Can't read the saved products");
    }
    const byId = new Map(old.products.map((p) => [p.id, p]));
    const item = (p) => ({ id: p.id, name: p.name, nick: p.nick });
    const routines = [];
    for (const p of old.products) {
      const area = p.area || (p.category === 'haircare' ? 'hair' : 'face');
      const base = { name: p.name, nick: p.nick, area, marker: p.marker };
      if (p.rule.type !== 'cycle') {
        routines.push({ id: p.id, ...base, rule: { ...p.rule } });
      } else if (p.rule.role === 'repeat') {
        const then = byId.get(p.rule.partner);
        if (!then) throw new Error(`Can't find the cycle partner of ${p.id}`);
        const hair = area === 'hair';
        routines.push({
          id: p.id === 'mask-moisture' ? 'hair-masks' : `${p.id}-cycle`,
          ...base,
          name: hair ? 'Hair masks' : `${p.name} cycle`,
          nick: hair ? 'hair mask' : p.nick,
          rule: { type: 'cycle', uses: p.rule.uses, repeat: item(p), then: item(then) },
        });
      }
    }
    const { products: _old, ...rest } = old;
    return { ...rest, version: 4, routines };
  }

  // Version 5 adds "paused" to each routine and saves each entry's short
  // name, area and marker, worked out from the routines as they are now
  // (nothing could be renamed before this version).
  function migrateV4(old) {
    if (!isObject(old) || old.version !== 4 || !Array.isArray(old.routines) || !Array.isArray(old.entries)) {
      throw new Error("Can't read the saved routines");
    }
    const all = productsOfRoutines(old.routines);
    const entries = old.entries.map((e) => {
      const p = e.kind === 'used' ? all.find((x) => x.id === e.productId) : null;
      return {
        ...e,
        nick: p ? p.nick : null,
        area: p ? p.area : 'face',
        marker: p ? p.marker : null,
      };
    });
    return { ...old, version: 5, routines: old.routines.map((r) => ({ ...r, paused: false })), entries };
  }

  const isCount = (n) => Number.isInteger(n) && n >= 1;

  function checkRoutine(r) {
    const item = (i) => isObject(i) && i.id && i.name && i.nick;
    if (!isObject(r) || !r.id || !r.name || !r.nick || !AREAS.includes(r.area) || !isObject(r.rule)
      || typeof r.paused !== 'boolean') return false;
    switch (r.rule.type) {
      case 'nightly': return true;
      case 'interval': return isCount(r.rule.nights);
      case 'treatment': return isCount(r.rule.days);
      case 'cycle': return isCount(r.rule.uses) && item(r.rule.repeat) && item(r.rule.then)
        && r.rule.repeat.id !== r.rule.then.id;
      default: return false;
    }
  }

  // Throws if the data isn't complete and readable.
  function checkData(data) {
    const check = (ok, what) => { if (!ok) throw new Error(`Can't read the saved ${what}`); };
    check(isObject(data) && data.version === 5, 'data version');
    check([data.routines, data.entries, data.answers].every(Array.isArray), 'lists');
    check(isObject(data.starts) && isObject(data.treatments), 'routine status');
    for (const r of data.routines) check(checkRoutine(r), 'routine');
    const unique = (list) => new Set(list).size === list.length;
    check(unique(data.routines.map((r) => r.id)) && unique(products(data).map((p) => p.id)), 'routine ids');
    for (const e of data.entries) {
      check(isObject(e) && e.id && isNight(e.night)
        && ['skin', 'treatment', 'hair'].includes(e.routine)
        && ['used', 'skipped', 'unsure'].includes(e.kind)
        && (e.kind !== 'used' || e.productId) && AREAS.includes(e.area), 'entry');
    }
    for (const a of data.answers) {
      check(isObject(a) && Array.isArray(a.nights) && a.nights.every(isNight), 'answer');
    }
    for (const s of Object.values(data.starts)) {
      check(isObject(s) && isNight(s.answeredOn) && (s.kind !== 'date' || isNight(s.lastUsed)), 'starting date');
    }
    for (const t of Object.values(data.treatments)) {
      check(isObject(t) && isNight(t.startedOn) && (!t.finishedOn || isNight(t.finishedOn)), 'treatment');
    }
    return data;
  }

  // Reads the saved data, converting an older version's log if needed. The
  // older copy is never changed. Throws instead of starting empty when
  // something is saved but can't be read, so nothing gets overwritten.
  function loadData(storage = root.localStorage) {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw !== null) return checkData(JSON.parse(raw));

    const v4 = storage.getItem(V4_STORAGE_KEY);
    const v3 = storage.getItem(V3_STORAGE_KEY);
    const v2 = storage.getItem(V2_STORAGE_KEY);
    const v1 = storage.getItem(V1_STORAGE_KEY);
    if (v4 === null && v3 === null && v2 === null && v1 === null) return emptyData();

    let data;
    if (v4 !== null) data = migrateV4(JSON.parse(v4));
    else if (v3 !== null) data = migrateV4(migrateV3(JSON.parse(v3)));
    else data = migrateV4(migrateV2(v2 !== null ? JSON.parse(v2) : migrateV1(JSON.parse(v1))));
    checkData(data);
    saveData(data, storage);
    return data;
  }

  // Saves, then reads it back to be sure it was stored.
  function saveData(data, storage = root.localStorage) {
    const text = JSON.stringify(checkData(data));
    storage.setItem(STORAGE_KEY, text);
    if (storage.getItem(STORAGE_KEY) !== text) throw new Error('The data was not saved');
  }

  // loadData/saveData are deliberately not called load/save: an older app.js
  // must fail to start with this file instead of mixing data formats.
  const Rules = {
    VERSION, STORAGE_KEY, V4_STORAGE_KEY, V3_STORAGE_KEY, V2_STORAGE_KEY, V1_STORAGE_KEY, emptyData,
    products, productById, routineOf, productsIn,
    LIMITS, AREAS_FOR_TYPE, routineById, routineProblem, routineConflict, editRoutine, setPaused,
    deleteRoutine, addRoutine, nextMarker, coversNight,
    nightOf, addDays, nightsBetween, isEvening, parseNight, dateStr,
    entriesForNight, skinEntryFor, treatmentEntryFor, addEntry, removeEntry,
    latestStartDate, setStart, startFor, removeStart, addAnswer, removeAnswer, answersForNight,
    confirmedUses, intervalStatus, skinSuggestion, openingSheet, nearbyUse,
    treatmentStatus, treatmentCovers, startTreatment, canUndoStart, undoStartTreatment,
    keepTreatmentGoing, finishTreatment,
    hairStatus, loadData, saveData,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Rules;
  else root.Rules = Rules;
})(typeof globalThis !== 'undefined' ? globalThis : this);
