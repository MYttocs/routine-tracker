// Data and routine rules for Routine Tracker.
// Pure functions only (no DOM), so they can be tested with Node:
//   node tests/rules.test.js
// In the browser this file defines a global `Rules`.

(function (root) {
  // Must match the version in index.html, app.js, sync.js, style.css and
  // service-worker.js, so old and new files never run together.
  const VERSION = 'routine-tracker-v16';

  // A "night" runs from 4:00 am to 3:59 am the next day, so logging at
  // 3 am after a late night still counts for the evening before.
  const NIGHT_END_HOUR = 4;
  // Tonight's sheet only opens between 7 pm and 4 am.
  const EVENING_START_HOUR = 19;

  const STORAGE_KEY = 'routineTracker.v8';
  const V7_STORAGE_KEY = 'routineTracker.v7';
  const V6_STORAGE_KEY = 'routineTracker.v6';
  const V5_STORAGE_KEY = 'routineTracker.v5';
  const V4_STORAGE_KEY = 'routineTracker.v4';
  const V3_STORAGE_KEY = 'routineTracker.v3';
  const V2_STORAGE_KEY = 'routineTracker.v2';
  const V1_STORAGE_KEY = 'routineTracker.skincare.log';

  const AREAS = ['face', 'chin', 'hair'];
  const RULE_TYPES = ['nightly', 'interval', 'cycle', 'treatment'];
  // The marker library: shapes that stay readable at the date strip's size,
  // in the order new routines get them. No two routines share one. The colour
  // comes from the area: rose for face and chin, plum for hair.
  const MARKERS = ['dot', 'ring', 'triangle', 'diamond', 'square', 'bar', 'plus', 'triangle-down'];

  // A routine:
  // id:     permanent; entries point to it, so names can change freely
  // name:   full name; `nick` is how it's called in sentences
  // area:   'face' | 'chin' | 'hair'. Any rule type works in any area, and each
  //         area is independent of the others (see "How each product is logged").
  // marker: one of MARKERS, or null once all of them are taken
  // paused: true while it's paused in Settings (hidden, history kept)
  // rule, one of four types:
  //   { type: 'nightly' }                        every night
  //   { type: 'interval', nights, careful }      once every N nights, alone
  //                                              (replaces its area's nightly ones);
  //                                              careful: ask about last night
  //   { type: 'cycle', uses, repeat, then }      X of `repeat`, then 1 of `then`;
  //                                              each is { id, name, nick }
  //   { type: 'treatment', days }                N days from a start date the
  //                                              person chooses (see treatments)
  //
  // A new person starts with no routines. These are the routines that the
  // first versions of the app had built in, before routines could be edited.
  // They're used only to read a log saved by those versions, which didn't
  // save its routines; they never appear for anyone else.
  const LEGACY_ROUTINES = [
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
  //   starts      { [productId]: { kind: 'date' | 'unsure', lastUsed, answeredOn, nick, area } }
  //               the answer to "When did you last use it?", asked only when
  //               it isn't in the log ('long-ago' only in older answers)
  //   answers     [{ id, productId, nights, kind: 'no' | 'maybe', answeredAt, product, nick, area }]
  //               answers to "Did you use it last night?" (not log entries).
  //               Older answers may cover two nights.
  //   treatments  { [productId]: { startedOn, keepGoing, finishedOn } }
  // Answers save the product's name, short name and area as they were, so
  // renaming or deleting a routine never changes them in History.
  function emptyData() {
    return {
      version: 8,
      routines: [],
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

  // ---------- How each product is logged ----------
  // Every area (face, chin, hair) works the same way:
  //   'slot'   one product a night, chosen by the rules and logged on tonight's
  //            sheet (Used it / Skipped / Used something else): the area's
  //            every-night routine, if it has just one, and its "once every N
  //            nights" routines, which replace it on their night.
  //   'check'  its own checkbox: a treatment, or an every-night routine when
  //            the area has two or more of them.
  //   'cycle'  a cycle: the next of its two products, logged whenever it's used.
  // Areas never affect each other.

  function active(data) {
    return products(data).filter((p) => !p.paused);
  }

  function logOf(data, product) {
    const { type } = product.rule;
    if (type === 'cycle') return 'cycle';
    if (type === 'treatment') return 'check';
    if (type === 'interval') return 'slot';
    const nightly = active(data).filter((p) => p.area === product.area && p.rule.type === 'nightly');
    return nightly.length > 1 ? 'check' : 'slot';
  }

  // Active products logged a given way, optionally only in one area. Paused
  // ones are left out; productById still finds them, so their past entries
  // show normally.
  function productsIn(data, log, area = null) {
    return active(data).filter((p) => logOf(data, p) === log && (!area || p.area === area));
  }

  // Cycle routines that aren't paused, optionally only in one area.
  function cyclesIn(data, area = null) {
    return data.routines.filter((r) => !r.paused && r.rule.type === 'cycle' && (!area || r.area === area));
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
    if (rule.type === 'interval' && !within(rule.nights, LIMITS.nights)) {
      return `The number of nights must be from ${LIMITS.nights[0]} to ${LIMITS.nights[1]}.`;
    }
    if (rule.type === 'interval' && typeof rule.careful !== 'boolean') return 'Choose whether careful mode is on.';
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
  // keep the names they were logged with; a new marker shows on past days
  // too. Throws if a setting isn't valid.
  //   changes: { name, nick, nights, careful, days, uses, repeatName, thenName, marker }
  function editRoutine(data, id, changes) {
    const old = routineById(data, id);
    if (!old) throw new Error(`Unknown routine: ${id}`);
    const trim = (value, fallback) => (typeof value === 'string' ? value.trim() : fallback);
    const routine = { ...old, name: trim(changes.name, old.name), nick: trim(changes.nick, old.nick), rule: { ...old.rule } };
    if ('marker' in changes && changes.marker !== old.marker) {
      routine.marker = checkMarker(data, changes.marker, id);
    }
    const { rule } = routine;
    if (rule.type === 'interval' && 'nights' in changes) rule.nights = changes.nights;
    if (rule.type === 'interval' && 'careful' in changes) rule.careful = changes.careful;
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

  function setPaused(data, id, paused) {
    if (!routineById(data, id)) throw new Error(`Unknown routine: ${id}`);
    return { ...data, routines: data.routines.map((r) => (r.id === id ? { ...r, paused } : r)) };
  }

  // The routine using a marker, or null. Paused routines keep theirs.
  function markerOwner(data, marker, exceptId = null) {
    return data.routines.find((r) => r.marker === marker && r.id !== exceptId) || null;
  }

  // The first marker no routine uses yet, or null when all are taken.
  function nextMarker(data) {
    return MARKERS.find((m) => !markerOwner(data, m)) || null;
  }

  // A marker that may be given to routine `id`: from the library and not used
  // by another routine. null means no marker. Throws otherwise.
  function checkMarker(data, marker, id) {
    if (marker === null) return null;
    if (!MARKERS.includes(marker)) throw new Error('Choose one of the markers.');
    const owner = markerOwner(data, marker, id);
    if (owner) throw new Error(`That marker is used by ${owner.name}. Choose another one.`);
    return marker;
  }

  // Adds a new routine. Throws, with the reason in words, if anything's wrong.
  //   { type, area, name, nick, nights, careful, days, uses, repeatName, thenName, marker }
  // The short name is optional: without one, the name is used in sentences.
  // Without a marker, it gets the first free one. Careful mode starts off.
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
    if (type === 'interval') {
      routine.rule.nights = fields.nights;
      routine.rule.careful = fields.careful === true;
    }
    if (type === 'treatment') routine.rule.days = fields.days;
    if (type === 'cycle') {
      routine.nick = name.toLowerCase();
      const item = (suffix, value) => ({ id: `${id}-${suffix}`, name: text(value), nick: text(value).toLowerCase() });
      routine.rule.uses = fields.uses;
      routine.rule.repeat = item('a', fields.repeatName);
      routine.rule.then = item('b', fields.thenName);
    }
    const problem = routineProblem(routine);
    if (problem) throw new Error(problem);
    routine.marker = fields.marker === undefined ? nextMarker(data) : checkMarker(data, fields.marker, id);
    let added = { ...data, routines: [...data.routines, routine] };
    if (type === 'treatment' && fields.startedOn) added = setTreatmentStart(added, id, fields.startedOn, fields.now);
    return { data: added, id };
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
  //   id, night: 'YYYY-MM-DD', routine: how it was logged, 'slot' | 'check' | 'cycle',
  //   kind: 'used' | 'skipped' ('unsure' only in entries from older versions),
  //   productId, product: name at the time of logging (both null unless used),
  //   nick: short name at the time (null unless used), area: 'face' | 'chin' | 'hair',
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

  // The night's one-product-a-night entry in an area (used or skipped).
  function slotEntryFor(data, area, night) {
    return data.entries.find((e) => e.routine === 'slot' && e.area === area && e.night === night) || null;
  }

  function checkEntryFor(data, productId, night) {
    return data.entries.find(
      (e) => e.routine === 'check' && e.productId === productId && e.night === night
    ) || null;
  }

  // Returns new data with the entry added. A skip is for an area's slot.
  // Throws if the entry is invalid, or if that night already has the area's
  // slot entry or the same checkbox (undo it first).
  function addEntry(data, { kind, productId = null, area = 'face', night, now = new Date(), addedLater = false }) {
    if (kind !== 'used' && kind !== 'skipped') throw new Error(`Unknown kind: ${kind}`);
    const product = kind === 'used' ? productById(data, productId) : null;
    if (kind === 'used' && !product) throw new Error(`Unknown product: ${productId}`);
    if (!product && !AREAS.includes(area)) throw new Error(`Unknown area: ${area}`);
    const routine = product ? logOf(data, product) : 'slot';
    const where = product ? product.area : area;
    if (routine === 'slot' && slotEntryFor(data, where, night)) {
      throw new Error(`Night ${night} already has a ${where} entry`);
    }
    if (routine === 'check' && checkEntryFor(data, productId, night)) {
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
      area: where,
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
    const product = productById(data, productId);
    if (!product) throw new Error(`Unknown product: ${productId}`);
    const start = {
      kind, lastUsed: kind === 'date' ? lastUsed : null, answeredOn: nightOf(now),
      nick: product.nick, area: product.area,
    };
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
    const product = productById(data, productId);
    if (!product) throw new Error(`Unknown product: ${productId}`);
    const answer = {
      id: newId(), productId, nights: [...nights], kind, answeredAt: now.toISOString(),
      product: product.name, nick: product.nick, area: product.area,
    };
    return { ...data, answers: [...data.answers, answer] };
  }

  function removeAnswer(data, id) {
    return { ...data, answers: data.answers.filter((a) => a.id !== id) };
  }

  // Answers to show on a day. A real entry in that area replaces them.
  function answersForNight(data, night) {
    return data.answers.filter((a) => a.nights.includes(night) && !slotEntryFor(data, a.area, night));
  }

  // ---------- "Once every N nights" rules ----------

  // Nights the product was definitely used: logged, plus the starting date.
  function confirmedUses(data, productId) {
    const nights = data.entries
      .filter((e) => e.kind === 'used' && e.productId === productId)
      .map((e) => e.night);
    const start = data.starts[productId];
    if (start && start.kind === 'date') nights.push(start.lastUsed);
    return nights.sort();
  }

  // True when the app knows nothing about last night for this product: its
  // area has no slot entry and no ticked every-night checkbox, and there's no
  // answer about it. The starting answer covers every night before the day it
  // was given, so it never asks about those.
  function lastNightUnknown(data, productId, night) {
    const { area } = productById(data, productId);
    const last = addDays(night, -1);
    const start = startFor(data, productId);
    if (start && last < start.answeredOn) return false;
    const nightly = (e) => (productById(data, e.productId) || { rule: {} }).rule.type === 'nightly';
    const logged = data.entries.some((e) => e.night === last && e.area === area
      && (e.routine === 'slot' || (e.routine === 'check' && nightly(e))));
    const answered = data.answers.some((a) => a.productId === productId && a.nights.includes(last));
    return !logged && !answered;
  }

  // The latest night the product might have been used, from what you said:
  // { night, reason: 'unsure' | 'maybe' }, or null. A night with nothing
  // logged is never counted as a possible use, however long the gap.
  function lastPossibleUse(data, productId, night) {
    const { area } = productById(data, productId);
    const found = [];
    const start = startFor(data, productId);
    if (start && start.kind === 'unsure') found.push({ night: start.answeredOn, reason: 'unsure' });
    for (const a of data.answers) {
      if (a.productId !== productId || a.kind !== 'maybe') continue;
      const open = a.nights.filter((n) => n < night && !slotEntryFor(data, area, n)).sort();
      if (open.length) found.push({ night: open[open.length - 1], reason: 'maybe' });
    }
    return found.reduce((latest, f) => (!latest || f.night > latest.night ? f : latest), null);
  }

  // Where a "once every N nights" product stands on `night`:
  //   due         suggest it
  //   lastUsed    last night it was definitely used, or null
  //   possible    a later possible use that it's waiting on, or null
  //   ask         [last night] when careful mode should ask about it first, or null
  //   needsStart  not in the log, and "When did you last use it?" isn't answered
  // Without careful mode it never asks and goes on from the last logged entry.
  function intervalStatus(data, productId, night) {
    const { nights, careful } = productById(data, productId).rule;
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

    if (careful && lastNightUnknown(data, productId, night)) {
      return { ...status, ask: [addDays(night, -1)] };
    }
    return { ...status, due: true };
  }

  function intervalsIn(data, area = null) {
    return productsIn(data, 'slot', area).filter((p) => p.rule.type === 'interval');
  }

  // The night a "once every N nights" product became due: N nights after the
  // later of its last confirmed use and its last possible use.
  function dueSince(data, productId, night) {
    const { nights } = productById(data, productId).rule;
    const { lastUsed } = intervalStatus(data, productId, night);
    const possible = lastPossibleUse(data, productId, night);
    const base = [lastUsed, possible && possible.night].filter(Boolean).sort().pop();
    return base ? addDays(base, nights) : night;
  }

  // The product to suggest for an area's slot: a due "once every N nights"
  // product, otherwise the area's every-night one (if it has just one). With
  // several due, the one waiting longest past its due night, and the one
  // added first if they're tied; the others come on the next nights. While
  // anything is unknown, it stays with the every-night one. Null if none.
  function slotSuggestion(data, area, night) {
    const slot = productsIn(data, 'slot', area);
    const due = slot.filter((p) => p.rule.type === 'interval' && intervalStatus(data, p.id, night).due);
    const first = due.reduce((best, p) => {
      if (!best) return p;
      return dueSince(data, p.id, night) < dueSince(data, best.id, night) ? p : best;
    }, null);
    return first || slot.find((p) => p.rule.type === 'nightly') || null;
  }

  // True when a "once every N nights" product is (or was) used alone in the
  // area that night, so the area's every-night checkboxes step aside. Ones
  // already ticked still show.
  function aloneTonight(data, area, night) {
    const entry = slotEntryFor(data, area, night);
    if (entry) return entry.kind === 'used' && (productById(data, entry.productId) || { rule: {} }).rule.type === 'interval';
    const suggestion = slotSuggestion(data, area, night);
    return Boolean(suggestion) && suggestion.rule.type === 'interval';
  }

  // Areas with something to log on tonight's sheet, in order.
  function slotAreas(data) {
    return AREAS.filter((area) => productsIn(data, 'slot', area).length);
  }

  // Which sheet to show when the app opens, or null for none:
  //   { kind: 'start', productId }       "When did you last use it?", only
  //                                      when it isn't in the log
  //   { kind: 'ask', productId, nights } "Did you use it last night?", asked
  //                                      only when it could change tonight
  //   { kind: 'tonight', area }          7 pm–4 am, that area's slot not
  //                                      logged yet (face first)
  // Pass `area` to only look at that area (the questions still come first).
  function openingSheet(data, now, onlyArea = null) {
    const tonight = nightOf(now);
    const unanswered = intervalsIn(data).find((p) => needsStart(data, p.id));
    if (unanswered) return { kind: 'start', productId: unanswered.id };
    for (const area of onlyArea ? [onlyArea] : AREAS) {
      if (slotEntryFor(data, area, tonight)) continue;
      for (const p of intervalsIn(data, area)) {
        const { ask } = intervalStatus(data, p.id, tonight);
        if (ask) return { kind: 'ask', productId: p.id, nights: ask };
      }
      if (isEvening(now) && slotSuggestion(data, area, tonight)) return { kind: 'tonight', area };
    }
    return null;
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

  // Day 1 is the start date the person chose. Days follow the calendar, so a
  // missed night never stops or resets the count.
  //   state: 'notStarted' | 'upcoming' | 'active' | 'finished'
  //   startsOn, endsOn: the planned first and last day, once there's a start
  //   checkIn: the last planned day has arrived and neither button was chosen yet
  function treatmentStatus(data, productId, night) {
    const { days } = productById(data, productId).rule;
    const t = data.treatments[productId];
    if (!t) return { state: 'notStarted', days };
    const planned = { days, startsOn: t.startedOn, endsOn: addDays(t.startedOn, days - 1) };
    if (t.finishedOn) return { state: 'finished', ...planned, finishedOn: t.finishedOn };
    if (night < t.startedOn) return { state: 'upcoming', ...planned };
    const day = nightsBetween(t.startedOn, night) + 1;
    return {
      state: 'active',
      day,
      ...planned,
      keepGoing: t.keepGoing,
      checkIn: day >= days && !t.keepGoing,
      done: Boolean(checkEntryFor(data, productId, night)),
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
    return setTreatmentStart(data, productId, nightOf(now), now);
  }

  // How far ahead a start date can be planned.
  const START_AHEAD_DAYS = 365;

  // Sets or changes the day a treatment starts (day 1): a past day, today or a
  // planned day ahead. null means not started. Moving the start past the day
  // it was finished begins it again. Throws if the date isn't valid.
  function setTreatmentStart(data, productId, startedOn, now = new Date()) {
    const product = productById(data, productId);
    if (!product || product.rule.type !== 'treatment') throw new Error(`Not a treatment: ${productId}`);
    const treatments = { ...data.treatments };
    if (startedOn === null) {
      delete treatments[productId];
      return { ...data, treatments };
    }
    if (!isNight(startedOn)) throw new Error('Choose a start date.');
    if (startedOn > addDays(nightOf(now), START_AHEAD_DAYS)) throw new Error('Choose a start date within a year from today.');
    const current = treatments[productId];
    const finishedOn = current && current.finishedOn && startedOn <= current.finishedOn ? current.finishedOn : null;
    treatments[productId] = { startedOn, keepGoing: finishedOn ? current.keepGoing : false, finishedOn };
    return { ...data, treatments };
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

  // Finished tonight; a treatment that hasn't begun yet is simply unplanned.
  function finishTreatment(data, productId, now = new Date()) {
    const night = nightOf(now);
    const t = data.treatments[productId];
    if (t && night < t.startedOn) return setTreatmentStart(data, productId, null, now);
    return updateTreatment(data, productId, { finishedOn: night });
  }

  // ---------- Cycles ----------

  // { routineId, next, other, done, of, lastNight, doneOn }
  //   next/other: product ids; done: uses of the repeated product since the
  //   last "then" one (capped for display); lastNight: its most recent use.
  function cycleStatus(data, routineId, night) {
    const routine = routineById(data, routineId);
    const { uses } = routine.rule;
    const repeat = routine.rule.repeat.id;
    const partner = routine.rule.then.id;
    const hair = sorted(data.entries).filter((e) => e.kind === 'used'
      && (e.productId === repeat || e.productId === partner));
    let count = 0;
    for (const e of hair) count = e.productId === partner ? 0 : count + 1;
    const last = hair.length ? hair[hair.length - 1] : null;
    const partnerIsNext = count >= uses;
    return {
      routineId,
      next: partnerIsNext ? partner : repeat,
      other: partnerIsNext ? repeat : partner,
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
        product: slot ? productsOfRoutines(LEGACY_ROUTINES).find((p) => p.id === SLOT_TO_PRODUCT[slot]).name : null,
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
    return {
      version: 4, routines: JSON.parse(JSON.stringify(LEGACY_ROUTINES)),
      entries: sorted(entries), starts: {}, answers: [], treatments: {},
    };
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

  // Version 6 names how each entry was logged instead of which screen it
  // belonged to: 'skin' (the face) becomes 'slot', 'treatment' becomes 'check'
  // and 'hair' becomes 'cycle'. Nothing else changes.
  function migrateV5(old) {
    if (!isObject(old) || old.version !== 5 || !Array.isArray(old.entries)) {
      throw new Error("Can't read the saved log");
    }
    const names = { skin: 'slot', treatment: 'check', hair: 'cycle' };
    const entries = old.entries.map((e) => {
      if (!names[e.routine]) throw new Error(`Unknown log: ${e.routine}`);
      return { ...e, routine: names[e.routine] };
    });
    return { ...old, version: 6, entries };
  }

  // Older marker names, from when face and hair had separate shape lists.
  const OLD_MARKERS = {
    'square-ring': 'square', 'diamond-ring': 'diamond',
    'square-hair': 'square', 'dot-hair': 'dot', 'ring-hair': 'ring', 'bar-hair': 'bar',
  };

  // Version 7:
  // - One marker library for every area. Each routine keeps its shape when
  //   it can; one that shared a shape with an earlier routine gets the first
  //   free one, so no two routines share a shape.
  // - Careful mode on "once every N nights" routines. It's on for the ones
  //   that already exist, since they all asked about last night before.
  // - Answers save the product's name, short name and area, taken from the
  //   routines as they are now.
  function migrateV6(old) {
    if (!isObject(old) || old.version !== 6 || !Array.isArray(old.routines) || !Array.isArray(old.answers)
      || !isObject(old.starts)) {
      throw new Error("Can't read the saved routines");
    }
    const taken = new Set();
    const routines = old.routines.map((r) => {
      const wanted = OLD_MARKERS[r.marker] || r.marker;
      const marker = MARKERS.includes(wanted) && !taken.has(wanted) ? wanted : null;
      if (marker) taken.add(marker);
      const rule = isObject(r.rule) && r.rule.type === 'interval' ? { ...r.rule, careful: true } : r.rule;
      return { ...r, marker, rule };
    });
    for (const r of routines) {
      if (r.marker) continue;
      r.marker = MARKERS.find((m) => !taken.has(m)) || null;
      if (r.marker) taken.add(r.marker);
    }
    const all = productsOfRoutines(old.routines);
    const named = (id) => all.find((p) => p.id === id) || null;
    const answers = old.answers.map((a) => {
      const p = named(a.productId);
      return { ...a, product: p ? p.name : null, nick: p ? p.nick : null, area: p ? p.area : 'face' };
    });
    const starts = Object.fromEntries(Object.entries(old.starts).map(([id, s]) => {
      const p = named(id);
      return [id, { ...s, nick: p ? p.nick : null, area: p ? p.area : 'face' }];
    }));
    return { ...old, version: 7, routines, answers, starts };
  }

  // Version 8: entries no longer save their own marker. Past days always
  // showed the routine's current marker, so nothing on screen changes.
  function migrateV7(old) {
    if (!isObject(old) || old.version !== 7 || !Array.isArray(old.entries)) {
      throw new Error("Can't read the saved entries");
    }
    const entries = old.entries.map((e) => {
      if (!isObject(e)) return e;
      const { marker, ...rest } = e;
      return rest;
    });
    return { ...old, version: 8, entries };
  }

  const isCount = (n) => Number.isInteger(n) && n >= 1;

  function checkRoutine(r) {
    const item = (i) => isObject(i) && i.id && i.name && i.nick;
    if (!isObject(r) || !r.id || !r.name || !r.nick || !AREAS.includes(r.area) || !isObject(r.rule)
      || typeof r.paused !== 'boolean' || !(r.marker === null || MARKERS.includes(r.marker))) return false;
    switch (r.rule.type) {
      case 'nightly': return true;
      case 'interval': return isCount(r.rule.nights) && typeof r.rule.careful === 'boolean';
      case 'treatment': return isCount(r.rule.days);
      case 'cycle': return isCount(r.rule.uses) && item(r.rule.repeat) && item(r.rule.then)
        && r.rule.repeat.id !== r.rule.then.id;
      default: return false;
    }
  }

  // Throws if the data isn't complete and readable.
  function checkData(data) {
    const check = (ok, what) => { if (!ok) throw new Error(`Can't read the saved ${what}`); };
    check(isObject(data) && data.version === 8, 'data version');
    check([data.routines, data.entries, data.answers].every(Array.isArray), 'lists');
    check(isObject(data.starts) && isObject(data.treatments), 'routine status');
    for (const r of data.routines) check(checkRoutine(r), 'routine');
    const unique = (list) => new Set(list).size === list.length;
    check(unique(data.routines.map((r) => r.id)) && unique(products(data).map((p) => p.id)), 'routine ids');
    check(unique(data.routines.map((r) => r.marker).filter(Boolean)), 'markers');
    for (const e of data.entries) {
      check(isObject(e) && e.id && isNight(e.night)
        && ['slot', 'check', 'cycle'].includes(e.routine)
        && ['used', 'skipped', 'unsure'].includes(e.kind)
        && (e.kind !== 'used' || e.productId) && AREAS.includes(e.area), 'entry');
    }
    for (const a of data.answers) {
      check(isObject(a) && Array.isArray(a.nights) && a.nights.every(isNight) && AREAS.includes(a.area), 'answer');
    }
    for (const s of Object.values(data.starts)) {
      check(isObject(s) && isNight(s.answeredOn) && (s.kind !== 'date' || isNight(s.lastUsed))
        && AREAS.includes(s.area), 'starting date');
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

    const v7 = storage.getItem(V7_STORAGE_KEY);
    const v6 = storage.getItem(V6_STORAGE_KEY);
    const v5 = storage.getItem(V5_STORAGE_KEY);
    const v4 = storage.getItem(V4_STORAGE_KEY);
    const v3 = storage.getItem(V3_STORAGE_KEY);
    const v2 = storage.getItem(V2_STORAGE_KEY);
    const v1 = storage.getItem(V1_STORAGE_KEY);
    // Nothing saved yet: a new person starts with no routines.
    if ([v7, v6, v5, v4, v3, v2, v1].every((v) => v === null)) return emptyData();

    // Each older version is converted step by step; the originals stay.
    let data;
    if (v7 !== null) {
      data = JSON.parse(v7);
    } else if (v6 !== null) {
      data = migrateV6(JSON.parse(v6));
    } else {
      if (v5 !== null) data = JSON.parse(v5);
      else if (v4 !== null) data = migrateV4(JSON.parse(v4));
      else if (v3 !== null) data = migrateV4(migrateV3(JSON.parse(v3)));
      else data = migrateV4(migrateV2(v2 !== null ? JSON.parse(v2) : migrateV1(JSON.parse(v1))));
      data = migrateV6(migrateV5(data));
    }
    data = migrateV7(data);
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

  // Removes everything this app saved on the phone, including the older
  // copies, and leaves an empty record so loadData can't rebuild the log from
  // a backup. Used when signing out.
  function clearData(storage = root.localStorage) {
    const backups = [V7_STORAGE_KEY, V6_STORAGE_KEY, V5_STORAGE_KEY, V4_STORAGE_KEY,
      V3_STORAGE_KEY, V2_STORAGE_KEY, V1_STORAGE_KEY];
    saveData(emptyData(), storage);
    for (const key of backups) storage.removeItem(key);
  }

  // ---------- Import a log ----------
  // Reads a file made by "Export my log" (any version from 5 on) through the
  // same migrations as the app's own saved data, then adds only what isn't
  // in `current` yet. Nothing already there is changed or removed.
  // Returns { data, added: { routines, entries, answers, starts, treatments } }.
  // Throws an Error whose message can be shown as it is.
  const NOT_AN_EXPORT = "This file isn't a Routine Tracker export. Nothing was changed.";
  const UNREADABLE = "This file couldn't be read. Nothing was changed.";

  function memoryStorage() {
    const items = new Map();
    return {
      getItem: (k) => (items.has(k) ? items.get(k) : null),
      setItem: (k, v) => { items.set(k, String(v)); },
      removeItem: (k) => { items.delete(k); },
    };
  }

  function importData(current, text) {
    let file;
    try {
      file = JSON.parse(text);
    } catch (err) {
      throw new Error(NOT_AN_EXPORT);
    }
    const keyFor = { 8: STORAGE_KEY, 7: V7_STORAGE_KEY, 6: V6_STORAGE_KEY, 5: V5_STORAGE_KEY };
    if (!isObject(file) || file.app !== 'Routine Tracker' || !isObject(file.data) || !keyFor[file.data.version]) {
      throw new Error(NOT_AN_EXPORT);
    }
    let incoming;
    try {
      const mem = memoryStorage();
      mem.setItem(keyFor[file.data.version], JSON.stringify(file.data));
      incoming = loadData(mem);
    } catch (err) {
      throw new Error(UNREADABLE);
    }

    const added = { routines: 0, entries: 0, answers: 0, starts: 0, treatments: 0 };
    let data = { ...current, routines: [...current.routines] };
    const productIds = new Set(products(current).map((p) => p.id));
    for (const r of incoming.routines) {
      if (routineById(data, r.id)) continue;
      const ids = productsOfRoutines([r]).map((p) => p.id);
      if (ids.some((id) => productIds.has(id))) throw new Error(UNREADABLE);
      ids.forEach((id) => productIds.add(id));
      const marker = r.marker && !markerOwner(data, r.marker) ? r.marker : nextMarker(data);
      data.routines.push({ ...r, marker });
      added.routines++;
    }
    for (const list of ['entries', 'answers']) {
      const have = new Set(current[list].map((x) => x.id));
      const fresh = incoming[list].filter((x) => !have.has(x.id));
      data = { ...data, [list]: [...current[list], ...fresh] };
      added[list] = fresh.length;
    }
    for (const map of ['starts', 'treatments']) {
      const merged = { ...current[map] };
      for (const [id, value] of Object.entries(incoming[map])) {
        if (merged[id]) continue;
        merged[id] = value;
        added[map]++;
      }
      data = { ...data, [map]: merged };
    }
    try {
      checkData(data);
    } catch (err) {
      throw new Error(UNREADABLE);
    }
    return { data, added };
  }

  // loadData/saveData are deliberately not called load/save: an older app.js
  // must fail to start with this file instead of mixing data formats.
  const Rules = {
    VERSION, STORAGE_KEY, V7_STORAGE_KEY, V6_STORAGE_KEY, V5_STORAGE_KEY, V4_STORAGE_KEY, V3_STORAGE_KEY, V2_STORAGE_KEY, V1_STORAGE_KEY,
    AREAS, MARKERS, emptyData,
    products, productById, logOf, productsIn, cyclesIn,
    LIMITS, routineById, routineProblem, editRoutine, setPaused,
    deleteRoutine, addRoutine, nextMarker, markerOwner, coversNight,
    nightOf, addDays, nightsBetween, isEvening, parseNight, dateStr,
    entriesForNight, slotEntryFor, checkEntryFor, addEntry, removeEntry,
    latestStartDate, setStart, startFor, removeStart, addAnswer, removeAnswer, answersForNight,
    confirmedUses, intervalStatus, dueSince, intervalsIn, slotSuggestion, aloneTonight, slotAreas, openingSheet, nearbyUse,
    treatmentStatus, treatmentCovers, startTreatment, canUndoStart, undoStartTreatment,
    keepTreatmentGoing, finishTreatment, setTreatmentStart, START_AHEAD_DAYS,
    cycleStatus, loadData, saveData, clearData, importData, checkData, memoryStorage,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Rules;
  else root.Rules = Rules;
})(typeof globalThis !== 'undefined' ? globalThis : this);
