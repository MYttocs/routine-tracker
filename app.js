// Home screen: date strip, Track, History and the sheets.
// Rules and storage live in rules.js.
const APP_VERSION = 'routine-tracker-v16';
const R = window.Rules;
const S = window.Sync;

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
  S.changed();
}

// Changes brought in from the account (made on another device).
function setDataFromAccount(data) {
  state.data = data;
  R.saveData(data);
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

const ROUTINE_ORDER = ['slot', 'check', 'cycle'];

function byRoutine(a, b) {
  return ROUTINE_ORDER.indexOf(a.routine) - ROUTINE_ORDER.indexOf(b.routine);
}

// The strip is split into 7-day pages. The last one ends today, so recent
// days are always in view. Returns the first day of the page with `night`.
function pageStart(night) {
  const pagesBack = Math.floor(R.nightsBetween(night, today()) / 7);
  return R.addDays(today(), -7 * pagesBack - 6);
}

// A marker: its shape from the routine, its colour from the area.
function markEl(marker, area) {
  return el('i', { className: `mark ${marker} ${AREA_TONES[area] || 'skin'}` });
}

// One marker per routine used that day, with the routine's current marker,
// so changing a marker updates past days too. Skipped and unsure nights get
// none, and neither do entries of deleted routines (they stay in History).
function markersFor(entries) {
  const marks = new Map();
  for (const e of entries.filter((x) => x.kind === 'used').sort(byRoutine)) {
    const p = R.productById(state.data, e.productId);
    if (p && p.marker && !marks.has(p.marker)) marks.set(p.marker, markEl(p.marker, p.area));
  }
  return [...marks.values()];
}

// Built from the routines that exist, with their marker and short name. A
// treatment joins once it's started.
function renderLegend() {
  const items = state.data.routines
    .filter((r) => r.marker && (r.rule.type !== 'treatment' || state.data.treatments[r.id]))
    .map((r) => el('span', {}, [markEl(r.marker, r.area), capitalized(r.nick)]));
  document.getElementById('legend').replaceChildren(...items);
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
      el('span', { className: 'marks' }, markersFor(entries)),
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

// Track is only for today, and only shows what's still pending: a Skincare
// card (face and chin) and a Haircare card. In each, checkboxes come first,
// then each area's product for tonight, then cycles. Anything logged leaves
// Track and shows in History, with its time and Undo.
const CARDS = [
  { tone: 'skin', heading: 'Skincare', areas: ['face', 'chin'] },
  { tone: 'hair', heading: 'Haircare', areas: ['hair'] },
];

function renderTrack() {
  const night = selectedNight();
  const isToday = night === today();
  const cards = isToday ? CARDS.map((card) => trackCard(card, night)) : [];
  // Someone new starts with no routines.
  if (isToday && !state.data.routines.length) cards.push(welcomeCard());
  const shown = cards.filter(Boolean);
  document.getElementById('track').hidden = !shown.length;
  document.getElementById('track-cards').replaceChildren(...shown);
}

function welcomeCard() {
  return el('article', { className: 'card' }, [
    el('p', { className: 'first', textContent: 'Add what you use, and Track will show what\'s due each night.' }),
    el('div', { className: 'card-actions' }, actionButton('Add a routine', () => {
      showScreen('settings');
      showNewRoutine();
    }, 'primary')),
  ]);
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
    meta ? el('p', { className: 'row-meta' }, meta) : null,
  ]);
}

function trackCard({ tone, heading, areas }, night) {
  const data = state.data;
  const checks = R.productsIn(data, 'check').filter((p) => areas.includes(p.area))
    // On the night a "once every N nights" product is used alone, the area's
    // every-night checkboxes step aside.
    .filter((p) => p.rule.type !== 'nightly' || !R.aloneTonight(data, p.area, night));
  const rows = [
    ...checks.map((p) => checkRow(p, night)),
    ...areas.map((area) => slotRow(area, night)),
    ...R.cyclesIn(data).filter((r) => areas.includes(r.area)).map((r) => cycleRow(r, night)),
  ].filter(Boolean);
  if (!rows.length) {
    // Everything on the Skincare card is logged: a short line instead.
    const logged = R.entriesForNight(data, night).some((e) => areas.includes(e.area));
    return tone === 'skin' && logged
      ? el('p', { className: 'all-done' }, [el('span', { className: 'tick', textContent: '✓ ' }), 'All done for tonight'])
      : null;
  }
  return el('article', { className: `card ${tone}` }, [
    el('div', { className: 'card-head' }, el('h3', { textContent: heading })),
    ...rows,
  ]);
}

// Tonight's product for an area. Logging goes through the sheet, so the
// questions and the early warning still apply.
function slotRow(area, night) {
  // Logged (or skipped) tonight: it's in History now.
  if (R.slotEntryFor(state.data, area, night)) return null;
  const product = R.slotSuggestion(state.data, area, night);
  if (!product) return null;
  const context = R.intervalsIn(state.data, area).map((p) => lastUsedText(p, night)).join(' · ');
  const evening = R.isEvening(new Date());
  const meta = [context, evening ? '' : 'Log it from 7 pm'].filter(Boolean).join(' · ');
  return row(
    rowText(`${AREA_NAMES[area]} · ${product.name}`, meta),
    evening ? actionButton('Log', () => openSlotSheet(area), 'row-button') : null,
  );
}

// Asks any needed question first, then shows tonight's sheet for the area.
function openSlotSheet(area) {
  const next = R.openingSheet(state.data, new Date(), area);
  if (next && next.kind === 'start') showStart(next.productId);
  else if (next && next.kind === 'ask') showAsk(next.productId, next.nights);
  else showTonight(area);
}

// A pending checkbox. It stays until it's ticked, as a reminder; once ticked
// it moves to History. A treatment's last-day check-in stays until answered.
function checkRow(product, night) {
  const done = Boolean(R.checkEntryFor(state.data, product.id, night));
  if (product.rule.type !== 'treatment') return done ? null : row(checkbox(product, night));
  const t = R.treatmentStatus(state.data, product.id, night);
  // Finished, or planned for a later day: nothing to do tonight.
  if (t.state === 'finished' || t.state === 'upcoming') return null;
  if (done && !t.checkIn) return null;

  if (t.state === 'notStarted') {
    return row(
      rowText(`${product.name} · Not started`),
      null,
      el('div', { className: 'card-actions' }, [
        actionButton('Start today', () => setData(R.startTreatment(state.data, product.id, new Date()))),
        actionButton('Choose a start date', () => showTreatmentStart(product)),
      ]),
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

  const main = done ? rowText(`${product.name} · ${treatmentDay(t)}`, 'Logged tonight') : checkbox(product, night);
  return row(main, done ? null : undo, [
    t.checkIn ? el('p', { className: 'row-note', textContent: `Day ${t.days} is the last planned day. Keep going, or mark it finished.` }) : null,
    actions.length ? el('div', { className: 'card-actions' }, actions) : null,
  ]);
}

// "Day 5 of 30", or just "Day 31" once it's past the end.
function treatmentDay(t) {
  return t.day > t.days ? `Day ${t.day}` : `Day ${t.day} of ${t.days}`;
}

// Saved as soon as it's tapped, separately from everything else. Tapping
// again removes it.
function checkbox(product, night) {
  const treatment = product.rule.type === 'treatment';
  const done = Boolean(R.checkEntryFor(state.data, product.id, night));
  const label = treatment
    ? `${product.name} · ${treatmentDay(R.treatmentStatus(state.data, product.id, night))}`
    : product.name;
  const input = el('input', { type: 'checkbox', checked: done });
  input.addEventListener('change', () => {
    const entry = R.checkEntryFor(state.data, product.id, night);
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

// "Dec 7", or "Dec 7, 2027" outside the current year.
function shortDate(night) {
  const d = R.parseNight(night);
  const year = d.getFullYear() === R.parseNight(today()).getFullYear() ? undefined : 'numeric';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year });
}

// "Dec 7 to Jan 5", the planned days of a treatment.
function treatmentRange(t) {
  return `${shortDate(t.startsOn)} to ${shortDate(t.endsOn)}`;
}

// Choosing day 1 from Track, for a treatment that isn't started yet.
function showTreatmentStart(product) {
  const picker = datePicker(R.addDays(today(), R.START_AHEAD_DAYS), { show: today() });
  showSheet({
    tone: AREA_TONES[product.area], label: product.name,
    title: 'When does it start?',
    sub: `Day 1 is the date you choose. It can be a past day or a day ahead. It runs for ${count(product.rule.days, 'day')}.`,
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
          closeSheet();
          setData(R.setTreatmentStart(state.data, product.id, picker.value, new Date()));
        },
      },
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ],
  });
}

function showFinishTreatment(product) {
  showSheet({
    tone: AREA_TONES[product.area], label: product.name,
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

// "Next: Yellow Reparative Mask", with the progress and a + to log it. Hidden
// once something from the cycle is logged today.
function cycleRow(routine, night) {
  const cycle = R.cycleStatus(state.data, routine.id, night);
  if (cycle.doneOn) return null;
  // Progress in the card's colour; "last one Oct 30" stays secondary grey.
  const meta = cycle.lastNight
    ? [el('span', { className: 'progress', textContent: `${cycle.done} of ${cycle.of} done` }),
      ` · last one ${dayLabel(cycle.lastNight)}`]
    : [el('span', { className: 'progress', textContent: 'Nothing logged yet' })];
  const add = el('button', { className: 'add', type: 'button', textContent: '+' });
  add.setAttribute('aria-label', `Log ${routine.name}`);
  add.addEventListener('click', () => showCycle(routine.id, night));
  return row(rowText(`Next: ${R.productById(state.data, cycle.next).name}`, meta), add);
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
  return AREA_NAMES[entry.area] || 'Face';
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

  // Face and chin share one Skincare card, one row each.
  const skin = entries.filter((e) => e.area !== 'hair');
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

  for (const entry of entries.filter((e) => e.area === 'hair')) {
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
  // They use the name saved with the answer, so renaming never changes them.
  for (const answer of R.answersForNight(state.data, night)) {
    if (!answer.nick) continue;
    cards.push(historyCard({
      tone: AREA_TONES[answer.area], heading: 'Your answer',
      text: answer.kind === 'no' ? `Didn't use the ${answer.nick}` : `Might have used the ${answer.nick}`,
      undo: undoAnswer(() => R.removeAnswer(state.data, answer.id)),
    }));
  }
  for (const productId of Object.keys(state.data.starts)) {
    const start = R.startFor(state.data, productId);
    if (!start || !start.nick || start.answeredOn !== night) continue;
    // 'long-ago' is only in answers from an older version.
    const when = {
      date: start.lastUsed && dayLabel(start.lastUsed),
      unsure: 'I don\'t remember',
      'long-ago': 'more than a week ago / never',
    };
    cards.push(historyCard({
      tone: AREA_TONES[start.area], heading: 'Your answer',
      text: `Last ${start.nick}: ${when[start.kind]}`,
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
// `max` is the latest day that can be picked; `value` a date already chosen;
// `show` the month it opens on. Read the choice from `value`.
function datePicker(max, { value = null, show = max } = {}) {
  const picker = { value };
  const field = el('button', { type: 'button', className: 'date', textContent: value ? dayLabel(value) : 'Choose a date' });
  const calendar = el('div', { className: 'calendar', hidden: true });
  const firstOf = (night) => `${night.slice(0, 8)}01`;
  let month = firstOf(value || (show > max ? max : show));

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
    tone: AREA_TONES[product.area], label: product.area === 'hair' ? 'Haircare' : 'Skincare',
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

// Careful mode: "Did you use X last night?", only when it's due and last
// night has nothing logged.
function showAsk(productId, nights) {
  const product = R.productById(state.data, productId);
  const save = (kind) => () => answerAndContinue(
    R.addAnswer(state.data, { productId, nights, kind, now: new Date() })
  );
  showSheet({
    tone: AREA_TONES[product.area], label: 'Last night',
    title: `Did you use the ${product.nick} last night?`,
    sub: nights.map(dayLabel).join(' and '),
    buttons: [
      { text: 'No', onClick: save('no') },
      { text: 'Yes, or not sure', onClick: save('maybe') },
    ],
  });
}

// ---------- Tonight, for one area ----------

// "Face (not the chin)" while the chin has its own routine tonight.
function faceNote(area, night) {
  if (area !== 'face') return '';
  const chin = R.products(state.data).some((p) => !p.paused && p.area === 'chin' && R.coversNight(state.data, p.id, night));
  return chin ? 'Face (not the chin)' : '';
}

// The sheet's small label: "Tonight", or "Tonight · Chin" outside the face.
function tonightLabel(area) {
  return area === 'face' ? 'Tonight' : `Tonight · ${AREA_NAMES[area]}`;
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
    maybe: `You might have used the ${product.nick} since then`,
    unsure: `You don't remember when you last used the ${product.nick}`,
  }[possible.reason];
  return `${reason}, so the ${product.nick} is waiting ${count(product.rule.nights, 'night')} to be safe.`;
}

// Every-night products in the area (on the sheet or as checkboxes), for
// "Use it alone, without the serum tonight."
function nightlyIn(area) {
  return R.products(state.data).filter((p) => !p.paused && p.area === area && p.rule.type === 'nightly');
}

function showTonight(area) {
  const night = today();
  const product = R.slotSuggestion(state.data, area, night);
  if (!product) return;
  const alone = product.rule.type === 'interval';
  const others = alone
    ? [...nightlyIn(area), ...R.intervalsIn(state.data, area)].filter((p) => p.id !== product.id).map((p) => p.nick).join(' or ')
    : '';
  const intervals = R.intervalsIn(state.data, area);
  const choices = R.productsIn(state.data, 'slot', area).filter((p) => p.id !== product.id);

  showSheet({
    tone: AREA_TONES[area], label: tonightLabel(area),
    title: product.name,
    note: faceNote(area, night),
    context: intervals.map((p) => lastUsedText(p, night)).join(' · '),
    sub: alone
      ? (others ? `Use it alone, without the ${others} tonight.` : '')
      : intervals.map((p) => waitingText(p, night)).filter(Boolean).join(' '),
    buttons: [
      { text: 'Used it', style: 'primary', onClick: () => logTonight(area, night, product) },
      { text: 'Skipped / rest night', onClick: () => logAndClose({ kind: 'skipped', area, night }) },
      choices.length ? { text: 'Used something else', onClick: () => showOtherTonight(area, night, product) } : null,
    ].filter(Boolean),
  });
}

function showOtherTonight(area, night, suggested) {
  showSheet({
    tone: AREA_TONES[area], label: tonightLabel(area),
    title: 'Used something else',
    note: faceNote(area, night),
    hint: 'Which one did you actually use?',
    buttons: [
      ...R.productsIn(state.data, 'slot', area)
        .filter((p) => p.id !== suggested.id)
        .map((p) => ({ text: p.name, onClick: () => logTonight(area, night, p) })),
      { text: 'Back', style: 'quiet', onClick: () => showTonight(area) },
    ],
  });
}

// Logs tonight's product, or warns first if it's too early for it.
function logTonight(area, night, product) {
  const log = (p) => () => logAndClose({ kind: 'used', productId: p.id, night });
  const early = product.rule.type === 'interval' ? earlyWarning(product, night) : null;
  if (!early) {
    log(product)();
    return;
  }
  const instead = R.slotSuggestion(state.data, area, night);
  const other = instead && instead.id !== product.id;
  showSheet({
    tone: AREA_TONES[area], label: 'Heads up',
    title: early,
    note: faceNote(area, night),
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

// ---------- Cycles ----------

// Logging the next product of a cycle from its Track row.
function showCycle(routineId, night) {
  const routine = R.routineById(state.data, routineId);
  const cycle = R.cycleStatus(state.data, routineId, night);
  const log = (productId) => () => logAndClose({ kind: 'used', productId, night });
  const progress = cycle.lastNight
    ? `${cycle.done} of ${cycle.of} done · last one ${dayLabel(cycle.lastNight)}`
    : 'Nothing logged yet';
  const label = capitalized(routine.nick);
  const tone = AREA_TONES[routine.area];

  showSheet({
    tone, label,
    title: R.productById(state.data, cycle.next).name,
    sub: progress,
    buttons: [
      { text: 'Used it', style: 'primary', onClick: log(cycle.next) },
      {
        text: 'Used something else',
        onClick: () => showSheet({
          tone, label,
          title: 'Used something else',
          hint: 'Which one did you actually use?',
          buttons: [
            { text: R.productById(state.data, cycle.other).name, onClick: log(cycle.other) },
            { text: 'Back', style: 'quiet', onClick: () => showCycle(routineId, night) },
          ],
        }),
      },
    ],
  });
}

// ---------- Adding something forgotten to a past day ----------

function showAddForgot(night) {
  const buttons = [];
  // One entry per area's sheet each night: undo the existing one to change it.
  for (const area of R.slotAreas(state.data)) {
    if (!R.slotEntryFor(state.data, area, night)) {
      buttons.push({ text: AREA_NAMES[area], onClick: () => showForgotSlot(area, night) });
    }
  }
  for (const p of R.productsIn(state.data, 'check')) {
    if (R.coversNight(state.data, p.id, night) && !R.checkEntryFor(state.data, p.id, night)) {
      buttons.push({
        text: p.name,
        onClick: () => logAndClose({ kind: 'used', productId: p.id, night, addedLater: true }),
      });
    }
  }
  for (const r of R.cyclesIn(state.data)) {
    buttons.push({ text: r.name, onClick: () => showForgotCycle(r.id, night) });
  }
  buttons.push({ text: 'Cancel', style: 'quiet', onClick: closeSheet });
  showSheet({ label: dayLabel(night), title: 'What did you forget to log?', buttons });
}

function showForgotSlot(area, night) {
  showSheet({
    tone: AREA_TONES[area], label: dayLabel(night),
    title: AREA_NAMES[area],
    note: faceNote(area, night),
    hint: 'What did you use that night?',
    buttons: [
      ...R.productsIn(state.data, 'slot', area).map((p) => ({
        text: p.name,
        onClick: () => logForgotSlot(area, night, p),
      })),
      { text: 'Skipped / rest night', onClick: () => logAndClose({ kind: 'skipped', area, night, addedLater: true }) },
      { text: 'Back', style: 'quiet', onClick: () => showAddForgot(night) },
    ],
  });
}

// It already happened, so a warning only asks "is this right?"
function logForgotSlot(area, night, product) {
  const log = () => logAndClose({ kind: 'used', productId: product.id, night, addedLater: true });
  const nearby = R.nearbyUse(state.data, product.id, night);
  if (!nearby) {
    log();
    return;
  }
  const distance = count(Math.abs(R.nightsBetween(nearby, night)), 'day');
  showSheet({
    tone: AREA_TONES[area], label: 'Heads up',
    title: `You also used the ${product.nick} ${distance} ${nearby < night ? 'before' : 'later'}`,
    sub: 'Check this is right before saving.',
    buttons: [
      { text: 'Choose again', style: 'primary', onClick: () => showForgotSlot(area, night) },
      { text: 'Log it anyway', onClick: log },
    ],
  });
}

function showForgotCycle(routineId, night) {
  const routine = R.routineById(state.data, routineId);
  showSheet({
    tone: AREA_TONES[routine.area], label: dayLabel(night),
    title: routine.name,
    hint: 'Which one did you use?',
    buttons: [
      ...R.products(state.data).filter((p) => p.routineId === routineId).map((p) => ({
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
    case 'interval': return `Once every ${rule.nights} nights, alone${rule.careful ? ' · Careful mode' : ''}`;
    case 'cycle': return `${rule.uses} × ${rule.repeat.name}, then 1 × ${rule.then.name}`;
    case 'treatment': return `${rule.days}-day treatment · ${treatmentPlan(routine)}`;
    default: return '';
  }
}

// "Dec 7 to Jan 5", "starts Dec 15", "not started" or "finished Jan 6".
function treatmentPlan(routine) {
  const t = R.treatmentStatus(state.data, routine.id, today());
  if (t.state === 'notStarted') return 'not started';
  if (t.state === 'finished') return `finished ${shortDate(t.finishedOn)}`;
  if (t.state === 'upcoming') return `starts ${shortDate(t.startsOn)}, ${treatmentRange(t)}`;
  return treatmentRange(t);
}

// The start date of a treatment, for the edit and new routine sheets. It can
// be left empty until it starts. Read the choice with `read`.
function startField(value) {
  const picker = datePicker(R.addDays(today(), R.START_AHEAD_DAYS), { value, show: today() });
  const clear = actionButton('Not started yet', () => {
    picker.value = null;
    picker.elements[0].textContent = 'Choose a date';
  }, 'clear-date');
  const node = el('div', { className: 'field' }, [
    el('span', { textContent: 'Start date' }),
    ...picker.elements,
    clear,
    el('small', { textContent: 'Day 1 is this date. It can be a past day, today or a day ahead. Leave it empty if it hasn\'t started.' }),
  ]);
  return { node, read: () => picker.value };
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
    el('p', { className: 'routine-name' }, [
      routine.marker ? markEl(routine.marker, routine.area) : null,
      el('span', { textContent: routine.name }),
    ]),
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
  renderAccount();
}

// ---------- Account ----------
// Optional: without an account everything stays on this phone.

const ACCOUNT_STATUS = {
  saving: 'Saving online…',
  saved: 'Everything is saved online.',
  waiting: 'Not saved online yet. It will be saved when you\'re connected.',
  'signed-out': 'Sign in again to keep saving online.',
};

function renderAccount() {
  const card = document.getElementById('account-card');
  const signedIn = S.session();
  if (!signedIn) {
    card.replaceChildren(
      el('p', { className: 'first', textContent: 'Optional. Sign in with your email to keep your log safe online and use it on another device.' }),
      el('div', { className: 'card-actions' }, actionButton('Sign in', () => showSignIn())),
    );
    return;
  }
  const { kind } = S.status();
  card.replaceChildren(
    el('p', { className: 'first', textContent: `Signed in as ${signedIn.email}` }),
    el('p', { className: 'meta', id: 'account-status', textContent: ACCOUNT_STATUS[kind] || '' }),
    el('div', { className: 'card-actions' }, [
      kind === 'signed-out' ? actionButton('Sign in again', () => showSignIn(signedIn.email)) : null,
      actionButton('Sign out', showSignOut),
    ]),
  );
}

// A short line under the fields of a sheet, for "Sending…" and problems.
function sheetMessage() {
  return el('p', { className: 'sheet-message', role: 'status' });
}

function setSheetBusy(busy) {
  document.querySelectorAll('#sheet-actions button').forEach((b) => { b.disabled = busy; });
}

function showSignIn(email = '') {
  const address = field('Email', email);
  Object.assign(address.input, { type: 'email', autocapitalize: 'none', autocomplete: 'email', inputMode: 'email' });
  address.input.spellcheck = false;
  const message = sheetMessage();
  const send = async () => {
    const value = address.input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      message.textContent = 'Type your email address.';
      return;
    }
    message.textContent = 'Sending…';
    setSheetBusy(true);
    try {
      await S.sendCode(value);
      showCode(value);
    } catch (err) {
      message.textContent = err.message;
      setSheetBusy(false);
    }
  };
  address.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  showSheet({
    label: 'Account',
    title: 'Sign in',
    sub: 'We\'ll email you a code to type here. No password needed. If you don\'t have an account yet, this makes one.',
    extra: [address.node, message],
    buttons: [
      { text: 'Send code', style: 'primary', onClick: send },
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ],
  });
}

function showCode(email) {
  const code = field('Code from the email', '', { number: true });
  code.input.autocomplete = 'one-time-code';
  code.input.maxLength = 10;
  const message = sheetMessage();
  const check = async () => {
    const value = code.input.value.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(value)) {
      message.textContent = 'Type the code from the email.';
      return;
    }
    message.textContent = 'Checking…';
    setSheetBusy(true);
    try {
      await S.verifyCode(email, value);
      closeSheet();
      renderAccount();
      S.syncNow();
    } catch (err) {
      message.textContent = err.message;
      setSheetBusy(false);
    }
  };
  code.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
  showSheet({
    label: 'Account',
    title: 'Check your email',
    sub: `We sent a code to ${email}. It can take a minute to arrive.`,
    extra: [code.node, message],
    buttons: [
      { text: 'Sign in', style: 'primary', onClick: check },
      { text: 'Send a new code', onClick: () => showSignIn(email) },
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ],
  });
}

async function showSignOut() {
  await S.syncNow();
  const waiting = S.waitingCount();
  showSheet({
    label: 'Account',
    title: 'Sign out?',
    sub: 'Your log will be removed from this phone. It stays in your account and comes back when you sign in again.',
    hint: waiting
      ? `${waiting} ${waiting === 1 ? 'change isn\'t' : 'changes aren\'t'} saved online yet and would be lost. Connect to the internet and open the app again to save ${waiting === 1 ? 'it' : 'them'} first.`
      : '',
    buttons: [
      { text: 'Sign out', style: 'danger', onClick: signOut },
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ],
  });
}

async function signOut() {
  closeSheet();
  await S.signOut();
  state.data = R.loadData();
  state.selected = null;
  render();
}

// ---------- Import a log ----------

function countText(added) {
  const parts = [
    [added.routines, 'routine', 'routines'],
    [added.entries, 'log entry', 'log entries'],
    [added.answers, 'answer', 'answers'],
    [added.treatments, 'treatment date', 'treatment dates'],
    [added.starts, '"last used" date', '"last used" dates'],
  ].filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  if (parts.length < 2) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

async function importLog(file) {
  const status = document.getElementById('export-status');
  let text;
  try {
    text = await file.text();
  } catch (err) {
    showNotice('Import a log', 'This file couldn\'t be opened. Nothing was changed.');
    return;
  }
  let result;
  try {
    result = R.importData(state.data, text);
  } catch (err) {
    showNotice('Import a log', err.message);
    return;
  }
  const what = countText(result.added);
  if (!what) {
    showNotice('Import a log', 'Everything in this file is already in the app.');
    return;
  }
  showSheet({
    label: 'Import a log',
    title: `Add ${what}?`,
    sub: 'Nothing already in the app will change.',
    buttons: [
      {
        text: 'Add them',
        style: 'primary',
        onClick: () => {
          closeSheet();
          try {
            setData(R.importData(state.data, text).data);
            status.textContent = `Added ${what}.`;
          } catch (err) {
            showNotice('Import a log', err.message);
          }
        },
      },
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ],
  });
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

// Careful mode, for "once every N nights" routines.
function carefulField(checked) {
  const input = el('input', { type: 'checkbox', checked });
  const node = el('div', { className: 'field' }, [
    el('label', { className: 'check' }, [input, el('span', { textContent: 'Careful mode' })]),
    el('small', {
      textContent: 'For products where doubling up would be risky, like an exfoliating acid. '
        + 'When it\'s due and last night has nothing logged, the app first asks if you used it last night. '
        + 'When it\'s off, it goes on from the last time you logged it.',
    }),
  ]);
  return { node, input, read: () => input.checked };
}

const MARKER_NAMES = {
  dot: 'Dot', ring: 'Ring', triangle: 'Triangle', diamond: 'Diamond',
  square: 'Square', bar: 'Bar', plus: 'Plus', 'triangle-down': 'Upside-down triangle',
};

// The marker library as buttons, in the area's colour. Shapes used by another
// routine can't be chosen. Read the choice from `value`.
function markerChoice(area, current, routineId = null) {
  const choice = { value: current };
  const buttons = R.MARKERS.map((marker) => {
    const owner = R.markerOwner(state.data, marker, routineId);
    const btn = actionButton('', () => {
      choice.value = marker;
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(R.MARKERS[i] === marker)));
    }, 'marker-option');
    btn.append(markEl(marker, area));
    btn.disabled = Boolean(owner);
    btn.setAttribute('aria-label', owner ? `${MARKER_NAMES[marker]}, used by ${owner.name}` : MARKER_NAMES[marker]);
    btn.setAttribute('aria-pressed', String(marker === current));
    return btn;
  });
  choice.setArea = (picked) => buttons.forEach((b, i) => b.firstChild.replaceWith(markEl(R.MARKERS[i], picked)));
  const help = current
    ? 'Shapes used by other routines are faded. A new marker also shows on past days.'
    : 'All markers are in use, so this routine has none. Delete a routine you no longer use to free one.';
  choice.node = el('div', { className: 'field' }, [
    el('span', { textContent: 'Marker' }),
    el('div', { className: 'marker-choice', role: 'group' }, buttons),
    el('small', { textContent: help }),
  ]);
  return choice;
}

function showEditRoutine(id) {
  const routine = R.routineById(state.data, id);
  const { rule } = routine;
  const L = R.LIMITS;
  const fields = {};
  if (rule.type === 'cycle') {
    fields.name = field('Name', routine.name, { max: L.name, help: NAME_HELP });
    fields.repeatName = field('Product used in a row', rule.repeat.name, { max: L.name });
    fields.uses = field('How many in a row', rule.uses, { number: true, help: `From ${L.uses[0]} to ${L.uses[1]}` });
    fields.thenName = field('Then 1 of', rule.then.name, { max: L.name });
  } else {
    fields.name = field('Name', routine.name, { max: L.name, help: NAME_HELP });
    fields.nick = field('Short name', routine.nick, { max: L.nick, help: NICK_HELP });
    if (rule.type === 'interval') {
      fields.nights = field('Once every … nights', rule.nights, { number: true, help: `From ${L.nights[0]} to ${L.nights[1]}` });
      fields.careful = carefulField(rule.careful);
    }
    if (rule.type === 'treatment') {
      fields.days = field('Length in days', rule.days, { number: true, help: `From ${L.days[0]} to ${L.days[1]}` });
      const started = state.data.treatments[id];
      fields.startedOn = startField(started ? started.startedOn : null);
    }
  }
  const marker = markerChoice(routine.area, routine.marker, id);
  fields.marker = { node: marker.node, read: () => marker.value };

  const save = () => {
    const changes = Object.fromEntries(Object.entries(fields).map(([key, f]) => [key, f.read()]));
    try {
      let data = R.editRoutine(state.data, id, changes);
      const started = state.data.treatments[id];
      if ('startedOn' in changes && changes.startedOn !== (started ? started.startedOn : null)) {
        data = R.setTreatmentStart(data, id, changes.startedOn, new Date());
      }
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
    sub: 'Any kind can be for the face, the chin or the hair.',
    buttons: [
      ...NEW_TYPES.map(({ type, text }) => ({ text, onClick: () => showNewRoutineForm(type) })),
      { text: 'Cancel', style: 'quiet', onClick: closeSheet },
    ],
  });
}

// Face / Chin buttons. Read the choice from `value`.
function areaChoice(areas, onChange, start = areas[0]) {
  const choice = { value: start };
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

const NAME_HELP = 'Just the product name. Don\'t add health details.';
const NICK_HELP = 'Used in sentences, like "Last peel: 3 nights ago"';

const NEW_HINTS = {
  nightly: 'If it\'s the only every-night routine in its area, Track suggests it each night with Used it or Skipped. With two or more in the same area, each gets its own checkbox.',
  interval: 'On its night it replaces the every-night routines in its area. After you add it, the app asks when you last used it.',
  cycle: 'Track shows which one is next, and how many you\'ve done.',
  treatment: 'It gets its own checkbox from its start date, with the day count. You can set the start date now or later.',
};

function showNewRoutineForm(type) {
  const L = R.LIMITS;
  const fields = {};
  // Any area; a cycle starts on hair, everything else on the face.
  const areas = type === 'cycle' ? ['hair', 'face', 'chin'] : ['face', 'chin', 'hair'];
  let area = areas[0];
  // The first free marker, which can be changed before saving.
  const marker = markerChoice(area, R.nextMarker(state.data));
  const choice = areaChoice(R.AREAS, (picked) => {
    area = picked;
    marker.setArea(area);
    sheetEl.querySelector('.sheet').dataset.tone = AREA_TONES[area];
    document.getElementById('sheet-label').textContent = `New · ${AREA_NAMES[area]}`;
  }, area);
  const parts = [choice.node];
  if (type === 'cycle') {
    fields.name = field('Name', '', { max: L.name, placeholder: 'Hair masks', help: NAME_HELP });
    fields.repeatName = field('Product used in a row', '', { max: L.name, placeholder: 'Moisture mask' });
    fields.uses = field('How many in a row', '', { number: true, placeholder: '3', help: `From ${L.uses[0]} to ${L.uses[1]}` });
    fields.thenName = field('Then 1 of', '', { max: L.name, placeholder: 'Protein mask' });
  } else {
    fields.name = field('Name', '', { max: L.name, help: NAME_HELP });
    fields.nick = field('Short name (optional)', '', { max: L.nick, help: `${NICK_HELP}. Without one, the name is used.` });
    if (type === 'interval') {
      fields.nights = field('Once every … nights', '', { number: true, placeholder: '7', help: `From ${L.nights[0]} to ${L.nights[1]}` });
      fields.careful = carefulField(false);
    }
    if (type === 'treatment') {
      fields.days = field('Length in days', '', { number: true, placeholder: '30', help: `From ${L.days[0]} to ${L.days[1]}` });
      fields.startedOn = startField(null);
    }
  }
  fields.marker = { node: marker.node, read: () => marker.value };
  parts.push(...Object.values(fields).map((f) => f.node));

  const save = () => {
    const values = Object.fromEntries(Object.entries(fields).map(([key, f]) => [key, f.read()]));
    try {
      const { data } = R.addRoutine(state.data, { type, area, ...values, now: new Date() });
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
    sub: NEW_HINTS[type],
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
  else showTonight(next.area);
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
  const importFile = document.getElementById('import-file');
  document.getElementById('import-log').addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', () => {
    const [file] = importFile.files;
    importFile.value = '';
    if (file) importLog(file);
  });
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
    S.syncNow();
  });

  render();
  checkOpeningSheet();
  S.start({
    getData: () => state.data,
    setData: setDataFromAccount,
    onStatus: () => { if (state.screen === 'settings') renderAccount(); },
  });
}

if (document.documentElement.dataset.version !== APP_VERSION || !R || R.VERSION !== APP_VERSION
  || !S || S.VERSION !== APP_VERSION) {
  showProblem('Almost updated',
    'Some of the new files haven\'t arrived yet. Connect to the internet and try again. Your log is safe.');
} else if (loadSaved()) {
  startApp();
}
