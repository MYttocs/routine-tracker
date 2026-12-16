// Saving the log online (Supabase) for people who sign in. Optional: without
// an account the app works on the phone only, exactly as before.
//
// The phone's copy is always what the app uses. This file compares it with
// what was last saved online ("base"), sends the differences, and brings in
// changes made on other devices. It never blocks logging: if anything fails,
// the changes wait and are sent next time.
//
// The first half is pure (tested with Node in tests/rules.test.js); the
// second half talks to the server. In the browser this file defines `Sync`.

(function (root) {
  const VERSION = 'routine-tracker-v16';
  const R = root.Rules || (typeof require === 'function' ? require('./rules.js') : null);

  // Public by design: row-level security decides what each person can reach.
  // Never put the secret (service role) key here.
  const SUPABASE_URL = 'https://rwprkhlnqqinawmnvmte.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_ij8zHvWiw3i0r-MSk1X8BA_juwy0jO0';

  const SESSION_KEY = 'routineTracker.session';
  const SYNC_KEY = 'routineTracker.sync';
  const TABLES = ['routines', 'entries', 'answers', 'starts', 'treatments'];
  const KEY_COLUMN = { routines: 'id', entries: 'id', answers: 'id', starts: 'product_id', treatments: 'product_id' };

  // ---------- Items and rows ----------
  // Each item on the phone is one row online, field for field.

  const iso = (t) => (t ? new Date(t).toISOString() : null);
  const orNull = (v) => (v === undefined ? null : v);

  const TO_ROW = {
    routines: (r, id, position) => ({
      id, position, name: r.name, nick: r.nick, area: r.area, marker: orNull(r.marker),
      paused: Boolean(r.paused), rule: r.rule,
    }),
    entries: (e, id) => ({
      id, night: e.night, routine: e.routine, kind: e.kind, product_id: orNull(e.productId),
      product: orNull(e.product), nick: orNull(e.nick), area: e.area, logged_at: iso(e.loggedAt),
      added_later: Boolean(e.addedLater),
    }),
    answers: (a, id) => ({
      id, product_id: a.productId, nights: a.nights, kind: a.kind, answered_at: iso(a.answeredAt),
      product: orNull(a.product), nick: orNull(a.nick), area: a.area,
    }),
    starts: (s, id) => ({
      product_id: id, kind: s.kind, last_used: orNull(s.lastUsed), answered_on: s.answeredOn,
      nick: orNull(s.nick), area: s.area,
    }),
    treatments: (t, id) => ({
      product_id: id, started_on: t.startedOn, keep_going: Boolean(t.keepGoing),
      finished_on: orNull(t.finishedOn),
    }),
  };

  const FROM_ROW = {
    routines: (r) => ({
      id: r.id, name: r.name, nick: r.nick, area: r.area, marker: orNull(r.marker),
      paused: Boolean(r.paused), rule: r.rule,
    }),
    entries: (r) => ({
      id: r.id, night: r.night, routine: r.routine, kind: r.kind, productId: orNull(r.product_id),
      product: orNull(r.product), nick: orNull(r.nick), area: r.area, loggedAt: iso(r.logged_at),
      addedLater: Boolean(r.added_later),
    }),
    answers: (r) => ({
      id: r.id, productId: r.product_id, nights: [...r.nights], kind: r.kind,
      answeredAt: iso(r.answered_at), product: orNull(r.product), nick: orNull(r.nick), area: r.area,
    }),
    starts: (r) => ({
      kind: r.kind, lastUsed: orNull(r.last_used), answeredOn: r.answered_on, nick: orNull(r.nick), area: r.area,
    }),
    treatments: (r) => ({
      startedOn: r.started_on, keepGoing: Boolean(r.keep_going), finishedOn: orNull(r.finished_on),
    }),
  };

  // The item as it would come back from the server, so comparing with what
  // was saved online isn't fooled by small differences (a missing false, a
  // differently written time).
  function normalize(table, item, id) {
    return FROM_ROW[table](TO_ROW[table](item, id, 0));
  }

  // { table: { id: item } } for the whole record.
  function itemsOf(data) {
    const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
    return {
      routines: byId(data.routines),
      entries: byId(data.entries),
      answers: byId(data.answers),
      starts: { ...data.starts },
      treatments: { ...data.treatments },
    };
  }

  function emptyState(userId) {
    const perTable = () => Object.fromEntries(TABLES.map((t) => [t, {}]));
    return { userId, cursor: null, base: perTable(), pending: perTable() };
  }

  // Marks what changed on the phone since it was last saved online. Each
  // pending change keeps the time it was made, for "most recent edit wins".
  // pending[table][id] = { at, json } (json null means deleted).
  function findChanges(data, state, now = new Date()) {
    const items = itemsOf(data);
    const at = now.toISOString();
    const pending = {};
    for (const table of TABLES) {
      const base = state.base[table];
      const was = state.pending[table];
      const next = {};
      for (const [id, item] of Object.entries(items[table])) {
        const json = JSON.stringify(normalize(table, item, id));
        if (json === base[id]) continue;
        next[id] = was[id] && was[id].json === json ? was[id] : { at, json };
      }
      for (const id of Object.keys(base)) {
        if (id in items[table]) continue;
        next[id] = was[id] && was[id].json === null ? was[id] : { at, json: null };
      }
      pending[table] = next;
    }
    return { ...state, pending };
  }

  function hasPending(state) {
    return Boolean(state) && TABLES.some((t) => Object.keys(state.pending[t]).length > 0);
  }

  // The rows to send for one table.
  function rowsToPush(data, state, table, userId) {
    const positions = Object.fromEntries(data.routines.map((r, i) => [r.id, i]));
    return Object.entries(state.pending[table]).map(([id, change]) => {
      const deleted = change.json === null;
      const item = JSON.parse(deleted ? state.base[table][id] : change.json);
      return {
        user_id: userId,
        ...TO_ROW[table](item, id, positions[id] || 0),
        changed_at: change.at,
        deleted,
      };
    });
  }

  // After a successful push: what was sent is now the online copy. A change
  // made again meanwhile stays pending.
  function markPushed(state, table, sent) {
    const base = { ...state.base[table] };
    const pending = { ...state.pending[table] };
    for (const [id, change] of Object.entries(sent)) {
      if (change.json === null) delete base[id];
      else base[id] = change.json;
      if (pending[id] && pending[id].at === change.at && pending[id].json === change.json) delete pending[id];
    }
    return { ...state, base: { ...state.base, [table]: base }, pending: { ...state.pending, [table]: pending } };
  }

  const byNightThenTime = (a, b) => (a.night === b.night
    ? String(a.loggedAt).localeCompare(String(b.loggedAt))
    : (a.night < b.night ? -1 : 1));

  // Brings rows from the server into the record. A row wins unless the phone
  // has a newer change to the same item waiting to be sent.
  // Returns { data, state, changed }.
  function applyRows(data, state, table, rows) {
    let next = data;
    const base = { ...state.base[table] };
    const pending = { ...state.pending[table] };
    let changed = false;
    const list = (name) => [...next[name]];
    const sorted = table === 'routines' ? [...rows].sort((a, b) => a.position - b.position) : rows;
    for (const row of sorted) {
      const id = row[KEY_COLUMN[table]];
      const mine = pending[id];
      if (mine && new Date(mine.at) >= new Date(row.changed_at)) continue;
      delete pending[id];
      const item = row.deleted ? null : FROM_ROW[table](row);
      if (item) base[id] = JSON.stringify(item);
      else delete base[id];

      if (table === 'starts' || table === 'treatments') {
        const map = { ...next[table] };
        if (item) map[id] = item;
        else delete map[id];
        next = { ...next, [table]: map };
      } else {
        const items = list(table);
        const at = items.findIndex((x) => x.id === id);
        if (item && at >= 0) items[at] = item;
        else if (item) items.push(item);
        else if (at >= 0) items.splice(at, 1);
        next = { ...next, [table]: items };
      }
      changed = true;
    }
    if (changed && table === 'entries') next = { ...next, entries: [...next.entries].sort(byNightThenTime) };
    if (changed && table === 'answers') {
      next = { ...next, answers: [...next.answers].sort((a, b) => String(a.answeredAt).localeCompare(String(b.answeredAt))) };
    }
    return {
      data: next,
      state: { ...state, base: { ...state.base, [table]: base }, pending: { ...state.pending, [table]: pending } },
      changed,
    };
  }

  // Two devices can each give a different routine the same marker while
  // offline. The later routine gets the next free one (or none), so the
  // record stays valid; the change is then sent like any other.
  function repairMarkers(data) {
    const taken = new Set();
    let fixed = false;
    const routines = data.routines.map((r) => {
      if (!r.marker || !taken.has(r.marker)) {
        if (r.marker) taken.add(r.marker);
        return r;
      }
      fixed = true;
      return { ...r, marker: null };
    });
    if (!fixed) return data;
    const next = { ...data, routines };
    for (const r of routines) {
      if (r.marker) continue;
      r.marker = R.MARKERS.find((m) => !taken.has(m)) || null;
      if (r.marker) taken.add(r.marker);
    }
    return next;
  }

  // ---------- Talking to the server ----------

  const storage = () => root.localStorage;
  const readJson = (key) => {
    try {
      return JSON.parse(storage().getItem(key));
    } catch (err) {
      return null;
    }
  };
  const writeJson = (key, value) => storage().setItem(key, JSON.stringify(value));

  const ready = () => Boolean(SUPABASE_URL && SUPABASE_KEY);
  const session = () => readJson(SESSION_KEY);

  // An error with a message that can be shown as it is.
  function problem(text, code) {
    const err = new Error(text);
    err.code = code;
    return err;
  }

  async function call(path, { method = 'GET', body, token, prefer } = {}) {
    const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (prefer) headers.Prefer = prefer;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    let response;
    try {
      response = await fetch(`${SUPABASE_URL}${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal,
      });
    } catch (err) {
      throw problem('No connection. Try again when you\'re online.', 'offline');
    } finally {
      clearTimeout(timer);
    }
    const text = await response.text();
    const json = text ? (() => { try { return JSON.parse(text); } catch (e) { return null; } })() : null;
    if (!response.ok) {
      const err = problem('Something went wrong online. Try again later.', response.status);
      err.detail = json;
      throw err;
    }
    return json;
  }

  function keepSession(s) {
    const value = {
      accessToken: s.access_token,
      refreshToken: s.refresh_token,
      expiresAt: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
      userId: s.user.id,
      email: s.user.email,
    };
    writeJson(SESSION_KEY, value);
    return value;
  }

  async function sendCode(email) {
    if (!ready()) throw problem('Sign-in isn\'t set up yet.', 'setup');
    try {
      await call('/auth/v1/otp', { method: 'POST', body: { email, create_user: true } });
    } catch (err) {
      if (err.code === 429) throw problem('Too many codes were sent. Wait a few minutes and try again.', 429);
      if (err.code === 400 || err.code === 422) throw problem('Check the email address and try again.', err.code);
      throw err;
    }
  }

  async function verifyCode(email, code) {
    try {
      const s = await call('/auth/v1/verify', { method: 'POST', body: { type: 'email', email, token: code } });
      return keepSession(s);
    } catch (err) {
      if ([400, 401, 403, 422].includes(err.code)) {
        throw problem('That code didn\'t work. It may have expired: ask for a new one.', err.code);
      }
      throw err;
    }
  }

  // A valid access token, refreshed when it has under 5 minutes left. Throws
  // with code 'signed-out' if the account needs signing in again.
  async function accessToken() {
    const s = session();
    if (!s) throw problem('Not signed in.', 'signed-out');
    if (s.expiresAt - Date.now() / 1000 > 300) return s.accessToken;
    try {
      const fresh = await call('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: { refresh_token: s.refreshToken },
      });
      return keepSession(fresh).accessToken;
    } catch (err) {
      if ([400, 401, 403].includes(err.code)) throw problem('Sign in again to keep saving online.', 'signed-out');
      throw err;
    }
  }

  async function pull(table, cursor, token) {
    const since = cursor ? new Date(new Date(cursor).getTime() - 60000).toISOString() : null;
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const filter = since ? `&synced_at=gte.${encodeURIComponent(since)}` : '';
      const page = await call(`/rest/v1/${table}?select=*${filter}&order=synced_at.asc,${KEY_COLUMN[table]}.asc&limit=1000&offset=${offset}`, { token });
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  }

  async function push(table, rows, token) {
    for (let i = 0; i < rows.length; i += 500) {
      await call(`/rest/v1/${table}?on_conflict=user_id,${KEY_COLUMN[table]}`, {
        method: 'POST', body: rows.slice(i, i + 500), token, prefer: 'resolution=merge-duplicates,return=minimal',
      });
    }
  }

  // ---------- Running in the app ----------

  let app = null; // { getData, setData, onStatus }
  let running = null;
  let again = false;
  let timer = null;
  let lastProblem = null;

  function syncState() {
    const s = session();
    if (!s) return null;
    const state = readJson(SYNC_KEY);
    return state && state.userId === s.userId ? state : emptyState(s.userId);
  }

  // 'off' (not signed in), 'saving', 'saved', 'waiting' (changes not saved
  // online yet), or 'signed-out' (the account needs signing in again).
  function status() {
    if (!session()) return { kind: 'off' };
    if (running) return { kind: 'saving' };
    if (lastProblem && lastProblem.code === 'signed-out') return { kind: 'signed-out' };
    const state = syncState();
    if (hasPending(state) || lastProblem) return { kind: 'waiting' };
    return { kind: 'saved' };
  }

  const tell = () => app && app.onStatus && app.onStatus(status());

  // Notes the phone's latest changes, so they're waiting even if the app is
  // closed before the next sync.
  function noteChanges() {
    if (!app || !session()) return;
    const state = syncState();
    writeJson(SYNC_KEY, findChanges(app.getData(), state));
  }

  async function syncOnce() {
    const token = await accessToken();
    const s = session();
    // 1. Bring in what changed online.
    const before = syncState();
    const pulled = {};
    let cursor = before.cursor;
    for (const table of TABLES) {
      pulled[table] = await pull(table, before.cursor, token);
      for (const row of pulled[table]) if (!cursor || row.synced_at > cursor) cursor = row.synced_at;
    }
    // 2. Merge it with the phone's copy, all at once, so a tap made while
    // waiting is never lost.
    let data = app.getData();
    let state = findChanges(data, syncState());
    let changed = false;
    for (const table of TABLES) {
      const result = applyRows(data, state, table, pulled[table]);
      ({ data, state } = result);
      changed = changed || result.changed;
    }
    if (changed) {
      data = repairMarkers(data);
      R.checkData(data);
      app.setData(data);
      state = findChanges(data, state);
    }
    state = { ...state, cursor };
    writeJson(SYNC_KEY, state);
    // 3. Send what's waiting.
    for (const table of TABLES) {
      const sent = { ...syncState().pending[table] };
      if (!Object.keys(sent).length) continue;
      const rows = rowsToPush(app.getData(), syncState(), table, s.userId);
      await push(table, rows, token);
      writeJson(SYNC_KEY, markPushed(syncState(), table, sent));
    }
  }

  // Runs a sync now (or right after the current one). Never throws.
  async function syncNow() {
    if (!app || !session() || !ready()) return;
    if (running) {
      again = true;
      return running;
    }
    noteChanges();
    running = (async () => {
      try {
        await syncOnce();
        lastProblem = null;
      } catch (err) {
        console.error(err);
        lastProblem = err;
      }
    })();
    tell();
    await running;
    running = null;
    tell();
    if (again) {
      again = false;
      await syncNow();
    }
  }

  // After every save on the phone.
  function changed() {
    if (!session()) return;
    noteChanges();
    tell();
    clearTimeout(timer);
    timer = setTimeout(syncNow, 1500);
  }

  function start(callbacks) {
    app = callbacks;
    root.addEventListener('online', () => syncNow());
    syncNow();
  }

  // Removes the session, the sync state and the log from this phone. The
  // data stays in the account.
  async function signOut() {
    const s = session();
    if (s) {
      call('/auth/v1/logout', { method: 'POST', token: s.accessToken }).catch(() => {});
    }
    storage().removeItem(SESSION_KEY);
    storage().removeItem(SYNC_KEY);
    lastProblem = null;
    R.clearData();
  }

  function waitingCount() {
    noteChanges();
    const state = syncState();
    return state ? TABLES.reduce((n, t) => n + Object.keys(state.pending[t]).length, 0) : 0;
  }

  const Sync = {
    VERSION, SUPABASE_URL, TABLES,
    // pure
    normalize, itemsOf, emptyState, findChanges, hasPending, rowsToPush, markPushed, applyRows, repairMarkers,
    // online
    ready, session, sendCode, verifyCode, start, changed, syncNow, status, signOut, waitingCount,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Sync;
  else root.Sync = Sync;
})(typeof globalThis !== 'undefined' ? globalThis : this);
