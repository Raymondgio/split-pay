// Split Pay 2.0 data model. Pure: no Firebase here, so it can be tested on its own.
//
// Firestore is the only source of truth (docs/08-central-db.md):
//   profiles/{uid}                 { name, color, updatedAt }            one per account
//   groups2/{gid}                  group settings + memberUids, pastUids, slots, claims, joins, inviteCode, ownerUid
//   groups2/{gid}/items/{id}       one expense or payment
//   users/{uid}/hints/{slotId}     { text }  your private note for a pending invite ("was Juju")
//
// A person is an account (uid) or a pending invite slot (s_ + 20 chars). A claimed slot is an
// alias: items keep the slot ID online and are read here as the account that claimed it.

export const GROUP_EDIT = ['name', 'type', 'simplify', 'whiteboard', 'tripStart', 'tripEnd', 'deleted'];
const ROW_META = ['updatedAt', 'updatedBy', 'createdBy', 'ids', 'kind'];

export const isSlot = (id) => typeof id === 'string' && id.startsWith('s_');

const pickRandom = (alphabet, n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => alphabet[b % alphabet.length]).join('');
/** 20 characters, no look-alikes; used for group and slot links. */
export const inviteCode = () => pickRandom('abcdefghijkmnpqrstuvwxyz23456789', 20);
export const newSlotId = () => 's_' + pickRandom('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', 20);

/** Firestore Timestamp (or an ISO string) → ISO string. */
export function toIso(v) {
  if (!v) return '';
  if (typeof v === 'string') return v;
  if (typeof v.toDate === 'function') return v.toDate().toISOString();
  return '';
}

/** JSON with sorted keys, so two copies of the same row always give the same text. */
export function stable(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : stable(x))).join(',')}]`;
  return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
}

// ------------------------------------------------------------- slot aliases
function mergeAmts(list, sw) {
  const out = [];
  for (const a of list || []) {
    const id = sw(a.id), hit = out.find((x) => x.id === id);
    if (hit) hit.amount += a.amount; else out.push({ ...a, id });
  }
  return out;
}
function renameKeys(obj, from, to) {
  if (!obj || typeof obj !== 'object' || !(from in obj)) return obj;
  const out = { ...obj };
  if (!(to in out)) out[to] = out[from];
  delete out[from];
  return out;
}
export function rowHas(row, pid) {
  if (row.payers) return [...row.payers, ...row.shares].some((a) => a.id === pid) || row.input?.payerId === pid;
  return row.from === pid || row.to === pid;
}
export function renameInRow(row, from, to) {
  const sw = (id) => (id === from ? to : id);
  if (row.payers) {
    row.payers = mergeAmts(row.payers, sw);
    row.shares = mergeAmts(row.shares, sw);
    if (row.input) {
      const i = row.input;
      i.payerId = sw(i.payerId);
      for (const k of ['inc', 'vals', 'payAmts', 'with']) i[k] = renameKeys(i[k], from, to);
    }
  } else { row.from = sw(row.from); row.to = sw(row.to); }
}

// ---------------------------------------------------------------- derive
const GROUP_DEFAULTS = { name: '', type: 'Other', simplify: false, whiteboard: '', tripStart: '', tripEnd: '', deleted: false };

/**
 * Build the app's view from what Firestore holds.
 * raw = { groups: {gid: doc}, items: {gid: {id: doc}}, profiles: {uid: doc} }, hints = {slotId: text}
 * Returns { groups, people, expenses, payments }.
 */
// ---------------------------------------------------------------- photos
export const MAX_PHOTOS = 3;
export const PHOTO_KEEP_MONTHS = 12;
/**
 * An item's photos as [{ id, at }] (at = when the photo was added, ISO). Up to 2.1 an expense had
 * one `photoId`; it reads as one photo added when the expense was created.
 */
export function photoList(row) {
  if (Array.isArray(row.photos)) return row.photos.filter((p) => p && typeof p.id === 'string').slice(0, MAX_PHOTOS).map((p) => ({ id: p.id, at: String(p.at || '') }));
  return row.photoId ? [{ id: row.photoId, at: String(row.createdAt || row.updatedAt || '') }] : [];
}
/** Start of the window: photos added before this are removed online. */
export function photoCutoff(now = new Date()) {
  const d = new Date(now); d.setMonth(d.getMonth() - PHOTO_KEEP_MONTHS);
  return d.toISOString();
}
export const photoExpired = (p, cutoff) => !!p.at && p.at < cutoff;

export function derive(raw, me, hints = {}) {
  const groups = [], expenses = [], payments = [];
  const people = new Map();
  const profile = (u) => {
    const p = raw.profiles[u];
    return p ? { id: u, name: p.name || 'Someone', color: p.color || '#888' } : { id: u, name: '…', color: '#888', loading: true };
  };
  people.set(me, profile(me));
  for (const [gid, r] of Object.entries(raw.groups)) {
    const slots = r.slots || {}, claims = r.claims || {};
    const memberUids = r.memberUids || [], pastUids = r.pastUids || [];
    const open = Object.keys(slots).filter((s) => !slots[s].revoked && !claims[s]).sort((a, b) => (slots[a].n || 0) - (slots[b].n || 0));
    const g = { id: gid, createdAt: toIso(r.createdAt), updatedAt: toIso(r.updatedAt), ownerUid: r.ownerUid || '', inviteCode: r.inviteCode || '',
      slots, claims, memberUids, pastUids, memberIds: [...memberUids, ...open], shared: true };
    for (const k of GROUP_EDIT) g[k] = r[k] ?? GROUP_DEFAULTS[k];
    groups.push(g);
    for (const u of [...memberUids, ...pastUids, ...Object.values(claims)]) if (!people.has(u)) people.set(u, profile(u));
    for (const s of Object.keys(slots)) {
      if (claims[s] || people.has(s)) continue;
      people.set(s, { id: s, name: hints[s] || `Invite ${slots[s].n || '?'}`, color: '#5B6170', slot: true, pending: !slots[s].revoked, revoked: !!slots[s].revoked, hint: !!hints[s] });
    }
    for (const [id, d] of Object.entries(raw.items[gid] || {})) {
      const { updatedAt, kind, ids, ...rest } = d; // a Timestamp can't be copied with structuredClone
      const row = structuredClone(rest);
      row.id = id; row.groupId = gid;
      row.updatedAt = toIso(updatedAt);
      row.updatedBy = d.updatedBy || '';
      row.photos = photoList(row);
      delete row.photoId;
      for (const [from, to] of Object.entries(claims)) if (rowHas(row, from)) renameInRow(row, from, to);
      (kind === 'payment' ? payments : expenses).push(row);
    }
  }
  return { groups, people: [...people.values()], expenses, payments };
}

// ------------------------------------------------------ change detection
/** Fingerprint of what a person can change in a row (not who/when). */
export function rowSig(row) {
  const o = {};
  for (const k of Object.keys(row)) if (!ROW_META.includes(k)) o[k] = row[k];
  // "No photos" has several spellings (none, [], photoId: null): all the same change-wise.
  if (!o.photos?.length) delete o.photos;
  if (!o.photoId) delete o.photoId;
  return stable(o);
}
export const groupEdit = (g) => Object.fromEntries(GROUP_EDIT.map((k) => [k, g[k] ?? GROUP_DEFAULTS[k]]));
export const groupSig = (g) => stable(groupEdit(g));

/** Fingerprints of everything in a view: { 'g:<gid>': sig, '<itemId>': sig }. */
export function sigs(view) {
  const m = {};
  for (const g of view.groups) m['g:' + g.id] = groupSig(g);
  for (const r of [...view.expenses, ...view.payments]) m[r.id] = rowSig(r);
  return m;
}

/**
 * Keep this phone's changes that are not online yet. `prev` is the view on screen, `mirror` the
 * fingerprints of the last view built from Firestore. A row whose fingerprint differs from the
 * mirror was changed here and is carried into `next` (unless it is in `drop`: Firebase refused it).
 */
export function overlay(next, prev, mirror, drop = new Set()) {
  if (!prev) return next;
  for (const g of prev.groups || []) {
    const key = 'g:' + g.id;
    if (mirror[key] === groupSig(g) || drop.has(key)) continue;
    const n = next.groups.find((x) => x.id === g.id);
    if (n) Object.assign(n, groupEdit(g));
  }
  for (const [list, nlist] of [[prev.expenses || [], next.expenses], [prev.payments || [], next.payments]]) {
    for (const r of list) {
      if (mirror[r.id] === rowSig(r) || drop.has(r.id)) continue;
      if (!next.groups.some((g) => g.id === r.groupId)) continue; // group gone (left or removed)
      const i = nlist.findIndex((x) => x.id === r.id);
      if (i >= 0) nlist[i] = r; else nlist.push(r);
    }
  }
  return next;
}

/** What still has to go online: rows and groups that differ from the mirror and were not sent yet. */
export function pending(view, mirror, sent, onlineGroups) {
  const groups = [], items = [];
  for (const g of view.groups) {
    const key = 'g:' + g.id, s = groupSig(g);
    if (mirror[key] !== s && sent[key] !== s && onlineGroups.has(g.id)) groups.push({ key, sig: s, g });
  }
  for (const [kind, list] of [['expense', view.expenses], ['payment', view.payments]]) {
    for (const row of list) {
      const s = rowSig(row);
      if (mirror[row.id] !== s && sent[row.id] !== s && onlineGroups.has(row.groupId)) items.push({ key: row.id, sig: s, kind, row });
    }
  }
  return { groups, items };
}

/** The document for one expense or payment. `updatedAt` is added by the caller (server time). */
export function itemDoc(row, kind, me) {
  const d = JSON.parse(JSON.stringify(row));
  for (const k of ROW_META) delete d[k];
  d.kind = kind;
  d.ids = kind === 'payment' ? [...new Set([row.from, row.to])] : [...new Set([...row.payers, ...row.shares].map((a) => a.id))];
  d.createdBy = row.createdBy || me;
  d.updatedBy = me;
  return d;
}

/** People listed in a group's settings and balances: members, then anyone else its items name. */
export function groupPeople(g, rows) {
  const ids = [...g.memberIds];
  for (const r of rows) {
    const named = r.payers ? [...r.payers, ...r.shares].map((a) => a.id) : [r.from, r.to];
    for (const id of named) if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

// ---------------------------------------------------------------- activity
const LEGACY_EVENT_RE = /^(You (created|left|deleted) the group|You joined a group|You are now in|You added .+ to “|Your data from Split Pay 1\.x)/;

/** Your personal balance impact on one expense. */
export function expenseImpact(e, me) {
  const paid = (e.payers || []).filter((x) => x.id === me).reduce((s, x) => s + (x.amount || 0), 0);
  const owed = (e.shares || []).filter((x) => x.id === me).reduce((s, x) => s + (x.amount || 0), 0);
  const diff = paid - owed, total = e.amount || 0, currency = e.currency;
  if (e.deleted) return { total, currency, paid, owed, diff, kind: 'deleted', tone: 'mut' };
  if (paid > 0 && diff > 0) return { total, currency, paid, owed, diff, kind: 'lent', tone: 'pos' };
  if (paid > 0 && diff < 0) return { total, currency, paid, owed, diff, kind: 'paid_owe', tone: 'neg' };
  if (paid === 0 && diff < 0) return { total, currency, paid, owed, diff, kind: 'owe', tone: 'neg' };
  if (paid > 0 && diff === 0) return { total, currency, paid, owed, diff, kind: 'even', tone: 'mut' };
  return { total, currency, paid, owed, diff, kind: 'none', tone: 'mut' };
}

/** Your personal impact on one payment. */
export function paymentImpact(p, me) {
  const amount = p.amount || 0, currency = p.currency;
  if (p.deleted) return { amount, currency, kind: 'deleted', tone: 'mut' };
  if (p.from === me) return { amount, currency, kind: 'paid', tone: 'pos' };
  if (p.to === me) return { amount, currency, kind: 'received', tone: 'pos' };
  return { amount, currency, kind: 'none', tone: 'mut' };
}

/** Whether an expense or payment row looks added, edited, or deleted. */
export function itemAction(row) {
  if (row.deleted) return 'deleted';
  if (row.edited === true) return 'edited';
  if (row.updatedBy && row.createdBy && row.updatedBy !== row.createdBy) return 'edited';
  if (row.createdAt && row.updatedAt && (Date.parse(row.updatedAt) - Date.parse(row.createdAt)) > 120_000) return 'edited';
  return 'added';
}

/** Merged, newest-first Recent Activity feed from synced expenses/payments plus local group events. */
export function activityFeed(state, me, limit = 150) {
  const liveGroups = new Map((state.groups || []).filter((g) => !g.deleted).map((g) => [g.id, g]));
  const out = [];
  for (const e of state.expenses || []) {
    if (!liveGroups.has(e.groupId)) continue;
    const ts = e.updatedAt || e.createdAt || (e.date ? `${e.date}T00:00:00Z` : '');
    const actor = e.updatedBy || e.createdBy || '';
    out.push({ kind: 'expense', id: e.id, groupId: e.groupId, ts, actor, action: itemAction(e), deleted: !!e.deleted, item: e, impact: expenseImpact(e, me) });
  }
  for (const p of state.payments || []) {
    if (!liveGroups.has(p.groupId)) continue;
    const ts = p.updatedAt || p.createdAt || (p.date ? `${p.date}T00:00:00Z` : '');
    const actor = p.updatedBy || p.createdBy || '';
    out.push({ kind: 'payment', id: p.id, groupId: p.groupId, ts, actor, action: itemAction(p), deleted: !!p.deleted, item: p, impact: paymentImpact(p, me) });
  }
  for (const a of state.activity || []) {
    if (a.kind === 'event' || (!a.kind && LEGACY_EVENT_RE.test(a.text || ''))) {
      out.push({ kind: 'event', id: a.id, ts: a.ts || '', text: a.text });
    }
  }
  return out.sort((a, b) => (Date.parse(b.ts) || 0) - (Date.parse(a.ts) || 0)).slice(0, limit);
}

// ---------------------------------------------------------------- screen safety
/** Text from the shared database is written by other people: escape it before it goes into HTML. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** A photo may only be an embedded picture: never markup, never an outside address. */
export const photoSrc = (s) => (typeof s === 'string' && s.startsWith('data:image/') ? esc(s) : '');
export const safeCur = (c) => (/^[A-Z]{3}$/.test(c) ? c : '???');

/** 'ok', 'deleted' (by anyone), or 'missing' (not loaded). */
export function viewState(list, id) {
  const row = (list || []).find((x) => x.id === id);
  return !row ? 'missing' : row.deleted ? 'deleted' : 'ok';
}

/** The next copy of a repeating expense: a new item, so no photos and no "edited" mark. */
export function repeatCopy(row, { id, date, now, me }) {
  const { edited, ...rest } = structuredClone(row);
  return { ...rest, id, date, createdAt: now, updatedAt: now, photos: [], createdBy: me, updatedBy: me };
}
