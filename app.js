// Home screen: date strip, Track, History and the sheets.
// Rules and storage live in rules.js.
const APP_VERSION = 'routine-tracker-v9';
const R = window.Rules;

const state = {
  data: null,
  selected: null, // night string; null means today
  screen: 'home', // 'home' | 'settings'
};

// Small helper for building elements without innerHTML.
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const child of [].concat(children)) {
    if (child != null) node.append(child);
  }
  return node;
}

// ---------- Starting safely ----------

// Replaces the whole screen, so nothing can be logged or overwritten.
function showProblem(title, text) {
  state.data = null;
  document.documentElement.dataset.started = 'problem';
  document.getElementById('sheet').classList.remove('open');
  const retry = el('button', { type: 'button', textContent: 'Try again' });
  retry.addEventListener('click', () => location.reload());
  document.getElementById('app').replaceChildren(
    el('header', { className: 'top' }, el('h1', { textContent: title })),
    el('section', { className: 'section' }, el('article', { className: 'card' }, [
      el('p', { textContent: text }),
      el('div', { className: 'card-actions' }, retry),
    ])),
  );
}

// Reads the saved data. Returns false, with a message on screen, if it can't.
function loadSaved() {
  try {
    state.data = R.loadData();
    return true;
  } catch (err) {
    console.error(err);
    showProblem('Your log couldn\'t be opened',
      'The app stopped so it doesn\'t overwrite anything. Your saved log hasn\'t been changed. '
      + 'Try again, and don\'t delete the Routine icon, because that can erase the log.');
    return false;
  }
}

function setData(data) {
  state.data = data;
  try {
    R.saveData(data);
  } catch (err) {
    console.error(err);
    alert('Could not save on this phone. The change is shown but may be lost when the app closes.');
  }
  render();
}

function today() {
  return R.nightOf(new Date());
}

function selectedNight() {
  return state.selected || today();
}

// ---------- Formatting ----------

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function dayTitle(night) {
  const d = R.parseNight(night);
  const month = d.toLocaleDateString('en-US', { month: 'long' });
  const prefix = night === today()
    ? 'Today'
    : d.toLocaleDateString('en-US', { weekday: 'long' });
  return `${prefix}, ${month} ${d.getDate()}`;
}

// "Sun, Nov 29", always in English, whatever the phone's language.
function dayLabel(night) {
  return R.parseNight(night).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function count(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function capitalized(text) {
  return text[0].toUpperCase() + text.slice(1);
}

function timeOf(entry) {
  if (entry.addedLater) return 'Added later';
  const d = new Date(entry.loggedAt);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function entryText(entry) {
  if (entry.kind === 'skipped') return 'Skipped / rest night';
  if (entry.kind === 'unsure') return 'Not sure';
  return entry.product;
}

// ---------- Date strip ----------

const ROUTINE_ORDER = ['skin', 'treatment', 'hair'];

function byRoutine(a, b) {
  return ROUTINE_ORDER.indexOf(a.routine) - ROUTINE_ORDER.indexOf(b.routine);
}

// The strip is split into 7-day pages. The last one ends today, so recent
// days are always in view. Returns the first day of the page with `night`.
function pageStart(night) {
  const pagesBack = Math.floor(R.nightsBetween(night, today()) / 7);
  return R.addDays(today(), -7 * pagesBack - 6);
}

// One marker per kind of product used. Skipped and unsure nights get none.
function markersFor(entries) {
  const markers = entries
    .filter((e) => e.kind === 'used')
    .sort(byRoutine)
    .map((e) => R.productById(state.data, e.productId)?.marker || e.marker);
  return [...new Set(markers.filter(Boolean))];
}

function renderLegend() {
  const labels = new Map();
  for (const p of R.products(state.data)) {
    // A treatment joins the legend once it's started.
    if (p.rule.type === 'treatment' && !state.data.treatments[p.id]) continue;
    if (!labels.has(p.marker)) {
      const nick = p.category === 'haircare' ? R.routineById(state.data, p.routineId).nick : p.nick;
      labels.set(p.marker, capitalized(nick));
    }
  }
  document.getElementById('legend').replaceChildren(
    ...[...labels].map(([marker, label]) => el('span', {}, [el('i', { className: `mark ${marker}` }), label]))
  );
}

// How far back the strip goes: at least 8 weeks, or to the first entry.
const MIN_WEEKS_BACK = 8;

function renderStrip() {
  const scroller = document.getElementById('weeks');
  const now = today();
  const earliest = state.data.entries.reduce(
    (min, e) => (e.night < min ? e.night : min),
    R.addDays(now, -7 * MIN_WEEKS_BACK)
  );

  const weeks = [];
  for (let w = pageStart(earliest); w <= now; w = R.addDays(w, 7)) {
    weeks.push(renderWeek(w, now));
  }
  scroller.replaceChildren(...weeks);

  // Show the page that holds the selected day.
  const index = weeks.findIndex((w) => w.dataset.start === pageStart(selectedNight()));
  scroller.scrollLeft = index * scroller.clientWidth;
}

function renderWeek(start, now) {
  const container = el('div', { className: 'week' });
  container.dataset.start = start;

  for (let i = 0; i < 7; i++) {
    const night = R.addDays(start, i);
    const d = R.parseNight(night);
    const entries = R.entriesForNight(state.data, night);

    const btn = el('button', {
      className: 'day',
      type: 'button',
    }, [
      el('span', { className: 'letter', textContent: DAY_LETTERS[d.getDay()] }),
      el('span', { className: 'num', textContent: d.getDate() }),
      el('span', { className: 'marks' },
        markersFor(entries).map((m) => el('i', { className: `mark ${m}` }))),
    ]);
    btn.classList.toggle('selected', night === selectedNight());
    btn.setAttribute('aria-label', dayTitle(night));
    if (night === selectedNight()) btn.setAttribute('aria-current', 'date');
    btn.addEventListener('click', () => {
      state.selected = night === now ? null : night;
      render();
    });
    container.append(btn);
  }
  return container;
}

// ---------- Track ----------

// Track is only for today: one Skincare card (chin cream and face) and the
// hair mask.
function renderTrack() {
  const night = selectedNight();
  const cards = night === today() ? [skincareCard(night), hairCard(night)] : [];
  const shown = cards.filter(Boolean);
  document.getElementById('track').hidden = !shown.length;
  document.getElementById('track-cards').replaceChildren(...shown);
}

function actionButton(text, onClick, style = '') {
  const btn = el('button', { type: 'button', textContent: text, className: style });
  btn.addEventListener('click', onClick);
  return btn;
}

// A row inside a card: text on the left, an optional control on the right.
function row(main, side = null, below = null) {
  return el('div', { className: 'row' }, [
    el('div', { className: 'row-main' }, [main, side]),
    ...[].concat(below),
  ]);
}

function rowText(title, meta = '') {
  return el('div', { className: 'row-text' }, [
    el('p', { className: 'row-title', textContent: title }),
    meta ? el('p', { className: 'row-meta', textContent: meta }) : null,
  ]);
}

function skincareCard(night) {
  const rows = [
    ...R.productsIn(state.data, 'treatment').map((p) => treatmentRow(p, night)),
    faceRow(night),
  ].filter(Boolean);
  if (!rows.length) return null;
  return el('article', { className: 'card skin' }, [
    el('div', { className: 'card-head' }, el('h3', { textContent: 'Skincare' })),
    ...rows,
  ]);
}

// Tonight's face product. Logging goes through the sheet, so the COSRX
// questions and warning still apply.
function faceRow(night) {
  const entry = R.skinEntryFor(state.data, night);
  if (entry) {
    return row(
      rowText(`Face · ${entryName(entry)}`),
      el('span', { className: 'row-done', textContent: `✓ ${timeOf(entry)}` }),
    );
  }
  const product = R.skinSuggestion(state.data, night);
  if (!product) return null;
  const context = intervalProducts().map((p) => lastUsedText(p, night)).join(' · ');
  const evening = R.isEvening(new Date());
  return row(
    rowText(`Face · ${product.name}`, evening ? context : `${context} · Log it from 7 pm`),
    evening ? actionButton('Log', openFaceSheet, 'row-button') : null,
  );
}

// Asks any needed question first, then shows tonight's sheet.
function openFaceSheet() {
  const next = R.openingSheet(state.data, new Date());
  if (next && next.kind === 'start') showStart(next.productId);
  else if (next && next.kind === 'ask') showAsk(next.productId, next.nights);
  else showTonight();
}

function treatmentRow(product, night) {
  if (product.rule.type !== 'treatment') return row(treatmentCheckbox(product, night));
  const t = R.treatmentStatus(state.data, product.id, night);
  if (t.state === 'finished') return null;

  if (t.state === 'pickup') {
    return row(
      rowText(`${product.name} · Pick it up from the pharmacy`),
      null,
      el('div', { className: 'card-actions' }, actionButton(
        'I\'ve started it',
        () => setData(R.startTreatment(state.data, product.id, new Date())),
        'primary'
      )),
    );
  }

  const actions = [];
  if (t.checkIn) {
    actions.push(actionButton('Keep going', () => setData(R.keepTreatmentGoing(state.data, product.id))));
  }
  if (t.checkIn || t.keepGoing) {
    actions.push(actionButton('Treatment finished', () => showFinishTreatment(product), t.checkIn ? '' : 'quiet'));
  }
  const undo = R.canUndoStart(state.data, product.id, night)
    ? actionButton('Undo start', () => setData(R.undoStartTreatment(state.data, product.id)), 'undo')
    : null;

  return row(treatmentCheckbox(product, night), undo, [
    t.checkIn ? el('p', { className: 'row-note', textContent: `Day ${t.days} · Time for your dermatologist check-in` }) : null,
    actions.length ? el('div', { className: 'card-actions' }, actions) : null,
  ]);
}

// "Day 5 of 30", or just "Day 31" once it's past the end.
function treatmentDay(t) {
  return t.day > t.days ? `Day ${t.day}` : `Day ${t.day} of ${t.days}`;
}

// Saved as soon as it's tapped, separately from the face product. Tapping
// again removes it.
function treatmentCheckbox(product, night) {
  const treatment = product.rule.type === 'treatment';
  const done = Boolean(R.treatmentEntryFor(state.data, product.id, night));
  const label = treatment
    ? `${product.name} · ${treatmentDay(R.treatmentStatus(state.data, product.id, night))}`
    : product.name;
  const input = el('input', { type: 'checkbox', checked: done });
  input.addEventListener('change', () => {
    const entry = R.treatmentEntryFor(state.data, product.id, night);
    if (input.checked && !entry) {
      setData(R.addEntry(state.data, { kind: 'used', productId: product.id, night, now: new Date() }));
    } else if (!input.checked && entry) {
      setData(R.removeEntry(state.data, entry.id));
    }
  });
  return el('label', { className: `check${done ? ' done' : ''}` }, [
    input,
    el('span', { textContent: label }),
  ]);
}

function showFinishTreatment(product) {
  showSheet({
    tone: 'skin', label: product.name,
    title: 'Is the treatment finished?',
    sub: 'This removes the checkbox. Your history stays.',
    buttons: [
      {
        text: 'Treatment finished',
        style: 'primary',
        onClick: () => {
          closeSheet();
          setData(R.finishTreatment(state.data, product.id, new Date()));
        },
      },
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ],
  });
}

function hairCard(night) {
  const hair = R.hairStatus(state.data, night);
  if (!hair || hair.doneOn) return null;

  // Progress in plum; "last one Oct 30" stays secondary grey.
  const meta = hair.lastNight
    ? [el('span', { className: 'progress', textContent: `${hair.done} of ${hair.of} done` }),
      ` · last one ${dayLabel(hair.lastNight)}`]
    : [el('span', { className: 'progress', textContent: 'No masks logged yet' })];

  const add = el('button', { className: 'add', type: 'button', textContent: '+' });
  add.setAttribute('aria-label', 'Log a hair mask');
  add.addEventListener('click', () => showHair(night));

  return el('article', { className: 'card hair' }, [
    el('div', { className: 'card-head' }, [el('h3', { textContent: 'Haircare' }), add]),
    el('p', { textContent: `Next: ${R.productById(state.data, hair.next).name}` }),
    el('p', { className: 'meta' }, meta),
  ]);
}

// ---------- History ----------

// Short names for the Skincare card: "Serum", "COSRX", or "Cream" on the chin.
// They come from the entry, as it was called when it was logged, so editing a
// routine never changes History.
function entryName(entry) {
  if (entry.kind === 'skipped') return 'Skipped / rest night';
  if (entry.kind === 'unsure') return 'Not sure';
  const nick = entry.nick || entry.product;
  const short = nick.replace(new RegExp(`^${entry.area}\\s+`, 'i'), '');
  return capitalized(short || nick);
}

function entryArea(entry) {
  return entry.area === 'chin' ? 'Chin' : 'Face';
}

function historyCard({ tone, heading, time, text, undo }) {
  const head = el('div', { className: 'card-head' }, el('h3', { textContent: heading }));
  if (undo) head.append(actionButton('Undo', undo, 'undo'));
  return el('article', { className: `card ${tone}` }, [
    head,
    time ? el('p', { className: 'time', textContent: time }) : null,
    el('p', { textContent: text }),
  ]);
}

function renderHistory() {
  const night = selectedNight();
  const isToday = night === today();
  // Undo works for anything logged today, and for anything added later.
  const undoFor = (entry) => (isToday || entry.addedLater
    ? actionButton('Undo', () => setData(R.removeEntry(state.data, entry.id)), 'undo')
    : null);

  const entries = R.entriesForNight(state.data, night).sort(byRoutine);
  const cards = [];

  // Chin and face share one Skincare card, one row each.
  const skin = entries.filter((e) => e.routine !== 'hair');
  if (skin.length) {
    cards.push(el('article', { className: 'card skin' }, [
      el('div', { className: 'card-head' }, el('h3', { textContent: 'Skincare' })),
      ...skin.map((entry) => row(
        rowText(`${entryArea(entry)} · ${entryName(entry)}`),
        el('div', { className: 'row-side' }, [
          el('span', { className: 'row-time', textContent: timeOf(entry) }),
          undoFor(entry),
        ]),
      )),
    ]));
  }

  for (const entry of entries.filter((e) => e.routine === 'hair')) {
    cards.push(historyCard({
      tone: 'hair', heading: 'Haircare',
      time: timeOf(entry),
      text: entryText(entry),
      undo: undoFor(entry) ? () => setData(R.removeEntry(state.data, entry.id)) : null,
    }));
  }

  // Answers aren't log entries, so they're small notes without a marker.
  // Undoing one asks the question again if it's still needed.
  const undoAnswer = (change) => () => {
    setData(change());
    checkOpeningSheet();
  };
  for (const answer of R.answersForNight(state.data, night)) {
    const product = R.productById(state.data, answer.productId);
    if (!product) continue;
    cards.push(historyCard({
      tone: 'skin', heading: 'Your answer',
      text: answer.kind === 'no' ? `Didn't use the ${product.nick}` : `Might have used the ${product.nick}`,
      undo: undoAnswer(() => R.removeAnswer(state.data, answer.id)),
    }));
  }
  for (const productId of Object.keys(state.data.starts)) {
    const product = R.productById(state.data, productId);
    const start = R.startFor(state.data, productId);
    if (!product || !start || start.answeredOn !== night) continue;
    // 'long-ago' is only in answers from an older version.
    const when = {
      date: start.lastUsed && dayLabel(start.lastUsed),
      unsure: 'I don\'t remember',
      'long-ago': 'more than a week ago / never',
    };
    cards.push(historyCard({
      tone: 'skin', heading: 'Your answer',
      text: `Last ${product.nick}: ${when[start.kind]}`,
      undo: undoAnswer(() => R.removeStart(state.data, productId)),
    }));
  }

  if (!cards.length) {
    cards.push(el('p', {
      className: 'empty',
      textContent: isToday ? 'Nothing logged yet today.' : 'Nothing logged this day.',
    }));
  }
  document.getElementById('history-cards').replaceChildren(...cards);

  // Past days can be filled in afterwards.
  document.getElementById('add-forgot').hidden = isToday;
}

// ---------- Sheet ----------
// One layout reused for every question, tonight's skincare, hair masks and
// the early-use warning.

const sheetEl = document.getElementById('sheet');
let sheetDay = null; // the day the open sheet belongs to

function isSheetOpen() {
  return sheetEl.classList.contains('open');
}

// buttons: [{ text, style: 'primary' | 'quiet' | undefined, onClick }]
// tone: 'skin' (rose) or 'hair' (plum) colours the label and main button.
// note: "Face (not the chin)"; context: "Last COSRX: 4 nights ago";
// extra: elements shown above the buttons (the date field).
function showSheet({ tone = '', label, title, note = '', context = '', sub = '', extra = [], hint = '', buttons }) {
  sheetEl.querySelector('.sheet').dataset.tone = tone;
  const texts = { label, title, note, context, sub, hint };
  for (const [name, text] of Object.entries(texts)) {
    document.getElementById(`sheet-${name}`).textContent = text;
  }
  document.getElementById('sheet-extra').replaceChildren(...extra);
  document.getElementById('sheet-actions').replaceChildren(
    ...buttons.map(({ text, style, onClick }) => actionButton(text, onClick, style || ''))
  );

  sheetDay = today();
  sheetEl.classList.add('open');
  sheetEl.setAttribute('aria-hidden', 'false');
}

function closeSheet() {
  sheetEl.classList.remove('open');
  sheetEl.setAttribute('aria-hidden', 'true');
}

function logAndClose(fields) {
  closeSheet();
  setData(R.addEntry(state.data, { now: new Date(), ...fields }));
}

// ---------- Skincare: questions ----------

// Saves an answer, then shows whatever comes next (if anything).
function answerAndContinue(data) {
  closeSheet();
  setData(data);
  checkOpeningSheet();
}

// A date field that opens a small calendar. The iPhone's own date field
// always uses the phone's language, so this one keeps dates in English.
// `max` is the latest day that can be picked; read the choice from `value`.
function datePicker(max) {
  const picker = { value: null };
  const field = el('button', { type: 'button', className: 'date', textContent: 'Choose a date' });
  const calendar = el('div', { className: 'calendar', hidden: true });
  const firstOf = (night) => `${night.slice(0, 8)}01`;
  let month = firstOf(max);

  const toggle = (open) => {
    calendar.hidden = !open;
    field.setAttribute('aria-expanded', String(open));
  };

  const arrow = (text, label, target, disabled) => {
    const btn = actionButton(text, () => { month = target; draw(); });
    btn.disabled = disabled;
    btn.setAttribute('aria-label', label);
    return btn;
  };

  const draw = () => {
    const first = R.parseNight(month);
    const title = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const next = R.dateStr(new Date(first.getFullYear(), first.getMonth() + 1, 1));
    const days = [];
    for (let night = month; night < next; night = R.addDays(night, 1)) {
      const chosen = night;
      const btn = actionButton(String(R.parseNight(night).getDate()), () => {
        picker.value = chosen;
        field.textContent = dayLabel(chosen);
        document.getElementById('sheet-hint').textContent = '';
        draw();
        toggle(false);
        field.focus({ preventScroll: true });
      }, night === picker.value ? 'chosen' : '');
      btn.disabled = night > max;
      btn.setAttribute('aria-label', dayLabel(night));
      btn.setAttribute('aria-pressed', String(night === picker.value));
      days.push(btn);
    }
    // Weeks start on Monday.
    days[0].style.gridColumnStart = ((first.getDay() + 6) % 7) + 1;

    calendar.replaceChildren(
      el('div', { className: 'calendar-head' }, [
        arrow('‹', 'Previous month', firstOf(R.addDays(month, -1)), false),
        el('span', { textContent: title }),
        arrow('›', 'Next month', next, next > max),
      ]),
      el('div', { className: 'calendar-days' }, [
        ...[1, 2, 3, 4, 5, 6, 0].map((d) => el('span', { textContent: DAY_LETTERS[d] })),
        ...days,
      ]),
    );
  };

  field.addEventListener('click', () => toggle(calendar.hidden));
  toggle(false);
  draw();
  picker.elements = [field, calendar];
  return picker;
}

// "When did you last use the COSRX?", only when it isn't in the log.
function showStart(productId) {
  const product = R.productById(state.data, productId);
  const picker = datePicker(R.latestStartDate(new Date()));
  const save = (fields) => answerAndContinue(
    R.setStart(state.data, { productId, now: new Date(), ...fields })
  );

  showSheet({
    tone: 'skin', label: 'Skincare',
    title: `When did you last use the ${product.nick}?`,
    extra: picker.elements,
    buttons: [
      {
        text: 'Save this date',
        style: 'primary',
        onClick: () => {
          if (!picker.value) {
            document.getElementById('sheet-hint').textContent = 'Choose a date first.';
            return;
          }
          save({ kind: 'date', lastUsed: picker.value });
        },
      },
      { text: 'I don\'t remember', onClick: () => save({ kind: 'unsure' }) },
    ],
  });
}

// "Did you use the COSRX last night?", only when it could change tonight.
function showAsk(productId, nights) {
  const product = R.productById(state.data, productId);
  const save = (kind) => () => answerAndContinue(
    R.addAnswer(state.data, { productId, nights, kind, now: new Date() })
  );
  showSheet({
    tone: 'skin', label: nights.length === 1 ? 'Last night' : `Last ${nights.length} nights`,
    title: nights.length === 1
      ? `Did you use the ${product.nick} last night?`
      : `Did you use the ${product.nick} in the last ${nights.length} nights?`,
    sub: nights.map(dayLabel).join(' and '),
    buttons: [
      { text: 'No', onClick: save('no') },
      { text: 'Yes, or not sure', onClick: save('maybe') },
    ],
  });
}

// ---------- Skincare: tonight ----------

// "Face (not the chin)" while a treatment with its own spot is running.
function faceNote(night) {
  const areas = R.productsIn(state.data, 'treatment')
    .filter((p) => p.area !== 'face' && R.coversNight(state.data, p.id, night))
    .map((p) => p.area);
  return areas.length ? `Face (not the ${[...new Set(areas)].join(' or ')})` : '';
}

function intervalProducts() {
  return R.productsIn(state.data, 'skin').filter((p) => p.rule.type === 'interval');
}

// "Last COSRX: 4 nights ago"
function lastUsedText(product, night) {
  const { lastUsed, possible } = R.intervalStatus(state.data, product.id, night);
  if (!lastUsed) return `No recent ${product.nick} logged`;
  const n = R.nightsBetween(lastUsed, night);
  return `Last ${product.nick}${possible ? ' logged' : ''}: ${n === 1 ? 'last night' : `${n} nights ago`}`;
}

// Why it's waiting, when that isn't clear from the last logged use.
function waitingText(product, night) {
  const { possible } = R.intervalStatus(state.data, product.id, night);
  if (!possible) return '';
  const reason = {
    gap: 'Some nights weren\'t logged',
    maybe: `You might have used the ${product.nick} since then`,
    unsure: `You don't remember when you last used the ${product.nick}`,
  }[possible.reason];
  return `${reason}, so the ${product.nick} is waiting ${count(product.rule.nights, 'night')} to be safe.`;
}

function showTonight() {
  const night = today();
  const product = R.skinSuggestion(state.data, night);
  if (!product) return;
  const alone = product.rule.type === 'interval';
  const others = R.productsIn(state.data, 'skin').filter((p) => p.id !== product.id).map((p) => p.nick).join(' or ');

  showSheet({
    tone: 'skin', label: 'Tonight',
    title: product.name,
    note: faceNote(night),
    context: intervalProducts().map((p) => lastUsedText(p, night)).join(' · '),
    sub: alone
      ? `Use it alone, without the ${others} tonight.`
      : intervalProducts().map((p) => waitingText(p, night)).filter(Boolean).join(' '),
    buttons: [
      { text: 'Used it', style: 'primary', onClick: () => logTonight(night, product) },
      { text: 'Skipped / rest night', onClick: () => logAndClose({ kind: 'skipped', night }) },
      { text: 'Used something else', onClick: () => showOtherSkin(night, product) },
    ],
  });
}

function showOtherSkin(night, suggested) {
  showSheet({
    tone: 'skin', label: 'Tonight',
    title: 'Used something else',
    note: faceNote(night),
    hint: 'Which one did you actually use?',
    buttons: [
      ...R.productsIn(state.data, 'skin')
        .filter((p) => p.id !== suggested.id)
        .map((p) => ({ text: p.name, onClick: () => logTonight(night, p) })),
      { text: 'Back', style: 'quiet', onClick: showTonight },
    ],
  });
}

// Logs tonight's product, or warns first if it's too early for it.
function logTonight(night, product) {
  const log = (p) => () => logAndClose({ kind: 'used', productId: p.id, night });
  const early = product.rule.type === 'interval' ? earlyWarning(product, night) : null;
  if (!early) {
    log(product)();
    return;
  }
  const instead = R.skinSuggestion(state.data, night);
  const other = instead && instead.id !== product.id;
  showSheet({
    tone: 'skin', label: 'Heads up',
    title: early,
    note: faceNote(night),
    sub: `Wait at least ${count(product.rule.nights, 'night')} between uses.`,
    buttons: [
      other ? { text: `Use the ${instead.nick} instead`, style: 'primary', onClick: log(instead) } : null,
      { text: 'Log it anyway', onClick: log(product) },
      other ? null : { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ].filter(Boolean),
  });
}

function earlyWarning(product, night) {
  const { due, lastUsed, possible } = R.intervalStatus(state.data, product.id, night);
  if (due) return null;
  const ago = (n) => `${count(R.nightsBetween(n, night), 'day')} ago`;
  if (lastUsed && R.nightsBetween(lastUsed, night) < product.rule.nights) {
    return `You used the ${product.nick} ${ago(lastUsed)}`;
  }
  if (possible && possible.reason !== 'unsure') {
    return `You might have used the ${product.nick} ${ago(possible.night)}`;
  }
  return `You might have used the ${product.nick} recently`;
}

// ---------- Hair flow ----------

// Logging a hair mask from the Track card.
function showHair(night) {
  const hair = R.hairStatus(state.data, night);
  const log = (productId) => () => logAndClose({ kind: 'used', productId, night });
  const progress = hair.lastNight
    ? `${hair.done} of ${hair.of} done · last one ${dayLabel(hair.lastNight)}`
    : 'No masks logged yet';

  showSheet({
    tone: 'hair', label: 'Hair mask',
    title: R.productById(state.data, hair.next).name,
    sub: progress,
    buttons: [
      { text: 'Used it', style: 'primary', onClick: log(hair.next) },
      {
        text: 'Used something else',
        onClick: () => showSheet({
          tone: 'hair', label: 'Hair mask',
          title: 'Used something else',
          hint: 'Which one did you actually use?',
          buttons: [
            { text: R.productById(state.data, hair.other).name, onClick: log(hair.other) },
            { text: 'Back', style: 'quiet', onClick: () => showHair(night) },
          ],
        }),
      },
    ],
  });
}

// ---------- Adding something forgotten to a past day ----------

function showAddForgot(night) {
  const buttons = [];
  // One face entry per night: undo the existing one to change it.
  if (!R.skinEntryFor(state.data, night)) {
    buttons.push({ text: 'Skincare', onClick: () => showForgotSkin(night) });
  }
  for (const p of R.productsIn(state.data, 'treatment')) {
    if (R.coversNight(state.data, p.id, night) && !R.treatmentEntryFor(state.data, p.id, night)) {
      buttons.push({
        text: p.name,
        onClick: () => logAndClose({ kind: 'used', productId: p.id, night, addedLater: true }),
      });
    }
  }
  if (R.productsIn(state.data, 'hair').length) {
    buttons.push({ text: 'Hair mask', onClick: () => showForgotHair(night) });
  }
  buttons.push({ text: 'Cancel', style: 'quiet', onClick: closeSheet });
  showSheet({ label: dayLabel(night), title: 'What did you forget to log?', buttons });
}

function showForgotSkin(night) {
  showSheet({
    tone: 'skin', label: dayLabel(night),
    title: 'Skincare',
    note: faceNote(night),
    hint: 'What did you use that night?',
    buttons: [
      ...R.productsIn(state.data, 'skin').map((p) => ({
        text: p.name,
        onClick: () => logForgotSkin(night, p),
      })),
      { text: 'Skipped / rest night', onClick: () => logAndClose({ kind: 'skipped', night, addedLater: true }) },
      { text: 'Back', style: 'quiet', onClick: () => showAddForgot(night) },
    ],
  });
}

// It already happened, so a warning only asks "is this right?"
function logForgotSkin(night, product) {
  const log = () => logAndClose({ kind: 'used', productId: product.id, night, addedLater: true });
  const nearby = R.nearbyUse(state.data, product.id, night);
  if (!nearby) {
    log();
    return;
  }
  const distance = count(Math.abs(R.nightsBetween(nearby, night)), 'day');
  showSheet({
    tone: 'skin', label: 'Heads up',
    title: `You also used the ${product.nick} ${distance} ${nearby < night ? 'before' : 'later'}`,
    sub: 'Check this is right before saving.',
    buttons: [
      { text: 'Choose again', style: 'primary', onClick: () => showForgotSkin(night) },
      { text: 'Log it anyway', onClick: log },
    ],
  });
}

function showForgotHair(night) {
  showSheet({
    tone: 'hair', label: dayLabel(night),
    title: 'Hair mask',
    hint: 'Which one did you use?',
    buttons: [
      ...R.productsIn(state.data, 'hair').map((p) => ({
        text: p.name,
        onClick: () => logAndClose({ kind: 'used', productId: p.id, night, addedLater: true }),
      })),
      { text: 'Back', style: 'quiet', onClick: () => showAddForgot(night) },
    ],
  });
}

// ---------- Settings ----------

function showScreen(screen) {
  state.screen = screen;
  closeSheet();
  render();
  window.scrollTo(0, 0);
}

const AREA_NAMES = { face: 'Face', chin: 'Chin', hair: 'Hair' };
const AREA_TONES = { face: 'skin', chin: 'skin', hair: 'hair' };
const TYPE_NAMES = { nightly: 'Every night', interval: 'Once every N nights', cycle: 'Cycle', treatment: 'Treatment' };

// "Once every 7 nights, alone"
function ruleText(routine) {
  const { rule } = routine;
  switch (rule.type) {
    case 'nightly': return 'Every night';
    case 'interval': return `Once every ${rule.nights} nights, alone (replaces the nightly one)`;
    case 'cycle': return `${rule.uses} × ${rule.repeat.name}, then 1 × ${rule.then.name}`;
    case 'treatment': return `${count(rule.days, 'day')} treatment, started by you`;
    default: return '';
  }
}

function renderSettings() {
  const order = ['face', 'chin', 'hair'];
  const routines = [...state.data.routines].sort((a, b) => order.indexOf(a.area) - order.indexOf(b.area));
  const cards = routines.map((routine) => el('article', {
    className: `card ${AREA_TONES[routine.area]}${routine.paused ? ' paused' : ''}`,
  }, [
    el('div', { className: 'card-head' }, [
      el('h3', { textContent: AREA_NAMES[routine.area] }),
      routine.paused ? el('span', { className: 'tag', textContent: 'Paused' }) : null,
    ]),
    el('p', { className: 'routine-name', textContent: routine.name }),
    el('p', { className: 'meta', textContent: routine.paused ? 'Paused · not shown in Track' : ruleText(routine) }),
    el('div', { className: 'card-actions inline' }, [
      actionButton('Edit', () => showEditRoutine(routine.id)),
      actionButton(routine.paused ? 'Resume' : 'Pause', () => {
        try {
          setData(R.setPaused(state.data, routine.id, !routine.paused));
        } catch (err) {
          showNotice(routine.name, err.message);
        }
      }),
      actionButton('Delete', () => showDeleteRoutine(routine.id), 'danger'),
    ]),
  ]));
  if (!cards.length) cards.push(el('p', { className: 'empty', textContent: 'No routines.' }));
  document.getElementById('routine-cards').replaceChildren(...cards);
}

// A labelled text or number field for the edit and new routine sheets.
function field(label, value, { number = false, help = '', max, placeholder = '' } = {}) {
  const input = el('input', { value: value == null ? '' : String(value), placeholder });
  if (number) {
    input.type = 'text';
    input.inputMode = 'numeric';
    input.pattern = '[0-9]*';
  } else {
    input.type = 'text';
    input.autocapitalize = 'sentences';
    if (max) input.maxLength = max;
  }
  input.autocomplete = 'off';
  const node = el('label', { className: 'field' }, [
    el('span', { textContent: label }),
    input,
    help ? el('small', { textContent: help }) : null,
  ]);
  return { node, input, read: () => (number ? Number(input.value.trim() || NaN) : input.value) };
}

function showEditRoutine(id) {
  const routine = R.routineById(state.data, id);
  const { rule } = routine;
  const L = R.LIMITS;
  const fields = {};
  if (rule.type === 'cycle') {
    fields.name = field('Name', routine.name, { max: L.name });
    fields.repeatName = field('Product used in a row', rule.repeat.name, { max: L.name });
    fields.uses = field('How many in a row', rule.uses, { number: true, help: `From ${L.uses[0]} to ${L.uses[1]}` });
    fields.thenName = field('Then 1 of', rule.then.name, { max: L.name });
  } else {
    fields.name = field('Name', routine.name, { max: L.name });
    fields.nick = field('Short name', routine.nick, { max: L.nick, help: 'Used in sentences, like "Last COSRX: 3 nights ago"' });
    if (rule.type === 'interval') {
      fields.nights = field('Once every … nights', rule.nights, { number: true, help: `From ${L.nights[0]} to ${L.nights[1]}` });
    }
    if (rule.type === 'treatment') {
      fields.days = field('Length in days', rule.days, { number: true, help: `From ${L.days[0]} to ${L.days[1]}` });
    }
  }

  const save = () => {
    const changes = Object.fromEntries(Object.entries(fields).map(([key, f]) => [key, f.read()]));
    try {
      const data = R.editRoutine(state.data, id, changes);
      closeSheet();
      setData(data);
    } catch (err) {
      document.getElementById('sheet-hint').textContent = err.message;
    }
  };

  showSheet({
    tone: AREA_TONES[routine.area],
    label: `${AREA_NAMES[routine.area]} · ${TYPE_NAMES[rule.type]}`,
    title: `Edit ${routine.name}`,
    sub: 'Past entries keep the name they were logged with.',
    extra: Object.values(fields).map((f) => f.node),
    buttons: [
      { text: 'Save', style: 'primary', onClick: save },
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ],
  });
}

function showNotice(label, text) {
  showSheet({
    label, title: text,
    buttons: [{ text: 'OK', style: 'quiet', onClick: closeSheet }],
  });
}

// ---------- New routine ----------

const NEW_TYPES = [
  { type: 'nightly', text: 'Every night' },
  { type: 'interval', text: 'Once every N nights, alone' },
  { type: 'cycle', text: 'A cycle: X of one, then 1 of another' },
  { type: 'treatment', text: 'A treatment of N days' },
];

function showNewRoutine() {
  showSheet({
    label: 'New routine',
    title: 'What kind of routine?',
    sub: 'Every night and treatments are for the face or the chin. Once every N nights is for the face, and a cycle is for hair.',
    buttons: [
      ...NEW_TYPES.map(({ type, text }) => ({ text, onClick: () => showNewRoutineForm(type) })),
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ],
  });
}

// Face / Chin buttons. Read the choice from `value`.
function areaChoice(areas, onChange) {
  const choice = { value: areas[0] };
  const buttons = areas.map((area) => {
    const btn = actionButton(AREA_NAMES[area], () => {
      choice.value = area;
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(areas[i] === area)));
      onChange(area);
    });
    btn.setAttribute('aria-pressed', String(area === choice.value));
    return btn;
  });
  choice.node = el('div', { className: 'field' }, [
    el('span', { textContent: 'Where' }),
    el('div', { className: 'choice', role: 'group' }, buttons),
  ]);
  return choice;
}

const NEW_HINTS = {
  nightly: {
    face: 'The face gets one product a night. A due "once every N nights" routine replaces it.',
    chin: 'It gets its own checkbox on the Skincare card, separate from the face.',
  },
  interval: { face: 'It replaces the every-night product on its night. After you add it, the app asks when you last used it.' },
  cycle: { hair: 'Track suggests the next one, like the hair masks now.' },
  treatment: {
    face: 'It gets its own checkbox. You start it with "I\'ve started it", and day 1 is that day.',
    chin: 'It gets its own checkbox. You start it with "I\'ve started it", and day 1 is that day.',
  },
};

function showNewRoutineForm(type) {
  const L = R.LIMITS;
  const areas = R.AREAS_FOR_TYPE[type];
  const fields = {};
  let area = areas[0];
  const parts = [];

  if (areas.length > 1) {
    const choice = areaChoice(areas, (picked) => {
      area = picked;
      sheetEl.querySelector('.sheet').dataset.tone = AREA_TONES[area];
      document.getElementById('sheet-sub').textContent = NEW_HINTS[type][area];
      document.getElementById('sheet-label').textContent = `New · ${AREA_NAMES[area]}`;
    });
    parts.push(choice.node);
  }
  if (type === 'cycle') {
    fields.name = field('Name', '', { max: L.name, placeholder: 'Hair masks' });
    fields.repeatName = field('Product used in a row', '', { max: L.name, placeholder: 'Moisture mask' });
    fields.uses = field('How many in a row', '', { number: true, placeholder: '3', help: `From ${L.uses[0]} to ${L.uses[1]}` });
    fields.thenName = field('Then 1 of', '', { max: L.name, placeholder: 'Protein mask' });
  } else {
    fields.name = field('Name', '', { max: L.name });
    fields.nick = field('Short name (optional)', '', { max: L.nick, help: 'Used in sentences, like "Last COSRX: 3 nights ago". Without one, the name is used.' });
    if (type === 'interval') {
      fields.nights = field('Once every … nights', '', { number: true, placeholder: '7', help: `From ${L.nights[0]} to ${L.nights[1]}` });
    }
    if (type === 'treatment') {
      fields.days = field('Length in days', '', { number: true, placeholder: '30', help: `From ${L.days[0]} to ${L.days[1]}` });
    }
  }
  parts.push(...Object.values(fields).map((f) => f.node));

  const save = () => {
    const values = Object.fromEntries(Object.entries(fields).map(([key, f]) => [key, f.read()]));
    try {
      const { data } = R.addRoutine(state.data, { type, area, ...values });
      closeSheet();
      setData(data);
    } catch (err) {
      document.getElementById('sheet-hint').textContent = err.message;
    }
  };

  showSheet({
    tone: AREA_TONES[area],
    label: `New · ${AREA_NAMES[area]}`,
    title: NEW_TYPES.find((t) => t.type === type).text,
    sub: NEW_HINTS[type][area],
    extra: parts,
    buttons: [
      { text: 'Add routine', style: 'primary', onClick: save },
      { text: 'Back', style: 'quiet', onClick: showNewRoutine },
    ],
  });
}

function showDeleteRoutine(id) {
  const routine = R.routineById(state.data, id);
  showSheet({
    tone: AREA_TONES[routine.area],
    label: AREA_NAMES[routine.area],
    title: `Delete ${routine.name}?`,
    sub: 'It disappears from Track and Settings, and can\'t be brought back. Everything you logged with it stays in History. To stop it for a while, pause it instead.',
    buttons: [
      {
        text: 'Delete',
        style: 'danger',
        onClick: () => {
          closeSheet();
          setData(R.deleteRoutine(state.data, id));
        },
      },
      routine.paused ? null : {
        text: 'Pause instead',
        onClick: () => {
          closeSheet();
          setData(R.setPaused(state.data, id, true));
        },
      },
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ].filter(Boolean),
  });
}

// Everything saved, as a file. On the iPhone it opens the share sheet, where
// "Save to Files" keeps a copy.
async function exportLog() {
  const status = document.getElementById('export-status');
  const stamp = new Date();
  const name = `routine-log-${R.dateStr(stamp)}.json`;
  const text = JSON.stringify({ app: 'Routine Tracker', exportedAt: stamp.toISOString(), data: state.data }, null, 2);
  const file = new File([text], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Routine log' });
    } else {
      const url = URL.createObjectURL(file);
      const link = el('a', { href: url, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    const n = state.data.entries.length;
    status.textContent = `${name} is ready, with ${n} ${n === 1 ? 'entry' : 'entries'}. Keep it somewhere safe, like Files.`;
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error(err);
    status.textContent = 'The file couldn\'t be made. Try again.';
  }
}

// ---------- Render and open ----------

function render() {
  const settings = state.screen === 'settings';
  document.getElementById('home').hidden = settings;
  document.getElementById('settings').hidden = !settings;
  if (settings) {
    renderSettings();
    return;
  }
  document.getElementById('day-title').textContent = dayTitle(selectedNight());
  document.getElementById('go-today').hidden = selectedNight() === today();
  renderLegend();
  renderStrip();
  renderTrack();
  renderHistory();
}

function checkOpeningSheet() {
  // Questions wait until you're back from Settings.
  if (isSheetOpen() || state.screen !== 'home') return;
  const next = R.openingSheet(state.data, new Date());
  if (!next) return;
  if (next.kind === 'start') showStart(next.productId);
  else if (next.kind === 'ask') showAsk(next.productId, next.nights);
  else showTonight();
}

function startApp() {
  document.documentElement.dataset.started = 'ok';

  // Ask the browser not to clear the log when the phone is low on space.
  navigator.storage?.persist?.().catch(() => {});

  sheetEl.querySelector('[data-close]').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isSheetOpen()) closeSheet();
  });
  document.getElementById('add-forgot').addEventListener('click', () => showAddForgot(selectedNight()));
  document.getElementById('go-today').addEventListener('click', () => {
    state.selected = null;
    render();
  });
  document.getElementById('open-settings').addEventListener('click', () => showScreen('settings'));
  document.getElementById('close-settings').addEventListener('click', () => {
    showScreen('home');
    checkOpeningSheet();
  });
  document.getElementById('export-log').addEventListener('click', exportLog);
  document.getElementById('new-routine').addEventListener('click', showNewRoutine);

  // Coming back to the app counts as opening it: move "today" forward if it's
  // past 4 am, and show the right sheet. A sheet left open from another day is
  // closed, so a tap can't be saved on the wrong night.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !state.data) return;
    if (!loadSaved()) return;
    if (isSheetOpen() && sheetDay !== today()) closeSheet();
    render();
    checkOpeningSheet();
  });

  render();
  checkOpeningSheet();
}

if (document.documentElement.dataset.version !== APP_VERSION || !R || R.VERSION !== APP_VERSION) {
  showProblem('Almost updated',
    'Some of the new files haven\'t arrived yet. Connect to the internet and try again. Your log is safe.');
} else if (loadSaved()) {
  startApp();
}
