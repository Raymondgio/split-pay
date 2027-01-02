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
const dict = () => Object.create(null);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : '');
const hasOwn = (o, k) => !!o && Object.hasOwn(o, k);

function cloneSafe(v, depth = 0) {
  if (depth > 20 || v === null || typeof v === 'function' || typeof v === 'symbol') return null;
  if (typeof v !== 'object') return v;
  if (typeof v.toDate === 'function') { try { return v.toDate().toISOString(); } catch { return ''; } }
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString();
  if (Array.isArray(v)) return v.map((x) => cloneSafe(x, depth + 1));
  const out = {};
  for (const k of Object.keys(v)) {
    if (k === '__proto__') continue;
    const val = v[k];
    if (typeof val === 'function' || typeof val === 'symbol' || val === undefined) continue;
    out[k] = cloneSafe(val, depth + 1);
  }
  return out;
}
function deepCopy(v) {
  try { return structuredClone(v); } catch { return cloneSafe(v); }
}

const pickRandom = (alphabet, n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => alphabet[b % alphabet.length]).join('');
/** 20 characters, no look-alikes; used for group and slot links. */
export const inviteCode = () => pickRandom('abcdefghijkmnpqrstuvwxyz23456789', 20);
export const newSlotId = () => 's_' + pickRandom('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', 20);

/** Firestore Timestamp (or an ISO string) → ISO string. */
export function toIso(v) {
  if (!v) return '';
  if (typeof v === 'string') return v;
  if (typeof v.toDate === 'function') { try { return v.toDate().toISOString(); } catch { return ''; } }
  return '';
}

/** JSON with sorted keys, so two copies of the same row always give the same text. */
export function stable(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : stable(x))).join(',')}]`;
  return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
}

// Slot aliases
const MAX_SAFE_BI = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BI = BigInt(-Number.MAX_SAFE_INTEGER);
function safeSum(a, b) {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return Number.NaN;
  const s = BigInt(a) + BigInt(b);
  return s > MAX_SAFE_BI || s < MIN_SAFE_BI ? Number.NaN : Number(s);
}
function mergeAmts(list, sw) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const a of list) {
    if (!isObj(a)) continue;
    const id = sw(a.id), hit = out.find((x) => x.id === id);
    if (hit) hit.amount = safeSum(hit.amount, a.amount); else out.push({ ...a, id });
  }
  return out;
}
function renameKeys(obj, from, to) {
  if (!isObj(obj) || !hasOwn(obj, from)) return obj;
  const out = { ...obj };
  if (!hasOwn(out, to)) out[to] = out[from];
  delete out[from];
  return out;
}
export function rowHas(row, pid) {
  if (!isObj(row)) return false;
  if (Array.isArray(row.payers) || Array.isArray(row.shares)) {
    const items = [...(Array.isArray(row.payers) ? row.payers : []), ...(Array.isArray(row.shares) ? row.shares : [])];
    return items.some((a) => isObj(a) && a.id === pid) || (isObj(row.input) && row.input.payerId === pid);
  }
  return row.from === pid || row.to === pid;
}
export function renameInRow(row, from, to) {
  const sw = (id) => (id === from ? to : id);
  if (Array.isArray(row.payers) || Array.isArray(row.shares)) {
    row.payers = mergeAmts(row.payers, sw);
    row.shares = mergeAmts(row.shares, sw);
    if (isObj(row.input)) {
      const i = row.input;
      i.payerId = sw(i.payerId);
      for (const k of ['inc', 'vals', 'payAmts', 'with']) i[k] = renameKeys(i[k], from, to);
    }
  } else { row.from = sw(row.from); row.to = sw(row.to); }
}

// Derive
const GROUP_DEFAULTS = { name: '', type: 'Other', simplify: false, whiteboard: '', tripStart: '', tripEnd: '', deleted: false };

/**
 * Build the app's view from what Firestore holds.
 * raw = { groups: {gid: doc}, items: {gid: {id: doc}}, profiles: {uid: doc} }, hints = {slotId: text}
 * Returns { groups, people, expenses, payments }.
 */
// Photos
export const MAX_PHOTOS = 3;
export const PHOTO_KEEP_MONTHS = 12;
export const MAX_PHOTO_CHARS = 250_000;
const SAFE_PHOTO_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_PHOTO_DATA_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

export const isSafePhotoId = (id) => typeof id === 'string' && SAFE_PHOTO_ID_RE.test(id);
export const isSafePhotoData = (s, maxChars = MAX_PHOTO_CHARS) =>
  typeof s === 'string' && s.length > 0 && s.length <= maxChars && SAFE_PHOTO_DATA_RE.test(s);

/**
 * An item's photos as [{ id, at }] (at = when the photo was added, ISO). Up to 2.1 an expense had
 * one `photoId`; it reads as one photo added when the expense was created.
 */
export function photoList(row) {
  if (!isObj(row)) return [];
  if (Array.isArray(row.photos)) {
    return row.photos
      .filter((p) => isObj(p) && isSafePhotoId(p.id))
      .slice(0, MAX_PHOTOS)
      .map((p) => ({ id: p.id, at: str(p.at) }));
  }
  return isSafePhotoId(row.photoId) ? [{ id: row.photoId, at: str(row.createdAt) || str(row.updatedAt) }] : [];
}
/** Start of the window: photos added before this are removed online. */
export function photoCutoff(now = new Date()) {
  const d = new Date(now); d.setMonth(d.getMonth() - PHOTO_KEEP_MONTHS);
  return d.toISOString();
}
export function photoExpired(p, cutoff) {
  if (!isObj(p) || typeof p.at !== 'string' || !ISO_TS_RE.test(p.at) || !parseIsoDate(p.at.slice(0, 10))) return false;
  const pt = Date.parse(p.at), ct = Date.parse(cutoff);
  return !Number.isNaN(pt) && !Number.isNaN(ct) && pt < ct;
}

export function derive(raw, me, hints = {}) {
  const groups = [], expenses = [], payments = [];
  const people = new Map();
  const rawProfiles = isObj(raw?.profiles) ? raw.profiles : dict();
  const rawGroups = isObj(raw?.groups) ? raw.groups : dict();
  const rawItems = isObj(raw?.items) ? raw.items : dict();
  const safeHints = isObj(hints) ? hints : dict();
  const profile = (u) => {
    const p = hasOwn(rawProfiles, u) && isObj(rawProfiles[u]) ? rawProfiles[u] : null;
    return p ? { id: u, name: str(p.name) || 'Someone', color: str(p.color) || '#888' } : { id: u, name: '…', color: '#888', loading: true };
  };
  people.set(me, profile(me));
  for (const [gid, r] of Object.entries(rawGroups)) {
    try {
      if (!isObj(r)) continue;
      const slots = {};
      if (isObj(r.slots)) {
        for (const [s, sv] of Object.entries(r.slots)) if (isObj(sv)) slots[s] = sv;
      }
      const claims = {};
      if (isObj(r.claims)) {
        for (const [s, cv] of Object.entries(r.claims)) if (typeof cv === 'string' && cv) claims[s] = cv;
      }
      const memberUids = Array.isArray(r.memberUids) ? r.memberUids.filter((u) => typeof u === 'string') : [];
      const pastUids = Array.isArray(r.pastUids) ? r.pastUids.filter((u) => typeof u === 'string') : [];
      const open = Object.keys(slots).filter((s) => !slots[s].revoked && !hasOwn(claims, s)).sort((a, b) => (slots[a].n || 0) - (slots[b].n || 0));
      const g = {
        id: gid, createdAt: toIso(r.createdAt), updatedAt: toIso(r.updatedAt), ownerUid: str(r.ownerUid), inviteCode: str(r.inviteCode),
        slots, claims, memberUids, pastUids, memberIds: [...memberUids, ...open], shared: true,
        name: str(r.name), type: str(r.type) || 'Other', simplify: !!r.simplify, whiteboard: str(r.whiteboard),
        tripStart: str(r.tripStart), tripEnd: str(r.tripEnd), deleted: !!r.deleted,
      };
      groups.push(g);
      for (const u of [...memberUids, ...pastUids, ...Object.values(claims)]) if (!people.has(u)) people.set(u, profile(u));
      for (const s of Object.keys(slots)) {
        if (hasOwn(claims, s) || people.has(s)) continue;
        const hint = hasOwn(safeHints, s) && typeof safeHints[s] === 'string' ? safeHints[s] : '';
        people.set(s, { id: s, name: hint || `Invite ${slots[s].n || '?'}`, color: '#5B6170', slot: true, pending: !slots[s].revoked, revoked: !!slots[s].revoked, hint: !!hint });
      }
      const groupItems = hasOwn(rawItems, gid) && isObj(rawItems[gid]) ? rawItems[gid] : dict();
      for (const [id, d] of Object.entries(groupItems)) {
        try {
          if (!isObj(d)) continue;
          const { updatedAt, kind, ids, ...rest } = d; // a Timestamp can't be copied with structuredClone
          const row = deepCopy(rest);
          if (!isObj(row)) continue;
          row.id = id; row.groupId = gid;
          if (d.createdAt !== undefined) row.createdAt = toIso(d.createdAt);
          if (d.createdBy !== undefined) row.createdBy = str(d.createdBy);
          row.updatedAt = toIso(updatedAt);
          row.updatedBy = str(d.updatedBy);
          if (row.date !== undefined) row.date = str(row.date);
          if (row.currency !== undefined) row.currency = str(row.currency);
          if (row.note !== undefined) row.note = str(row.note);
          row.photos = photoList(row);
          delete row.photoId;
          if (kind !== 'payment') {
            row.payers = Array.isArray(row.payers) ? row.payers.filter((a) => isObj(a) && typeof a.id === 'string') : [];
            row.shares = Array.isArray(row.shares) ? row.shares.filter((a) => isObj(a) && typeof a.id === 'string') : [];
          }
          for (const [from, to] of Object.entries(claims)) if (rowHas(row, from)) renameInRow(row, from, to);
          (kind === 'payment' ? payments : expenses).push(row);
        } catch { continue; }
      }
    } catch { continue; }
  }
  return { groups, people: [...people.values()], expenses, payments };
}

// Change detection
export const groupKey = (gid) => 'g:' + encodeURIComponent(gid);
export const itemKey = (gid, id) => `i:${encodeURIComponent(gid)}/${encodeURIComponent(id)}`;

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

/** Fingerprints of everything in a view: { 'g:<gid>': sig, 'i:<gid>/<itemId>': sig }. */
export function sigs(view) {
  const m = dict();
  for (const g of view.groups) m[groupKey(g.id)] = groupSig(g);
  for (const r of [...view.expenses, ...view.payments]) m[itemKey(r.groupId, r.id)] = rowSig(r);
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
    const key = groupKey(g.id);
    if ((hasOwn(mirror, key) && mirror[key] === groupSig(g)) || drop.has(key)) continue;
    const n = next.groups.find((x) => x.id === g.id);
    if (n) Object.assign(n, groupEdit(g));
  }
  for (const [list, nlist] of [[prev.expenses || [], next.expenses], [prev.payments || [], next.payments]]) {
    for (const r of list) {
      const key = itemKey(r.groupId, r.id);
      if ((hasOwn(mirror, key) && mirror[key] === rowSig(r)) || drop.has(key)) continue;
      if (!next.groups.some((g) => g.id === r.groupId)) continue; // group gone (left or removed)
      const i = nlist.findIndex((x) => x.groupId === r.groupId && x.id === r.id);
      if (i >= 0) nlist[i] = r; else nlist.push(r);
    }
  }
  return next;
}

/** What still has to go online: rows and groups that differ from the mirror and were not sent yet. */
export function pending(view, mirror, sent, onlineGroups) {
  const groups = [], items = [];
  for (const g of view.groups) {
    const key = groupKey(g.id), s = groupSig(g);
    if ((!hasOwn(mirror, key) || mirror[key] !== s) && (!hasOwn(sent, key) || sent[key] !== s) && onlineGroups.has(g.id)) groups.push({ key, sig: s, g });
  }
  for (const [kind, list] of [['expense', view.expenses], ['payment', view.payments]]) {
    for (const row of list) {
      const key = itemKey(row.groupId, row.id), s = rowSig(row);
      if ((!hasOwn(mirror, key) || mirror[key] !== s) && (!hasOwn(sent, key) || sent[key] !== s) && onlineGroups.has(row.groupId)) items.push({ key, sig: s, kind, row });
    }
  }
  return { groups, items };
}

/** The document for one expense or payment. `updatedAt` is added by the caller (server time). */
export function itemDoc(row, kind, me) {
  const d = JSON.parse(JSON.stringify(row));
  for (const k of ROW_META) delete d[k];
  d.kind = kind;
  const rawIds = kind === 'payment'
    ? [row.from, row.to]
    : [...(Array.isArray(row.payers) ? row.payers : []), ...(Array.isArray(row.shares) ? row.shares : [])].map((a) => (isObj(a) ? a.id : ''));
  d.ids = [...new Set(rawIds.filter((id) => typeof id === 'string' && id))];
  d.createdBy = row.createdBy || me;
  d.updatedBy = me;
  return d;
}

/** Client check mirroring firestore.rules itemOk, so malformed rows are never retried online. */
const RESERVED_IDS = new Set(['constructor', '__proto__', 'prototype']);
export function itemDocValid(d) {
  if (!isObj(d)) return false;
  if (d.id !== undefined && (!isSafePhotoId(d.id) || RESERVED_IDS.has(d.id))) return false;
  if (typeof d.groupId !== 'string' || !d.groupId) return false;
  if (!Number.isInteger(d.amount) || d.amount <= 0 || d.amount > 1e15) return false;
  if (typeof d.currency !== 'string' || !/^[A-Z]{3}$/.test(d.currency)) return false;
  if (!Array.isArray(d.ids) || d.ids.length < 1 || d.ids.length > 50) return false;
  if (d.kind === 'expense') {
    return typeof d.desc === 'string' && d.desc.length >= 1 && d.desc.length <= 120
      && Array.isArray(d.payers) && d.payers.length >= 1 && d.payers.length <= 50
      && Array.isArray(d.shares) && d.shares.length >= 1 && d.shares.length <= 50;
  }
  if (d.kind === 'payment') {
    return typeof d.from === 'string' && d.from.length > 0
      && typeof d.to === 'string' && d.to.length > 0
      && d.from !== d.to && d.ids.length === 2
      && d.ids.includes(d.from) && d.ids.includes(d.to);
  }
  return false;
}

/** Sum all matching entries for `id` in a payers/shares list safely. */
export function sumFor(list, id) {
  if (!Array.isArray(list)) return 0;
  let total = 0n;
  for (const x of list) {
    if (!isObj(x) || x.id !== id) continue;
    const amt = x.amount ?? 0;
    if (!Number.isSafeInteger(amt)) return Number.NaN;
    total += BigInt(amt);
  }
  return total > MAX_SAFE_BI || total < MIN_SAFE_BI ? Number.NaN : Number(total);
}

/** People listed in a group's settings and balances: members, then anyone else its items name. */
export function groupPeople(g, rows) {
  const ids = [...(Array.isArray(g?.memberIds) ? g.memberIds.filter((id) => typeof id === 'string' && id) : [])];
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!isObj(r)) continue;
    const named = Array.isArray(r.payers) || Array.isArray(r.shares)
      ? [...(Array.isArray(r.payers) ? r.payers : []), ...(Array.isArray(r.shares) ? r.shares : [])].map((a) => (isObj(a) ? a.id : ''))
      : [r.from, r.to];
    for (const id of named) if (typeof id === 'string' && id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

// Activity
const LEGACY_EVENT_RE = /^(You (created|left|deleted) the group|You joined a group|You are now in|You added .+ to “|Your data from Split Pay 1\.x)/;

/** Deduplicated positive-amount payer IDs on an expense, in order. */
export function expensePayerIds(e) {
  if (!Array.isArray(e?.payers)) return [];
  const ids = [];
  for (const x of e.payers) {
    if (!isObj(x) || typeof x.id !== 'string' || !x.id) continue;
    if (!Number.isSafeInteger(x.amount) || x.amount <= 0) continue;
    if (!ids.includes(x.id)) ids.push(x.id);
  }
  return ids;
}

/** Your personal balance impact on one expense. */
export function expenseImpact(e, me) {
  const total = Number.isFinite(e?.amount) ? e.amount : 0, currency = str(e?.currency);
  const payers = Array.isArray(e?.payers) ? e.payers : [];
  const shares = Array.isArray(e?.shares) ? e.shares : [];
  let paidAll = 0n, owedAll = 0n, paidBi = 0n, owedBi = 0n, valid = Array.isArray(e?.payers) && Array.isArray(e?.shares);
  for (const x of payers) {
    if (!isObj(x) || typeof x.id !== 'string' || !Number.isSafeInteger(x.amount) || x.amount < 0) { valid = false; continue; }
    const v = BigInt(x.amount);
    paidAll += v;
    if (x.id === me) paidBi += v;
  }
  for (const x of shares) {
    if (!isObj(x) || typeof x.id !== 'string' || !Number.isSafeInteger(x.amount) || x.amount < 0) { valid = false; continue; }
    const v = BigInt(x.amount);
    owedAll += v;
    if (x.id === me) owedBi += v;
  }
  const fits = paidBi <= MAX_SAFE_BI && owedBi <= MAX_SAFE_BI;
  if (e?.deleted) {
    const paid = fits ? Number(paidBi) : 0, owed = fits ? Number(owedBi) : 0;
    return { total, currency, paid, owed, diff: paid - owed, kind: 'deleted', tone: 'mut' };
  }
  if (!valid || !fits || paidAll !== owedAll) {
    return { total, currency, paid: 0, owed: 0, diff: 0, kind: 'invalid', tone: 'neg' };
  }
  const paid = Number(paidBi), owed = Number(owedBi), diff = paid - owed;
  if (paid > 0 && diff > 0) return { total, currency, paid, owed, diff, kind: 'lent', tone: 'pos' };
  if (paid > 0 && diff < 0) return { total, currency, paid, owed, diff, kind: 'paid_owe', tone: 'neg' };
  if (paid === 0 && diff < 0) return { total, currency, paid, owed, diff, kind: 'owe', tone: 'neg' };
  if (paid > 0 && diff === 0) return { total, currency, paid, owed, diff, kind: 'even', tone: 'mut' };
  return { total, currency, paid, owed, diff, kind: 'none', tone: 'mut' };
}

/** Your personal impact on one payment. */
export function paymentImpact(p, me) {
  const amount = p.amount || 0, currency = str(p.currency);
  if (p.deleted) return { amount, currency, kind: 'deleted', tone: 'mut' };
  if (p.from === me) return { amount, currency, kind: 'paid', tone: 'pos' };
  if (p.to === me) return { amount, currency, kind: 'received', tone: 'pos' };
  return { amount, currency, kind: 'none', tone: 'mut' };
}

/** Whether an expense or payment row looks added, edited, or deleted. */
export function itemAction(row) {
  if (row?.deleted) return 'deleted';
  if (row?.edited === true) return 'edited';
  if (row?.updatedBy && row?.createdBy && row.updatedBy !== row.createdBy) return 'edited';
  if (typeof row?.createdAt === 'string' && typeof row?.updatedAt === 'string' && row.createdAt && row.updatedAt) {
    const dt = Date.parse(row.updatedAt) - Date.parse(row.createdAt);
    if (dt > 120_000) return 'edited';
  }
  return 'added';
}

/** Merged, newest-first Recent Activity feed from synced expenses/payments plus local group events. */
export function activityFeed(state, me, limit = 150) {
  const liveGroups = new Map((state?.groups || []).filter((g) => isObj(g) && !g.deleted).map((g) => [g.id, g]));
  const out = [];
  for (const e of state?.expenses || []) {
    try {
      if (!isObj(e) || !liveGroups.has(e.groupId)) continue;
      const dStr = str(e.date);
      const ts = str(e.updatedAt) || str(e.createdAt) || (dStr ? `${dStr}T00:00:00Z` : '');
      const actor = str(e.updatedBy) || str(e.createdBy);
      const payerIds = expensePayerIds(e);
      const impact = expenseImpact(e, me);
      const createdBy = str(e.createdBy);
      const showPayer = impact.kind !== 'invalid' && (
        payerIds.length > 1
        || (payerIds.length === 1 && (payerIds[0] !== actor || (createdBy !== '' && payerIds[0] !== createdBy)))
      );
      out.push({ kind: 'expense', id: e.id, groupId: e.groupId, ts, actor, action: itemAction(e), deleted: !!e.deleted, item: e, impact, payerIds, showPayer });
    } catch { continue; }
  }
  for (const p of state?.payments || []) {
    try {
      if (!isObj(p) || !liveGroups.has(p.groupId)) continue;
      const dStr = str(p.date);
      const ts = str(p.updatedAt) || str(p.createdAt) || (dStr ? `${dStr}T00:00:00Z` : '');
      const actor = str(p.updatedBy) || str(p.createdBy);
      out.push({ kind: 'payment', id: p.id, groupId: p.groupId, ts, actor, action: itemAction(p), deleted: !!p.deleted, item: p, impact: paymentImpact(p, me) });
    } catch { continue; }
  }
  for (const a of state?.activity || []) {
    if (!isObj(a)) continue;
    const text = str(a.text);
    if (a.kind === 'event' || (!a.kind && LEGACY_EVENT_RE.test(text))) {
      out.push({ kind: 'event', id: a.id, ts: str(a.ts), text });
    }
  }
  return out.sort((a, b) => (Date.parse(b.ts) || 0) - (Date.parse(a.ts) || 0)).slice(0, limit);
}

// Screen safety
/** Text from the shared database is written by other people: escape it before it goes into HTML. */
export const esc = (s) => {
  const safe = typeof s === 'string' ? s : typeof s === 'number' || typeof s === 'boolean' ? String(s) : '';
  return safe.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
};
/** A photo may only be an embedded raster base64 picture: never SVG, markup, or an outside address. */
export const photoSrc = (s) => (isSafePhotoData(s) ? s : '');
export const safeCur = (c) => (/^[A-Z]{3}$/.test(c) ? c : '???');
/** Neutralize spreadsheet formula triggers in exported CSV text cells while keeping numeric cells intact. */
export function csvCell(v, { numeric = false } = {}) {
  let s = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
  if (!numeric && /^[\s]*[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 'ok', 'deleted' (by anyone), or 'missing' (not loaded). */
export function viewState(list, id, groupId = null) {
  const row = (list || []).find((x) => x.id === id && (groupId === null || x.groupId === groupId));
  return !row ? 'missing' : row.deleted ? 'deleted' : 'ok';
}

/** The next copy of a repeating expense: a new item, so no photos and no "edited" mark. */
export function repeatCopy(row, { id, date, now, me }) {
  const { edited, ...rest } = deepCopy(row);
  return { ...rest, id, date, createdAt: now, updatedAt: now, photos: [], createdBy: me, updatedBy: me };
}

// Repeats
export const REPEAT_KINDS = new Set(['weekly', 'fortnightly', 'monthly', 'yearly']);
export const MAX_REPEAT_COPIES = 24;
const REPEAT_WINDOW_DAYS = 731;

/** Parse a real YYYY-MM-DD calendar date in 2000..=2100 without rollover. */
export function parseIsoDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return { y, m, d };
}

export function addInterval(dateStr, rep, anchor) {
  if (!REPEAT_KINDS.has(rep)) return null;
  const p = parseIsoDate(dateStr);
  if (!p) return null;
  const { y, m, d } = p;
  if (rep === 'weekly' || rep === 'fortnightly') {
    const t = new Date(Date.UTC(y, m - 1, d));
    t.setUTCDate(t.getUTCDate() + (rep === 'weekly' ? 7 : 14));
    const ny = t.getUTCFullYear();
    if (ny < 2000 || ny > 2100) return null;
    return t.toISOString().slice(0, 10);
  }
  const mi = m - 1 + (rep === 'monthly' ? 1 : 12);
  const ny = y + Math.floor(mi / 12), nmo = mi % 12;
  if (ny < 2000 || ny > 2100) return null;
  const dim = new Date(Date.UTC(ny, nmo + 1, 0)).getUTCDate();
  const anchorDay = Number.isInteger(anchor) && anchor >= 1 && anchor <= 31 ? anchor : d;
  return `${ny}-${String(nmo + 1).padStart(2, '0')}-${String(Math.min(anchorDay, dim)).padStart(2, '0')}`;
}

export function repeatMinDate(todayStr) {
  const p = parseIsoDate(todayStr);
  if (!p) return null;
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d));
  t.setUTCDate(t.getUTCDate() - REPEAT_WINDOW_DAYS);
  return t.toISOString().slice(0, 10);
}

/** Expand due repeating expenses owned by `me` in live groups, bounded per item and total. */
export function expandRepeats(state, { me, today, now, makeId, maxPerItem = MAX_REPEAT_COPIES, maxTotal = MAX_REPEAT_COPIES }) {
  const minDate = repeatMinDate(today);
  if (!minDate) return 0;
  const liveGroups = new Set((state.groups || []).filter((g) => isObj(g) && !g.deleted).map((g) => g.id));
  let made = 0;
  for (const e of [...(state.expenses || [])]) {
    if (made >= maxTotal) break;
    if (!isObj(e) || e.deleted || !REPEAT_KINDS.has(e.repeat) || !liveGroups.has(e.groupId) || e.createdBy !== me) continue;
    if (!parseIsoDate(e.date) || e.date < minDate) continue;
    let cur = e, n = 0, next = addInterval(cur.date, cur.repeat, cur.repeatDay);
    while (next && next <= today && n < maxPerItem && made < maxTotal) {
      const id = makeId(`${cur.id}|${next}`);
      if (state.expenses.some((x) => isObj(x) && x.groupId === cur.groupId && x.id === id)) { cur.repeat = 'none'; cur.updatedAt = now(); break; }
      const copy = repeatCopy(cur, { id, date: next, now: now(), me });
      cur.repeat = 'none'; cur.updatedAt = now();
      state.expenses.push(copy);
      cur = copy; n++; made++;
      next = addInterval(cur.date, cur.repeat, cur.repeatDay);
    }
    if (n > 0 && next && next <= today) { cur.repeat = 'none'; cur.updatedAt = now(); }
  }
  return made;
}

// Friends, filters, settled groups, and group default splits
const rowNames = (r, id) => {
  if (!isObj(r)) return false;
  const hit = (list) => Array.isArray(list) && list.some((a) => isObj(a) && a.id === id);
  return hit(r.payers) || hit(r.shares);
};
const sStr = (v) => (typeof v === 'string' ? v : '');

/** Non-deleted expenses and payments across live groups involving both `me` and `friendId`, newest first. */
export function friendItems(state, me, friendId) {
  if (!me || !friendId || me === friendId) return [];
  const live = new Set((state?.groups || []).filter((g) => isObj(g) && !g.deleted).map((g) => g.id));
  const out = [];
  for (const e of Array.isArray(state?.expenses) ? state.expenses : []) {
    if (!isObj(e) || e.deleted || !live.has(e.groupId)) continue;
    if (rowNames(e, me) && rowNames(e, friendId)) {
      out.push({ kind: 'e', date: sStr(e.date), at: sStr(e.createdAt), groupId: e.groupId, e });
    }
  }
  for (const p of Array.isArray(state?.payments) ? state.payments : []) {
    if (!isObj(p) || p.deleted || !live.has(p.groupId)) continue;
    if ((p.from === me && p.to === friendId) || (p.from === friendId && p.to === me)) {
      out.push({ kind: 'p', date: sStr(p.date), at: sStr(p.createdAt), groupId: p.groupId, p });
    }
  }
  return out.sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));
}

/** Filter group itemsOf() rows by mode ('all' | 'involved' | 'paid' | 'payments') and optional category. */
export function filterGroupItems(items, me, { mode = 'all', cat = '' } = {}) {
  const c = typeof cat === 'string' ? cat : '';
  return (Array.isArray(items) ? items : []).filter((it) => {
    if (!isObj(it)) return false;
    if (mode === 'payments' && it.kind !== 'p') return false;
    if (mode === 'involved') {
      if (it.kind === 'p') {
        if (it.p?.from !== me && it.p?.to !== me) return false;
      } else if (!rowNames(it.e, me)) return false;
    }
    if (mode === 'paid') {
      if (it.kind === 'p') {
        if (it.p?.from !== me) return false;
      } else {
        const paid = Array.isArray(it.e?.payers) && it.e.payers.some((a) => isObj(a) && a.id === me && Number.isSafeInteger(a.amount) && a.amount > 0);
        if (!paid) return false;
      }
    }
    if (c && (it.kind !== 'e' || it.e?.category !== c)) return false;
    return true;
  });
}

/** Count active group filters (0, 1, or 2) from a group filter object. */
export function activeGroupFilterCount(f) {
  if (!isObj(f)) return 0;
  const mode = f.mode === 'involved' || f.mode === 'paid' || f.mode === 'payments' ? 1 : 0;
  const cat = typeof f.cat === 'string' && f.cat.trim() ? 1 : 0;
  return mode + cat;
}

/** Filter activityFeed() entries by mode ('all' | 'involved' | 'payments') and optional groupId. */
export function filterActivity(feed, { mode = 'all', groupId = '' } = {}) {
  const gid = typeof groupId === 'string' ? groupId : '';
  return (Array.isArray(feed) ? feed : []).filter((a) => {
    if (!isObj(a)) return false;
    if (gid && a.groupId !== gid) return false;
    if (mode === 'payments' && a.kind !== 'payment') return false;
    if (mode === 'involved' && (a.kind === 'expense' || a.kind === 'payment') && a.impact?.kind === 'none') return false;
    return true;
  });
}

/** Partition groups into active vs settled; empty and balance-error groups always stay active. */
export function splitSettledGroups(groups, getStatus) {
  const active = [], settled = [];
  for (const g of Array.isArray(groups) ? groups : []) {
    const s = getStatus(g);
    const nets = isObj(s?.nets) ? Object.values(s.nets) : [];
    const done = s?.ok === true && s?.hasItems === true && nets.every((v) => v === 0);
    (done ? settled : active).push(g);
  }
  return { active, settled };
}

export const DEFAULT_SPLIT_METHODS = new Set(['exact', 'percent', 'shares', 'adjust']);

/** Apply a group's local default split setting ('method:<m>' or 'preset:<id>') onto a draft. */
export function applyGroupDefault(def, memberIds, pendingSet, presets) {
  const ids = Array.isArray(memberIds) ? memberIds.filter((id) => typeof id === 'string' && id) : [];
  const pending = pendingSet instanceof Set ? pendingSet : new Set();
  const baseInc = {};
  for (const id of ids) if (pending.has(id)) baseInc[id] = false;
  if (typeof def !== 'string' || !def) return { method: 'equal', inc: baseInc };
  if (def.startsWith('method:')) {
    const m = def.slice(7);
    if (DEFAULT_SPLIT_METHODS.has(m)) return { method: m, inc: baseInc };
  }
  if (def.startsWith('preset:')) {
    const pid = def.slice(7);
    const p = (Array.isArray(presets) ? presets : []).find((x) => isObj(x) && x.id === pid);
    if (p && Array.isArray(p.ids) && ids.some((id) => p.ids.includes(id))) {
      const inc = {};
      for (const id of ids) if (!p.ids.includes(id)) inc[id] = false;
      return { method: 'equal', inc };
    }
  }
  return { method: 'equal', inc: baseInc };
}

/** Keep only groupDefaults entries pointing at live groups and valid methods/existing presets. */
export function cleanGroupDefaults(defaults, liveGroupIds, presets) {
  const out = {};
  if (!isObj(defaults)) return out;
  const presetIds = new Set((Array.isArray(presets) ? presets : []).filter((x) => isObj(x) && typeof x.id === 'string').map((x) => x.id));
  for (const k of Object.keys(defaults)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (liveGroupIds instanceof Set && !liveGroupIds.has(k)) continue;
    const v = defaults[k];
    if (typeof v !== 'string') continue;
    if (v.startsWith('method:') && DEFAULT_SPLIT_METHODS.has(v.slice(7))) out[k] = v;
    else if (v.startsWith('preset:') && presetIds.has(v.slice(7))) out[k] = v;
  }
  return out;
}

// Totals breakdown, settled friends, search filters, unread activity, and quick-fill templates
/** Aggregate expense totals by category and member in integer minor units, converting currencies via convFn when given. */
export function totalsBreakdown(expenses, { me = '', currency = '', convFn = null } = {}) {
  const toTarget = (amt, fromCur) => {
    if (!Number.isSafeInteger(amt)) return { ok: true, data: 0 };
    if (!convFn || fromCur === currency) return { ok: true, data: amt };
    return convFn(amt, fromCur);
  };
  let spent = 0, share = 0, paid = 0, count = 0;
  const byCat = Object.create(null);
  const byMem = Object.create(null);
  const byGrp = Object.create(null);
  const mem = (id) => (byMem[id] ||= { id, paid: 0, share: 0 });
  const grp = (id) => (byGrp[id] ||= { id, spent: 0, share: 0, paid: 0, count: 0 });
  for (const e of Array.isArray(expenses) ? expenses : []) {
    if (!isObj(e)) continue;
    const fromCur = sStr(e.currency);
    const cAmt = toTarget(e.amount, fromCur);
    if (!cAmt?.ok) return { ok: false, error: cAmt?.error || 'Could not convert.' };
    spent += cAmt.data;
    count += 1;
    const cat = typeof e.category === 'string' && e.category ? e.category : '📦';
    byCat[cat] = (byCat[cat] || 0) + cAmt.data;
    const gid = typeof e.groupId === 'string' && e.groupId ? e.groupId : '';
    let ePaid = 0, eShare = 0;
    for (const a of Array.isArray(e.payers) ? e.payers : []) {
      if (!isObj(a) || typeof a.id !== 'string' || !a.id) continue;
      const cv = toTarget(a.amount, fromCur);
      if (!cv?.ok) return { ok: false, error: cv?.error || 'Could not convert.' };
      mem(a.id).paid += cv.data;
      if (a.id === me) { paid += cv.data; ePaid += cv.data; }
    }
    for (const a of Array.isArray(e.shares) ? e.shares : []) {
      if (!isObj(a) || typeof a.id !== 'string' || !a.id) continue;
      const cv = toTarget(a.amount, fromCur);
      if (!cv?.ok) return { ok: false, error: cv?.error || 'Could not convert.' };
      mem(a.id).share += cv.data;
      if (a.id === me) { share += cv.data; eShare += cv.data; }
    }
    if (gid) {
      const g = grp(gid);
      g.spent += cAmt.data;
      g.paid += ePaid;
      g.share += eShare;
      g.count += 1;
    }
  }
  const byCatList = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const byMember = Object.values(byMem)
    .filter((m) => m.share !== 0 || m.paid !== 0)
    .sort((a, b) => b.share - a.share || b.paid - a.paid || (a.id === me ? -1 : b.id === me ? 1 : a.id.localeCompare(b.id)));
  const byGroup = Object.values(byGrp)
    .sort((a, b) => b.share - a.share || b.spent - a.spent || a.id.localeCompare(b.id));
  return { ok: true, error: '', currency, spent, share, paid, count, byCat: byCatList, byMember, byGroup };
}

/** Partition friends into active vs settled; zero-history and balance-error friends stay active. */
export function splitSettledFriends(people, getStatus) {
  const active = [], settled = [];
  for (const p of Array.isArray(people) ? people : []) {
    const s = getStatus(p);
    const nets = isObj(s?.nets) ? Object.values(s.nets) : [];
    const done = s?.ok === true && s?.hasItems === true && nets.every((v) => v === 0);
    (done ? settled : active).push(p);
  }
  return { active, settled };
}

/** Filter search items by text query plus kind ('all' | 'e' | 'p'), groupId, and category. */
export function filterSearchItems(items, { q = '', kind = 'all', groupId = '', cat = '', getText = null } = {}) {
  const needle = typeof q === 'string' ? q.trim().toLowerCase() : '';
  const k = kind === 'e' || kind === 'p' ? kind : 'all';
  const gid = typeof groupId === 'string' ? groupId : '';
  const c = typeof cat === 'string' ? cat : '';
  return (Array.isArray(items) ? items : []).filter((it) => {
    if (!isObj(it)) return false;
    if (k !== 'all' && it.kind !== k) return false;
    if (gid && it.groupId !== gid) return false;
    if (c && (it.kind !== 'e' || it.e?.category !== c)) return false;
    if (needle) {
      if (typeof getText !== 'function') return false;
      if (!String(getText(it) ?? '').toLowerCase().includes(needle)) return false;
    }
    return true;
  });
}

/** Count non-self expense/payment activity entries newer than seenAt ISO timestamp. */
export function unreadActivityCount(feed, me, seenAt) {
  const cutoff = typeof seenAt === 'string' && seenAt ? Date.parse(seenAt) : NaN;
  if (!me || Number.isNaN(cutoff)) return 0;
  let count = 0;
  for (const a of Array.isArray(feed) ? feed : []) {
    if (!isObj(a) || (a.kind !== 'expense' && a.kind !== 'payment')) continue;
    if (typeof a.actor !== 'string' || !a.actor || a.actor === me) continue;
    if ((Date.parse(a.ts) || 0) > cutoff) count += 1;
  }
  return count;
}

/** Up to `limit` newest unique non-deleted expenses in groupId, deduplicated by lowercased desc + category. */
export function recentTemplates(expenses, groupId, limit = 4) {
  if (!groupId || limit <= 0) return [];
  const rows = (Array.isArray(expenses) ? expenses : [])
    .filter((e) => isObj(e) && !e.deleted && e.groupId === groupId && typeof e.desc === 'string' && e.desc.trim())
    .sort((a, b) => (sStr(b.date) + sStr(b.createdAt)).localeCompare(sStr(a.date) + sStr(a.createdAt)));
  const seen = new Set();
  const out = [];
  for (const e of rows) {
    const key = `${e.desc.trim().toLowerCase()}|${sStr(e.category)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
    if (out.length >= limit) break;
  }
  return out;
}

/** Count active activity filters (0, 1, or 2) from an activity filter object. */
export function activeActivityFilterCount(af) {
  if (!isObj(af)) return 0;
  const mode = af.mode === 'involved' || af.mode === 'payments' ? 1 : 0;
  const gid = typeof af.gid === 'string' && af.gid.trim() ? 1 : 0;
  return mode + gid;
}

/** Count active search filters (0, 1, 2, or 3) from a search filter object. */
export function activeSearchFilterCount(sf) {
  if (!isObj(sf)) return 0;
  const kind = sf.kind === 'e' || sf.kind === 'p' ? 1 : 0;
  const gid = typeof sf.gid === 'string' && sf.gid.trim() ? 1 : 0;
  const cat = typeof sf.cat === 'string' && sf.cat.trim() ? 1 : 0;
  return kind + gid + cat;
}

/** Parse and evaluate a bounded money expression without eval(), matching Rust parse_amount separator rules. */
export function evalMoneyExpr(raw, decimals = 0) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 4) {
    return { ok: false, amount: 0, isExpr: false, incomplete: false, err: 'Unknown currency' };
  }
  const s = String(raw ?? '').trim().replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!s) return { ok: false, amount: 0, isExpr: false, incomplete: false, err: '' };
  const isExpr = /[+\-*/()]/.test(s);
  if (s.length > 80) return { ok: false, amount: 0, isExpr, incomplete: false, err: 'Expression too long' };
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/[0-9.,]/.test(ch)) {
      let num = '';
      while (i < s.length && /[0-9.,]/.test(s[i])) num += s[i++];
      if (!/\d/.test(num)) return { ok: false, amount: 0, isExpr, incomplete: false, err: 'Check number' };
      if ((num.endsWith('.') || num.endsWith(',')) && isExpr) {
        return { ok: false, amount: 0, isExpr, incomplete: true, err: 'Type next number…' };
      }
      let parsed;
      if (/^0[.,]\d+$/.test(num)) {
        // Leading 0. or 0, is always a decimal fraction, even with 3+ digits (e.g. 0.125).
        parsed = parseFloat(num.replace(',', '.'));
      } else {
        const lastSep = Math.max(num.lastIndexOf('.'), num.lastIndexOf(','));
        if (lastSep !== -1 && num.length - lastSep - 1 >= 1 && num.length - lastSep - 1 <= 2) {
          const intPart = num.slice(0, lastSep).replace(/[.,]/g, '');
          const fracPart = num.slice(lastSep + 1);
          parsed = parseFloat(`${intPart || '0'}.${fracPart}`);
        } else {
          parsed = parseFloat(num.replace(/[.,]/g, ''));
        }
      }
      if (!Number.isFinite(parsed)) return { ok: false, amount: 0, isExpr, incomplete: false, err: 'Check number' };
      tokens.push({ t: 'n', v: parsed });
    } else if ('+-*/()'.includes(ch)) {
      tokens.push({ t: ch });
      i++;
    } else {
      return { ok: false, amount: 0, isExpr, incomplete: false, err: 'Invalid symbol' };
    }
  }
  let pos = 0;
  let depth = 0;
  let unaryDepth = 0;
  let incomplete = false;
  const parseExpr = () => {
    let left = parseTerm();
    while (pos < tokens.length && (tokens[pos].t === '+' || tokens[pos].t === '-')) {
      const op = tokens[pos++].t;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };
  const parseTerm = () => {
    let left = parseFactor();
    while (pos < tokens.length && (tokens[pos].t === '*' || tokens[pos].t === '/')) {
      const op = tokens[pos++].t;
      const right = parseFactor();
      if (op === '/') {
        if (right === 0) throw new Error('Cannot divide by 0');
        left /= right;
      } else left *= right;
    }
    return left;
  };
  const parseFactor = () => {
    if (pos >= tokens.length) {
      incomplete = true;
      throw new Error('Type next number…');
    }
    const tok = tokens[pos++];
    if (tok.t === '+' || tok.t === '-') {
      if (++unaryDepth > 8) throw new Error('Too many signs');
      try {
        const v = parseFactor();
        return tok.t === '-' ? -v : v;
      } finally {
        unaryDepth--;
      }
    }
    if (tok.t === '(') {
      if (++depth > 8) throw new Error('Too many brackets');
      try {
        const v = parseExpr();
        if (!tokens[pos]) {
          incomplete = true;
          throw new Error('Missing ")"');
        }
        if (tokens[pos++].t !== ')') throw new Error('Missing ")"');
        return v;
      } finally {
        depth--;
      }
    }
    if (tok.t === 'n') return tok.v;
    throw new Error('Check expression');
  };
  try {
    const res = parseExpr();
    if (pos !== tokens.length) throw new Error('Check expression');
    if (!Number.isFinite(res)) throw new Error('Invalid number');
    if (res < 0) return { ok: false, amount: 0, isExpr, incomplete: false, err: 'Cannot be negative' };
    const scale = 10 ** decimals;
    // Epsilon avoids binary float drops like 1.005 * 100 = 100.49999999999999.
    const amount = Math.floor(res * scale + 0.5 + 1e-9);
    if (!Number.isSafeInteger(amount) || amount > 1e15) {
      return { ok: false, amount: 0, isExpr, incomplete: false, err: 'Amount too large' };
    }
    return { ok: true, amount, isExpr, incomplete: false, err: '' };
  } catch (e) {
    return { ok: false, amount: 0, isExpr, incomplete, err: e.message || 'Check expression' };
  }
}

/** Return { owed, reverse } in non-negative integer minor units between fromId and toId in currency cur. */
export function pairDebt(bal, fromId, toId, cur) {
  if (!Array.isArray(bal) || typeof fromId !== 'string' || !fromId || typeof toId !== 'string' || !toId || typeof cur !== 'string' || !cur || fromId === toId) {
    return { owed: 0, reverse: 0 };
  }
  const entry = bal.find((c) => isObj(c) && c.currency === cur);
  if (!entry || !Array.isArray(entry.debts)) return { owed: 0, reverse: 0 };
  let owed = 0, reverse = 0;
  for (const d of entry.debts) {
    if (!isObj(d) || !Number.isSafeInteger(d.amount) || d.amount <= 0) continue;
    if (d.from === fromId && d.to === toId) owed += d.amount;
    else if (d.from === toId && d.to === fromId) reverse += d.amount;
  }
  return { owed, reverse };
}

/** Normalize local-only payment details settings ({ text <= 240 chars, autoRemind boolean }). */
export function cleanPayInfo(raw) {
  if (!isObj(raw)) return { text: '', autoRemind: false };
  return {
    text: typeof raw.text === 'string' ? raw.text.slice(0, 240) : '',
    autoRemind: Boolean(raw.autoRemind),
  };
}

/** Build WhatsApp reminder text, appending payment details only when the user is the receiver and opted in. */
export function buildRemindText({ fromName = 'Someone', toName = 'Someone', isMeTo = false, groupName = '', amountText = '', payInfoText = '', includePayInfo = false } = {}) {
  const from = sStr(fromName) || 'Someone';
  const to = sStr(toName) || 'Someone';
  const gname = sStr(groupName);
  const amt = sStr(amountText);
  const base = isMeTo
    ? `Hi ${from}, a friendly reminder: you owe me ${amt} for “${gname}”. Thanks!`
    : `Reminder for “${gname}”: ${from} owes ${to} ${amt}.`;
  const info = typeof payInfoText === 'string' ? payInfoText.trim().slice(0, 240) : '';
  return isMeTo && includePayInfo && info ? `${base}\n\nPayment details:\n${info}` : base;
}

/** Detect embedded in-app browsers where Google OAuth popups are commonly blocked. */
export function isInAppBrowser(ua) {
  return typeof ua === 'string' && /\b(FBAN|FBAV|Instagram|Line|MicroMessenger|TikTok|BytedanceWebview|Snapchat|WhatsApp)\b|; wv\)/i.test(ua);
}

/** Clean a provider display name for the 30-character Split Pay profile field. */
export function suggestDisplayName(name) {
  return typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 30) : '';
}

/** Inline offline/sync pill state for the main screens (hidden when online and synced). */
export function syncBannerState({ online = true, pendingCount = 0, justSynced = false } = {}) {
  const n = Number.isInteger(pendingCount) && pendingCount > 0 ? pendingCount : 0;
  if (!online) {
    return n === 0
      ? { show: true, kind: 'offline', text: 'Offline. Changes will save when back online.' }
      : { show: true, kind: 'offline', text: `Offline. ${n} ${n === 1 ? 'change' : 'changes'} waiting to sync.` };
  }
  if (n > 0) return { show: true, kind: 'syncing', text: `Syncing ${n} ${n === 1 ? 'change' : 'changes'}…` };
  if (justSynced) return { show: true, kind: 'synced', text: 'All changes synced' };
  return { show: false, kind: '', text: '' };
}

/** Parse a receipt charge as a custom % of base (e.g. 7.5% or 7,5%) or a flat money amount. */
export function parseReceiptCharge(str, base, { parseMoney, allowNeg = false } = {}) {
  const t = String(str ?? '').trim();
  if (!t) return 0;
  if (t.endsWith('%')) {
    const raw = t.slice(0, -1).trim();
    if (!/^\d+(?:[.,]\d+)?$/.test(raw)) return null;
    const p = parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(p) || p < 0 || p > 1000) return null;
    return Math.round(((Number.isSafeInteger(base) ? base : 0) * p) / 100);
  }
  const neg = allowNeg && t.startsWith('-');
  if (!allowNeg && t.startsWith('-')) return null;
  if (typeof parseMoney !== 'function') return null;
  const v = parseMoney(neg ? t.slice(1).trim() : t);
  if (v === null || !Number.isSafeInteger(v) || v < 0) return null;
  return neg ? -v : v;
}

/** Return trimmed local payment details for recap PNG only when opted in and someone owes `me`. */
export function recapPayInfo({ bal = [], me = '', payInfo = null } = {}) {
  const pi = cleanPayInfo(payInfo);
  const info = pi.text.trim();
  if (!pi.autoRemind || !info || !me || !Array.isArray(bal)) return '';
  const owedToMe = bal.some((c) => isObj(c) && Array.isArray(c.debts)
    && c.debts.some((d) => isObj(d) && d.to === me && Number.isSafeInteger(d.amount) && d.amount > 0));
  return owedToMe ? info : '';
}

/** Normalized full-frame receipt quad ordered TL, TR, BR, BL. */
export const fullReceiptQuad = () => [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

const quadCross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** True when pts is 4 normalized [0..1] corners forming a strictly convex clockwise quad >= 4% area. */
export function isValidQuad(pts) {
  if (!Array.isArray(pts) || pts.length !== 4) return false;
  for (const p of pts) {
    if (!isObj(p) || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return false;
  }
  let area2 = 0;
  for (let i = 0; i < 4; i++) {
    const o = pts[i], a = pts[(i + 1) % 4], b = pts[(i + 2) % 4];
    if (quadCross(o, a, b) <= 0.005) return false;
    area2 += o.x * a.y - a.x * o.y;
  }
  return area2 * 0.5 >= 0.04;
}

/** True when all 4 corners sit within 0.025 of the full image frame corners. */
export function isNearFullQuad(pts, tol = 0.025) {
  if (!isValidQuad(pts)) return false;
  const full = fullReceiptQuad();
  return pts.every((p, i) => Math.abs(p.x - full[i].x) <= tol && Math.abs(p.y - full[i].y) <= tol);
}

/** Shared clamp helper for pointer drag and keyboard arrow nudging; keeps quad convex. */
export function clampQuadCorner(pts, idx, x, y) {
  if (!isValidQuad(pts) || !Number.isInteger(idx) || idx < 0 || idx > 3) return pts;
  const nx = Math.max(0, Math.min(1, Number(x)));
  const ny = Math.max(0, Math.min(1, Number(y)));
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return pts;
  const next = pts.map((p, i) => (i === idx ? { x: nx, y: ny } : { x: p.x, y: p.y }));
  return isValidQuad(next) ? next : pts;
}

/** Rotate a normalized TL,TR,BR,BL quad 90 degrees clockwise to match a CW-rotated image. */
export function rotateQuadCW(pts) {
  if (!Array.isArray(pts) || pts.length !== 4) return fullReceiptQuad();
  const r = pts.map((p) => ({ x: 1 - p.y, y: p.x }));
  return [r[3], r[0], r[1], r[2]];
}

/** Solve 3x3 homography mapping 4 source points to 4 destination points, or null if degenerate. */
export function solveHomography(src, dst) {
  if (!Array.isArray(src) || !Array.isArray(dst) || src.length !== 4 || dst.length !== 4) return null;
  const A = [];
  for (let i = 0; i < 4; i++) {
    const sx = src[i]?.x, sy = src[i]?.y, dx = dst[i]?.x, dy = dst[i]?.y;
    if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(dx) || !Number.isFinite(dy)) return null;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy, dx]);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy, dy]);
  }
  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    if (Math.abs(A[pivot][col]) < 1e-9) return null;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    const div = A[col][col];
    for (let c = col; c <= n; c++) A[col][c] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = A[r][col];
      for (let c = col; c <= n; c++) A[r][c] -= f * A[col][c];
    }
  }
  const h = [A[0][8], A[1][8], A[2][8], A[3][8], A[4][8], A[5][8], A[6][8], A[7][8], 1];
  return h.every(Number.isFinite) ? h : null;
}

/** Parse Tesseract TSV output into word bounding boxes, dropping empty lines and low-conf specks. */
export function parseTsvWords(tsv) {
  if (typeof tsv !== 'string' || !tsv) return [];
  const out = [];
  for (const line of tsv.split(/\r?\n/)) {
    if (!line) continue;
    const cols = line.split('\t');
    if (cols.length < 12) continue;
    if (parseInt(cols[0], 10) !== 5) continue;
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const width = Number(cols[8]);
    const height = Number(cols[9]);
    const conf = Number(cols[10]);
    const text = cols.slice(11).join('\t').trim();
    if (!text) continue;
    if (!Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(width) || !Number.isFinite(height)) continue;
    if (left < 0 || top < 0 || width <= 0 || height <= 0) continue;
    if (Number.isFinite(conf) && conf >= 0 && conf < 15 && text.length === 1 && !/[A-Za-z0-9]/.test(text)) continue;
    out.push({ text, x0: left, y0: top, x1: left + width, y1: top + height, conf: Number.isFinite(conf) ? conf : -1 });
  }
  return out;
}

/** Rebuild left-to-right receipt lines from word boxes using vertical center and overlap clustering. */
export function rebuildReceiptLines(words) {
  if (!Array.isArray(words) || !words.length) return '';
  const valid = words.filter((w) => isObj(w)
    && typeof w.text === 'string' && w.text.trim()
    && Number.isFinite(w.x0) && Number.isFinite(w.y0)
    && Number.isFinite(w.x1) && Number.isFinite(w.y1)
    && w.x1 > w.x0 && w.y1 > w.y0);
  if (!valid.length) return '';
  const heights = valid.map((w) => w.y1 - w.y0).sort((a, b) => a - b);
  const mid = heights.length >> 1;
  const medH = Math.max(8, heights.length % 2 ? heights[mid] : (heights[mid - 1] + heights[mid]) / 2);
  const sorted = [...valid].sort((a, b) => ((a.y0 + a.y1) - (b.y0 + b.y1)) / 2 || (a.x0 - b.x0));
  const rows = [];
  for (const w of sorted) {
    const cy = (w.y0 + w.y1) / 2;
    const h = w.y1 - w.y0;
    let best = null;
    let bestDist = Infinity;
    for (const row of rows) {
      const dist = Math.abs(cy - row.meanCy);
      const overlap = Math.max(0, Math.min(w.y1, row.y1) - Math.max(w.y0, row.y0));
      const ovRatio = overlap / Math.max(1, Math.min(h, row.y1 - row.y0));
      if (dist <= Math.max(medH * 0.55, 6) || ovRatio >= 0.45) {
        if (dist < bestDist) { best = row; bestDist = dist; }
      }
    }
    if (best) {
      const n = best.words.length;
      best.meanCy = (best.meanCy * n + cy) / (n + 1);
      best.sumY0 += w.y0;
      best.y0 = Math.min(best.y0, w.y0);
      best.y1 = Math.max(best.y1, w.y1);
      best.words.push(w);
    } else {
      rows.push({ words: [w], meanCy: cy, sumY0: w.y0, y0: w.y0, y1: w.y1 });
    }
  }
  rows.sort((a, b) => (a.sumY0 / a.words.length) - (b.sumY0 / b.words.length));
  const gapMin = medH * 1.35;
  return rows.map((row) => {
    row.words.sort((a, b) => a.x0 - b.x0);
    let line = row.words[0].text.trim();
    let prevX1 = row.words[0].x1;
    for (let i = 1; i < row.words.length; i++) {
      const w = row.words[i];
      line += (w.x0 - prevX1 >= gapMin ? '  ' : ' ') + w.text.trim();
      prevX1 = Math.max(prevX1, w.x1);
    }
    return line;
  }).join('\n');
}
