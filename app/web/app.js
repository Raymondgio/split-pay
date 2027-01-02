import { loadCore, split, balances, convert, balancesConverted, receiptCheck, receiptSplit, parseAmount, parseReceiptText } from './core.js';
import { kvGet, kvPut, kvDel, photoGet, photoPut, photoDel, photoClear, photoAll, compressImage, summaryImage, shareFile, dataUrlToBlob } from './media.js';
import { sync, initSync, start, logInWithGoogle, linkWithGoogle, logIn, createAccount, resetPassword, signOut, push, fetchPhoto, backupOnline, setProfile,
  createGroup, addFriend, revokeSlot, rotateSlotCode, resetGroupLink, linkSlot, leaveGroup, groupLink, slotLink, joinGroup, claimSlot, sendVerifyEmail, recheckVerified, deletePhotos,
  markLocalPhoto, clearLocalSyncStorage } from './sync.js';
import { groupPeople, photoList, photoCutoff, photoExpired, MAX_PHOTOS, expenseImpact, paymentImpact, activityFeed,
  esc, photoSrc, safeCur, viewState, REPEAT_KINDS, parseIsoDate, expandRepeats, sumFor, csvCell, isSafePhotoData,
  friendItems, filterGroupItems, activeGroupFilterCount, activeActivityFilterCount, activeSearchFilterCount, evalMoneyExpr, filterActivity, splitSettledGroups, applyGroupDefault, cleanGroupDefaults,
  totalsBreakdown, splitSettledFriends, filterSearchItems, unreadActivityCount, recentTemplates, pairDebt, buildRemindText, cleanPayInfo, isInAppBrowser, suggestDisplayName,
  syncBannerState, parseReceiptCharge, recapPayInfo, fullReceiptQuad, clampQuadCorner, rotateQuadCW } from './model.js';
import { qrSvg } from './qr.js';

// Constants
const APP_VERSION = '2.6.1';
const CUR = { IDR: 0, SGD: 2, MYR: 2, THB: 2, CNY: 2, JPY: 0 };
const BASE = 'IDR'; // exchange rates are typed as "1 X = ? IDR"
const TYPES = { Trip: '🏝️', Home: '🏠', Couple: '💞', Other: '👥' };
const DEFAULT_CATS = [['🧾', 'General'], ['🍽️', 'Food'], ['🥤', 'Drinks'], ['🛵', 'Transport'], ['🏠', 'Stay'], ['🎲', 'Fun'], ['🛍️', 'Shopping'], ['📦', 'Other']].map(([e, n]) => ({ e, n }));
const COLORS = ['#8AB4FF', '#FFB5D0', '#FFD27A', '#B9A6FF', '#7FE0C3', '#FF9F80', '#A8E06A', '#F2A0FF', '#9AD8FF', '#FFC46B'];
const METHODS = [['equal', 'Equal', 'equally'], ['exact', 'Exact', 'by exact amounts'], ['percent', '%', 'by percentages'], ['shares', 'Shares', 'by shares'], ['adjust', 'Adjust', 'by adjustment'], ['receipt', 'Items', 'by receipt items']];
const REPEATS = { none: 'Does not repeat', weekly: 'Every week', fortnightly: 'Every 2 weeks', monthly: 'Every month', yearly: 'Every year' };
const LOCK_AFTER_MS = 60_000;
const GOOGLE_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" style="flex:none"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>';
const freshAuthState = () => ({ mode: 'login', email: '', password: '', err: '', googleErr: '', info: '', busy: '', emailOpen: false, showPw: false });

const I = {
  back: '<svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  close: '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  pencil: '<svg class="i" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  gear: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/></svg>',
  plus: '<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  note: '<svg class="i" viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
  share: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  image: '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/></svg>',
  qr: '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3h-2M14 20h3M20 20h1"/></svg>',
  download: '<svg class="i" viewBox="0 0 24 24"><path d="M12 4v12M8 12l4 4 4-4"/><path d="M5 20h14"/></svg>',
  groups: '<svg class="i" viewBox="0 0 24 24"><circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2.3"/><path d="M3 19c0-3.5 2.7-5 6-5s6 2 6 5M15.5 14.2c3 0 5.5 1.6 5.5 4.3"/></svg>',
  friends: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6"/></svg>',
  activity: '<svg class="i" viewBox="0 0 24 24"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
  account: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.5c1-2.3 3-3.5 5.5-3.5s4.5 1.2 5.5 3.5"/></svg>',
};

// State
// S = this phone's view of the online data (rebuilt from Firestore by sync.js) plus its own settings.
// Groups, people, expenses and payments live in Firebase; settings, activity and the PIN stay on this phone.
let S = null;
let legacy = null; // 1.x data found on this phone (fresh start in 2.0; kept so it can be downloaded)
const ui = { draft: null, locked: false, hiddenAt: 0, viewer: null, q: '', tot: {}, totAll: { period: 'month', cur: '', sel: 5, conv: false }, conv: {},
  auth: freshAuthState(), gateSet: false, gateInAppInit: false, obBusy: false, obName: '', obInitFor: '', obErr: '', authFailed: false, nameTimer: null,
  join: null, amQ: '', verify: '', pinBusy: false, payerSheet: false, personSheet: null, pinOff: null, modal: null, crop: null,
  gf: {}, gSheet: null, qrSheet: null, linkBusy: false, af: { mode: 'all', gid: '' }, settledOpen: false,
  sf: { kind: 'all', gid: '', cat: '' }, settledFriendsOpen: false, actVisit: false, actPrevSeen: '', searchSkipFocus: false, searchForceFocus: false, mathTarget: null, payInfoTimer: null };
const $app = document.getElementById('app');

async function saveQuiet() { if (S) await kvPut('state', S); }
function flushPayInfoSave() {
  if (!ui.payInfoTimer) return;
  clearTimeout(ui.payInfoTimer);
  ui.payInfoTimer = null;
  saveQuiet();
}
/** Send changes online first (synchronously, before any await), then save this phone's copy. */
async function saveState() { push(); await saveQuiet(); }
async function commit() { await saveState(); render(); }
/** Re-draw after a change from a friend, but never under someone's fingers while they type. */
function softRender() {
  const h = location.hash;
  // Don't redraw under someone typing. A select that just changed doesn't count, so picks like "This is…" show at once.
  const typing = document.activeElement?.matches?.('textarea, input:not([type=checkbox]):not([type=radio])');
  const busy = (/^#\/(expense|payment|new-group)/.test(h) && !/\/view$/.test(h)) || /\/wb$/.test(h) || typing || !!ui.modal || !!ui.gSheet;
  if (!busy) render();
}

/** Fill in missing settings, so older saved data keeps working. */
function migrate(s) {
  s.settings = { theme: 'dark', currency: 'IDR', ...s.settings };
  s.settings.categories ||= structuredClone(DEFAULT_CATS);
  s.settings.presets ||= [];
  s.settings.rates ||= {};
  s.settings.groupDefaults = cleanPlainMap(s.settings.groupDefaults);
  s.settings.balMin = cleanPlainMap(s.settings.balMin);
  s.settings.payInfo = cleanPayInfo(s.settings.payInfo);
  s.settings.activitySeenAt = typeof s.settings.activitySeenAt === 'string' ? s.settings.activitySeenAt : '';
  s.settings.lock ??= null;
  s.people ||= []; s.groups ||= []; s.expenses ||= []; s.payments ||= []; s.activity ||= [];
  for (const e of s.expenses) e.repeat ??= 'none';
  for (const r of [...s.expenses, ...s.payments]) { r.photos = photoList(r); delete r.photoId; } // 2.2: up to 3 photos
  s.sync ||= { pushed: {} };
  s.sync.pushed ||= {};
  s.version = 3;
  return s;
}
/** An empty view for an account; keeps the theme of whoever used the phone before. */
const freshState = (uid, theme = 'dark') => migrate({ version: 3, me: uid, named: false, settings: { theme, currency: 'IDR' } });

// Helpers
const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const person = (id) => S.people.find((p) => p.id === id) || { id, name: 'Someone', color: '#888' };
const nm = (id) => (id === S.me ? 'You' : person(id).name);
const group = (id) => S.groups.find((g) => g.id === id && !g.deleted);
const liveGroups = () => S.groups.filter((g) => !g.deleted);
/** Friends = accounts you share at least one group with. Pending invites are not friends yet. */
const friends = () => {
  const ids = new Set();
  for (const g of liveGroups()) for (const u of g.memberUids || []) if (u !== S.me) ids.add(u);
  return [...ids].map(person).sort((a, b) => a.name.localeCompare(b.name));
};
const catName = (e) => S.settings.categories.find((c) => c.e === e)?.n || 'Other';
const groupTitle = (g) => g.name || '';
const rowsOf = (g) => [...S.expenses, ...S.payments].filter((r) => r.groupId === g.id && !r.deleted);
/** Small grey tag after a pending invite's name. */
const tag = (id) => { const p = person(id); return p.slot ? ` <span class="mut" style="font-size:12px">${p.revoked ? 'removed invite' : 'pending'}</span>` : ''; };
const typeIcon = (t) => (typeof t === 'string' && Object.hasOwn(TYPES, t) ? TYPES[t] : '👥');
const isPlainObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const cleanPlainMap = (m) => {
  const out = {};
  if (!isPlainObj(m)) return out;
  for (const k of Object.keys(m)) if (k !== '__proto__') out[k] = m[k];
  return out;
};
function cleanReceipt(r) {
  if (!isPlainObj(r) || !Array.isArray(r.items)) return null;
  const items = [];
  for (const it of r.items) {
    if (!isPlainObj(it) || typeof it.id !== 'string') continue;
    const who = Array.isArray(it.who) ? it.who.filter((w) => typeof w === 'string') : [];
    items.push({ id: it.id, name: typeof it.name === 'string' ? it.name : '', qty: Number.isInteger(it.qty) ? it.qty : 1, amount: Number.isSafeInteger(it.amount) ? it.amount : 0, who });
  }
  return {
    ...emptyReceipt(),
    items,
    service: Number.isSafeInteger(r.service) ? r.service : 0,
    tax: Number.isSafeInteger(r.tax) ? r.tax : 0,
    tax_label: typeof r.tax_label === 'string' ? r.tax_label : '',
    discount: Number.isSafeInteger(r.discount) ? r.discount : 0,
    rounding: Number.isSafeInteger(r.rounding) ? r.rounding : 0,
    total: Number.isSafeInteger(r.total) ? r.total : 0,
    autoTotal: false,
    unclear: [],
  };
}
const safeMethod = (m) => (METHODS.some((x) => x[0] === m) ? m : 'equal');

function fmt(amount, cur) {
  const d = CUR[cur] ?? 2;
  return `${safeCur(cur)} ${(Math.abs(amount) / 10 ** d).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}
const fmtSigned = (amount, cur) => `${amount < 0 ? '-' : ''}${fmt(amount, cur)}`;
const plain = (amount, cur) => (amount / 10 ** (CUR[cur] ?? 2)).toFixed(CUR[cur] ?? 2);
const hasMathOp = (s) => /[+\-*/×÷−()]/.test(String(s ?? ''));
/** Parse an amount or arithmetic expression into smallest units; plain numbers keep the Rust core path. */
function parseAmtResult(str, cur) {
  const t = String(str ?? '').trim();
  if (!t) return { ok: true, empty: true, amount: 0, isExpr: false, incomplete: false, err: '' };
  if (hasMathOp(t)) return { empty: false, ...evalMoneyExpr(t, CUR[cur] ?? 2) };
  const r = parseAmount(t, CUR[cur] ?? 2);
  return r.ok
    ? { ok: true, empty: false, amount: r.data, isExpr: false, incomplete: false, err: '' }
    : { ok: false, empty: false, amount: 0, isExpr: false, incomplete: false, err: r.error || 'Check amount' };
}
function parseAmt(str, cur) {
  const r = parseAmtResult(str, cur);
  return r.ok ? r.amount : 0;
}
function mathBarHtml(target, val, cur, idPrefix) {
  const ev = parseAmtResult(val, cur);
  const cls = ev.isExpr ? (ev.ok ? ' pos' : ev.incomplete ? ' mut' : ' neg') : '';
  const txt = ev.isExpr ? (ev.ok ? `= ${fmt(ev.amount, cur)}` : ev.err) : '';
  const opBtn = (op, label, glyph) => `<button type="button" class="math-btn" data-act="math-op" data-target="${esc(target)}" data-op="${op}" aria-label="${label}">${glyph}</button>`;
  return `<div class="math-bar" role="group" aria-label="Quick math">${opBtn('+', 'Add', '+')}${opBtn('-', 'Subtract', '−')}${opBtn('*', 'Multiply', '×')}${opBtn('/', 'Divide', '÷')}<button type="button" id="${esc(idPrefix)}-eq" class="math-btn eq${ev.ok && ev.isExpr ? ' ready' : ''}" data-act="math-eq" data-target="${esc(target)}" aria-label="Calculate">=</button></div><div id="${esc(idPrefix)}-val" class="math-readout${cls}" aria-live="polite">${esc(txt)}</div>`;
}
function updateMathUi(idPrefix, val, cur) {
  const ro = document.getElementById(`${idPrefix}-val`);
  const eq = document.getElementById(`${idPrefix}-eq`);
  if (!ro && !eq) return;
  const r = parseAmtResult(val, cur);
  if (ro) {
    ro.textContent = r.isExpr ? (r.ok ? `= ${fmt(r.amount, cur)}` : r.err) : '';
    ro.className = `math-readout${r.isExpr ? (r.ok ? ' pos' : r.incomplete ? ' mut' : ' neg') : ''}`;
  }
  if (eq) eq.classList.toggle('ready', r.ok && r.isExpr);
}
function resolveMathInput(target) {
  if (target === 'x-amount') return document.getElementById('x-amount-in');
  if (target === 'p-amount') return document.getElementById('p-amount-in');
  const mt = ui.mathTarget;
  if (mt && (mt.kind === 'x-val' || mt.kind === 'x-pay') && typeof mt.id === 'string') {
    const found = document.querySelector(`input[data-in="${mt.kind}"][data-id="${CSS.escape(mt.id)}"]`);
    if (found) return found;
  }
  return document.querySelector('input[data-in="x-pay"], input[data-in="x-val"]');
}
function applyDraftInputValue(el, val) {
  el.value = val;
  const fn = inputs[el.dataset.in];
  if (fn) fn(val, el.dataset, el);
}
const toInput = (amount, cur) => (amount ? String(amount / 10 ** (CUR[cur] ?? 2)) : '');
const av = (id, cls = '') => { const p = person(id); return `<div class="av ${cls}" style="background:${esc(p.color)}">${esc((p.name || '?').trim()[0]?.toUpperCase() || '?')}</div>`; };
const opt = (v, label, sel) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(label)}</option>`;
const curOpts = (sel) => Object.keys(CUR).map((c) => opt(c, c, sel)).join('');
const safeDate = (s) => (parseIsoDate(s) ? new Date(s + 'T00:00') : null);
const shortDate = (s) => { const d = safeDate(s); return d ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short' }) : ''; };
const tripText = (g) => {
  if (!parseIsoDate(g.tripStart)) return '';
  const end = parseIsoDate(g.tripEnd) ? `–${shortDate(g.tripEnd)}` : '';
  return ` · ${shortDate(g.tripStart)}${end}`;
};

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
function log(text, kind = 'event') {
  S.activity.unshift({ id: uid(), ts: nowIso(), kind, text });
  if (S.activity.length > 300) S.activity.length = 300;
}
const colorFor = (id) => COLORS[[...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];
const go = (hash) => { location.hash = hash; };
const back = () => history.back();

// Balance helpers
function groupReq(g, excludePaymentId = '') {
  return {
    expenses: S.expenses.filter((e) => e.groupId === g.id && !e.deleted).map((e) => ({ currency: e.currency, payers: Array.isArray(e.payers) ? e.payers : [], shares: Array.isArray(e.shares) ? e.shares : [] })),
    payments: S.payments.filter((p) => p.groupId === g.id && !p.deleted && (!excludePaymentId || p.id !== excludePaymentId)).map((p) => ({ currency: p.currency, from: p.from, to: p.to, amount: p.amount })),
    simplify: !!g.simplify,
  };
}
function groupBalResult(g, excludePaymentId = '') {
  if (!g) return { ok: false, data: [], error: 'Group not found.' };
  if (sync.user && sync.groupState && Object.hasOwn(sync.groupState, g.id) && sync.groupState[g.id] === 'error') {
    return { ok: false, data: [], error: 'Could not load this group’s items from the server.' };
  }
  const r = balances(groupReq(g, excludePaymentId));
  return r.ok ? { ok: true, data: r.data, error: '' } : { ok: false, data: [], error: r.error || 'Could not calculate balances.' };
}
function fxFor(target) {
  const rates = { [BASE]: 1_000_000 };
  for (const c of Object.keys(CUR)) {
    const rawRate = Object.hasOwn(S.settings.rates, c) ? S.settings.rates[c] : '';
    const v = parseFloat(String(rawRate ?? '').replace(/,/g, ''));
    if (c !== BASE && isFinite(v) && v > 0) rates[c] = Math.round(v * 1_000_000);
  }
  return { target, rates, decimals: CUR };
}
function groupBalConverted(g) { return balancesConverted({ ...groupReq(g), fx: fxFor(S.settings.currency) }); }
// debts that involve me: [{other, cur, amount}]  amount > 0 = they owe me
function myLines(bal) {
  const out = [];
  for (const c of bal) for (const d of c.debts) {
    if (d.to === S.me) out.push({ other: d.from, cur: c.currency, amount: d.amount });
    else if (d.from === S.me) out.push({ other: d.to, cur: c.currency, amount: -d.amount });
  }
  return out;
}
function myNets(bal) {
  const out = Object.create(null);
  for (const c of bal) { const n = c.nets.find((x) => x.id === S.me); if (n) out[c.currency] = n.amount; }
  return out;
}
const debtText = (from, to, amount, cur) =>
  from === S.me ? `You owe ${esc(nm(to))} <span class="neg">${fmt(amount, cur)}</span>`
    : to === S.me ? `${esc(nm(from))} owes you <span class="pos">${fmt(amount, cur)}</span>`
      : `${esc(nm(from))} owes ${esc(nm(to))} <span>${fmt(amount, cur)}</span>`;
const debtPlain = (from, to, amount, cur) => `${person(from).name} owes ${person(to).name} ${fmt(amount, cur)}`;
function netsHtml(nets, zeroText) {
  const keys = Object.keys(nets).filter((c) => nets[c] !== 0);
  if (!keys.length) return `<div class="end mut"><b>${zeroText}</b></div>`;
  return `<div class="end">${keys.map((c) => `<span class="${nets[c] > 0 ? 'pos' : 'neg'}">${nets[c] > 0 ? 'you are owed' : 'you owe'}<b>${fmt(nets[c], c)}</b></span>`).join('')}</div>`;
}
const hasItems = (g) => S.expenses.some((e) => e.groupId === g.id && !e.deleted) || S.payments.some((p) => p.groupId === g.id && !p.deleted);

// Repeats
/** Same input → same ID, so two phones that both make a repeat copy make the same one. */
function stableId(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57, h3 = 0x9e3779b9, h4 = 0x85ebca6b;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
    h3 = Math.imul(h3 ^ c, 2246822507); h4 = Math.imul(h4 ^ c, 3266489909);
  }
  return 'r' + [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}
/** Create bounded copies of repeating expenses that are due. */
function runRepeats() {
  return expandRepeats(S, { me: S.me, today: today(), now: nowIso, makeId: stableId });
}

function feedMaxTs(feed) {
  let best = 0, out = '';
  for (const a of feed) {
    const ms = Date.parse(a?.ts || '');
    if (ms > best) { best = ms; out = a.ts; }
  }
  return out || nowIso();
}

// Screens
function tabs(on) {
  const unread = on === 'activity' ? 0 : unreadActivityCount(activityFeed(S, S.me), S.me, S.settings.activitySeenAt);
  const t = [['groups', 'Groups', '#/'], ['friends', 'Friends', '#/friends'], ['activity', 'Activity', '#/activity'], ['account', 'Account', '#/account']];
  return `<nav class="tabs" aria-label="Main">${t.map(([k, label, h]) => {
    const dot = k === 'activity' && unread > 0;
    const aria = dot ? ` aria-label="Activity (${unread} new)"` : '';
    return `<button type="button" class="${k === on ? 'on' : ''}"${k === on ? ' aria-current="page"' : ''}${aria} data-act="go" data-to="${esc(h)}"><span class="tab-ic">${I[k]}${dot ? '<span class="tab-dot" aria-hidden="true"></span>' : ''}</span>${label}</button>`;
  }).join('')}</nav>`;
}
const fab = (gid = '') => `<button type="button" class="fab" data-act="new-expense" data-gid="${esc(gid)}" aria-label="Add expense">+</button>`;
const topBack = (title, right = '<span style="width:28px"></span>', icon = I.back) =>
  `<div class="top center"><button type="button" class="icon-btn" data-act="back" aria-label="Back">${icon}</button><h1>${title}</h1>${right}</div>`;

const peopleCount = (n) => (n === 1 ? '1 person' : `${n} people`);
/** Reminder until this account's email is verified. Nothing is blocked meanwhile. */
function verifyBanner() {
  if (!sync.user || sync.user.verified) return '';
  const email = esc(sync.user.email);
  const text = ui.verify === 'sent' ? `Link sent to ${email}. Open it, then tap Done. Check spam too.`
    : `Open the link we emailed to ${email} (check spam too).`;
  return `<div class="card" style="margin-top:12px"><b>Verify your email</b><p class="hint" style="text-align:left;margin:4px 0 10px">${text}</p>
    <div class="acts" style="margin-left:0"><button type="button" class="chip" data-act="verify-send" ${ui.verify === 'busy' ? 'disabled' : ''}>${ui.verify === 'sent' ? 'Send again' : 'Send link'}</button>
    <button type="button" class="chip pri" data-act="verify-check">Done</button></div></div>`;
}
const userProviders = () => (Array.isArray(sync.user?.providers) && sync.user.providers.length
  ? sync.user.providers
  : sync.user?.provider ? [sync.user.provider] : []);
function syncPillHtml() {
  const st = syncBannerState({ online: sync.online, pendingCount: sync.pendingCount, justSynced: sync.justSynced });
  return `<div id="sync-pill" class="sync-pill${st.kind ? ` ${st.kind}` : ''}" role="status" aria-live="polite"${st.show ? '' : ' hidden'}><span class="sync-dot" aria-hidden="true"></span><span id="sync-pill-text">${esc(st.text)}</span></div>`;
}
function refreshSyncPill() {
  const el = document.getElementById('sync-pill');
  if (!el) return;
  const st = syncBannerState({ online: sync.online, pendingCount: sync.pendingCount, justSynced: sync.justSynced });
  el.className = `sync-pill${st.kind ? ` ${st.kind}` : ''}`;
  el.hidden = !st.show;
  const txt = document.getElementById('sync-pill-text');
  if (txt) txt.textContent = st.text;
}

const invitedHash = () => /^#\/(join|slot)\//.test(location.hash);
/** Step 2 after log-in, once per account: your name. Friends see it in every group you share. */
function vOnboard() {
  const invited = invitedHash();
  if (sync.user?.uid && ui.obInitFor !== sync.user.uid) {
    ui.obInitFor = sync.user.uid;
    ui.obName = sync.user.name || '';
    ui.obErr = '';
  }
  const isGoogle = userProviders().includes('google.com');
  return `<div class="page"><div style="height:12vh"></div>
    <h2 class="title">Welcome to<br><span class="pos">Split Pay</span></h2>
    <p class="mut" style="margin:10px 0 22px">${invited ? 'A friend invited you to a group. First, type your name.' : 'Split costs with friends. No ads.'} Friends see this name in every group you share, and only you can change it.</p>
    <form id="ob-form" novalidate>
      <label class="lbl" for="ob-name">Your name</label>
      <input class="input" id="ob-name" name="displayName" data-in="ob-name" value="${esc(ui.obName)}" placeholder="e.g. Raymond" autocomplete="name" enterkeyhint="done" maxlength="30" required>
      ${isGoogle && sync.user?.name ? '<p class="hint" style="text-align:left;margin-top:8px">Pre-filled from your Google account. Friends see this name in every group.</p>' : ''}
      <div class="hint err" id="ob-err" role="alert" style="text-align:left;margin-top:8px">${esc(ui.obErr)}</div>
      <div class="bottom"><button type="submit" class="btn" ${ui.obBusy ? 'disabled' : ''}>${ui.obBusy ? 'Saving…' : 'Start'}</button></div>
    </form>
    <p class="hint" style="margin-top:14px">Logged in as ${esc(sync.user?.email || '')}${isGoogle ? ' (Google)' : ''} · <button type="button" class="link inline" data-act="sign-out">Log out</button></p></div>`;
}
/** Step 1: nobody may use the app without logging in. */
function vGate() {
  const invited = invitedHash();
  if (invited && !ui.gateSet) { ui.gateSet = true; ui.auth.mode = 'signup'; }
  const inApp = isInAppBrowser(navigator.userAgent);
  if (inApp && !ui.gateInAppInit) { ui.gateInAppInit = true; ui.auth.emailOpen = true; }
  const a = ui.auth;
  return `<div class="page"><div style="height:6vh"></div>
    <div class="center">
      <img src="icons/icon.svg" alt="" width="64" height="64" style="border-radius:16px">
      <h2 class="title" style="margin-top:14px">${invited ? 'You’re invited' : 'Split Pay'}</h2>
      <p class="mut" style="margin:6px 0 0">${invited ? 'A friend invited you to a shared group on Split Pay.' : 'Split costs with friends. No ads.'}</p>
    </div>
    ${inApp ? '<div class="auth-note" role="note"><b>Opened inside an in-app browser?</b><br>Open this page in Chrome or Safari for Google sign-in, or use email and password below.</div>' : ''}
    ${a.googleErr ? `<div class="auth-alert" id="auth-g-err" role="alert">${esc(a.googleErr)}</div>` : ''}
    <div style="margin-top:24px">
      <button type="button" class="btn btn-google" data-act="auth-google" ${a.busy ? 'disabled' : ''}>${GOOGLE_ICON}<span>${a.busy === 'google' ? 'Opening Google…' : 'Continue with Google'}</span></button>
      <p class="hint" style="margin-top:10px">One tap to sign in or create an account. No password needed.</p>
    </div>
    <div class="auth-sep"><span>or</span></div>
    <button type="button" class="btn ghost auth-toggle" data-act="auth-email-toggle" aria-expanded="${a.emailOpen}" aria-controls="auth-form">
      <span>Use email and password</span>
      <svg class="auth-chev${a.emailOpen ? ' open' : ''}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>
    </button>
    ${a.emailOpen ? authForm() : ''}</div>`;
}
function vNoConnection() {
  return `<div class="page"><div style="height:20vh"></div>
    <h2 class="title center">No internet</h2>
    <p class="mut center" style="margin:10px 0 22px">Split Pay needs the internet the first time, to log in. After that it also works offline.</p>
    <button type="button" class="btn" data-act="reload">Try again</button></div>`;
}

function vLock() {
  const bio = S.settings.lock?.bio && window.PublicKeyCredential;
  return `<div class="page"><div style="height:16vh"></div>
    <div class="center"><img src="icons/icon.svg" alt="" width="72" height="72" style="border-radius:18px"></div>
    <h2 class="title center" style="margin-top:18px">Split Pay is locked</h2>
    <label class="lbl center" for="lock-pin">Enter your PIN</label>
    <input class="input center pin" id="lock-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8">
    <div class="hint err" id="lock-err" role="alert"></div>
    <button type="button" class="btn" style="margin-top:14px" data-act="unlock" ${ui.pinBusy ? 'disabled' : ''}>${ui.pinBusy ? 'Checking…' : 'Unlock'}</button>
    ${bio ? `<button type="button" class="btn ghost" style="margin-top:10px" data-act="unlock-bio">Use fingerprint</button>` : ''}
    <button type="button" class="link center" style="margin-top:26px" data-act="forgot-pin">Forgot PIN?</button></div>`;
}

function vGroups() {
  const gs = liveGroups();
  const total = Object.create(null);
  const meta = new Map();
  let anyErr = false;
  const add = (nets) => { for (const c of Object.keys(nets)) total[c] = (total[c] || 0) + nets[c]; };
  for (const g of gs) {
    const res = groupBalResult(g);
    if (!res.ok) {
      anyErr = true;
      meta.set(g.id, { ok: false, hasItems: hasItems(g), nets: Object.create(null) });
    } else {
      const nets = myNets(res.data); add(nets);
      meta.set(g.id, { ok: true, hasItems: hasItems(g), nets });
    }
  }
  const renderCard = (g) => {
    const m = meta.get(g.id);
    const end = !m.ok ? `<div class="end neg"><b>Balance error</b></div>` : netsHtml(m.nets, 'settled up');
    return `<button type="button" class="row" data-act="go" data-to="#/g/${esc(g.id)}"><div class="tile">${typeIcon(g.type)}</div>
      <div class="mid"><b>${esc(g.name)}</b><small>${peopleCount(g.memberIds.length)} · ${esc(g.type)}${tripText(g)}</small></div>${end}</button>`;
  };
  const { active, settled } = splitSettledGroups(gs, (g) => meta.get(g.id));
  const activeCards = active.map(renderCard).join('');
  const settledCards = settled.map(renderCard).join('');
  const settledOpen = ui.settledOpen || !active.length;
  const settledDrawer = settled.length
    ? `<details class="settled-box" id="settled-details"${settledOpen ? ' open' : ''}><summary class="settled-sum">Settled groups (${settled.length})</summary><div>${settledCards}</div></details>` : '';
  const keys = Object.keys(total).filter((c) => total[c] !== 0).sort((a, b) => Math.abs(total[b]) - Math.abs(total[a]));
  const line = (c) => `${total[c] > 0 ? 'you are owed' : 'you owe'} ${fmt(total[c], c)}`;
  const errSub = anyErr ? `<div class="sub neg">Some groups have a balance error</div>` : '';
  const hasAnyExp = S.expenses.some((e) => !e.deleted && group(e.groupId));
  const spendLink = hasAnyExp ? `<button type="button" class="gbtn hero-link" data-act="go" data-to="#/totals">Spending ›</button>` : '';
  const hero = !keys.length
    ? `<div class="hero"><div class="hero-head"><div class="small">Overall</div>${spendLink}</div><div class="big">${anyErr ? 'Check balances' : 'All settled up'}</div>${errSub}</div>`
    : `<div class="hero"><div class="hero-head"><div class="small">Overall, ${total[keys[0]] > 0 ? 'you are owed' : 'you owe'}</div>${spendLink}</div>
       <div class="big ${total[keys[0]] > 0 ? 'pos' : 'neg'}">${fmt(total[keys[0]], keys[0])}</div>
       ${keys.slice(1).map((c) => `<div class="sub ${total[c] > 0 ? 'pos' : 'neg'}">and ${line(c)}</div>`).join('')}${errSub}</div>`;
  const canAdd = gs.length;
  const waiting = !gs.length && !sync.groupsReady && sync.user;
  const emptyHtml = !gs.length ? (waiting ? '<div class="hint" style="text-align:left">Loading your groups…</div>' : `<div class="empty"><b>No groups yet</b>Create a group, then invite your friends with a link.</div>`) : '';
  return `<div class="page"><div class="top"><h1>Split Pay</h1>
      <button type="button" class="icon-btn" data-act="go" data-to="#/search" aria-label="Search">${I.search}</button>
      <button type="button" class="icon-btn right" data-act="new-group" aria-label="New group">${I.plus}</button></div>
    ${syncPillHtml()}${verifyBanner()}${hero}<div class="lbl">Groups</div>
    ${activeCards || emptyHtml}
    ${settledDrawer}
    <button type="button" class="btn ghost" style="margin-top:18px" data-act="new-group">+ Create a group</button>
    </div>${canAdd ? fab() : ''}${tabs('groups')}`;
}

function rowHtml(it, withGroup = false) {
  const d = safeDate(it.date);
  const date = d ? `<div class="date">${d.toLocaleString('en-US', { month: 'short' })}<b>${d.getDate()}</b></div>` : `<div class="date">—<b>—</b></div>`;
  const gname = withGroup ? ` · ${esc(groupTitle(group(it.groupId) || {}))}` : '';
  if (it.kind === 'p') {
    const p = it.p;
    return `<button class="row pay" data-act="view-payment" data-gid="${esc(p.groupId)}" data-id="${esc(p.id)}">${date}<div class="tile" aria-hidden="true">💸</div>
      <div class="mid"><b>${esc(nm(p.from))} paid ${esc(p.to === S.me ? 'you' : nm(p.to))}</b><small>Payment${gname}${photoMark(p)}</small></div><div class="end mut"><b>${fmt(p.amount, p.currency)}</b></div></button>`;
  }
  const e = it.e;
  const payers = Array.isArray(e.payers) ? e.payers : [];
  const shares = Array.isArray(e.shares) ? e.shares : [];
  const paid = sumFor(payers, S.me);
  const owed = sumFor(shares, S.me);
  const bad = Number.isNaN(paid) || Number.isNaN(owed);
  const diff = bad ? 0 : paid - owed;
  const end = bad ? `<div class="end neg">invalid</div>`
    : !(paid || owed) ? `<div class="end mut">not involved</div>`
      : diff > 0 ? `<div class="end pos">you lent<b>${fmt(diff, e.currency)}</b></div>`
        : diff < 0 ? `<div class="end neg">you borrowed<b>${fmt(diff, e.currency)}</b></div>` : `<div class="end mut">no balance</div>`;
  const who = payers.length === 1 ? `${nm(payers[0].id)} paid` : `${payers.length} people paid`;
  const marks = `${e.repeat && e.repeat !== 'none' ? ' · ↻' : ''}${photoMark(e)}`;
  return `<button class="row" data-act="view-expense" data-gid="${esc(e.groupId)}" data-id="${esc(e.id)}">${date}<div class="tile">${esc(e.category || '🧾')}</div>
    <div class="mid"><b>${esc(e.desc)}</b><small>${esc(who)} ${fmt(e.amount, e.currency)}${gname}${marks}</small></div>${end}</button>`;
}
const sStr = (v) => (typeof v === 'string' ? v : '');
const itemsOf = (filter) => [
  ...S.expenses.filter((e) => !e.deleted && filter(e, 'e')).map((e) => ({ kind: 'e', date: sStr(e.date), at: sStr(e.createdAt), groupId: e.groupId, e })),
  ...S.payments.filter((p) => !p.deleted && filter(p, 'p')).map((p) => ({ kind: 'p', date: sStr(p.date), at: sStr(p.createdAt), groupId: p.groupId, p })),
].sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));

function filterBarHtml({ summary, count, openAct, clearAct, gid = '' }) {
  const ga = gid ? ` data-gid="${esc(gid)}"` : '';
  return `<div class="gfilt-bar"><button type="button" class="gfilt-pill" data-act="${esc(openAct)}"${ga}>${esc(summary)} (${count})</button><button type="button" class="gfilt-clear" data-act="${esc(clearAct)}"${ga}>Clear ×</button></div>`;
}

function filterSheetHtml({ id, modal, title, hasActive, resetAct, gid = '', showLabel, chipsHtml, selectsHtml = '', count, noun = 'item' }) {
  const ga = gid ? ` data-gid="${esc(gid)}"` : '';
  const topBtn = hasActive
    ? `<button type="button" class="act" data-act="${esc(resetAct)}"${ga} style="color:var(--muted)">Reset</button>`
    : `<button type="button" class="act" data-act="gsheet-close" style="color:var(--muted)">Close</button>`;
  return `<dialog id="${esc(id)}" class="psheet form-sheet" data-modal="${esc(modal)}" closedby="any" aria-labelledby="${esc(id)}-title">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="${esc(id)}-title">${esc(title)}</h1>${topBtn}</div>
    <div class="lbl gf-sheet-lbl">Show</div>
    <div class="chips wrap" style="margin:0" role="group" aria-label="${esc(showLabel)}">${chipsHtml}</div>
    ${selectsHtml}
    <button type="button" class="btn" data-act="gsheet-close" autofocus>Show ${count} ${count === 1 ? esc(noun) : `${esc(noun)}s`}</button>
  </dialog>`;
}

function vGroupFilterSheet(g, cats, f, fCount, matchCount) {
  const chip = (k, label) => `<button type="button" class="chip" data-act="gf-mode" data-gid="${esc(g.id)}" data-m="${k}" aria-pressed="${f.mode === k}">${label}</button>`;
  const catOpts = f.cat && !cats.includes(f.cat) ? [f.cat, ...cats] : cats;
  const cSel = cats.length >= 2 || f.cat
    ? `<label class="lbl gf-sheet-lbl" for="gf-cat-sel">Category</label><select id="gf-cat-sel" class="input" data-in="gf-cat" data-gid="${esc(g.id)}"><option value="">All categories</option>${catOpts.map((c) => opt(c, `${c} ${catName(c)}`, f.cat)).join('')}</select>`
    : '';
  return filterSheetHtml({
    id: 'group-filter-sheet', modal: 'gfilter', title: 'Filter items', hasActive: fCount > 0, resetAct: 'gf-clear', gid: g.id,
    showLabel: 'Filter group items', chipsHtml: `${chip('all', 'All')}${chip('involved', 'Involved')}${chip('paid', 'Paid by me')}${chip('payments', 'Payments')}`,
    selectsHtml: cSel, count: matchCount, noun: 'item',
  });
}

function vGroupMoreSheet(g) {
  return `<dialog id="group-more-sheet" class="psheet" data-modal="gmore" closedby="any" aria-labelledby="gmore-title">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="gmore-title">${esc(groupTitle(g))}</h1><button type="button" class="act" data-act="gsheet-close" style="color:var(--muted)">Close</button></div>
    <div class="payer-list">
      <button type="button" class="person payer-opt" data-act="g-search" data-gid="${esc(g.id)}" autofocus>
        <span class="gmenu-ic" aria-hidden="true">${I.search}</span>
        <div class="n">Search in group<small>Find expenses in ${esc(groupTitle(g))}</small></div>
        <span class="row-chev" aria-hidden="true">›</span>
      </button>
      <button type="button" class="person payer-opt" data-act="go" data-to="#/g/${esc(g.id)}/wb">
        <span class="gmenu-ic" aria-hidden="true">${I.note}</span>
        <div class="n">Whiteboard<small>Shared group notes</small></div>
        <span class="row-chev" aria-hidden="true">›</span>
      </button>
      <button type="button" class="person payer-opt" data-act="share-summary" data-gid="${esc(g.id)}">
        <span class="gmenu-ic" aria-hidden="true">${I.share}</span>
        <div class="n">Share summary<small>Copy or share balances to WhatsApp</small></div>
        <span class="row-chev" aria-hidden="true">›</span>
      </button>
      <button type="button" class="person payer-opt" data-act="share-image" data-gid="${esc(g.id)}">
        <span class="gmenu-ic" aria-hidden="true">${I.image}</span>
        <div class="n">Share recap picture<small>Trip stats, categories, and who pays whom</small></div>
        <span class="row-chev" aria-hidden="true">›</span>
      </button>
      <button type="button" class="person payer-opt" data-act="export-csv" data-gid="${esc(g.id)}">
        <span class="gmenu-ic" aria-hidden="true">${I.download}</span>
        <div class="n">Export CSV<small>Download expenses as a spreadsheet</small></div>
        <span class="row-chev" aria-hidden="true">›</span>
      </button>
    </div>
  </dialog>`;
}

function vGroup(g) {
  const res = groupBalResult(g);
  const bal = res.ok ? res.data : [];
  const lines = myLines(bal);
  const nets = myNets(bal);
  const items = itemsOf((x) => x.groupId === g.id);
  const f = ui.gf[g.id] || { mode: 'all', cat: '' };
  const fCount = activeGroupFilterCount(f);
  const cats = [...new Set(items.filter((x) => x.kind === 'e' && typeof x.e.category === 'string' && x.e.category).map((x) => x.e.category))];
  const filtered = filterGroupItems(items, S.me, f);
  const netKeys = Object.keys(nets).filter((c) => nets[c] !== 0);
  const balMin = Boolean(S.settings.balMin && Object.hasOwn(S.settings.balMin, g.id) && S.settings.balMin[g.id]);
  const netHtml = netKeys.length
    ? netKeys.map((c) => `<b class="${nets[c] > 0 ? 'pos' : 'neg'}">${nets[c] > 0 ? 'You are owed' : 'You owe'} ${fmt(nets[c], c)}</b>`).join('')
    : '<b>You are settled up</b>';
  const sum = !res.ok ? `<div class="banner warn">Balances could not be calculated: ${esc(res.error)}</div>`
    : !items.length ? ''
    : `<div class="gsum"><div class="gsum-top">${lines.length
      ? `<button type="button" class="gsum-toggle" data-act="gbal-toggle" data-gid="${esc(g.id)}" aria-expanded="${!balMin}" aria-controls="gsum-lines"><span class="gsum-head">${netHtml}</span><span class="gsum-meta">${lines.length} ${lines.length === 1 ? 'balance' : 'balances'}</span></button>`
      : `<div class="gsum-head">${netHtml}</div>`}
      <button type="button" class="chip pri gsum-btn" data-act="go" data-to="#/g/${esc(g.id)}/bal">Settle up</button></div>
      ${lines.length ? `<div id="gsum-lines" class="gsum-lines"${balMin ? ' hidden' : ''}>${lines.map((l) => `<div>${l.amount > 0 ? debtText(l.other, S.me, l.amount, l.cur) : debtText(S.me, l.other, -l.amount, l.cur)}</div>`).join('')}</div>` : ''}</div>`;
  const modeNames = { involved: 'Involved', paid: 'Paid by me', payments: 'Payments' };
  const fParts = [];
  if (Object.hasOwn(modeNames, f.mode)) fParts.push(modeNames[f.mode]);
  if (typeof f.cat === 'string' && f.cat.trim()) fParts.push(`${f.cat} ${catName(f.cat)}`);
  const activeFiltBar = items.length && fCount > 0
    ? filterBarHtml({ summary: fParts.join(' · '), count: filtered.length, openAct: 'gfilter-open', clearAct: 'gf-clear', gid: g.id })
    : '';
  let lastMonth = '';
  const list = filtered.map((it) => {
    const dt = safeDate(it.date);
    const month = dt ? dt.toLocaleString('en-US', { month: 'long', year: 'numeric' }) : 'Unknown date';
    const head = month !== lastMonth ? `<div class="lbl">${month}</div>` : '';
    lastMonth = month;
    return head + rowHtml(it);
  }).join('');
  const listHtml = !items.length ? `<div class="empty"><b>No expenses yet</b>Tap + to add the first one.</div>`
    : list || `<div class="empty"><b>No items match this filter</b>Try switching back to All or clearing the category.<div style="margin-top:14px"><button type="button" class="chip" data-act="gf-clear" data-gid="${esc(g.id)}">Clear filter</button></div></div>`;
  const pend = g.memberIds.filter((id) => person(id).slot).length;
  const sub = `${peopleCount(g.memberIds.length)}${pend ? ` (${pend} pending)` : ''} · ${esc(g.type)}${tripText(g)}`;
  return `<div class="page"><div class="top gtop">
      <button type="button" class="icon-btn" data-act="go" data-to="#/" aria-label="Back">${I.back}</button>
      <div class="gtop-head"><h2 class="title gtop-title">${esc(groupTitle(g))}</h2><div class="gtop-sub">${sub}</div></div>
      <button type="button" class="icon-btn right" data-act="go" data-to="#/g/${esc(g.id)}/set" aria-label="Group settings">${I.gear}</button></div>
    ${syncPillHtml()}${verifyBanner()}
    ${g.memberUids.length === 1 ? `<div class="card center" style="margin-top:12px"><b>You're the only one here!</b>
      <button class="btn" style="margin-top:12px" data-act="go" data-to="#/g/${esc(g.id)}/add">+ Add group members</button>
      <button class="btn ghost" style="margin-top:10px" data-act="send-invite" data-gid="${esc(g.id)}">Share group link</button>
      <button type="button" class="btn ghost" style="margin-top:10px" data-act="qr-open" data-gid="${esc(g.id)}">Show QR code</button></div>` : ''}
    ${sum}
    <div class="gbar" role="toolbar" aria-label="Group actions">
      <button type="button" class="gbtn" data-act="go" data-to="#/g/${esc(g.id)}/bal">Balances</button>
      <button type="button" class="gbtn" data-act="go" data-to="#/g/${esc(g.id)}/totals">Totals</button>
      ${items.length ? `<button type="button" class="gbtn${fCount ? ' active' : ''}" data-act="gfilter-open" data-gid="${esc(g.id)}">${fCount ? `Filter · ${fCount}` : 'Filter'}</button>` : ''}
      <button type="button" class="gbtn" data-act="gmore-open" data-gid="${esc(g.id)}">More ▾</button>
    </div>
    ${activeFiltBar}
    <div class="gpage-list">${listHtml}</div>
    ${ui.gSheet === 'more' ? vGroupMoreSheet(g) : ui.gSheet === 'filter' && items.length ? vGroupFilterSheet(g, cats, f, fCount, filtered.length) : ''}
    </div>${fab(g.id)}${tabs('groups')}`;
}

function vBalances(g) {
  const conv = !!ui.conv[g.id];
  const baseRes = groupBalResult(g);
  if (!baseRes.ok) {
    return `<div class="page sheet">${topBack('Balances')}
      <div class="mut center" style="font-size:13px">${esc(groupTitle(g))}</div>
      <div class="banner warn" style="margin-top:10px">${esc(baseRes.error)}</div>
      <button class="btn ghost" style="margin-top:14px" data-act="new-payment" data-gid="${esc(g.id)}">Record a payment</button></div>`;
  }
  let bal = baseRes.data, convErr = '';
  if (conv) {
    const r = groupBalConverted(g);
    if (r.ok) bal = r.data;
    else convErr = r.error.startsWith('rate:') ? `Set the ${r.error.slice(5)} rate in Account → Exchange rates to see everything in ${S.settings.currency}.` : r.error;
  }
  const showConv = conv && !convErr;
  const ids = groupPeople(g, rowsOf(g)).filter((id) => g.memberIds.includes(id) || bal.some((c) => c.nets.some((n) => n.id === id && n.amount)));
  const cards = ids.map((id) => {
    const totals = bal.map((c) => ({ cur: c.currency, n: c.nets.find((x) => x.id === id)?.amount || 0 })).filter((x) => x.n !== 0);
    const title = totals.length
      ? totals.map((t) => `${t.n > 0 ? (id === S.me ? 'get back' : 'gets back') : (id === S.me ? 'owe' : 'owes')} <b class="${t.n > 0 ? 'pos' : 'neg'}">${fmt(t.n, t.cur)}</b>`).join(' and ')
      : `<span class="mut">${id === S.me ? 'are' : 'is'} settled up</span>`;
    const debts = bal.flatMap((c) => c.debts.filter((d) => d.from === id || d.to === id).map((d) => ({ ...d, cur: c.currency })));
    const lines = debts.map((d) => `<div class="lines">${debtText(d.from, d.to, d.amount, d.cur)}</div>${showConv ? '' : `
      <div class="acts"><button class="chip" data-act="remind" data-gid="${esc(g.id)}" data-from="${esc(d.from)}" data-to="${esc(d.to)}" data-amount="${esc(d.amount)}" data-cur="${esc(d.cur)}">Remind</button>
      <button class="chip pri" data-act="new-payment" data-gid="${esc(g.id)}" data-from="${esc(d.from)}" data-to="${esc(d.to)}" data-amount="${esc(d.amount)}" data-cur="${esc(d.cur)}">Settle up</button></div>`}`).join('');
    return `<div class="card"><div class="head">${av(id)}<div><b>${esc(nm(id))}</b>${tag(id)} ${title}</div></div>${lines}</div>`;
  }).join('');
  const multiCur = baseRes.data.length > 1;
  return `<div class="page sheet">${topBack('Balances')}
    <div class="mut center" style="font-size:13px">${esc(groupTitle(g))}</div>
    ${multiCur || conv ? `<button type="button" role="switch" aria-checked="${conv}" class="setrow" data-act="toggle-conv" data-gid="${esc(g.id)}"><div><b>Show all in ${S.settings.currency}</b><small>${showConv ? 'Converted with your exchange rates. Turn off to settle up.' : 'Uses the rates in Account → Exchange rates'}</small></div><div class="switch ${conv ? 'on' : ''}" aria-hidden="true"></div></button>` : ''}
    ${convErr ? `<div class="hint err" style="margin-top:8px">${esc(convErr)}</div>` : ''}
    ${cards}
    <button type="button" role="switch" aria-checked="${!!g.simplify}" class="setrow" style="margin-top:14px" data-act="toggle-simplify" data-gid="${esc(g.id)}"><div><b>Simplify debts</b><small>Fewer payments between people</small></div><div class="switch ${g.simplify ? 'on' : ''}" aria-hidden="true"></div></button>
    <button type="button" class="btn ghost" style="margin-top:14px" data-act="new-payment" data-gid="${esc(g.id)}">Record a payment</button>
    <div class="bottom two"><button type="button" class="btn ghost" data-act="share-image" data-gid="${esc(g.id)}">As picture</button><button type="button" class="btn" data-act="share-summary" data-gid="${esc(g.id)}">Share to WhatsApp</button></div></div>`;
}

function vGroupSettings(g) {
  const used = new Set(groupPeople({ memberIds: [] }, rowsOf(g)));
  const owner = g.ownerUid === S.me;
  const accounts = g.memberUids.filter((id) => id !== S.me);
  const memberRow = (id) => {
    const p = person(id);
    if (!p.slot) {
      return `<div class="person">${av(id)}<div class="n">${esc(nm(id))}<small>${id === g.ownerUid ? 'created the group' : 'joined'}</small></div></div>`;
    }
    const canManage = g.slots[id]?.createdBy === S.me || owner;
    return `<div class="card" style="padding:10px 12px"><div class="person" style="padding:0">${av(id)}<div class="n">${esc(p.name)}${tag(id)}<small>${p.hint ? 'Only you see this name' : 'Waiting for this person to join'}${used.has(id) ? ' · has expenses' : ''}</small></div></div>
      ${canManage ? `<div class="acts" style="margin-top:8px"><button type="button" class="chip pri" data-act="send-slot" data-gid="${esc(g.id)}" data-id="${esc(id)}">Send their link</button>
      ${accounts.length ? `<select class="chip" data-in="slot-link" data-gid="${esc(g.id)}" data-id="${esc(id)}" aria-label="This is"><option value="">This is…</option>${accounts.map((u) => opt(u, person(u).name, '')).join('')}</select>` : ''}
      <button type="button" class="chip" data-act="slot-rotate" data-gid="${esc(g.id)}" data-id="${esc(id)}">Reset link</button>
      ${!used.has(id) ? `<button type="button" class="chip" data-act="slot-revoke" data-gid="${esc(g.id)}" data-id="${esc(id)}">Remove</button>` : ''}</div>`
      : `<p class="hint" style="text-align:left;margin:6px 0 0">Only the invite creator or group owner can share, link, or reset this invite.</p>`}</div>`;
  };
  const defPresets = S.settings.presets.filter((p) => Array.isArray(p.ids) && g.memberIds.some((id) => p.ids.includes(id)));
  const defOpts = [
    ['', 'Equal (all joined members)'],
    ['method:exact', 'Exact amounts'],
    ['method:percent', 'Percentages (%)'],
    ['method:shares', 'Shares'],
    ['method:adjust', 'Adjustment'],
    ...defPresets.map((p) => [`preset:${p.id}`, `Preset: ${p.name}`]),
  ];
  const rawDef = S.settings.groupDefaults?.[g.id] || '';
  const defVal = defOpts.some(([v]) => v === rawDef) ? rawDef : '';
  return `<div class="page sheet">${topBack('Group settings')}
    <label class="lbl" for="gs-name">Name</label><input id="gs-name" class="input" data-in="g-name" data-gid="${esc(g.id)}" value="${esc(g.name)}" maxlength="30">
    <label class="lbl" for="gs-type">Type</label><select id="gs-type" class="input" data-in="g-type" data-gid="${esc(g.id)}">${Object.keys(TYPES).map((t) => opt(t, `${typeIcon(t)}  ${t}`, g.type)).join('')}</select>
    <div class="lbl">Dates (optional)</div>
    <div class="tools" style="margin-top:0"><label>From<input type="date" data-in="g-date" data-k="tripStart" data-gid="${esc(g.id)}" value="${esc(g.tripStart)}"></label>
      <label>To<input type="date" data-in="g-date" data-k="tripEnd" data-gid="${esc(g.id)}" value="${esc(g.tripEnd)}"></label></div>
    <div class="lbl">Members</div>
    ${g.memberIds.map(memberRow).join('')}
    <button type="button" class="btn ghost" style="margin-top:10px" data-act="go" data-to="#/g/${esc(g.id)}/add">+ Add group members</button>
    <label class="lbl" for="gs-def-split">Default split</label>
    <select id="gs-def-split" class="input" data-in="g-def-split" data-gid="${esc(g.id)}">${defOpts.map(([v, l]) => opt(v, l, defVal)).join('')}</select>
    <p class="hint" style="text-align:left;margin-top:6px">Saved on this phone. Pre-fills new expenses in this group.</p>
    <div class="lbl">Group link</div>
    <div class="card"><p class="hint" style="text-align:left;margin:0 0 10px">Anyone with this link can join. Resetting stops the old link from working.</p>
      <div class="acts" style="margin:0"><button type="button" class="chip pri" data-act="send-invite" data-gid="${esc(g.id)}">Share group link</button>
      <button type="button" class="chip" data-act="qr-open" data-gid="${esc(g.id)}">Show QR</button>
      ${owner ? `<button type="button" class="chip" data-act="g-reset-link" data-gid="${esc(g.id)}">Reset link</button>` : ''}</div></div>
    <button type="button" role="switch" aria-checked="${!!g.simplify}" class="setrow" style="margin-top:14px" data-act="toggle-simplify" data-gid="${esc(g.id)}"><div><b>Simplify debts</b><small>Fewer payments between people</small></div><div class="switch ${g.simplify ? 'on' : ''}" aria-hidden="true"></div></button>
    ${owner ? `<button type="button" class="btn danger" style="margin-top:22px" data-act="g-delete" data-gid="${esc(g.id)}">Delete group</button>`
      : `<button type="button" class="btn danger" style="margin-top:22px" data-act="g-leave" data-gid="${esc(g.id)}">Leave group</button>`}</div>`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Add group members: type a name or email, pick from contacts (Android Chrome), or share the link. */
function vAddMembers(g) {
  const contacts = 'contacts' in navigator && typeof navigator.contacts?.select === 'function';
  return `<div class="page sheet">${topBack('Add group members')}
    <div class="mut center" style="font-size:13px">${esc(groupTitle(g))}</div>
    <input class="input" style="margin-top:12px" id="am-q" aria-label="Name or email" data-in="am-q" data-gid="${esc(g.id)}" value="${esc(ui.amQ)}" placeholder="Name or email" inputmode="email" autocapitalize="off" autocomplete="off">
    <div id="am-mail">${mailRow(g)}</div>
    ${contacts ? `<button type="button" class="setrow" style="margin-top:10px" data-act="am-contacts" data-gid="${esc(g.id)}"><div><b>Pick from contacts</b><small>Choose people, then send the email</small></div><span class="mut">›</span></button>` : ''}
    <button type="button" class="setrow" style="margin-top:10px" data-act="send-invite" data-gid="${esc(g.id)}"><div><b>Share group link</b><small>WhatsApp, Telegram, or copy the link</small></div><span class="mut">›</span></button>
    <button type="button" class="setrow" style="margin-top:10px" data-act="qr-open" data-gid="${esc(g.id)}"><div><b>Show QR code</b><small>Friends scan this with their camera to join</small></div><span class="mut">›</span></button>
    <div id="am-results">${addResults(g)}</div>
    <p class="hint" style="margin-top:16px">Anyone with the group link can join. Their name shows here once they join.</p></div>`;
}
function mailRow(g) {
  const q = ui.amQ.trim();
  return EMAIL_RE.test(q) ? `<button type="button" class="setrow" style="margin-top:10px" data-act="am-email" data-gid="${esc(g.id)}" data-email="${esc(q)}"><div><b>Invite ${esc(q)} by email</b><small>Opens your mail app with the group link</small></div><span class="mut">›</span></button>` : '';
}
function addResults(g) {
  const q = ui.amQ.trim(), ql = q.toLowerCase(), isEmail = EMAIL_RE.test(q);
  const pastIds = new Set(Array.isArray(g.pastUids) ? g.pastUids : []);
  const fr = friends().filter((p) => !g.memberUids.includes(p.id) && !pastIds.has(p.id) && (!ql || isEmail || p.name.toLowerCase().includes(ql)));
  const past = q && !isEmail ? friends().filter((p) => pastIds.has(p.id) && !g.memberUids.includes(p.id) && p.name.toLowerCase().includes(ql)) : [];
  const list = fr.map((p) => `<div class="person">${av(p.id)}<div class="n">${esc(p.name)}</div><button type="button" class="chip pri" data-act="am-add" data-gid="${esc(g.id)}" data-id="${esc(p.id)}">Add</button></div>`).join('');
  const pastList = past.map((p) => `<div class="person">${av(p.id)}<div class="n">${esc(p.name)}<small class="neg">Left this group — share the group link to invite them back.</small></div></div>`).join('');
  const none = q && !isEmail && !fr.length && !past.length ? `<p class="hint" style="text-align:left;margin-top:10px">No friend called “${esc(q)}”. Type their full email to invite them.</p>` : '';
  return (fr.length ? `<div class="lbl">Friends from your groups</div>${list}` : '') + pastList + none;
}
/** Opens the phone's own mail app with the invite filled in. You press Send, from your own address. */
function mailInvite(emails, g) {
  const addr = (e) => encodeURIComponent(e.trim()).replace(/%40/g, '@');
  const subject = `Join “${g.name}” on Split Pay`;
  const body = `Hi,\n\nI added you to “${g.name}” on Split Pay, so we can split costs.\n\nJoin here:\n${groupLink(g)}\n\n${person(S.me).name}`;
  location.href = `mailto:${emails.map(addr).join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Log in / create account / forgot password. Used inside the collapsible fallback on the gate screen. */
function authForm() {
  const a = ui.auth, m = a.mode;
  const title = m === 'signup' ? 'Create an account' : m === 'reset' ? 'Reset your password' : 'Log in with email';
  return `<form id="auth-form" class="auth-form" novalidate>
    <h3 class="auth-h">${title}</h3>
    ${m === 'signup' ? '<p class="hint" style="text-align:left;margin:4px 0 0">Use any email you can open, so you can reset your password later.</p>' : ''}
    ${m === 'reset' ? '<p class="hint" style="text-align:left;margin:4px 0 0">We will email you a link to choose a new password.</p>' : ''}
    <label class="lbl" for="auth-email">Email</label>
    <input class="input" id="auth-email" name="email" data-in="auth" data-k="email" type="email" value="${esc(a.email)}" autocomplete="username" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="${m === 'reset' ? 'done' : 'next'}" placeholder="you@example.com" required>
    ${m !== 'reset' ? `<label class="lbl" for="auth-password">Password</label>
      <div class="pw-wrap">
        <input class="input" id="auth-password" name="password" data-in="auth" data-k="password" type="${a.showPw ? 'text' : 'password'}" value="${esc(a.password)}" autocomplete="${m === 'signup' ? 'new-password' : 'current-password'}" enterkeyhint="done" minlength="6" placeholder="At least 6 characters" required>
        <button type="button" class="pw-toggle" data-act="auth-pw-toggle" aria-pressed="${a.showPw}" aria-controls="auth-password">${a.showPw ? 'Hide' : 'Show'}</button>
      </div>` : ''}
    <div class="hint err" id="auth-err" role="alert" style="margin-top:10px;text-align:left">${esc(a.err)}</div>
    ${a.info ? `<div class="hint pos" id="auth-info" role="status" style="margin-top:8px;text-align:left">${esc(a.info)}</div>` : ''}
    <button type="submit" class="btn" style="margin-top:14px" ${a.busy ? 'disabled' : ''}>${a.busy === 'email' ? 'Please wait…' : m === 'signup' ? 'Create account' : m === 'reset' ? 'Send reset link' : 'Log in'}</button>
    <div class="auth-links">
      ${m !== 'login' ? `<button type="button" class="link" data-act="auth-mode" data-m="login" ${a.busy ? 'disabled' : ''}>I already have an account: log in</button>` : `<button type="button" class="link" data-act="auth-mode" data-m="signup" ${a.busy ? 'disabled' : ''}>New here? Create an account</button>`}
      ${m === 'login' ? `<button type="button" class="link" data-act="auth-mode" data-m="reset" ${a.busy ? 'disabled' : ''}>Forgot password?</button>` : ''}
    </div>
  </form>`;
}

function vJoin(gid, code, sid = '') {
  const head = `<div class="page"><div class="top center"><button type="button" class="icon-btn" data-act="join-cancel" aria-label="Close">${I.close}</button><h1>Join a group</h1><span style="width:28px"></span></div>`;
  // Wait for the log-in check (this phone's saved copy may belong to someone else) and for your groups,
  // so re-opening a link to a group you are already in opens it instead of trying to join twice.
  if (!sync.user || sync.user.uid !== S.me || !sync.groupsReady) return `${head}<div style="height:6vh"></div><h2 class="title">Checking invite…</h2></div>`;
  const g = group(gid);
  if (g && g.memberUids.includes(S.me)) { setTimeout(() => { ui.join = null; history.replaceState(null, '', `#/g/${g.id}`); render(); }, 0); return head + '</div>'; }
  const key = `${gid}/${sid}/${code}`;
  if (ui.join?.key !== key) ui.join = { key, gid, code, sid, state: 'confirm', err: '' };
  const j = ui.join;
  if (j.state === 'confirm') {
    return `${head}<div style="height:6vh"></div><h2 class="title">Join this group?</h2>
      <p class="mut" style="margin:10px 0 8px">You opened ${sid ? 'an invite slot link' : 'an invite link'}. Logged in as ${esc(sync.user?.email || '')}.</p>
      <p class="mut" style="margin:0 0 22px">Joining shares your name and account with the group and adds its expenses to your app.</p>
      <button type="button" class="btn" data-act="join-go">Join group</button>
      <button type="button" class="btn ghost" style="margin-top:10px" data-act="join-cancel">Cancel</button></div>`;
  }
  return `${head}<div style="height:6vh"></div><h2 class="title">${j.state === 'err' ? 'Could not join' : 'Joining…'}</h2>
    <p class="mut" style="margin:10px 0 22px">${j.state === 'err' ? esc(j.err) : j.state === 'done' ? 'Joined. Getting the group…' : `Logged in as ${esc(sync.user?.email || '')}. This needs the internet.`}</p>
    ${j.state === 'err' ? `<button type="button" class="btn" data-act="join-go">Try again</button><button type="button" class="btn ghost" style="margin-top:10px" data-act="join-cancel">Cancel</button>` : ''}</div>`;
}
function syncErrorText(code) {
  const e = code || sync.error;
  if (e === 'not-found') return 'This invite link does not work any more. Ask for a new one.';
  if (e === 'permission-denied') return 'This invite link was not accepted. It may have been used already or removed. Ask your friend for a new one.';
  if (e === 'auth/popup-blocked') return 'Your browser blocked the Google sign-in window. Allow popups for this site, or use email and password below.';
  if (e === 'auth/operation-not-allowed') return 'Google sign-in is not turned on yet for this project. Use email and password below for now.';
  if (e === 'auth/unauthorized-domain') return 'This address is not allowed for Google sign-in yet. Use email and password below for now.';
  if (e === 'auth/account-exists-with-different-credential') return 'This email already uses a different sign-in method. Log in with email and password below.';
  if (e === 'auth/credential-already-in-use') return 'That Google account is already linked to another Split Pay account.';
  if (e === 'auth/provider-already-linked') return 'Google is already linked to this account.';
  if (e === 'auth/requires-recent-login') return 'Log out and log in again, then try linking Google.';
  if (e === 'auth/user-disabled') return 'This account has been disabled.';
  if (e === 'auth/invalid-credential' || e === 'auth/wrong-password' || e === 'auth/user-not-found') return 'Wrong email or password.';
  if (e === 'auth/invalid-email' || e === 'auth/missing-email') return 'That email address does not look right.';
  if (e === 'auth/email-already-in-use') return 'There is already an account with this email. Log in instead.';
  if (e === 'auth/weak-password' || e === 'auth/missing-password') return 'Use a password of at least 6 characters.';
  if (e === 'auth/too-many-requests') return 'Too many tries. Wait a few minutes, or reset your password.';
  if (e === 'offline' || e === 'unavailable' || e === 'auth/network-request-failed') return 'No internet connection.';
  return `Something went wrong (${e}).`;
}

function vWhiteboard(g) {
  const len = (g.whiteboard || '').length;
  return `<div class="page sheet">${topBack('Whiteboard')}
    <div class="mut center" style="font-size:13px">${esc(g.name)}</div>
    <label class="visually-hidden" for="wb-box">Group whiteboard</label>
    <textarea id="wb-box" class="input wb" data-in="wb" data-gid="${esc(g.id)}" maxlength="10000" placeholder="Notes for this group: addresses, booking codes, Wi-Fi passwords, who brings what…">${esc(g.whiteboard)}</textarea>
    <div class="wb-meta${len >= 9500 ? ' warn' : ''}" id="wb-meta"><span>Saved automatically.</span><span id="wb-count">${len.toLocaleString('en-US')} / 10,000</span></div></div>`;
}

function vNewGroup() {
  const d = ui.draft;
  return `<div class="page sheet">${topBack('Create a group', undefined, I.close)}
    <label class="lbl" for="ng-name">Group name</label><input id="ng-name" class="input" data-in="d" data-k="name" value="${esc(d.name)}" placeholder="e.g. Bali Trip" maxlength="30">
    <div class="lbl">Type</div><div class="seg" role="group" aria-label="Group type">${Object.keys(TYPES).map((t) => `<button type="button" class="${d.gtype === t ? 'on' : ''}" aria-pressed="${d.gtype === t}" data-act="ng-type" data-t="${t}">${TYPES[t]} ${t}</button>`).join('')}</div>
    <div class="hint" style="margin-top:12px">Next you can add friends or share the group link. Anyone can join later.</div>
    <div class="bottom"><button type="button" class="btn" data-act="ng-save">Create group</button></div></div>`;
}

// Totals
function monthKey(offset) {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function totalsFx(curs, conv) {
  const target = S.settings.currency;
  const fx = fxFor(target);
  const convFn = (amount, from) => (from === target ? { ok: true, data: amount } : convert({ amount, from, to: target, fx }));
  const rateErrText = (err) => (typeof err === 'string' && err.startsWith('rate:')
    ? `Set the ${err.slice(5)} rate in Account → Exchange rates to see everything in ${target}.`
    : (err || 'Could not convert currencies.'));
  let showConv = !!conv, convErr = '';
  if (showConv) {
    for (const c of curs) {
      const check = convFn(1, c);
      if (!check.ok) { showConv = false; convErr = rateErrText(check.error); break; }
    }
  }
  return { target, convFn, rateErrText, showConv, convErr };
}
function renderMonthChart({ months, selIdx, cur, act, gid = '', ariaLabel, hint }) {
  const mMax = Math.max(1, ...months.map((m) => Math.max(0, m.v)));
  const sel = months[selIdx] || months[5];
  const ga = gid ? ` data-gid="${esc(gid)}"` : '';
  return `<div class="readout"><span class="mut">${new Date(sel.k + '-01T00:00').toLocaleString('en-US', { month: 'long', year: 'numeric' })}</span><b>${fmtSigned(sel.v, cur)}</b></div>
    <div class="bars" role="group" aria-label="${esc(ariaLabel)}">${months.map((m, i) => `<button type="button" class="bar ${m === sel ? 'on' : ''}" aria-pressed="${m === sel}" data-act="${esc(act)}"${ga} data-i="${i}" aria-label="${esc(m.label)}: ${fmtSigned(m.v, cur)}"><div class="col"><span style="height:${m.v > 0 ? Math.max(3, (m.v / mMax) * 100) : 0}%"></span></div><small>${esc(m.label)}</small></button>`).join('')}</div>
    <div class="hint" style="margin-top:6px">${esc(hint)}</div>`;
}
function vTotals(g) {
  const all = S.expenses.filter((e) => e.groupId === g.id && !e.deleted);
  if (!all.length) return `<div class="page sheet">${topBack('Totals')}<div class="empty"><b>Nothing to total yet</b>Add an expense first.</div></div>`;
  const curs = [...new Set(all.map((e) => e.currency))];
  const t = (ui.tot[g.id] ||= { period: parseIsoDate(g.tripStart) ? 'trip' : 'all', cur: curs.includes(S.settings.currency) ? S.settings.currency : curs[0], sel: 5, conv: false });
  if (!curs.includes(t.cur)) t.cur = curs[0];
  const hasTrip = parseIsoDate(g.tripStart);
  const periods = [['month', 'This month'], ['last', 'Last month'], ['all', 'All time'], ...(hasTrip ? [['trip', 'Trip dates']] : [])];
  const inPeriod = (date) => {
    if (t.period === 'all') return true;
    if (typeof date !== 'string') return false;
    if (t.period === 'month') return date.startsWith(monthKey(0));
    if (t.period === 'last') return date.startsWith(monthKey(-1));
    if (t.period === 'trip') return hasTrip && date >= g.tripStart && (!parseIsoDate(g.tripEnd) || date <= g.tripEnd);
    return true;
  };
  const conv = !!t.conv, multiCur = curs.length > 1;
  const fxState = totalsFx(curs, conv);
  let { showConv, convErr } = fxState;
  const { target, convFn, rateErrText } = fxState;
  let summary = totalsBreakdown(all.filter((e) => inPeriod(e.date) && (showConv || e.currency === t.cur)), {
    me: S.me, currency: showConv ? target : t.cur, convFn: showConv ? convFn : null,
  });
  if (!summary.ok) {
    showConv = false;
    convErr = rateErrText(summary.error);
    summary = totalsBreakdown(all.filter((e) => inPeriod(e.date) && e.currency === t.cur), { me: S.me, currency: t.cur });
  }
  const finalCur = showConv ? target : t.cur;
  const emptyPeriodHint = t.period !== 'all'
    ? `<div class="hint" style="text-align:left">No expenses in this period.<div style="margin-top:8px"><button type="button" class="chip" data-act="tot-period" data-gid="${esc(g.id)}" data-p="all">View all time</button></div></div>`
    : '<div class="hint" style="text-align:left">No expenses in this period.</div>';
  const catMax = summary.byCat[0]?.[1] || 1;
  const catHtml = summary.byCat.length
    ? `<div class="hbar-list">${summary.byCat.map(([c, v]) => `<button type="button" class="hbar hbar-btn" data-act="tot-cat-go" data-gid="${esc(g.id)}" data-c="${esc(c)}"><div class="hbar-top"><span>${esc(c)} ${esc(catName(c))}</span><span><b>${fmtSigned(v, finalCur)}</b> <span class="mut" aria-hidden="true">›</span></span></div><div class="track"><span style="width:${Math.max(2, (Math.max(0, v) / Math.max(1, catMax)) * 100)}%"></span></div></button>`).join('')}</div>`
    : emptyPeriodHint;
  const friendIds = new Set(friends().map((p) => p.id));
  const maxShare = Math.max(1, ...summary.byMember.map((m) => Math.max(0, m.share)));
  const memberHtml = summary.byMember.length
    ? `<div class="mbar-list">${summary.byMember.map((m) => {
      const pct = summary.spent > 0 ? Math.round((Math.max(0, m.share) / summary.spent) * 100) : 0;
      const w = m.share > 0 ? Math.max(2, (m.share / maxShare) * 100) : 0;
      const isMe = m.id === S.me;
      const isFriend = !isMe && friendIds.has(m.id);
      const chev = isMe || isFriend ? ' <span class="mut" aria-hidden="true">›</span>' : '';
      const inner = `${av(m.id, 'sm')}<div class="mbar-body"><div class="hbar-top"><span>${esc(nm(m.id))}${tag(m.id)}</span><span><b>${fmtSigned(m.share, finalCur)}</b>${chev}</span></div><div class="track"><span style="width:${w}%"></span></div><div class="mbar-meta">Paid ${fmtSigned(m.paid, finalCur)} · ${pct}% of group</div></div>`;
      if (isMe) return `<button type="button" class="mbar mbar-btn" data-act="tot-me-go" data-gid="${esc(g.id)}">${inner}</button>`;
      if (isFriend) return `<button type="button" class="mbar mbar-btn" data-act="go" data-to="#/friend/${esc(encodeURIComponent(m.id))}">${inner}</button>`;
      return `<div class="mbar">${inner}</div>`;
    }).join('')}</div>`
    : '<div class="hint" style="text-align:left">No expenses in this period.</div>';
  const months = [-5, -4, -3, -2, -1, 0].map((o) => {
    const k = monthKey(o);
    let v = 0;
    for (const e of all) {
      if (typeof e.date !== 'string' || !e.date.startsWith(k)) continue;
      if (!showConv && e.currency !== finalCur) continue;
      const amt = Number.isSafeInteger(e.amount) ? e.amount : 0;
      if (showConv) {
        const r = convFn(amt, e.currency);
        if (r.ok) v += r.data;
      } else v += amt;
    }
    return { k, label: new Date(k + '-01T00:00').toLocaleString('en-US', { month: 'short' }), v };
  });
  const chartHint = showConv
    ? `Tap a month to see its total. All currencies converted to ${finalCur} with your exchange rates.`
    : `Tap a month to see its total. All periods count only ${finalCur} expenses.`;
  return `<div class="page sheet">${topBack('Totals')}
    <div class="mut center" style="font-size:13px">${esc(groupTitle(g))}</div>
    <div class="seg" role="group" aria-label="Time period" style="margin-top:12px">${periods.map(([k, l]) => `<button type="button" class="${t.period === k ? 'on' : ''}" aria-pressed="${t.period === k}" data-act="tot-period" data-gid="${esc(g.id)}" data-p="${k}">${l}</button>`).join('')}</div>
    ${multiCur || conv ? `<button type="button" role="switch" aria-checked="${conv}" class="setrow" data-act="tot-conv" data-gid="${esc(g.id)}" style="margin-top:6px"><div><b>Show all in ${esc(target)}</b><small>${showConv ? 'Converted with your exchange rates.' : 'Uses the rates in Account → Exchange rates'}</small></div><div class="switch ${conv ? 'on' : ''}" aria-hidden="true"></div></button>` : ''}
    ${convErr ? `<div class="hint err" style="margin-top:8px;text-align:left">${esc(convErr)}</div>` : ''}
    ${!showConv && curs.length > 1 ? `<div class="chips">${curs.map((c) => `<button type="button" class="chip" aria-pressed="${c === t.cur}" data-act="tot-cur" data-gid="${esc(g.id)}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    <div class="stats">
      <div class="stat"><small>Group spending</small><b>${fmtSigned(summary.spent, finalCur)}</b></div>
      <div class="stat"><small>Your share</small><b>${fmtSigned(summary.share, finalCur)}</b></div>
      <div class="stat"><small>You paid</small><b>${fmtSigned(summary.paid, finalCur)}</b></div>
      <div class="stat"><small>Expenses</small><b>${summary.count}</b></div>
    </div>
    <div class="lbl">By category</div>
    ${catHtml}
    <div class="lbl">By member</div>
    ${memberHtml}
    <div class="lbl">Group spending by month</div>
    ${renderMonthChart({ months, selIdx: t.sel, cur: finalCur, act: 'tot-month', gid: g.id, ariaLabel: 'Group spending for the last six months', hint: chartHint })}</div>`;
}
function vOverallTotals() {
  const all = S.expenses.filter((e) => !e.deleted && group(e.groupId));
  if (!all.length) {
    return `<div class="page sheet">${topBack('Overall spending')}<div class="empty"><b>No expenses yet</b>Add an expense in any group to see your spending here.</div></div>`;
  }
  const curs = [...new Set(all.map((e) => e.currency))];
  const t = ui.totAll;
  if (!t.cur || !curs.includes(t.cur)) t.cur = curs.includes(S.settings.currency) ? S.settings.currency : curs[0];
  const periods = [['month', 'This month'], ['last', 'Last month'], ['all', 'All time']];
  const inPeriod = (date) => {
    if (t.period === 'all') return true;
    if (typeof date !== 'string') return false;
    if (t.period === 'month') return date.startsWith(monthKey(0));
    if (t.period === 'last') return date.startsWith(monthKey(-1));
    return true;
  };
  const conv = !!t.conv, multiCur = curs.length > 1;
  const fxState = totalsFx(curs, conv);
  let { showConv, convErr } = fxState;
  const { target, convFn, rateErrText } = fxState;
  let summary = totalsBreakdown(all.filter((e) => inPeriod(e.date) && (showConv || e.currency === t.cur)), {
    me: S.me, currency: showConv ? target : t.cur, convFn: showConv ? convFn : null,
  });
  if (!summary.ok) {
    showConv = false;
    convErr = rateErrText(summary.error);
    summary = totalsBreakdown(all.filter((e) => inPeriod(e.date) && e.currency === t.cur), { me: S.me, currency: t.cur });
  }
  const finalCur = showConv ? target : t.cur;
  const emptyPeriodHtml = t.period !== 'all'
    ? `<div class="hint" style="text-align:left">No expenses in this period.<div style="margin-top:8px"><button type="button" class="chip" data-act="otot-period" data-p="all">View all time</button></div></div>`
    : '<div class="hint" style="text-align:left">No expenses in this period.</div>';
  const catMax = summary.byCat[0]?.[1] || 1;
  const catHtml = summary.byCat.length
    ? `<div class="hbar-list">${summary.byCat.map(([c, v]) => `<button type="button" class="hbar hbar-btn" data-act="otot-cat-go" data-c="${esc(c)}"><div class="hbar-top"><span>${esc(c)} ${esc(catName(c))}</span><span><b>${fmtSigned(v, finalCur)}</b> <span class="mut" aria-hidden="true">›</span></span></div><div class="track"><span style="width:${Math.max(2, (Math.max(0, v) / Math.max(1, catMax)) * 100)}%"></span></div></button>`).join('')}</div>`
    : emptyPeriodHtml;
  const liveByGroup = summary.byGroup.filter((bg) => !!group(bg.id));
  const useShare = liveByGroup.some((bg) => bg.share > 0);
  const grpMax = Math.max(1, ...liveByGroup.map((bg) => Math.max(0, useShare ? bg.share : bg.spent)));
  const groupHtml = liveByGroup.length
    ? `<div class="hbar-list">${liveByGroup.map((bg) => {
      const g = group(bg.id);
      const val = useShare ? bg.share : bg.spent;
      const w = val > 0 ? Math.max(2, (val / grpMax) * 100) : 0;
      return `<button type="button" class="hbar hbar-btn" data-act="go" data-to="#/g/${esc(bg.id)}/totals"><div class="hbar-top"><span>${typeIcon(g.type)} ${esc(g.name)}</span><span><b>${fmtSigned(bg.share, finalCur)}</b> <span class="mut" aria-hidden="true">›</span></span></div><div class="track"><span style="width:${w}%"></span></div><div class="mbar-meta">Group total ${fmtSigned(bg.spent, finalCur)} · ${bg.count} ${bg.count === 1 ? 'expense' : 'expenses'}</div></button>`;
    }).join('')}</div>`
    : '<div class="hint" style="text-align:left">No expenses in this period.</div>';
  const months = [-5, -4, -3, -2, -1, 0].map((o) => {
    const k = monthKey(o);
    let v = 0;
    for (const e of all) {
      if (typeof e.date !== 'string' || !e.date.startsWith(k)) continue;
      if (!showConv && e.currency !== finalCur) continue;
      const sh = sumFor(Array.isArray(e.shares) ? e.shares : [], S.me);
      if (Number.isNaN(sh) || sh <= 0) continue;
      if (showConv) {
        const r = convFn(sh, e.currency);
        if (r.ok) v += r.data;
      } else v += sh;
    }
    return { k, label: new Date(k + '-01T00:00').toLocaleString('en-US', { month: 'short' }), v };
  });
  const chartHint = showConv
    ? `Tap a month to see your share. All currencies converted to ${finalCur} with your exchange rates.`
    : `Tap a month to see your share. All periods count only ${finalCur} expenses.`;
  return `<div class="page sheet">${topBack('Overall spending')}
    <div class="mut center" style="font-size:13px">Across all groups · expenses only, excludes payments</div>
    <div class="seg" role="group" aria-label="Time period" style="margin-top:12px">${periods.map(([k, l]) => `<button type="button" class="${t.period === k ? 'on' : ''}" aria-pressed="${t.period === k}" data-act="otot-period" data-p="${k}">${l}</button>`).join('')}</div>
    ${multiCur || conv ? `<button type="button" role="switch" aria-checked="${conv}" class="setrow" data-act="otot-conv" style="margin-top:6px"><div><b>Show all in ${esc(target)}</b><small>${showConv ? 'Converted with your exchange rates.' : 'Uses the rates in Account → Exchange rates'}</small></div><div class="switch ${conv ? 'on' : ''}" aria-hidden="true"></div></button>` : ''}
    ${convErr ? `<div class="hint err" style="margin-top:8px;text-align:left">${esc(convErr)}</div>` : ''}
    ${!showConv && curs.length > 1 ? `<div class="chips">${curs.map((c) => `<button type="button" class="chip" aria-pressed="${c === t.cur}" data-act="otot-cur" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    <div class="stats">
      <div class="stat"><small>Your share</small><b class="pos">${fmtSigned(summary.share, finalCur)}</b></div>
      <div class="stat"><small>You paid</small><b>${fmtSigned(summary.paid, finalCur)}</b></div>
      <div class="stat"><small>All group spend</small><b>${fmtSigned(summary.spent, finalCur)}</b></div>
      <div class="stat"><small>Expenses</small><b>${summary.count}</b></div>
    </div>
    <div class="lbl">By category</div>
    ${catHtml}
    <div class="lbl">By group</div>
    ${groupHtml}
    <div class="lbl">Your share by month</div>
    ${renderMonthChart({ months, selIdx: t.sel, cur: finalCur, act: 'otot-month', ariaLabel: 'Your share for the last six months', hint: chartHint })}</div>`;
}

// Expense form
// Current members, plus anyone already on the item being edited (they may have left the group since).
const draftMembers = (d) => [...new Set([...group(d.groupId).memberIds, ...(d.keep || [])])];
/** An invite nobody has used yet ("Invite 3"). */
const isPending = (id) => { const p = person(id); return !!(p.slot && p.pending); };
/** New expenses tick everyone except pending invites, so people who haven't joined don't take a share. */
const freshInc = (gid) => { const inc = {}; for (const id of group(gid)?.memberIds || []) if (isPending(id)) inc[id] = false; return inc; };
const groupDefaultSplit = (gid) => {
  const m = group(gid)?.memberIds || [];
  const pendingSet = new Set(m.filter(isPending));
  const def = applyGroupDefault(S.settings.groupDefaults?.[gid], m, pendingSet, S.settings.presets);
  const vals = {};
  if (def.method === 'shares') for (const id of m) if (def.inc[id] !== false) vals[id] = '1';
  return { ...def, vals };
};
function newExpenseDraft(gid) {
  const g = group(gid) || liveGroups()[0];
  const def = groupDefaultSplit(g.id);
  return { type: 'expense', id: null, groupId: g.id, desc: '', category: S.settings.categories[0]?.e || '🧾', amountStr: '', currency: S.settings.currency, date: today(), note: '',
    method: def.method, inc: def.inc, vals: def.vals, payerMode: 'single', payerId: S.me, payAmts: {}, with: {}, repeat: 'none', photos: [] };
}
function draftCalc(d) {
  const cur = d.currency, m = draftMembers(d);
  let mathErr = '', mathIncomplete = false;
  const checkAmt = (str) => {
    const r = parseAmtResult(str, cur);
    if (!r.ok && !mathErr) { mathErr = r.err; mathIncomplete = r.incomplete; }
    return r.ok ? r.amount : 0;
  };
  const amount = d.method === 'receipt' && d.receipt ? d.receipt.total : checkAmt(d.amountStr);
  const f = (id) => parseFloat(d.vals[id]) || 0;
  let parts;
  if (d.method === 'equal') parts = m.filter((id) => d.inc[id] !== false).map((id) => ({ id, value: 0 }));
  else if (d.method === 'exact' || d.method === 'adjust') parts = m.map((id) => ({ id, value: checkAmt(d.vals[id]) }));
  else parts = m.map((id) => ({ id, value: Math.max(0, Math.round(f(id) * 100)) }));
  let err = '', shares = [];
  const r = d.method === 'receipt' ? (d.receipt ? receiptSplit(receiptDoc(d.receipt)) : { ok: false, error: 'Scan or type the receipt items first.' }) : split({ amount, method: d.method, parts });
  if (r.ok) shares = r.data;
  else if (d.method === 'receipt') err = receiptErr(r.error, d);
  else {
    const [k, v] = r.error.split(':');
    if (k === 'diff') err = +v > 0 ? `${fmt(+v, cur)} left to assign` : `${fmt(+v, cur)} over the total`;
    else if (k === 'pct') err = +v > 0 ? `${+v / 100}% left to assign` : `${-v / 100}% over 100%`;
    else err = r.error;
  }
  let payers, payErr = '';
  if (d.payerMode === 'single') payers = [{ id: m.includes(d.payerId) ? d.payerId : S.me, amount }];
  else {
    payers = m.map((id) => ({ id, amount: checkAmt(d.payAmts[id]) })).filter((x) => x.amount > 0);
    const s = payers.reduce((a, x) => a + x.amount, 0);
    if (s !== amount) payErr = s < amount ? `Payers: ${fmt(amount - s, cur)} left to assign` : `Payers: ${fmt(s - amount, cur)} over the total`;
  }
  return { amount, shares, err, payers, payErr, mathErr, mathIncomplete, cur };
}
function expenseHint(d) {
  const c = draftCalc(d);
  if (c.mathErr) return { text: c.mathErr, err: !c.mathIncomplete };
  if (!c.amount) return { text: 'Enter an amount', err: false };
  if (c.payErr) return { text: c.payErr, err: true };
  if (c.err) return { text: c.err, err: true };
  if (d.method === 'equal') return { text: `${fmt(c.shares[0]?.amount || 0, c.cur)} per person · ${c.shares.length} ${c.shares.length === 1 ? 'person' : 'people'}`, err: false };
  return { text: `Split between ${c.shares.length} ${c.shares.length === 1 ? 'person' : 'people'}`, err: false };
}
function vExpense() {
  const d = ui.draft, g = group(d.groupId), h = expenseHint(d);
  const m = draftMembers(d), pid = m.includes(d.payerId) ? d.payerId : S.me;
  const payer = d.payerMode === 'single' ? (pid === S.me ? 'you' : person(pid).name) : 'multiple people';
  const label = (x) => `${typeIcon(x.type)} All of ${x.name}`;
  const choices = liveGroups();
  const cats = S.settings.categories.some((c) => c.e === d.category) ? S.settings.categories : [{ e: d.category, n: catName(d.category) }, ...S.settings.categories];
  const rcp = d.method === 'receipt' && d.receipt;
  const methodLabel = (METHODS.find((x) => x[0] === d.method) || METHODS[0])[2];
  const scanCard = !d.id && !d.receipt ? `<div class="entry-grid" role="group" aria-label="Split by items"><button type="button" class="entry-btn" data-act="scan-open"><b>Scan receipt</b><small>Photo read on phone</small></button><button type="button" class="entry-btn" data-act="r-type"><b>Type items</b><small>No camera needed</small></button></div>` : '';
  const tpls = !d.id && !d.receipt ? recentTemplates(S.expenses, d.groupId) : [];
  const tplStrip = tpls.length
    ? `<div class="lbl" style="margin-top:14px;margin-bottom:4px">Quick fill</div><div class="chips" style="margin-top:4px" role="group" aria-label="Quick fill from recent expenses">${tpls.map((e) => `<button type="button" class="chip tpl-chip" data-act="x-tpl" data-gid="${esc(d.groupId)}" data-id="${esc(e.id)}"><span class="tpl-name">${esc(e.category || '🧾')} ${esc(e.desc)}</span><span class="tpl-amt">${fmt(e.amount, e.currency)}</span></button>`).join('')}</div>`
    : '';
  const rRow = d.receipt ? `<button type="button" class="boxrow" style="width:100%;margin-top:12px" data-act="go" data-to="#/expense/receipt"><span>Receipt items (${esc(d.receipt.items.length)})${rcp ? '' : ' <span class="mut">not used: pick “Items” in the split</span>'}</span><b class="pos">Edit</b></button>` : '';
  return `<div class="page sheet"><div class="top center"><button type="button" class="icon-btn" data-act="back" aria-label="Close">${I.close}</button><h1>${d.id ? 'Edit expense' : 'Add expense'}</h1><button type="button" class="act" data-act="save-expense">Save</button></div>
    ${scanCard}<div class="boxrow" style="margin-top:4px"><span class="mut">With you and</span>${d.id || choices.length < 2 ? `<b>${esc(label(g))}</b>`
      : `<select data-in="x-group" aria-label="Group">${choices.map((x) => opt(x.id, label(x), d.groupId)).join('')}</select>`}</div>
    ${tplStrip}
    <div class="field" style="margin-top:10px"><div class="tile pick"><span>${esc(d.category)}</span><select data-in="d" data-k="category" data-re="1" aria-label="Category">${cats.map((c) => opt(c.e, `${c.e} ${c.n}`, d.category)).join('')}</select></div>
      <input data-in="d" data-k="desc" aria-label="What was it for?" value="${esc(d.desc)}" placeholder="What was it for?" maxlength="60" autocomplete="off"></div>
    <div class="field"><div class="tile cur"><select data-in="x-cur" aria-label="Currency">${curOpts(d.currency)}</select></div>
      ${rcp ? `<input class="big" value="${esc(toInput(d.receipt.total, d.currency))}" readonly aria-label="Amount from the receipt">` : `<input id="x-amount-in" class="big" aria-label="Amount" data-in="x-amount" value="${esc(d.amountStr)}" placeholder="0" inputmode="decimal" autocomplete="off">`}</div>
    ${rcp ? '' : mathBarHtml('x-amount', d.amountStr, d.currency, 'x-math')}
    <div class="sentence">Paid by <button type="button" class="chip pri" data-act="payer-open">${esc(payer)}</button> and split <button type="button" class="chip pri" data-act="go" data-to="${esc(rcp ? '#/expense/receipt/assign' : '#/expense/split')}">${esc(methodLabel)}</button></div>
    <div class="hint ${h.err ? 'err' : ''}" id="x-hint">${esc(h.text)}</div>${rRow}
    <div class="tools"><label>📅<input type="date" data-in="d" data-k="date" value="${esc(d.date)}"></label><label>📝<input data-in="d" data-k="note" value="${esc(d.note)}" placeholder="Add note" maxlength="120"></label></div>
    <div class="tools" style="margin-top:8px"><label>↻<select data-in="d" data-k="repeat" aria-label="Repeat">${Object.entries(REPEATS).map(([k, v]) => opt(k, v, d.repeat)).join('')}</select></label></div>
    ${photoStrip(d)}
    ${d.id ? `<button type="button" class="btn danger" style="margin-top:26px" data-act="delete-expense">Delete expense</button>` : ''}
    <div class="bottom"><button type="button" class="btn" data-act="save-expense">Save expense</button></div>
    ${ui.scan ? vScanning() : ui.crop ? vCropSheet() : ui.scanSheet ? vScanSheet() : ui.payerSheet ? vPayerSheet(d) : ''}</div>`;
}
/** The editable draft for an existing expense (shared by Edit and the receipt screens). */
function expenseDraft(e) {
  const rawIn = isPlainObj(e.input) ? e.input : {};
  const payers = Array.isArray(e.payers) ? e.payers : [];
  const shares = Array.isArray(e.shares) ? e.shares : [];
  const withIds = {};
  for (const a of [...payers, ...shares]) if (isPlainObj(a) && typeof a.id === 'string' && a.id !== S.me) withIds[a.id] = true;
  const receipt = cleanReceipt(e.receipt);
  const method = safeMethod(rawIn.method === 'receipt' && !receipt ? 'equal' : rawIn.method);
  return {
    type: 'expense', id: e.id, groupId: e.groupId, desc: typeof e.desc === 'string' ? e.desc : '',
    category: typeof e.category === 'string' ? e.category : '🧾', amountStr: toInput(e.amount, e.currency),
    currency: e.currency, date: typeof e.date === 'string' ? e.date : '', note: typeof e.note === 'string' ? e.note : '',
    method, inc: cleanPlainMap(rawIn.inc), vals: cleanPlainMap(rawIn.vals),
    payerMode: rawIn.payerMode === 'multi' ? 'multi' : 'single',
    payerId: typeof rawIn.payerId === 'string' ? rawIn.payerId : S.me,
    payAmts: cleanPlainMap(rawIn.payAmts),
    with: isPlainObj(rawIn.with) ? cleanPlainMap(rawIn.with) : withIds,
    repeat: REPEAT_KINDS.has(e.repeat) ? e.repeat : 'none', photos: draftPhotos(e),
    keep: [...payers, ...shares].map((a) => a.id).filter((id) => typeof id === 'string'),
    receipt,
  };
}
/** Clone an existing expense into a fresh new-expense draft, pruning departed members and resetting date/repeat/photos. */
function cloneExpenseToDraft(e, g, { keepReceipt = true } = {}) {
  const memberSet = new Set(g.memberIds);
  const prune = (m) => { const out = {}; for (const k of Object.keys(m || {})) if (memberSet.has(k)) out[k] = m[k]; return out; };
  const copy = expenseDraft(e);
  copy.id = null; copy.date = today(); copy.repeat = 'none'; copy.photos = []; copy.keep = [];
  copy.inc = prune(copy.inc); copy.vals = prune(copy.vals); copy.payAmts = prune(copy.payAmts); copy.with = prune(copy.with);
  if (!keepReceipt) {
    copy.receipt = null;
    if (copy.method === 'receipt') copy.method = 'equal';
  } else if (copy.receipt?.items) {
    for (const it of copy.receipt.items) it.who = it.who.filter((id) => memberSet.has(id));
  }
  if (!memberSet.has(copy.payerId)) copy.payerId = S.me;
  if (copy.method === 'equal' && !g.memberIds.some((id) => copy.inc[id] !== false)) copy.inc = freshInc(g.id);
  return copy;
}
/** Read-only expense details: who paid, and who shares it (name + amount for every person). */
function vExpenseView() {
  const d = ui.draft, e = S.expenses.find((x) => x.groupId === d.groupId && x.id === d.id);
  if (!e) return vExpense();
  const cur = e.currency;
  const payers = Array.isArray(e.payers) ? e.payers : [];
  const shares = Array.isArray(e.shares) ? e.shares : [];
  const rcp = cleanReceipt(e.receipt);
  const who = (id) => id === S.me ? `You (${esc(person(id).name)})` : esc(nm(id));
  const youFirst = (arr) => [...arr.filter((a) => a.id === S.me), ...arr.filter((a) => a.id !== S.me)];
  const prow = (a) => `<div class="person">${av(a.id)}<div class="n">${who(a.id)}${tag(a.id)}</div><div class="amt">${fmtSigned(a.amount, cur)}</div></div>`;
  const method = METHODS.find((m) => m[0] === e.input?.method)?.[1] || (rcp ? 'Items' : 'Equal');
  const dt = safeDate(e.date);
  const date = dt ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Unknown date';
  const cutoff = photoCutoff();
  const tiles = (d.photos || []).map((p, i) => {
    const inner = p.data && photoSrc(p.data) ? `<img src="${photoSrc(p.data)}" alt="Photo ${i + 1}" data-act="view-photo" data-i="${i}">`
      : p.data ? 'Could not load photo'
        : !p.loaded ? '\u2026' : photoExpired(p, cutoff) ? 'Removed after 12 months' : 'Not on this phone yet';
    return `<div class="ph-tile">${inner}</div>`;
  }).join('');
  return `<div class="page sheet"><div class="top center"><button class="icon-btn" data-act="back" aria-label="Back">${I.back}</button><h1>Expense</h1><button class="icon-btn" data-act="edit-expense" data-gid="${esc(e.groupId)}" data-id="${esc(e.id)}" aria-label="Edit expense">${I.pencil}</button></div>
    <div class="row" style="border-bottom:0"><div class="tile">${esc(e.category || '🧾')}</div><div class="mid"><b>${esc(e.desc)}</b><small>${date} \u00b7 ${esc(catName(e.category))}</small></div></div>
    <div class="hero"><span class="big">${fmt(e.amount, cur)}</span></div>
    <div class="lbl">Paid by</div>${youFirst(payers).map(prow).join('')}
    <div class="lbl">Split \u00b7 ${esc(method)}</div>${youFirst(shares).map(prow).join('')}
    ${e.note ? `<div class="lbl">Note</div><div>${esc(e.note)}</div>` : ''}
    ${e.repeat && e.repeat !== 'none' ? `<div class="lbl">Repeat</div><div>${esc(Object.hasOwn(REPEATS, e.repeat) ? REPEATS[e.repeat] : e.repeat)}</div>` : ''}
    ${tiles ? `<div class="lbl">Photos (${d.photos.length} of ${MAX_PHOTOS})</div><div class="ph-strip">${tiles}</div>` : ''}
    ${rcp ? `<button class="boxrow" style="width:100%;margin-top:12px" data-act="view-receipt" data-gid="${esc(e.groupId)}" data-id="${esc(e.id)}"><span>Receipt items (${esc(rcp.items.length)})</span><b class="pos">View</b></button>` : ''}
    <button type="button" class="btn ghost" style="margin-top:20px" data-act="dup-expense" data-gid="${esc(e.groupId)}" data-id="${esc(e.id)}">Duplicate expense</button>
  </div>`;
}
function vSplit() {
  const d = ui.draft, m = draftMembers(d);
  const ph = { exact: '0', percent: '%', shares: 'shares', adjust: '+ extra' }[d.method];
  // The list shows "You (name)" first, so your own row can't be mistaken for someone else's.
  const list = [...m.filter((id) => id === S.me), ...m.filter((id) => id !== S.me)];
  const who = (id) => id === S.me ? `You (${esc(person(id).name)})` : esc(nm(id));
  const ticked = m.filter((id) => d.inc[id] !== false).length, all = ticked === m.length, none = !ticked;
  const equal = d.method === 'equal';
  const showSplitMath = d.method === 'exact' || d.method === 'adjust' || d.payerMode === 'multi';
  const mt = ui.mathTarget;
  const curSplitVal = mt?.kind === 'x-pay' && d.payerMode === 'multi' && m.includes(mt.id) ? (d.payAmts[mt.id] ?? '')
    : mt?.kind === 'x-val' && (d.method === 'exact' || d.method === 'adjust') && m.includes(mt.id) ? (d.vals[mt.id] ?? '')
      : '';
  const splitMath = showSplitMath ? mathBarHtml('split', curSplitVal, d.currency, 's-math') : '';
  const mathTop = d.payerMode === 'multi' && equal;
  const master = equal ? `<button type="button" role="checkbox" aria-checked="${all ? 'true' : none ? 'false' : 'mixed'}" class="person master" data-act="x-all"><div class="n mut">${ticked} of ${m.length} ticked</div><span class="pick">${all ? 'Deselect all' : 'Select all'}</span><div class="check ${all ? 'on' : none ? '' : 'some'}" aria-hidden="true">${all ? '✓' : none ? '' : '–'}</div></button>` : '';
  const people = list.map((id) => equal
    ? `<button type="button" role="checkbox" aria-checked="${d.inc[id] !== false}" class="person" data-act="x-inc" data-id="${esc(id)}">${av(id)}<div class="n">${who(id)}${tag(id)}</div><div class="amt" data-share="${esc(id)}"></div><div class="check ${d.inc[id] !== false ? 'on' : ''}" aria-hidden="true">✓</div></button>`
    : `<label class="person">${av(id)}<div class="n">${who(id)}${tag(id)}<small data-share="${esc(id)}"></small></div><input class="num" data-in="x-val" data-id="${esc(id)}" value="${esc(d.vals[id] ?? '')}" placeholder="${ph}" inputmode="decimal" autocomplete="off"></label>`).join('');
  const pid = m.includes(d.payerId) ? d.payerId : S.me;
  const payerTrigger = d.payerMode === 'multi'
    ? `<span class="payer-val"><span class="av sm multi-av" aria-hidden="true">👥</span><span>Multiple people</span><span class="mut chev" aria-hidden="true">›</span></span>`
    : `<span class="payer-val">${av(pid, 'sm')}<span>${who(pid)}</span><span class="mut chev" aria-hidden="true">›</span></span>`;
  const multi = d.payerMode === 'multi'
    ? `<div class="lbl">Amounts paid</div>${list.map((id) => `<label class="person">${av(id)}<div class="n">${who(id)}${tag(id)}</div><input class="num" data-in="x-pay" data-id="${esc(id)}" value="${esc(d.payAmts[id] ?? '')}" placeholder="0" inputmode="decimal" autocomplete="off"></label>`).join('')}`
    : '';
  const help = { equal: 'Tick who shares this cost.', exact: 'Type how much each person owes.', percent: 'Type each person’s percentage. Must total 100.', shares: 'Type shares, e.g. 2 nights = 2 shares.', adjust: 'Type who owes extra. The rest is split equally.', receipt: 'Split by each item on the receipt.' }[d.method];
  const presets = d.method === 'equal' ? `<div class="chips wrap">${S.settings.presets.map((p) => `<button type="button" class="chip" data-act="x-preset" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')}
      <button type="button" class="chip" data-act="x-preset-save">+ Save as preset</button></div>` : '';
  const body = d.method === 'receipt'
    ? `<div class="card center" style="margin-top:12px"><b>Split by receipt items</b><p class="hint" style="margin:6px 0 12px">Enter items, service charge, and tax, then tap who had each item.</p><div style="display:grid;gap:8px"><button type="button" class="btn" data-act="go" data-to="#/expense/receipt">Edit items (${esc(d.receipt?.items?.length || 0)})</button>${d.receipt?.items?.length ? `<button type="button" class="btn ghost" data-act="go" data-to="#/expense/receipt/assign">Who had what</button>` : ''}</div></div>`
    : `${presets}${master}${people}<div class="hint" id="split-hint" style="margin-top:14px"></div>`;
  return `<div class="page sheet"><div class="top center"><button type="button" class="icon-btn" data-act="back" aria-label="Back">${I.back}</button><h1>Adjust split</h1><button type="button" class="act" data-act="back" ${equal && none ? 'disabled' : ''}>Done</button></div>
    <button type="button" class="boxrow payer-row" data-act="payer-open"><span class="mut">Paid by</span>${payerTrigger}</button>
    ${multi}<div class="hint err" id="pay-hint" style="margin-top:6px"></div>${mathTop ? splitMath : ''}
    <div class="lbl">Split method</div><div class="seg" role="group" aria-label="Split method">${METHODS.map(([k, label]) => `<button type="button" class="${d.method === k ? 'on' : ''}" aria-pressed="${d.method === k}" data-act="x-method" data-m="${k}">${label}</button>`).join('')}</div>
    <div class="hint" style="margin:10px 0 2px">${help}</div>${showSplitMath && !mathTop ? splitMath : ''}
    ${body}
    ${ui.payerSheet ? vPayerSheet(d) : ''}</div>`;
}
function vPayerSheet(d) {
  const m = draftMembers(d);
  const list = [...m.filter((id) => id === S.me), ...m.filter((id) => id !== S.me)];
  const pid = m.includes(d.payerId) ? d.payerId : S.me;
  const who = (id) => id === S.me ? `You (${esc(person(id).name)})` : esc(nm(id));
  const multi = d.payerMode === 'multi';
  const rows = list.map((id) => {
    const sel = !multi && pid === id;
    return `<button type="button" class="person payer-opt" data-act="payer-pick" data-id="${esc(id)}" aria-pressed="${sel}" ${sel ? 'autofocus' : ''}>${av(id)}<div class="n">${who(id)}${tag(id)}</div>${sel ? '<span class="payer-check" aria-hidden="true">✓</span>' : ''}</button>`;
  }).join('');
  return `<dialog id="payer-sheet" class="psheet" data-modal="payer" closedby="any" aria-labelledby="payer-sheet-title">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="payer-sheet-title">Who paid?</h1><button type="button" class="act" data-act="payer-close" style="color:var(--muted)">Cancel</button></div>
    <div class="payer-list">${rows}
      <button type="button" class="person payer-opt" data-act="payer-pick" data-id="*" aria-pressed="${multi}" ${multi ? 'autofocus' : ''}>
        <div class="av multi-av" aria-hidden="true">👥</div>
        <div class="n">Multiple people<small>Enter how much each person paid</small></div>
        ${multi ? '<span class="payer-check" aria-hidden="true">✓</span>' : '<span class="mut chev" aria-hidden="true">›</span>'}
      </button>
    </div>
  </dialog>`;
}
function refreshSplit() {
  const d = ui.draft;
  if (!d || d.type !== 'expense' || !location.hash.startsWith('#/expense') || location.hash.includes('/view') || !group(d.groupId)) return;
  const c = draftCalc(d);
  updateMathUi('x-math', d.amountStr, d.currency);
  if (document.getElementById('s-math-val')) {
    const el = resolveMathInput('split');
    updateMathUi('s-math', el ? el.value : '', d.currency);
  }
  document.querySelectorAll('[data-share]').forEach((el) => {
    const s = c.shares.find((x) => x.id === el.dataset.share);
    el.textContent = s && !c.err && !c.mathErr ? fmt(s.amount, c.cur) : d.method === 'equal' && d.inc[el.dataset.share] === false ? '–' : '';
  });
  const sh = document.getElementById('split-hint');
  if (sh) {
    sh.textContent = c.mathErr || (!c.amount ? 'Enter the amount on the previous screen first.' : c.err || `Total ${fmt(c.amount, c.cur)} · nothing left to assign`);
    sh.classList.toggle('err', c.mathErr ? !c.mathIncomplete : (!!c.err && !!c.amount));
  }
  const ph = document.getElementById('pay-hint');
  if (ph) {
    const pmsg = d.payerMode === 'multi' && c.mathErr ? c.mathErr : (c.amount ? c.payErr : '');
    ph.textContent = pmsg;
    ph.classList.toggle('err', d.payerMode === 'multi' && c.mathErr ? !c.mathIncomplete : !!pmsg);
  }
  const xh = document.getElementById('x-hint');
  if (xh) { const h = expenseHint(d); xh.textContent = h.text; xh.classList.toggle('err', h.err); }
}

// Receipt
// Split by receipt items. d.receipt = { items: [{ id, name, qty, amount, who: [ids] }], service, tax, tax_label,
// discount, rounding, total, unclear: [lines] }. The Rust core checks it adds up and works out each share
// (service, tax and discount in proportion to what each person had). Saved on the expense as `receipt`.
const money = (str, cur) => { const r = parseAmount(String(str ?? ''), CUR[cur] ?? 2); return r.ok ? r.data : null; };
const emptyReceipt = () => ({ items: [], service: 0, tax: 0, tax_label: '', discount: 0, rounding: 0, total: 0, autoTotal: true, unclear: [] });
function syncReceiptAutoTotal(r) {
  if (!r?.autoTotal) return;
  const cr = receiptCheck(receiptDoc(r));
  if (cr.ok) r.total = Math.max(0, cr.data.expected_total || 0);
}
const receiptDoc = (r) => {
  const clean = cleanReceipt(r);
  if (!clean) return { v: 1, items: [], service: 0, tax: 0, tax_label: '', discount: 0, rounding: 0, total: 0 };
  return { v: 1, items: clean.items.map(({ id, name, qty, amount, who }) => ({ id, name, qty, amount, who: [...who] })),
    service: clean.service, tax: clean.tax, tax_label: clean.tax_label || '', discount: clean.discount, rounding: clean.rounding, total: clean.total };
};
/** Best guess for one unclear line: the parser on that line alone, else its letters as the name. */
function parseReceiptGuess(raw, cur) {
  const r = parseReceiptText(raw, CUR[cur] ?? 2), it = r.ok && r.data.receipt.items[0];
  if (it) return { name: it.name, qty: it.qty, amount: it.amount };
  const words = raw.split(/\s+/), amt = [...words].reverse().map((w) => money(w.replace(/[Oo]/g, '0').replace(/[lI]/g, '1'), cur)).find((x) => x);
  return { name: raw.replace(/[0-9.,]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60), qty: 1, amount: amt || 0 };
}
const rItemId = () => `i${uid().slice(0, 8)}`;
/** Show "diff:…" and "unassigned:…" from the Rust core in words. */
function receiptErr(err, d) {
  const [k, v] = err.split(':');
  if (k === 'diff') return +v > 0 ? `Receipt: ${fmt(+v, d.currency)} is missing` : `Receipt: ${fmt(-v, d.currency)} too much`;
  if (k === 'unassigned') { const it = d.receipt.items.find((i) => i.id === v); return `“${it?.name || 'An item'}” has nobody yet`; }
  return err;
}
/** Each line of the receipt in the scan result becomes the draft's receipt; the photo is kept as a photo too. */
function useReceipt(d, parsed) {
  const r = parsed.receipt;
  d.receipt = { ...emptyReceipt(), ...r, items: r.items.map((i) => ({ ...i, id: rItemId(), who: [] })), unclear: parsed.unclear || [],
    autoTotal: !!parsed.total_guessed, guessed: !!parsed.total_guessed, printedSub: parsed.printed_subtotal ?? null, fixed: parsed.corrected || 0, derived: !!parsed.derived, totalQty: parsed.total_qty ?? null };
}
function rBanner(d) {
  const r = d.receipt, cur = d.currency;
  const nUnclear = r.unclear.length ? ` ${r.unclear.length} line${r.unclear.length === 1 ? ' was' : 's were'} not clear: check below.` : '';
  if (!r.items.length) return `<div class="banner warn">No items yet.${nUnclear || ' Add them with “+ Add item”.'}</div>`;
  const res = receiptCheck(receiptDoc(r));
  if (!res.ok) return `<div class="banner warn">${esc(res.error || 'Receipt is invalid.')}</div>`;
  const c = res.data;
  // The reader can misread digits so that the sums still match: then the printed subtotal or a missing total gives it away.
  const derivedNote = r.derived ? ' Service and tax were worked out from the total: check them.' : '';
  const qtySum = r.items.reduce((a, i) => a + (i.qty || 1), 0);
  const qtyNote = r.totalQty != null && r.totalQty !== qtySum ? ` The receipt says ${r.totalQty} items, we found ${qtySum}.` : '';
  const fixedNote = qtyNote + (r.derived ? derivedNote : '') + (r.fixed ? ` ${r.fixed} price${r.fixed === 1 ? ' was' : 's were'} repaired using the receipt's subtotal: check them against the photo.` : '');
  if (r.guessed) return `<div class="banner warn">Could not read the total. Check “Total on receipt” against the photo.${nUnclear}</div>`;
  if (r.printedSub != null && r.printedSub !== c.subtotal) return `<div class="banner warn">Items come to ${fmt(c.subtotal, cur)}, but the receipt says subtotal ${fmt(r.printedSub, cur)}. Check the items.${fixedNote}${nUnclear}</div>`;
  if (c.diff === 0) return fixedNote ? `<div class="banner warn">Items add up, but${fixedNote}</div>` : `<div class="banner ok">Items add up to the receipt total. Tap an item to fix it.</div>`;
  return `<div class="banner warn">${c.diff > 0 ? `${fmt(c.diff, cur)} is missing.` : `${fmt(-c.diff, cur)} too much.`}${nUnclear || ' Check the items and the total.'}</div>`;
}
function vReceipt() {
  const d = ui.draft, r = d.receipt, cur = d.currency;
  const res = receiptCheck(receiptDoc(r));
  const c = res.ok ? res.data : null;
  const ok = res.ok && r.items.length && c.diff === 0;
  const matchBtn = c && r.items.length && c.diff !== 0 && c.expected_total >= 0
    ? `<button type="button" class="chip" style="margin-top:8px" data-act="r-match-total">Match items total (${fmt(c.expected_total, cur)})</button>`
    : '';
  const each = (i) => (i.qty > 1 && i.amount % i.qty === 0 ? `${i.qty} × ${fmt(i.amount / i.qty, cur)}` : i.qty > 1 ? `${i.qty} items` : '');
  const items = r.items.map((i, k) => `<button class="ritem" data-act="r-edit" data-i="${k}"><span class="mid"><b>${esc(i.name)}</b>${each(i) ? `<small>${esc(each(i))}</small>` : ''}</span><b>${fmt(i.amount, cur)}</b><span class="mut" aria-hidden="true">✎</span></button>`).join('');
  const unclear = r.unclear.length ? `<div class="unclear"><div class="lbl" style="margin:0 0 6px">Not clear (${r.unclear.length})</div>
    ${r.unclear.map((l, k) => `<div class="uline"><code>${esc(l)}</code><button class="chip" data-act="r-edit" data-u="${k}">Add as item</button><button class="chip" data-act="r-drop" data-u="${k}" aria-label="Ignore this line">✕</button></div>`).join('')}</div>` : '';
  const line = (label, v, cls = '') => `<div class="rtl ${cls}"><span>${esc(label)}</span><span>${v === null ? '—' : fmt(v, cur)}</span></div>`;
  const totals = `<button class="rtot" data-act="r-totals"><span class="edit">Edit</span>${line('Items', c ? c.subtotal : null)}${r.service ? line('Service', r.service) : ''}${r.tax ? line(r.tax_label || 'Tax', r.tax) : ''}
    ${r.discount ? line('Discount', -r.discount) : ''}${r.rounding ? line('Rounding', r.rounding) : ''}${line('Total on receipt', r.total, 'big')}</button>`;
  return `<div class="page sheet"><div class="top center"><button class="icon-btn" data-act="back" aria-label="Back">${I.back}</button><h1>Check items</h1><span class="mut" style="font-size:13px">1 of 2</span></div>
    ${rBanner(d)}${matchBtn}
    <div class="lbl">Items</div>${items}
    <button class="chip" style="margin-top:10px" data-act="r-edit" data-i="-1">+ Add item</button>
    ${unclear}${totals}
    <div class="bottom">${ok ? '' : '<div class="hint">Next turns on when the receipt adds up.</div>'}<button class="btn" data-act="go" data-to="#/expense/receipt/assign" ${ok ? '' : 'disabled'}>Next: who had what</button></div>
    ${ui.rs ? vReceiptSheet() : ''}</div>`;
}
const SVC_PRESETS = ['0', '5', '7', '10'];
const TAX_PRESETS = [['0', ''], ['10', 'PB1 10%'], ['11', 'PPN 11%'], ['12', 'PPN 12%']];
const normPct = (s) => String(s ?? '').trim().replace(/\s+/g, '');
function vReceiptSheet() {
  const s = ui.rs, d = ui.draft, cur = d.currency;
  const f = (k, label, ph = '', mode = 'decimal', auto = false) => `<label class="rf"><span>${label}</span><input class="input" id="rs-${k}" data-in="rs" data-k="${k}" value="${esc(s[k] ?? '')}" placeholder="${ph}" inputmode="${mode}" autocomplete="off"${auto ? ' autofocus' : ''}></label>`;
  let body, title, btns;
  if (s.k === 'item') {
    title = s.i >= 0 ? 'Edit item' : 'Add item';
    const addAnother = s.i < 0 && s.u < 0 ? '<button type="button" class="btn ghost" data-act="r-save-next">Save &amp; add another</button>' : '';
    body = `${s.raw ? `<div class="unclear" style="margin:0"><small class="mut">Read from receipt</small><code>${esc(s.raw)}</code></div>` : ''}
      <label class="rf"><span>Item name</span><input class="input" id="rs-name" data-in="rs" data-k="name" value="${esc(s.name)}" maxlength="60" autocomplete="off" autofocus></label>
      <div class="rgrid">${f('qty', 'Qty', '1', 'numeric')}${f('unit', 'Price each', '0')}</div>
      ${f('line', 'Line total', '0')}
      <div class="hint" style="text-align:left">Qty × price fills the line total. If the receipt shows a different line total, type it.</div>
      ${s.i >= 0 ? '<button type="button" class="btn danger" data-act="r-del-item">Delete item</button>' : ''}`;
    btns = `<button type="button" class="btn" data-act="r-save-item">Save</button>${addAnother}`;
  } else {
    title = 'Service, tax and total';
    const v = totalsValues(s, d);
    const svcNorm = normPct(s.service), taxNorm = normPct(s.tax);
    const svcChips = SVC_PRESETS.map((p) => {
      const on = svcNorm === `${p}%` || (p === '0' && !svcNorm);
      return `<button type="button" class="chip${on ? ' pri' : ''}" data-act="r-svc-preset" data-pct="${p}" aria-pressed="${on}">${p}%</button>`;
    }).join('');
    const taxChips = TAX_PRESETS.map(([p, lbl]) => {
      const on = taxNorm === `${p}%` || (p === '0' && !taxNorm);
      return `<button type="button" class="chip${on ? ' pri' : ''}" data-act="r-tax-preset" data-pct="${p}" data-lbl="${esc(lbl)}" aria-pressed="${on}">${lbl || '0%'}</button>`;
    }).join('');
    body = `<button type="button" role="switch" aria-checked="${!!s.taxInc}" id="rs-tax-inc" class="rs-switch-row" data-act="r-tax-inc">
        <div><b>Prices already include tax &amp; service</b><small>Sets extra service and tax to ${fmt(0, cur)}</small></div>
        <div class="switch${s.taxInc ? ' on' : ''}" aria-hidden="true"></div>
      </button>
      <div id="rs-tax-presets" class="rs-group"${s.taxInc ? ' hidden' : ''}>
        <div class="rs-lbl-row"><label for="rs-service">Service charge (of items)</label><b id="rs-svc-amt">${v.service === null ? 'Check' : fmt(v.service, cur)}</b></div>
        <div class="rs-chips" role="group" aria-label="Service charge presets">${svcChips}</div>
        <input class="input" id="rs-service" data-in="rs" data-k="service" value="${esc(s.service ?? '')}" placeholder="e.g. 5%, 7.5%, or 12500" inputmode="text" autocomplete="off">
        <div class="rs-lbl-row"><label for="rs-tax" id="rs-tax-lbl">${esc(s.tax_label || 'Tax (on items + service)')}</label><b id="rs-tax-amt">${v.tax === null ? 'Check' : fmt(v.tax, cur)}</b></div>
        <div class="rs-chips" role="group" aria-label="Tax presets">${taxChips}</div>
        <input class="input" id="rs-tax" data-in="rs" data-k="tax" value="${esc(s.tax ?? '')}" placeholder="e.g. 10% or 18900" inputmode="text" autocomplete="off">
      </div>
      <div class="rgrid">${f('discount', 'Discount', '0 or 10%', 'text')}${f('rounding', 'Rounding', '0 or -200', 'text')}</div>
      ${f('total', 'Total on receipt', '0', 'decimal')}
      <div class="hint" id="rs-check" role="status" aria-live="polite" style="text-align:left">${esc(totalsCheck(s, d, v))}</div>`;
    btns = `<button type="button" class="btn" data-act="r-save-totals">Save</button>`;
  }
  return `<dialog id="receipt-sheet" class="psheet form-sheet" data-modal="receipt" closedby="any" aria-labelledby="receipt-sheet-title">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="receipt-sheet-title">${title}</h1><button type="button" class="act" data-act="r-close" style="color:var(--muted)">Cancel</button></div>
    ${body}${btns}</dialog>`;
}
function totalsValues(s, d) {
  const cur = d.currency, sub = d.receipt.items.reduce((a, i) => a + i.amount, 0);
  const parseMoney = (x) => money(x, cur);
  const service = s.taxInc ? 0 : parseReceiptCharge(s.service, sub, { parseMoney });
  const tax = s.taxInc ? 0 : parseReceiptCharge(s.tax, sub + (service || 0), { parseMoney });
  const discount = parseReceiptCharge(s.discount, sub, { parseMoney });
  const rounding = parseReceiptCharge(s.rounding, 0, { parseMoney, allowNeg: true });
  const rawTotal = String(s.total ?? '').trim();
  const totalRawEmpty = !rawTotal;
  return { sub, service, tax, discount, rounding, total: totalRawEmpty ? null : parseMoney(rawTotal), totalRawEmpty };
}
function totalsCheck(s, d, v = totalsValues(s, d)) {
  const cur = d.currency;
  if ([v.service, v.tax, v.discount, v.rounding].some((x) => x === null) || (!v.totalRawEmpty && v.total === null)) {
    return 'Check the numbers. Use a % (e.g. 7.5%) or a flat amount.';
  }
  const exp = Math.max(0, v.sub + v.service + v.tax - v.discount + v.rounding);
  const tot = v.totalRawEmpty ? exp : v.total;
  const diff = tot - exp;
  if (s.taxInc && diff === 0) {
    return `Service and tax included in item prices.${v.discount || v.rounding ? ' Discount/rounding applied.' : ''} Total ${fmt(exp, cur)}.`;
  }
  return diff === 0 ? `Items ${fmt(v.sub, cur)} + service + tax = ${fmt(exp, cur)}. Adds up.` : `Items and charges make ${fmt(exp, cur)}: ${fmt(Math.abs(diff), cur)} ${diff > 0 ? 'missing' : 'too much'}.`;
}
function refreshReceiptTotalsSheet() {
  const s = ui.rs, d = ui.draft;
  if (!s || s.k !== 'totals' || !d?.receipt) return;
  const cur = d.currency;
  const v = totalsValues(s, d);
  const swBtn = document.getElementById('rs-tax-inc');
  if (swBtn) {
    swBtn.setAttribute('aria-checked', String(!!s.taxInc));
    swBtn.querySelector('.switch')?.classList.toggle('on', !!s.taxInc);
  }
  const grp = document.getElementById('rs-tax-presets');
  if (grp) grp.hidden = !!s.taxInc;

  const svcNorm = normPct(s.service), taxNorm = normPct(s.tax);
  for (const b of document.querySelectorAll('[data-act="r-svc-preset"]')) {
    const on = svcNorm === `${b.dataset.pct}%` || (b.dataset.pct === '0' && !svcNorm);
    b.classList.toggle('pri', on);
    b.setAttribute('aria-pressed', String(on));
  }
  for (const b of document.querySelectorAll('[data-act="r-tax-preset"]')) {
    const on = taxNorm === `${b.dataset.pct}%` || (b.dataset.pct === '0' && !taxNorm);
    b.classList.toggle('pri', on);
    b.setAttribute('aria-pressed', String(on));
  }
  const svcAmt = document.getElementById('rs-svc-amt');
  if (svcAmt) svcAmt.textContent = v.service === null ? 'Check' : fmt(v.service, cur);
  const taxAmt = document.getElementById('rs-tax-amt');
  if (taxAmt) taxAmt.textContent = v.tax === null ? 'Check' : fmt(v.tax, cur);
  const taxLbl = document.getElementById('rs-tax-lbl');
  if (taxLbl) taxLbl.textContent = s.tax_label || 'Tax (on items + service)';

  const badCharges = [v.service, v.tax, v.discount, v.rounding].some((x) => x === null);
  if (!s.totalEdited && !badCharges) {
    const exp = Math.max(0, v.sub + v.service + v.tax - v.discount + v.rounding);
    s.total = exp ? toInput(exp, cur) : '';
    const totEl = document.getElementById('rs-total');
    if (totEl) totEl.value = s.total;
    v.total = exp;
    v.totalRawEmpty = !s.total;
  }
  const chk = document.getElementById('rs-check');
  if (chk) chk.textContent = totalsCheck(s, d, v);
}
function vReceiptAssign() {
  const d = ui.draft, r = d.receipt, cur = d.currency, m = draftMembers(d);
  const items = Array.isArray(r?.items) ? r.items : [];
  const list = [...m.filter((id) => id === S.me), ...m.filter((id) => id !== S.me)];
  const short = (id) => (id === S.me ? 'You' : esc(person(id).name));
  const rows = items.map((i, k) => {
    const who = Array.isArray(i.who) ? i.who : [];
    const all = list.every((id) => who.includes(id));
    return `<div class="rassign"><div class="rhead"><b>${esc(i.name)}${i.qty > 1 ? ` ×${i.qty}` : ''}</b><b>${fmt(i.amount, cur)}</b></div><div class="chips wrap" style="margin:6px 0 0">
      ${list.map((id) => `<button class="chip pchip ${who.includes(id) ? 'on' : ''}" aria-pressed="${who.includes(id)}" data-act="r-who" data-i="${k}" data-id="${esc(id)}">${short(id)}</button>`).join('')}
      <button class="chip pchip ${all ? 'on' : ''}" aria-pressed="${all}" data-act="r-who-all" data-i="${k}">All</button>
      ${who.length > 1 ? '<span class="mut" style="font-size:12px;align-self:center">shared</span>' : ''}</div></div>`;
  }).join('');
  const s = receiptSplit(receiptDoc(r));
  const missing = items.filter((i) => !Array.isArray(i.who) || !i.who.length).length;
  const assignBar = items.length
    ? `<div class="rassign-bar"><span class="mut" style="font-size:12.5px">${missing ? `${missing} ${missing === 1 ? 'item' : 'items'} unassigned` : 'All items assigned'}</span><button type="button" class="chip pri" data-act="r-assign-rem"${missing ? '' : ' disabled'}>Split remaining equally</button></div>`
    : '';
  const sums = s.ok ? `<div class="rsums">${s.data.map((a) => `<span>${short(a.id)}<b>${fmt(a.amount, cur)}</b></span>`).join('')}</div>
      <div class="hint" style="text-align:left">Service and tax are shared in proportion to what each person had.</div>`
    : `<div class="hint err">${missing ? `${missing} item${missing === 1 ? ' has' : 's have'} nobody yet.` : esc(receiptErr(s.error, d))}</div>`;
  return `<div class="page sheet"><div class="top center"><button class="icon-btn" data-act="back" aria-label="Back">${I.back}</button><h1>Who had what</h1><span class="mut" style="font-size:13px">2 of 2</span></div>
    <div class="hint" style="text-align:left;margin-top:4px">Tap names on each item. Tick more than one to share it equally.</div>
    ${assignBar}${rows}<div style="height:150px"></div>
    <div class="bottom rbottom">${sums}<button class="btn" data-act="r-use" ${s.ok ? '' : 'disabled'}>Use this split</button></div></div>`;
}
function vScanSheet() {
  return `<dialog id="scan-sheet" class="psheet" data-modal="scan" closedby="any" aria-labelledby="scan-sheet-title">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="scan-sheet-title">Scan receipt</h1><button type="button" class="act" data-act="scan-close" style="color:var(--muted)">Cancel</button></div>
    <label class="srow">📷 Take photo<input type="file" accept="image/*" capture="environment" data-receipt="1" hidden></label>
    <label class="srow">🖼️ Choose from gallery<input type="file" accept="image/*" data-receipt="1" hidden></label>
    <button type="button" class="srow" data-act="r-type">⌨️ Type the items instead</button>
    <div class="hint" style="text-align:left">Read on this phone: the photo is not sent anywhere. The first scan downloads the reader once (about 5 MB, Wi-Fi recommended). Works offline after that.</div></dialog>`;
}
const CROP_CORNERS = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
function closeCrop() {
  if (ui.crop?.url) { try { URL.revokeObjectURL(ui.crop.url); } catch {} }
  ui.crop = null;
}
function announceCrop(msg) {
  const el = document.getElementById('crop-live');
  if (!el) return;
  el.textContent = '';
  setTimeout(() => { if (el.isConnected) el.textContent = msg; }, 10);
}
function vCropSheet() {
  const c = ui.crop;
  if (!c) return '';
  const stage = c.loading
    ? `<div class="hint" style="margin:auto">Loading photo…</div>`
    : `<div id="crop-stage" class="crop-stage">
        <canvas id="crop-canvas"></canvas>
        <svg class="crop-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          <path id="crop-mask" fill="rgba(0,0,0,0.52)" fill-rule="evenodd" d=""></path>
          <polygon id="crop-poly" fill="none" stroke="var(--accent)" stroke-width="6" vector-effect="non-scaling-stroke"></polygon>
          <line id="crop-g1" stroke="var(--accent)" stroke-opacity="0.45" stroke-width="1.5" stroke-dasharray="6 6" vector-effect="non-scaling-stroke"></line>
          <line id="crop-g2" stroke="var(--accent)" stroke-opacity="0.45" stroke-width="1.5" stroke-dasharray="6 6" vector-effect="non-scaling-stroke"></line>
        </svg>
        ${CROP_CORNERS.map((lbl, i) => `<button type="button" class="crop-handle" data-corner="${i}" aria-label="${lbl} corner. Drag or use arrow keys to adjust."><span class="crop-ring" aria-hidden="true"></span></button>`).join('')}
      </div>`;
  return `<dialog id="crop-sheet" class="crop-sheet" data-modal="crop" closedby="any" aria-labelledby="crop-sheet-title">
    <div class="top"><button type="button" class="act" data-act="crop-cancel" style="color:var(--muted)">Cancel</button><h1 id="crop-sheet-title">Adjust receipt</h1><button type="button" class="act" data-act="crop-reset"${c.loading ? ' disabled' : ''}>Reset</button></div>
    <div id="crop-stage-wrap" class="crop-stage-wrap">${stage}</div>
    <div class="crop-meta"><span id="crop-hint">${esc(c.hint)}</span><span id="crop-rot">${c.rotation}°</span></div>
    <div class="crop-tools" role="group" aria-label="Receipt framing tools">
      <button type="button" class="chip" data-act="crop-rotate"${c.loading ? ' disabled' : ''}>Rotate 90°</button>
      <button type="button" class="chip" data-act="crop-auto"${c.loading ? ' disabled' : ''}>Auto</button>
      <button type="button" class="chip" data-act="crop-full"${c.loading ? ' disabled' : ''}>Full</button>
    </div>
    <button type="button" class="btn" data-act="crop-scan"${c.loading ? ' disabled' : ''} autofocus>Scan receipt</button>
    <div id="crop-live" class="visually-hidden" aria-live="polite"></div>
  </dialog>`;
}
function drawCropCanvas() {
  const c = ui.crop;
  const wrap = document.getElementById('crop-stage-wrap');
  const stage = document.getElementById('crop-stage');
  const canvas = document.getElementById('crop-canvas');
  if (!c?.img || !wrap || !stage || !canvas) return;
  const rot = ((c.rotation % 360) + 360) % 360;
  const swapped = rot === 90 || rot === 270;
  const rawW = swapped ? c.img.height : c.img.width;
  const rawH = swapped ? c.img.width : c.img.height;
  const prevScale = Math.min(1, 960 / Math.max(1, rawW, rawH));
  canvas.width = Math.max(1, Math.round(rawW * prevScale));
  canvas.height = Math.max(1, Math.round(rawH * prevScale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  const dw = c.img.width * prevScale, dh = c.img.height * prevScale;
  ctx.drawImage(c.img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
  const availW = Math.max(120, wrap.clientWidth - 44);
  const availH = Math.max(120, wrap.clientHeight - 44);
  const fit = Math.min(availW / canvas.width, availH / canvas.height);
  stage.style.width = `${Math.max(80, Math.floor(canvas.width * fit))}px`;
  stage.style.height = `${Math.max(80, Math.floor(canvas.height * fit))}px`;
}
function syncCropOverlay() {
  const c = ui.crop;
  const stage = document.getElementById('crop-stage');
  if (!c || !stage) return;
  const q = c.corners;
  const poly = document.getElementById('crop-poly');
  const mask = document.getElementById('crop-mask');
  const g1 = document.getElementById('crop-g1');
  const g2 = document.getElementById('crop-g2');
  const fmtPt = (p) => `${(p.x * 1000).toFixed(1)},${(p.y * 1000).toFixed(1)}`;
  if (poly) poly.setAttribute('points', q.map(fmtPt).join(' '));
  if (mask) mask.setAttribute('d', `M0,0 H1000 V1000 H0 Z M${fmtPt(q[0])} L${fmtPt(q[1])} L${fmtPt(q[2])} L${fmtPt(q[3])} Z`);
  const lerp = (a, b, t) => ({ x: (a.x + (b.x - a.x) * t) * 1000, y: (a.y + (b.y - a.y) * t) * 1000 });
  if (g1) {
    const l = lerp(q[0], q[3], 1 / 3), r = lerp(q[1], q[2], 1 / 3);
    g1.setAttribute('x1', l.x); g1.setAttribute('y1', l.y); g1.setAttribute('x2', r.x); g1.setAttribute('y2', r.y);
  }
  if (g2) {
    const l = lerp(q[0], q[3], 2 / 3), r = lerp(q[1], q[2], 2 / 3);
    g2.setAttribute('x1', l.x); g2.setAttribute('y1', l.y); g2.setAttribute('x2', r.x); g2.setAttribute('y2', r.y);
  }
  stage.querySelectorAll('.crop-handle').forEach((h) => {
    const i = Number(h.dataset.corner);
    h.style.left = `${(q[i].x * 100).toFixed(2)}%`;
    h.style.top = `${(q[i].y * 100).toFixed(2)}%`;
  });
  const hint = document.getElementById('crop-hint'); if (hint) hint.textContent = c.hint;
  const rot = document.getElementById('crop-rot'); if (rot) rot.textContent = `${c.rotation}°`;
}
function mountCropStage() {
  const stage = document.getElementById('crop-stage');
  if (!ui.crop?.img || !stage) return;
  drawCropCanvas();
  syncCropOverlay();
  stage.querySelectorAll('.crop-handle').forEach((h) => {
    const idx = Number(h.dataset.corner);
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !ui.crop) return;
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      h.classList.add('dragging');
    });
    h.addEventListener('pointermove', (e) => {
      if (!h.hasPointerCapture(e.pointerId) || !ui.crop) return;
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const next = clampQuadCorner(ui.crop.corners, idx, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      if (next !== ui.crop.corners) {
        ui.crop.corners = next;
        ui.crop.hint = 'Custom crop active.';
        syncCropOverlay();
      }
    });
    const endDrag = () => {
      if (!h.classList.contains('dragging')) return;
      h.classList.remove('dragging');
      announceCrop(`${CROP_CORNERS[idx]} corner adjusted.`);
    };
    h.addEventListener('lostpointercapture', endDrag);
    h.addEventListener('pointercancel', endDrag);
    h.addEventListener('keydown', (e) => {
      if (!ui.crop) return;
      const step = e.shiftKey ? 0.05 : 0.015;
      let dx = 0, dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;
      e.preventDefault();
      const cur = ui.crop.corners[idx];
      const next = clampQuadCorner(ui.crop.corners, idx, cur.x + dx, cur.y + dy);
      if (next !== ui.crop.corners) {
        ui.crop.corners = next;
        ui.crop.hint = 'Custom crop active.';
        syncCropOverlay();
        announceCrop(`${CROP_CORNERS[idx]} corner moved.`);
      }
    });
  });
}
async function openCropPreview(file) {
  if (!file || !ui.draft) return;
  closeCrop();
  ui.scanSheet = false;
  const url = URL.createObjectURL(file);
  const full = fullReceiptQuad();
  ui.crop = { file, url, img: null, rotation: 0, corners: full, autoCorners: full.map((p) => ({ ...p })), autoFound: false, loading: true, hint: 'Loading photo…' };
  render();
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const { detectReceiptQuad } = await import('./ocr.js');
    if (!ui.crop || ui.crop.url !== url) { try { URL.revokeObjectURL(url); } catch {} return; }
    const det = detectReceiptQuad(img);
    ui.crop.img = img;
    ui.crop.loading = false;
    ui.crop.corners = det.corners.map((p) => ({ ...p }));
    ui.crop.autoCorners = det.corners.map((p) => ({ ...p }));
    ui.crop.autoFound = det.found;
    ui.crop.hint = det.found ? 'Receipt edges found. Drag corners if needed.' : 'Drag corners to trim background, or tap Scan receipt.';
    render();
  } catch (e) {
    console.warn('crop open failed', e);
    if (ui.crop?.url === url) { closeCrop(); render(); }
    toast('Could not open that photo. Try another image or type the items.');
  }
}
const vScanning = () => `<div class="backdrop solid"></div><div class="rsheet" role="status" aria-live="polite"><h1 style="font-size:18px">Scan receipt</h1>
  <div class="hint" id="scan-l" style="text-align:left">${esc(ui.scan.label)}</div><div class="track"><span id="scan-p" style="width:${Math.round(ui.scan.p * 100)}%"></span></div></div>`;
async function scanFile(file, cropOpts = null) {
  const d = ui.draft;
  if (!d) return;
  ui.scanSheet = false; ui.scan = { p: 0.05, label: 'Straightening photo…' }; render();
  const show = (p, label) => {
    ui.scan = { p, label };
    const bar = document.getElementById('scan-p'), l = document.getElementById('scan-l');
    if (bar) { bar.style.width = `${Math.round(p * 100)}%`; l.textContent = label; } else render();
  };
  try {
    const { readOnPhone, renderCroppedReceipt } = await import('./ocr.js');
    const cropped = cropOpts?.img ? renderCroppedReceipt(cropOpts.img, { rotation: cropOpts.rotation || 0, quad: cropOpts.quad || null }) : null;
    const parsed = await readOnPhone(cropped || file, CUR[d.currency] ?? 2, show);
    if (ui.draft !== d) return;
    useReceipt(d, parsed);
    if (d.photos.length < MAX_PHOTOS) {
      try { d.photos.push({ id: null, at: nowIso(), data: await compressImage(cropped || file), loaded: true, isNew: true }); }
      catch { try { d.photos.push({ id: null, at: nowIso(), data: await compressImage(file), loaded: true, isNew: true }); } catch { /* the receipt still works without the photo */ } }
    }
    ui.scan = null;
    go('#/expense/receipt');
  } catch (e) {
    console.warn('scan failed', e);
    ui.scan = null; render();
    toast(navigator.onLine ? 'Could not read that photo. Try again in good light, or type the items.' : 'The first scan needs internet to get the reader. Or type the items.');
  }
}

// Photos
// In a form, d.photos = [{ id, at, data, loaded, isNew }]: up to 3, saved as photos: [{ id, at }].
const draftPhotos = (row) => photoList(row || {}).map((p) => ({ ...p, data: null, loaded: false }));
/** Load the pictures of the item being edited: this phone's copy, else Firebase (unless removed after 12 months). */
async function loadDraftPhotos(gid) {
  const d = ui.draft, cutoff = photoCutoff();
  for (const p of d.photos) {
    let data = await photoGet(p.id);
    if (!data && !photoExpired(p, cutoff)) data = await fetchPhoto(gid, p.id);
    if (ui.draft !== d) return; // the form was closed meanwhile
    p.data = data || null; p.loaded = true;
  }
  if (d.photos.length) render();
}
function photoStrip(d, help = '') {
  const cutoff = photoCutoff();
  const tiles = d.photos.map((p, i) => {
    const inner = p.data && photoSrc(p.data) ? `<img src="${photoSrc(p.data)}" alt="Photo ${i + 1}" data-act="view-photo" data-i="${i}">`
      : p.data ? 'Could not load photo'
        : !p.loaded ? '…' : photoExpired(p, cutoff) ? 'Removed after 12 months' : 'Not on this phone yet';
    return `<div class="ph-tile">${inner}<button class="ph-x" data-act="photo-remove" data-i="${i}" aria-label="Remove photo ${i + 1}">×</button></div>`;
  }).join('');
  const add = d.photos.length < MAX_PHOTOS
    ? `<label class="ph-tile ph-add" aria-label="Add photo">📷<span>Add</span><input type="file" id="x-photo-file" accept="image/*" hidden></label>` : '';
  const note = d.photos.length >= MAX_PHOTOS ? `${MAX_PHOTOS} of ${MAX_PHOTOS}: remove one to add another.` : help;
  return `<div class="lbl">Photos (${d.photos.length} of ${MAX_PHOTOS})</div><div class="ph-strip">${tiles}${add}</div>
    ${note ? `<div class="hint" style="text-align:left;margin-top:8px">${esc(note)}</div>` : ''}`;
}
/** Save the form's photos on this phone. Returns the item's new list and the IDs to delete online. */
async function savePhotos(d, before) {
  const photos = [];
  for (const p of d.photos) {
    if (p.isNew) {
      const id = uid();
      await photoPut(id, p.data);
      markLocalPhoto(d.groupId, id);
      p.id = id; p.isNew = false; photos.push({ id, at: p.at });
    } else photos.push({ id: p.id, at: p.at });
  }
  const removed = photoList(before || {}).filter((p) => !photos.some((x) => x.id === p.id)).map((p) => p.id);
  for (const id of removed) await photoDel(id);
  return { photos, removed };
}
/** An item was deleted: its photos go too, on this phone and online. */
async function dropPhotos(row) {
  const ids = photoList(row).map((p) => p.id);
  for (const id of ids) await photoDel(id);
  deletePhotos(row.groupId, ids);
  row.photos = [];
}
const photoMark = (r) => {
  const ps = photoList(r);
  if (!ps.length) return '';
  const cutoff = photoCutoff();
  return ps.every((p) => photoExpired(p, cutoff)) ? ' · photo removed (12+ months)' : ` · 📷${ps.length > 1 ? ` ${ps.length}` : ''}`;
};

// Payment form
function paymentDraft(p) {
  return { type: 'payment', id: p.id, groupId: p.groupId, from: p.from, to: p.to, amountStr: toInput(p.amount, p.currency), currency: p.currency, date: p.date, note: p.note || '', keep: [p.from, p.to], photos: draftPhotos(p) };
}
/** Read-only payment details: who paid whom, amount, note, and photos. */
function vPaymentView() {
  const d = ui.draft, p = S.payments.find((x) => x.groupId === d.groupId && x.id === d.id && !x.deleted);
  if (!p) return vPayment();
  const g = group(p.groupId);
  const who = (id) => id === S.me ? `You (${esc(person(id).name)})` : esc(nm(id));
  const prow = (id) => `<div class="person">${av(id)}<div class="n">${who(id)}${tag(id)}</div></div>`;
  const dt = safeDate(p.date);
  const date = dt ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Unknown date';
  const cutoff = photoCutoff();
  const tiles = (d.photos || []).map((ph, i) => {
    const inner = ph.data && photoSrc(ph.data) ? `<img src="${photoSrc(ph.data)}" alt="Photo ${i + 1}" data-act="view-photo" data-i="${i}">`
      : ph.data ? 'Could not load photo'
        : !ph.loaded ? '…' : photoExpired(ph, cutoff) ? 'Removed after 12 months' : 'Not on this phone yet';
    return `<div class="ph-tile">${inner}</div>`;
  }).join('');
  return `<div class="page sheet"><div class="top center"><button type="button" class="icon-btn" data-act="back" aria-label="Back">${I.back}</button><h1>Payment</h1><button type="button" class="icon-btn right" data-act="edit-payment" data-gid="${esc(p.groupId)}" data-id="${esc(p.id)}" aria-label="Edit payment">${I.pencil}</button></div>
    <div class="row" style="border-bottom:0"><div class="tile" aria-hidden="true">💸</div><div class="mid"><b>${esc(nm(p.from))} paid ${p.to === S.me ? 'you' : esc(nm(p.to))}</b><small>${date}${g ? ` · ${esc(groupTitle(g))}` : ''}</small></div></div>
    <div class="hero"><span class="big">${fmt(p.amount, p.currency)}</span></div>
    <div class="lbl">From</div>${prow(p.from)}
    <div class="lbl">To</div>${prow(p.to)}
    ${p.note ? `<div class="lbl">Note</div><div>${esc(p.note)}</div>` : ''}
    ${tiles ? `<div class="lbl">Photos (${d.photos.length} of ${MAX_PHOTOS})</div><div class="ph-strip">${tiles}</div>` : ''}
  </div>`;
}
function paymentPairDebt(d) {
  if (!d || !group(d.groupId)) return { ok: false, owed: 0, reverse: 0 };
  const res = groupBalResult(group(d.groupId), d.id || '');
  if (!res.ok) return { ok: false, owed: 0, reverse: 0 };
  return { ok: true, ...pairDebt(res.data, d.from, d.to, d.currency) };
}
function paymentPreviewState(d, pd = paymentPairDebt(d)) {
  if (!pd.ok) return { tone: '', text: '' };
  if (d.from === d.to) return { tone: 'neg', text: 'Pick two different people.' };
  const cur = d.currency;
  const fromOwe = d.from === S.me ? 'You still owe' : `${nm(d.from)} still owes`;
  const toRef = d.to === S.me ? 'you' : nm(d.to);
  const toWould = d.to === S.me ? 'you would owe' : `${nm(d.to)} would owe`;
  const fromRef = d.from === S.me ? 'you' : nm(d.from);
  if (pd.reverse > 0) {
    return { tone: 'neg', text: `${nm(d.to)} currently owes ${fromRef} ${fmt(pd.reverse, cur)}. Check From and To.` };
  }
  const ar = parseAmtResult(d.amountStr, cur);
  if (pd.owed > 0) {
    if (!ar.ok) {
      return ar.incomplete
        ? { tone: '', text: `Currently owed: ${fmt(pd.owed, cur)}` }
        : { tone: 'neg', text: ar.err || 'Check amount.' };
    }
    if (ar.empty || ar.amount === 0) {
      return { tone: '', text: `Currently owed: ${fmt(pd.owed, cur)}. Enter an amount to preview.` };
    }
    const rem = pd.owed - ar.amount;
    if (rem === 0) return { tone: 'pos', text: `After this payment: Settled up (${fmt(0, cur)})` };
    if (rem > 0) return { tone: '', text: `After this payment: ${fromOwe} ${toRef} ${fmt(rem, cur)}` };
    return { tone: 'neg', text: `After this payment: Overpays by ${fmt(-rem, cur)} (${toWould} ${fromRef})` };
  }
  if (!ar.ok) {
    return ar.incomplete
      ? { tone: '', text: `No open balance in ${safeCur(cur)}.` }
      : { tone: 'neg', text: ar.err || 'Check amount.' };
  }
  if (ar.amount > 0) {
    return { tone: '', text: `No open balance in ${safeCur(cur)}. After this payment, ${toWould} ${fromRef} ${fmt(ar.amount, cur)}.` };
  }
  return { tone: '', text: `No open balance between ${nm(d.from)} and ${nm(d.to)} in ${safeCur(cur)}.` };
}
function refreshPayment() {
  const d = ui.draft;
  if (!d || d.type !== 'payment') return;
  const pd = paymentPairDebt(d);
  const pv = paymentPreviewState(d, pd);
  const el = document.getElementById('pay-preview');
  if (el) {
    el.textContent = pv.text;
    el.className = `pay-preview${pv.tone ? ` ${pv.tone}` : ''}`;
    el.hidden = !pv.text;
  }
  const ar = parseAmtResult(d.amountStr, d.currency);
  for (const btn of document.querySelectorAll('[data-act="pay-fill"]')) {
    const targetAmt = Number(btn.dataset.amount);
    btn.setAttribute('aria-pressed', String(ar.ok && !ar.empty && ar.amount === targetAmt));
  }
}
function vPayment() {
  const d = ui.draft;
  const who = (id) => id === S.me ? `You (${esc(person(id).name)})` : esc(nm(id));
  const rowBtn = (field, label, id) => `<button type="button" class="boxrow payer-row" data-act="person-open" data-field="${field}"><span class="mut">${label}</span><span class="payer-val">${av(id, 'sm')}<span>${who(id)}</span><span class="mut chev" aria-hidden="true">›</span></span></button>`;
  const pd = paymentPairDebt(d);
  const pv = paymentPreviewState(d, pd);
  const ar = parseAmtResult(d.amountStr, d.currency);
  const halfAmt = Math.round(pd.owed / 2);
  const chipsHtml = pd.ok && pd.owed > 0
    ? `<div class="chips wrap pay-chips" role="group" aria-label="Quick fill payment amount"><button type="button" class="chip" data-act="pay-fill" data-amount="${esc(pd.owed)}" aria-pressed="${ar.ok && !ar.empty && ar.amount === pd.owed}">Full (${fmt(pd.owed, d.currency)})</button>${pd.owed >= 2 ? `<button type="button" class="chip" data-act="pay-fill" data-amount="${esc(halfAmt)}" aria-pressed="${ar.ok && !ar.empty && ar.amount === halfAmt}">Half (${fmt(halfAmt, d.currency)})</button>` : ''}</div>`
    : '';
  return `<div class="page sheet"><div class="top center"><button type="button" class="icon-btn" data-act="back" aria-label="Close">${I.close}</button><h1>${d.id ? 'Edit payment' : 'Record a payment'}</h1><button type="button" class="act" data-act="save-payment">Save</button></div>
    <div class="flow">${av(d.from, 'lg')}<div class="arrow">→</div>${av(d.to, 'lg')}</div>
    ${rowBtn('from', 'From', d.from)}
    ${rowBtn('to', 'To', d.to)}
    <div class="field" style="margin-top:10px"><div class="tile cur"><select data-in="p-cur" aria-label="Currency">${curOpts(d.currency)}</select></div>
      <input id="p-amount-in" class="big" aria-label="Amount" data-in="p-amount" value="${esc(d.amountStr)}" placeholder="0" inputmode="decimal" autocomplete="off"></div>
    ${mathBarHtml('p-amount', d.amountStr, d.currency, 'p-math')}
    ${chipsHtml}
    <div id="pay-preview" class="pay-preview${pv.tone ? ` ${pv.tone}` : ''}" role="status" aria-live="polite"${pv.text ? '' : ' hidden'}>${esc(pv.text)}</div>
    <div class="tools"><label>📅<input type="date" data-in="d" data-k="date" value="${esc(d.date)}"></label><label>📝<input data-in="d" data-k="note" value="${esc(d.note)}" placeholder="Add note" maxlength="120"></label></div>
    ${photoStrip(d, 'For example the bank transfer screenshot.')}
    <div class="hint" style="margin-top:18px">This only records the payment.<br>No money moves inside the app.</div>
    ${d.id ? `<button type="button" class="btn danger" style="margin-top:22px" data-act="delete-payment">Delete payment</button>` : ''}
    <div class="bottom"><button type="button" class="btn" data-act="save-payment">Save payment</button></div>
    ${ui.personSheet ? vPersonSheet(d) : ''}</div>`;
}
function vPersonSheet(d) {
  const s = ui.personSheet, m = draftMembers(d);
  const list = [...m.filter((id) => id === S.me), ...m.filter((id) => id !== S.me)];
  const cur = s.field === 'to' ? d.to : d.from;
  const who = (id) => id === S.me ? `You (${esc(person(id).name)})` : esc(nm(id));
  const rows = list.map((id) => {
    const sel = id === cur;
    return `<button type="button" class="person payer-opt" data-act="person-pick" data-id="${esc(id)}" aria-pressed="${sel}" ${sel ? 'autofocus' : ''}>${av(id)}<div class="n">${who(id)}${tag(id)}</div>${sel ? '<span class="payer-check" aria-hidden="true">✓</span>' : ''}</button>`;
  }).join('');
  return `<dialog id="person-sheet" class="psheet" data-modal="person" closedby="any" aria-labelledby="person-sheet-title">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="person-sheet-title">${esc(s.title)}</h1><button type="button" class="act" data-act="person-close" style="color:var(--muted)">Cancel</button></div>
    <div class="payer-list">${rows}</div>
  </dialog>`;
}

// Search
function searchItemText(it) {
  if (!it) return '';
  const x = it.kind === 'e' ? it.e : it.p;
  if (!x) return '';
  const gname = groupTitle(group(x.groupId) || {});
  if (it.kind === 'e') {
    const ps = Array.isArray(x.payers) ? x.payers : [];
    const ss = Array.isArray(x.shares) ? x.shares : [];
    return [x.desc, x.note, catName(x.category), gname, plain(x.amount, x.currency),
      ...[...ps, ...ss].filter((a) => a && typeof a.id === 'string').map((a) => person(a.id).name)].join(' ');
  }
  return ['payment', x.note, gname, person(x.from).name, person(x.to).name, plain(x.amount, x.currency)].join(' ');
}
function searchMatchData() {
  const gs = liveGroups();
  const gid = gs.some((g) => g.id === ui.sf.gid) ? ui.sf.gid : '';
  const fCount = activeSearchFilterCount({ kind: ui.sf.kind, gid, cat: ui.sf.cat });
  const hasFilter = !!(ui.q.trim() || fCount > 0);
  const matched = hasFilter
    ? filterSearchItems(itemsOf((x) => !!group(x.groupId)), { q: ui.q, kind: ui.sf.kind, groupId: gid, cat: ui.sf.cat, getText: searchItemText })
    : [];
  const kindNames = { e: 'Expenses', p: 'Payments' };
  const parts = [];
  if (Object.hasOwn(kindNames, ui.sf.kind)) parts.push(kindNames[ui.sf.kind]);
  if (gid) parts.push(groupTitle(group(gid) || {}));
  if (typeof ui.sf.cat === 'string' && ui.sf.cat.trim()) parts.push(`${ui.sf.cat} ${catName(ui.sf.cat)}`);
  return { gs, gid, fCount, hasFilter, matched, summary: parts.join(' · ') };
}
function searchBarHtml(data) {
  return data.fCount > 0
    ? filterBarHtml({ summary: data.summary, count: data.matched.length, openAct: 'sfilter-open', clearAct: 'sf-reset' })
    : '';
}
function searchResults(data = searchMatchData()) {
  if (!data.hasFilter) return '<div class="hint" style="margin-top:20px">Type a word, or tap Filter to browse across all groups.</div>';
  const items = data.matched.slice(0, 100);
  return items.length ? `<div class="hint" style="text-align:left;margin:12px 0 4px">${data.matched.length > 100 ? 'First 100 results' : `${items.length} result${items.length === 1 ? '' : 's'}`}</div>${items.map((it) => rowHtml(it, true)).join('')}`
    : '<div class="empty"><b>No matches</b>Try another word or clear your filters.<div style="margin-top:14px"><button type="button" class="chip" data-act="sf-clear">Clear filters</button></div></div>';
}
function vSearch() {
  const data = searchMatchData();
  const { gs, gid, fCount, matched } = data;
  const catSet = new Set(S.settings.categories.map((c) => c.e));
  for (const e of S.expenses) if (!e.deleted && group(e.groupId) && typeof e.category === 'string' && e.category) catSet.add(e.category);
  const cats = [...catSet];
  const chip = (k, label) => `<button type="button" class="chip" data-act="sf-kind" data-k="${k}" aria-pressed="${ui.sf.kind === k}">${label}</button>`;
  const gSel = gs.length >= 2 || gid
    ? `<label class="lbl gf-sheet-lbl" for="sf-gid-sel">Group</label><select id="sf-gid-sel" class="input" data-in="sf-gid"><option value="">All groups</option>${gs.map((g) => opt(g.id, g.name, gid)).join('')}</select>` : '';
  const cSel = `<label class="lbl gf-sheet-lbl" for="sf-cat-sel">Category</label><select id="sf-cat-sel" class="input" data-in="sf-cat"><option value="">All categories</option>${(ui.sf.cat && !catSet.has(ui.sf.cat) ? [ui.sf.cat, ...cats] : cats).map((c) => opt(c, `${c} ${catName(c)}`, ui.sf.cat)).join('')}</select>`;
  const sheet = ui.gSheet === 'sfilter'
    ? filterSheetHtml({
      id: 'search-filter-sheet', modal: 'sfilter', title: 'Filter search', hasActive: fCount > 0, resetAct: 'sf-reset',
      showLabel: 'Filter search results', chipsHtml: `${chip('all', 'All')}${chip('e', 'Expenses')}${chip('p', 'Payments')}`,
      selectsHtml: `${gSel}${cSel}`, count: matched.length, noun: 'result',
    }) : '';
  return `<div class="page sheet"><div class="top"><button type="button" class="icon-btn" data-act="back" aria-label="Back">${I.back}</button>
    <div class="search-wrap"><input class="input" id="search-box" type="search" data-in="search" value="${esc(ui.q)}" placeholder="Search expenses" aria-label="Search expenses" autocomplete="off">${ui.q ? '<button type="button" class="search-x" data-act="search-clear" aria-label="Clear search">×</button>' : ''}</div>
    <button type="button" class="gbtn${fCount ? ' active' : ''}" data-act="sfilter-open">${fCount ? `Filter · ${fCount}` : 'Filter'}</button></div>
    <div id="sf-bar">${searchBarHtml(data)}</div>
    <div id="results">${searchResults(data)}</div>${sheet}</div>`;
}

// Friends / activity / account
function vFriends() {
  const per = Object.create(null);
  const errFriends = new Set();
  let anyErr = false;
  for (const g of liveGroups()) {
    const res = groupBalResult(g);
    if (!res.ok) {
      anyErr = true;
      for (const u of g.memberUids || []) if (u !== S.me) errFriends.add(u);
      continue;
    }
    for (const l of myLines(res.data)) {
      per[l.other] ||= Object.create(null);
      per[l.other][l.cur] = (per[l.other][l.cur] || 0) + l.amount;
    }
  }
  const fs = friends();
  const sharedCache = new Map();
  for (const p of fs) sharedCache.set(p.id, friendItems(S, S.me, p.id).length > 0);
  const { active, settled } = splitSettledFriends(fs, (p) => ({
    ok: !errFriends.has(p.id),
    hasItems: sharedCache.get(p.id),
    nets: Object.hasOwn(per, p.id) ? per[p.id] : Object.create(null),
  }));
  const renderRow = (p) => {
    const n = Object.hasOwn(per, p.id) ? per[p.id] : Object.create(null);
    const keys = Object.keys(n).filter((c) => n[c] !== 0);
    const end = errFriends.has(p.id) && !keys.length ? '<div class="end neg"><b>Balance error</b></div>'
      : keys.length ? `<div class="end">${keys.map((c) => `<span class="${n[c] > 0 ? 'pos' : 'neg'}">${n[c] > 0 ? 'owes you' : 'you owe'}<b>${fmt(n[c], c)}</b></span>`).join('')}</div>`
        : !sharedCache.get(p.id) ? '<div class="end mut">no expenses</div>'
          : '<div class="end mut">settled up</div>';
    const shared = liveGroups().filter((g) => g.memberUids.includes(p.id)).map((g) => g.name);
    return `<button type="button" class="row" data-act="go" data-to="#/friend/${esc(encodeURIComponent(p.id))}">${av(p.id)}<div class="mid"><b>${esc(p.name)}</b><small>${esc(shared.join(', '))}</small></div>${end}<span class="row-chev" aria-hidden="true">›</span></button>`;
  };
  const activeRows = active.map(renderRow).join('');
  const settledRows = settled.map(renderRow).join('');
  const settledOpen = ui.settledFriendsOpen || !active.length;
  const settledDrawer = settled.length
    ? `<details class="settled-box" id="settled-friends"${settledOpen ? ' open' : ''}><summary class="settled-sum">Settled friends (${settled.length})</summary><div>${settledRows}</div></details>` : '';
  const hasAny = fs.length > 0;
  return `<div class="page"><div class="top"><h1>Friends</h1></div>
    ${syncPillHtml()}
    ${anyErr ? '<div class="banner warn">Some group balances could not be calculated.</div>' : ''}
    ${hasAny ? `${activeRows}${settledDrawer}` : `<div class="empty"><b>No friends yet</b>Friends appear here, with their own name, once they join one of your groups.</div>`}
    ${hasAny ? '<p class="hint" style="margin-top:14px">Everyone who joined a group with you. Pending invites show only inside their group.</p>' : ''}
    </div>${liveGroups().length ? fab() : ''}${tabs('friends')}`;
}
function vFriend(fid) {
  const f = person(fid);
  const totals = Object.create(null);
  let anyErr = false;
  const entries = liveGroups().filter((g) => g.memberUids.includes(fid)).map((g) => {
    const res = groupBalResult(g);
    if (!res.ok) {
      anyErr = true;
      return { g, ok: false, lines: [], unsettled: false };
    }
    const lines = myLines(res.data).filter((x) => x.other === fid);
    for (const l of lines) totals[l.cur] = (totals[l.cur] || 0) + l.amount;
    return { g, ok: true, lines, unsettled: lines.some((l) => l.amount !== 0) };
  }).sort((a, b) => (b.unsettled ? 1 : 0) - (a.unsettled ? 1 : 0) || a.g.name.localeCompare(b.g.name));
  const netKeys = Object.keys(totals).filter((c) => totals[c] !== 0).sort((a, b) => Math.abs(totals[b]) - Math.abs(totals[a]));
  const netHtml = netKeys.length
    ? netKeys.map((c) => `<span class="net ${totals[c] > 0 ? 'pos' : 'neg'}">${totals[c] > 0 ? 'Owes you' : 'You owe'} ${fmt(totals[c], c)}</span>`).join('')
    : `<span class="net mut">${anyErr ? 'Check balances' : 'All settled up'}</span>`;
  const groupCards = entries.map(({ g, ok, lines }) => {
    const body = !ok ? `<div class="lines neg">Balance could not be calculated.</div>`
      : !lines.length ? `<div class="lines mut">Settled up</div>`
        : lines.map((l) => {
          const from = l.amount > 0 ? fid : S.me, to = l.amount > 0 ? S.me : fid, amt = Math.abs(l.amount);
          return `<div class="lines">${debtText(from, to, amt, l.cur)}</div><div class="acts"><button type="button" class="chip" data-act="remind" data-gid="${esc(g.id)}" data-from="${esc(from)}" data-to="${esc(to)}" data-amount="${esc(amt)}" data-cur="${esc(l.cur)}">Remind</button><button type="button" class="chip pri" data-act="new-payment" data-gid="${esc(g.id)}" data-from="${esc(from)}" data-to="${esc(to)}" data-amount="${esc(amt)}" data-cur="${esc(l.cur)}">Settle up</button></div>`;
        }).join('');
    return `<div class="card"><button type="button" class="row" style="border-bottom:0;padding:0" data-act="go" data-to="#/g/${esc(g.id)}"><div class="tile">${typeIcon(g.type)}</div><div class="mid"><b>${esc(g.name)}</b><small>${esc(g.type)}${tripText(g)}</small></div><span class="row-chev" aria-hidden="true">›</span></button>${body}</div>`;
  }).join('');
  const sharedItems = friendItems(S, S.me, fid).map((it) => rowHtml(it, true)).join('');
  return `<div class="page"><div class="top center"><button type="button" class="icon-btn" data-act="go" data-to="#/friends" aria-label="Back">${I.back}</button><h1>${esc(f.name)}</h1><span style="width:28px"></span></div>
    <div class="friend-hero">${av(fid, 'lg')}<div class="fh-info"><b>${esc(f.name)}</b>${netHtml}</div></div>
    ${anyErr ? '<div class="banner warn">Some group balances could not be calculated.</div>' : ''}
    <div class="lbl">By group</div>
    ${groupCards || '<div class="empty"><b>No shared groups</b>You do not share an active group with this person right now.</div>'}
    <div class="lbl">Shared items</div>
    ${sharedItems || '<div class="empty"><b>No shared items yet</b>Expenses and payments with this person will show up here.</div>'}
    </div>${tabs('friends')}`;
}
function actTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function vActivity() {
  const feed = activityFeed(S, S.me);
  const prevSeenMs = ui.actPrevSeen ? Date.parse(ui.actPrevSeen) : NaN;
  const gs = liveGroups();
  const gid = gs.some((g) => g.id === ui.af.gid) ? ui.af.gid : '';
  const fCount = activeActivityFilterCount({ mode: ui.af.mode, gid });
  const filtered = filterActivity(feed, { mode: ui.af.mode, groupId: gid });
  const modeNames = { involved: 'Involved', payments: 'Payments' };
  const fParts = [];
  if (Object.hasOwn(modeNames, ui.af.mode)) fParts.push(modeNames[ui.af.mode]);
  if (gid) fParts.push(groupTitle(group(gid) || {}));
  const activeBar = feed.length && fCount > 0
    ? filterBarHtml({ summary: fParts.join(' · '), count: filtered.length, openAct: 'afilter-open', clearAct: 'af-clear' })
    : '';
  const chip = (k, label) => `<button type="button" class="chip" data-act="af-mode" data-m="${k}" aria-pressed="${ui.af.mode === k}">${label}</button>`;
  const gSel = gs.length >= 2 || gid
    ? `<label class="lbl gf-sheet-lbl" for="af-gid-sel">Group</label><select id="af-gid-sel" class="input" data-in="af-gid"><option value="">All groups</option>${gs.map((g) => opt(g.id, g.name, gid)).join('')}</select>` : '';
  const sheet = ui.gSheet === 'afilter' && feed.length
    ? filterSheetHtml({
      id: 'activity-filter-sheet', modal: 'afilter', title: 'Filter activity', hasActive: fCount > 0, resetAct: 'af-clear',
      showLabel: 'Filter activity', chipsHtml: `${chip('all', 'All')}${chip('involved', 'Involved')}${chip('payments', 'Payments')}`,
      selectsHtml: gSel, count: filtered.length, noun: 'item',
    }) : '';
  const filterBtn = feed.length
    ? `<button type="button" class="gbtn${fCount ? ' active' : ''}" data-act="afilter-open">${fCount ? `Filter · ${fCount}` : 'Filter'}</button>` : '';
  const rows = filtered.map((a) => {
    const when = actTime(a.ts);
    if (a.kind === 'event') {
      return `<div class="act-item act-row"><div class="tile" aria-hidden="true">👥</div><div class="act-body"><div class="act-title">${esc(a.text)}</div>${when ? `<small>${when}</small>` : ''}</div></div>`;
    }
    const isNew = a.actor && a.actor !== S.me && !Number.isNaN(prevSeenMs) && (Date.parse(a.ts) || 0) > prevSeenMs;
    const newBadge = isNew ? '<span class="act-new">New</span>' : '';
    const gname = groupTitle(group(a.groupId) || {});
    const actor = a.actor ? nm(a.actor) : 'Someone';
    if (a.kind === 'expense') {
      const e = a.item, im = a.impact, pids = a.payerIds || [];
      const verb = a.action === 'deleted' ? 'deleted' : a.action === 'edited' ? 'updated' : 'added';
      const title = `${esc(actor)} ${verb} “${esc(e.desc)}” in “${esc(gname)}”`;
      const payerText = pids.length === 1 ? nm(pids[0])
        : pids.length === 2 ? `${nm(pids[0])} & ${nm(pids[1])}`
          : `${pids.length} people`;
      const metaLine = a.showPayer ? `<div class="act-meta">Paid by ${esc(payerText)} · Total ${fmt(im.total, im.currency)}</div>` : '';
      const soleMe = a.showPayer && pids.length === 1 && pids[0] === S.me;
      const detail = im.kind === 'deleted' ? (a.showPayer ? '' : `Total ${fmt(im.total, im.currency)}`)
        : im.kind === 'invalid' ? 'Invalid expense · tap to check'
          : im.kind === 'lent' ? (soleMe ? `You get back ${fmt(im.diff, im.currency)}` : `You paid ${fmt(im.paid, im.currency)} · You get back ${fmt(im.diff, im.currency)}`)
            : im.kind === 'paid_owe' ? (soleMe ? `You owe ${fmt(-im.diff, im.currency)}` : `You paid ${fmt(im.paid, im.currency)} · You owe ${fmt(-im.diff, im.currency)}`)
              : im.kind === 'owe' ? (a.showPayer ? `You owe ${fmt(-im.diff, im.currency)}` : `Total ${fmt(im.total, im.currency)} · You owe ${fmt(-im.diff, im.currency)}`)
                : im.kind === 'even' ? (soleMe ? 'No balance' : `You paid ${fmt(im.paid, im.currency)} · No balance`)
                  : a.showPayer ? 'Not involved' : `Total ${fmt(im.total, im.currency)} · Not involved`;
      const detailLine = detail ? `<div class="act-detail ${im.tone}">${detail}</div>` : '';
      const inner = `<div class="tile" aria-hidden="true">${esc(e.category || '🧾')}</div><div class="act-body"><div class="act-title">${title}${newBadge}</div>${metaLine}${detailLine}${when ? `<small>${when}</small>` : ''}</div>`;
      return a.deleted ? `<div class="act-item act-row is-del">${inner}</div>`
        : `<button type="button" class="act-item act-row" data-act="view-expense" data-gid="${esc(e.groupId)}" data-id="${esc(e.id)}">${inner}</button>`;
    }
    const p = a.item, im = a.impact;
    const fromL = nm(p.from), toL = p.to === S.me ? 'you' : nm(p.to);
    const title = a.action === 'deleted' ? `${esc(actor)} deleted a payment (${esc(fromL)} → ${esc(toL)}) in “${esc(gname)}”`
      : a.action === 'edited' ? `${esc(actor)} updated a payment (${esc(fromL)} → ${esc(toL)}) in “${esc(gname)}”`
        : `${esc(fromL)} paid ${esc(toL)} in “${esc(gname)}”`;
    const detail = im.kind === 'deleted' ? fmt(im.amount, im.currency)
      : im.kind === 'paid' ? `You paid ${fmt(im.amount, im.currency)}`
        : im.kind === 'received' ? `You received ${fmt(im.amount, im.currency)}`
          : `${fmt(im.amount, im.currency)} · Not involved`;
    const inner = `<div class="tile" aria-hidden="true">💸</div><div class="act-body"><div class="act-title">${title}${newBadge}</div><div class="act-detail ${im.tone}">${detail}</div>${when ? `<small>${when}</small>` : ''}</div>`;
    return a.deleted ? `<div class="act-item act-row is-del">${inner}</div>`
      : `<button type="button" class="act-item act-row" data-act="view-payment" data-gid="${esc(p.groupId)}" data-id="${esc(p.id)}">${inner}</button>`;
  }).join('');
  const body = !feed.length ? `<div class="empty"><b>Nothing yet</b>Changes you make will show up here.</div>`
    : rows || `<div class="empty"><b>No activity matches this filter</b>Try switching back to All or clearing the group filter.<div style="margin-top:14px"><button type="button" class="chip" data-act="af-clear">Clear filter</button></div></div>`;
  return `<div class="page"><div class="top"><h1>Recent activity</h1>${filterBtn}</div>${syncPillHtml()}${activeBar}${body}${sheet}</div>${tabs('activity')}`;
}
function vAccount() {
  const light = S.settings.theme === 'light';
  const rateCount = Object.keys(CUR).filter((c) => c !== BASE && Object.hasOwn(S.settings.rates, c) && parseFloat(S.settings.rates[c]) > 0).length;
  const catCount = S.settings.categories.length;
  const pi = cleanPayInfo(S.settings.payInfo);
  const piSub = pi.text.trim() ? (pi.autoRemind ? 'Included in Remind messages' : 'Saved on this phone') : 'Not set yet';
  const provs = userProviders();
  const hasGoogle = provs.includes('google.com');
  const hasPw = provs.includes('password');
  const provLabel = hasGoogle && hasPw ? ' · Google · Password' : hasGoogle ? ' · Google' : hasPw ? ' · Email & password' : '';
  const linkRow = hasGoogle
    ? `<div class="setrow"><div><b>Google account</b><small>Linked. You can sign in with 1 tap${hasPw ? ' or password' : ''}.</small></div><span class="pos" style="font-size:13px;font-weight:700">Linked</span></div>`
    : `<div class="setrow"><div><b>Link Google account</b><small>Sign in with 1 tap next time, keep all groups</small></div><button type="button" class="chip pri" data-act="link-google" ${ui.linkBusy ? 'disabled' : ''}>${ui.linkBusy ? 'Linking…' : 'Link'}</button></div>`;
  return `<div class="page"><div class="top"><h1>Account</h1></div>
    ${syncPillHtml()}${verifyBanner()}
    <div class="card"><div class="head">${av(S.me, 'lg')}<div style="flex:1"><label class="mut" for="me-name-input" style="font-size:12px">Your name</label><input id="me-name-input" class="input" data-in="me-name" value="${esc(person(S.me).name)}" maxlength="30"></div></div></div>
    <div class="lbl">Preferences</div>
    <button type="button" role="switch" aria-checked="${light}" class="setrow" data-act="toggle-theme"><div><b>Light theme</b><small>Switch between dark and light</small></div><div class="switch ${light ? 'on' : ''}" aria-hidden="true"></div></button>
    <div class="setrow"><div><b>Default currency</b><small>Used for new expenses and conversions</small></div><select aria-label="Default currency" data-in="set-cur">${curOpts(S.settings.currency)}</select></div>
    <button type="button" class="setrow" data-act="go" data-to="#/account/rates"><div><b>Exchange rates</b><small>${rateCount ? `${rateCount} of ${Object.keys(CUR).length - 1} set` : 'Not set yet'}</small></div><span class="mut">›</span></button>
    <button type="button" class="setrow" data-act="go" data-to="#/account/categories"><div><b>Categories</b><small>${catCount} ${catCount === 1 ? 'category' : 'categories'}</small></div><span class="mut">›</span></button>
    <button type="button" class="setrow" data-act="go" data-to="#/account/presets"><div><b>People presets</b><small>${S.settings.presets.length ? `${S.settings.presets.length} saved` : 'Save one from “Adjust split”'}</small></div><span class="mut">›</span></button>
    <button type="button" class="setrow" data-act="go" data-to="#/account/payinfo"><div><b>Payment details</b><small>${esc(piSub)}</small></div><span class="mut">›</span></button>
    <div class="lbl">Account</div>
    <div class="setrow"><div><b>Logged in</b><small>${esc(sync.user?.email || '')}${provLabel}${sync.error ? ` · <span class="neg">${esc(syncErrorText(sync.error))}</span>` : ''}</small></div><button type="button" class="chip" data-act="sign-out">Log out</button></div>
    ${linkRow}
    <div class="lbl">Security</div>
    <button type="button" class="setrow" data-act="go" data-to="#/account/lock"><div><b>App lock</b><small>${S.settings.lock ? `On${S.settings.lock.bio ? ', with fingerprint' : ''}` : 'Off'}</small></div><span class="mut">›</span></button>
    <div class="lbl">Your data</div>
    <button type="button" class="setrow" data-act="go" data-to="#/totals"><div><b>Overall spending</b><small>Totals across all groups</small></div><span class="mut">›</span></button>
    <button type="button" class="setrow" data-act="backup"><div><b>Download a copy</b><small>All your groups and expenses as one file</small></div><span class="pos">Save</span></button>
    ${legacy ? `<button type="button" class="setrow" data-act="legacy-download"><div><b>Download your 1.x data</b><small>What was on this phone before 2.0 (also saved online when you logged in)</small></div><span class="pos">Save</span></button>` : ''}
    <p class="hint" style="margin-top:22px">Split Pay ${APP_VERSION} · ${(() => { const n = S.expenses.filter((e) => !e.deleted).length; return `${n} ${n === 1 ? 'expense' : 'expenses'}`; })()} · stored online in Firebase, with a copy on this phone for offline use</p>
    </div>${tabs('account')}`;
}
function payInfoPreviewText(pi) {
  const cur = S.settings.currency;
  const sample = (CUR[cur] ?? 2) === 0 ? 150000 : 1500;
  return buildRemindText({
    fromName: 'Budi',
    toName: person(S.me).name,
    isMeTo: true,
    groupName: 'Bali Trip',
    amountText: fmt(sample, cur),
    payInfoText: pi.text,
    includePayInfo: pi.autoRemind,
  });
}
function vPayInfo() {
  const pi = cleanPayInfo(S.settings.payInfo);
  const len = pi.text.length;
  return `<div class="page sheet">${topBack('Payment details')}
    <p class="hint" style="text-align:left;margin:6px 0 10px">Saved on this phone only. Never uploaded to Firebase, and cleared when you log out.</p>
    <label class="lbl" for="payinfo-text">Your bank or e-wallet details</label>
    <textarea id="payinfo-text" class="input payinfo-ta" data-in="payinfo-text" maxlength="240" rows="3" placeholder="Bank name, account number, or e-wallet">${esc(pi.text)}</textarea>
    <div class="wb-meta${len >= 220 ? ' warn' : ''}" id="payinfo-meta"><span>Saved automatically on this phone.</span><span id="payinfo-count">${len} / 240</span></div>
    <button type="button" role="switch" aria-checked="${pi.autoRemind}" class="setrow" style="margin-top:8px" data-act="payinfo-toggle"><div><b>Include in Remind messages</b><small>Only added when someone owes you (Remind &amp; recap picture)</small></div><div class="switch ${pi.autoRemind ? 'on' : ''}" aria-hidden="true"></div></button>
    <div class="lbl">WhatsApp preview</div>
    <div id="payinfo-preview" class="card payinfo-preview">${esc(payInfoPreviewText(pi))}</div>
    <button type="button" class="btn ghost" style="margin-top:14px" data-act="payinfo-copy">Copy details</button>
    <span class="hint" id="payinfo-copy-status" role="status" style="display:block;margin-top:6px"></span></div>`;
}
function vRates() {
  return `<div class="page sheet">${topBack('Exchange rates')}
    <p class="hint" style="text-align:left;margin:6px 0 10px">Type today’s rate for each currency you use. Split Pay does not fetch rates from the internet, so update them when they change.</p>
    ${Object.keys(CUR).filter((c) => c !== BASE).map((c) => `<label class="setrow"><div><b>1 ${c}</b><small>= how many ${BASE}?</small></div><input class="num" style="width:140px" data-in="rate" data-c="${esc(c)}" value="${esc(Object.hasOwn(S.settings.rates, c) ? (S.settings.rates[c] ?? '') : '')}" placeholder="${BASE}" inputmode="decimal" autocomplete="off"></label>`).join('')}
    <div class="hint" style="margin-top:12px">Used by “Show all in ${S.settings.currency}” on the Balances screen.</div></div>`;
}
function vCategories() {
  const cats = S.settings.categories;
  return `<div class="page sheet">${topBack('Categories')}
    ${cats.map((c, i) => `<div class="person"><div class="tile">${esc(c.e)}</div><div class="n">${esc(c.n)}</div>${cats.length > 1 ? `<button type="button" class="chip" data-act="cat-del" data-i="${i}">Remove</button>` : ''}</div>`).join('')}
    <div class="lbl">Add a category</div>
    <div class="inline"><input class="input emoji" id="cat-e" aria-label="Category emoji" placeholder="🎤" maxlength="4" autocomplete="off"><input class="input" id="cat-n" aria-label="Category name" placeholder="Name, e.g. Karaoke" maxlength="20"><button type="button" class="chip pri" data-act="cat-add">Add</button></div>
    <div class="hint" style="margin-top:10px">Removing a category does not change old expenses.</div></div>`;
}
function vPresets() {
  const ps = S.settings.presets;
  return `<div class="page sheet">${topBack('People presets')}
    ${ps.map((p) => `<div class="person"><div class="n">${esc(p.name)}<small>${p.ids.map((id) => esc(nm(id))).join(', ')}</small></div><button type="button" class="chip" data-act="preset-del" data-id="${esc(p.id)}">Remove</button></div>`).join('')
      || '<div class="empty"><b>No presets yet</b>In “Adjust split”, tick the usual people and tap “Save as preset”.</div>'}</div>`;
}
function vLockSetup() {
  const L = S.settings.lock;
  const bioOk = !!window.PublicKeyCredential;
  if (!L) {
    return `<div class="page sheet">${topBack('App lock')}
      <p class="hint" style="text-align:left;margin:6px 0 14px">Ask for a PIN when Split Pay opens, and after it has been in the background for one minute.</p>
      <label class="lbl" for="pin1">New PIN (4 to 8 digits)</label><input class="input pin" id="pin1" type="password" inputmode="numeric" maxlength="8" autocomplete="off">
      <label class="lbl" for="pin2">Type it again</label><input class="input pin" id="pin2" type="password" inputmode="numeric" maxlength="8" autocomplete="off">
      <div class="hint err" id="pin-err" style="margin-top:8px"></div>
      <div class="bottom"><button type="button" class="btn" data-act="lock-on">Turn on app lock</button></div></div>`;
  }
  return `<div class="page sheet">${topBack('App lock')}
    <div class="setrow"><div><b>App lock is on</b><small>Locks on open and after one minute in the background</small></div><span class="pos">On</span></div>
    ${bioOk ? `<button type="button" role="switch" aria-checked="${!!L.bio}" class="setrow" data-act="toggle-bio"><div><b>Unlock with fingerprint</b><small>Uses the phone’s own fingerprint or face unlock</small></div><div class="switch ${L.bio ? 'on' : ''}" aria-hidden="true"></div></button>` : ''}
    <button type="button" class="btn danger" style="margin-top:22px" data-act="lock-off">Turn off app lock</button>
    <p class="hint" style="margin-top:14px">If you forget the PIN, tap “Forgot PIN?” to log out, then log in again to your account. Your groups are online, so nothing is lost.</p>
    ${ui.pinOff ? vPinOffSheet() : ''}</div>`;
}
function vPinOffSheet() {
  const err = ui.pinOff?.err || '';
  return `<dialog id="pin-off-sheet" class="psheet form-sheet" data-modal="pin-off" closedby="any" aria-labelledby="pin-off-title">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="pin-off-title">Turn off app lock</h1><button type="button" class="act" data-act="lock-off-close" style="color:var(--muted)">Cancel</button></div>
    <label class="lbl" for="pin-off-input" style="margin-top:0">Current PIN</label>
    <input class="input center pin" id="pin-off-input" type="password" inputmode="numeric" autocomplete="off" maxlength="8" autofocus>
    <div class="hint err" id="pin-off-err" style="text-align:left">${esc(err)}</div>
    <button type="button" class="btn" id="pin-off-submit" data-act="lock-off-confirm">Turn off lock</button></dialog>`;
}
function vConfirmSheet() {
  const m = ui.modal;
  const okCls = m.danger ? 'btn danger-solid' : 'btn';
  return `<dialog id="confirm-sheet" class="psheet form-sheet" data-modal="confirm" closedby="any" aria-labelledby="confirm-title" aria-describedby="confirm-body">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="confirm-title">${esc(m.title)}</h1></div>
    <p id="confirm-body" class="mut" style="font-size:14px;margin:0">${esc(m.body)}</p>
    <div style="display:grid;gap:8px;margin-top:4px">
      <button type="button" class="${okCls}" id="confirm-ok" data-act="modal-ok"${m.noticeOnly ? ' autofocus' : ''}>${esc(m.okLabel || 'Confirm')}</button>
      ${m.noticeOnly ? '' : '<button type="button" class="btn ghost" id="confirm-cancel" data-act="modal-cancel" autofocus>Cancel</button>'}
    </div></dialog>`;
}
function vPromptSheet() {
  const m = ui.modal;
  return `<dialog id="prompt-sheet" class="psheet form-sheet" data-modal="prompt" closedby="any" aria-labelledby="prompt-title">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="prompt-title">${esc(m.title)}</h1><button type="button" class="act" data-act="modal-cancel" style="color:var(--muted)">Cancel</button></div>
    <label class="lbl" for="prompt-input" style="margin-top:0">${esc(m.label || 'Name')}</label>
    <input class="input" id="prompt-input" value="${esc(m.value || '')}" maxlength="${m.maxLength || 30}" autocomplete="off" autofocus>
    <div class="hint err" id="prompt-err" style="text-align:left">${esc(m.err || '')}</div>
    <button type="button" class="btn" id="prompt-ok" data-act="modal-ok">${esc(m.okLabel || 'Save')}</button></dialog>`;
}
const vModal = () => (!ui.modal ? '' : ui.modal.kind === 'prompt' ? vPromptSheet() : vConfirmSheet());
function openConfirm({ title, body, okLabel = 'Confirm', danger = false, noticeOnly = false }) {
  return new Promise((resolve) => {
    ui.modal = { kind: 'confirm', title, body, okLabel, danger, noticeOnly, resolve };
    render();
  });
}
function openPrompt({ title, label, value = '', okLabel = 'Save', maxLength = 30 }) {
  return new Promise((resolve) => {
    ui.modal = { kind: 'prompt', title, label, value, okLabel, maxLength, err: '', resolve };
    render();
  });
}

// Router
/** The open expense or payment was deleted elsewhere: close it and say so. */
function leaveDeleted(d) {
  ui.draft = null; ui.fromView = false; ui.viewer = null;
  history.replaceState(null, '', `#/g/${d.groupId}`);
  render();
  toast(d.type === 'payment' ? 'This payment was deleted.' : 'This expense was deleted.');
}
function settleModal(val) {
  const m = ui.modal;
  if (!m) return;
  ui.modal = null;
  render();
  m.resolve(val);
}
function dismissModal() {
  if (!ui.modal) return;
  settleModal(ui.modal.kind === 'prompt' ? null : false);
}
function vQrSheet() {
  const g = group(ui.qrSheet);
  if (!g) return '';
  const link = groupLink(g);
  let qrHtml;
  try {
    qrHtml = `<div class="qr-box">${qrSvg(link, { quiet: 4, dark: '#0E0F11', light: '#FFFFFF', label: `QR code to join ${groupTitle(g)}` })}</div>
      <div class="hint" style="margin:0">Scan with phone camera to join</div>`;
  } catch {
    qrHtml = `<div class="banner warn" style="margin:0">This link is too long for a QR code. Use Share link instead.</div>`;
  }
  return `<dialog id="qr-sheet" class="psheet form-sheet" data-modal="qr" closedby="any" aria-labelledby="qr-sheet-title">
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="top"><h1 id="qr-sheet-title">${esc(groupTitle(g))}</h1><button type="button" class="act" data-act="qr-close" style="color:var(--muted)">Close</button></div>
    ${qrHtml}
    <div class="qr-acts"><button type="button" class="btn ghost" data-act="qr-copy" data-gid="${esc(g.id)}">Copy link</button><button type="button" class="btn" data-act="send-invite" data-gid="${esc(g.id)}" autofocus>Share link</button></div>
  </dialog>`;
}
function mountModal() {
  const dlg = $app.querySelector('dialog[data-modal]');
  if (!dlg || dlg.open) return;
  if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  const kind = dlg.dataset.modal;
  if (kind === 'crop') mountCropStage();
  dlg.addEventListener('close', () => {
    const open = (kind === 'payer' && ui.payerSheet) || (kind === 'person' && ui.personSheet)
      || (kind === 'gmore' && ui.gSheet === 'more') || (kind === 'gfilter' && ui.gSheet === 'filter')
      || (kind === 'afilter' && ui.gSheet === 'afilter') || (kind === 'sfilter' && ui.gSheet === 'sfilter')
      || (kind === 'scan' && ui.scanSheet) || (kind === 'crop' && ui.crop) || (kind === 'receipt' && ui.rs) || (kind === 'pin-off' && ui.pinOff)
      || (kind === 'qr' && ui.qrSheet)
      || (kind === 'confirm' && ui.modal?.kind === 'confirm') || (kind === 'prompt' && ui.modal?.kind === 'prompt')
      || (kind === 'viewer' && ui.viewer);
    if (!open) return;
    if (kind === 'payer') ui.payerSheet = false;
    else if (kind === 'person') ui.personSheet = null;
    else if (kind === 'gmore' || kind === 'gfilter' || kind === 'afilter' || kind === 'sfilter') {
      if (kind === 'sfilter') ui.searchSkipFocus = true;
      ui.gSheet = null;
    }
    else if (kind === 'scan') ui.scanSheet = false;
    else if (kind === 'crop') closeCrop();
    else if (kind === 'receipt') ui.rs = null;
    else if (kind === 'pin-off') ui.pinOff = null;
    else if (kind === 'qr') ui.qrSheet = null;
    else if (kind === 'viewer') ui.viewer = null;
    else if (kind === 'confirm' || kind === 'prompt') { dismissModal(); return; }
    render();
  }, { once: true });
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e) => { const r = dlg.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
    let downOut = false;
    dlg.addEventListener('pointerdown', (e) => { downOut = outside(e); });
    dlg.addEventListener('pointerup', (e) => { if (downOut && outside(e)) dlg.close(); });
  }
}
function render() {
  document.documentElement.dataset.theme = S?.settings?.theme || 'dark';
  document.querySelector('meta[name=theme-color]').content = S?.settings?.theme === 'light' ? '#F6F7F2' : '#0E0F11';
  if (!sync.ready) {
    if (!S?.named) { $app.innerHTML = (ui.authFailed ? vNoConnection() : '<div class="boot">Split Pay</div>') + vModal(); mountModal(); return; }
    // Logged in before: show this phone's copy right away while Firebase loads (or while offline).
  } else if (!sync.user) { $app.innerHTML = vGate() + vModal(); mountModal(); return; }
  if (!S) { $app.innerHTML = '<div class="boot">Split Pay</div>' + vModal(); mountModal(); return; }
  if (!S.named) {
    if (sync.profile === undefined || (sync.profile && !sync.groupsReady)) { $app.innerHTML = '<div class="boot">Split Pay</div>' + vModal(); mountModal(); return; }
    $app.innerHTML = vOnboard() + vModal(); mountModal(); return;
  }
  if (ui.locked) { $app.innerHTML = vLock() + vModal(); mountModal(); if (!ui.modal) document.getElementById('lock-pin')?.focus(); return; }
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const d = ui.draft;
  // Someone deleted the item you are looking at: back to its group, not an empty edit form.
  const viewing = parts[1] === 'view' && d?.id && d.type === parts[0]
    ? viewState(d.type === 'payment' ? S.payments : S.expenses, d.id, d.groupId) : '';
  if (viewing === 'deleted') { leaveDeleted(d); return; }
  if (parts[0] === 'activity') {
    if (!ui.actVisit) {
      ui.actVisit = true;
      ui.actPrevSeen = S.settings.activitySeenAt || '';
      if (sync.groupsReady || !sync.user) {
        const latest = feedMaxTs(activityFeed(S, S.me));
        if (!S.settings.activitySeenAt || (Date.parse(latest) || 0) > (Date.parse(S.settings.activitySeenAt) || 0)) {
          S.settings.activitySeenAt = latest;
          saveQuiet();
        }
      }
    }
  } else {
    ui.actVisit = false;
    ui.actPrevSeen = '';
  }
  let html;
  if (viewing === 'missing') html = '<div class="boot">Split Pay</div>'; // still loading
  else if (parts[0] === 'expense' && d?.type === 'expense' && group(d.groupId)) {
    html = parts[1] === 'split' ? vSplit() : parts[1] === 'view' && d.id ? vExpenseView() : parts[1] === 'receipt' && d.receipt ? (parts[2] === 'assign' ? vReceiptAssign() : vReceipt()) : vExpense();
  }
  else if (parts[0] === 'payment' && d?.type === 'payment' && group(d.groupId)) {
    html = parts[1] === 'view' && d.id ? vPaymentView() : vPayment();
  }
  else if (parts[0] === 'new-group' && d?.type === 'group') html = vNewGroup();
  else if (parts[0] === 'g' && group(parts[1])) {
    const g = group(parts[1]);
    html = parts[2] === 'bal' ? vBalances(g) : parts[2] === 'totals' ? vTotals(g)
      : parts[2] === 'set' ? vGroupSettings(g) : parts[2] === 'add' ? vAddMembers(g) : parts[2] === 'wb' ? vWhiteboard(g) : vGroup(g);
  } else if (parts[0] === 'join' && parts[1] && parts[2]) html = vJoin(parts[1], parts[2]);
  else if (parts[0] === 'slot' && parts[1] && parts[2] && parts[3]) html = vJoin(parts[1], parts[3], parts[2]);
  else if (parts[0] === 'g' && parts[1] && (parts[1] === ui.expectGroup || (!sync.groupsReady && !sync.error))) html = '<div class="boot">Split Pay</div>'; // still loading groups, or just created
  else if (parts[0] === 'search') html = vSearch();
  else if (parts[0] === 'totals') html = vOverallTotals();
  else if (parts[0] === 'friends') html = vFriends();
  else if (parts[0] === 'friend' && parts[1]) {
    let fid = '';
    try { fid = decodeURIComponent(parts[1]); } catch {}
    if (!fid) { history.replaceState(null, '', '#/friends'); html = vFriends(); }
    else if (!sync.groupsReady && !sync.error && !friends().some((p) => p.id === fid)) html = '<div class="boot">Split Pay</div>';
    else if (friends().some((p) => p.id === fid)) html = vFriend(fid);
    else { history.replaceState(null, '', '#/friends'); html = vFriends(); }
  }
  else if (parts[0] === 'activity') html = vActivity();
  else if (parts[0] === 'account') {
    html = parts[1] === 'rates' ? vRates() : parts[1] === 'categories' ? vCategories() : parts[1] === 'presets' ? vPresets() : parts[1] === 'payinfo' ? vPayInfo() : parts[1] === 'lock' ? vLockSetup() : vAccount();
  } else {
    if (parts[0]) history.replaceState(null, '', '#/');
    html = vGroups();
  }
  if (ui.viewer) {
    const v = ui.viewer, n = v.list.length;
    html += `<dialog id="photo-viewer" class="viewer" data-modal="viewer" closedby="any" aria-label="Photo viewer">
      <button type="button" class="viewer-close" data-act="close-viewer" aria-label="Close photo" autofocus>×</button>
      <img src="${photoSrc(v.list[v.i])}" alt="Photo ${v.i + 1} of ${n}">
      <div class="vbar">${n > 1 ? `<button type="button" data-act="viewer-step" data-d="-1" aria-label="Previous photo">‹</button><b>${v.i + 1} of ${n}</b><button type="button" data-act="viewer-step" data-d="1" aria-label="Next photo">›</button>` : ''}
        <button type="button" data-act="viewer-share">Share</button></div>
      <span>${n > 1 ? 'Use ← / → keys, swipe, or press Esc to close' : 'Press Esc or tap × to close'}</span></dialog>`;
  }
  if (ui.qrSheet && group(ui.qrSheet)) html += vQrSheet();
  html += vModal();
  $app.innerHTML = html;
  mountModal();
  refreshSplit();
  if (parts[0] === 'search') {
    const force = ui.searchForceFocus;
    ui.searchForceFocus = false;
    const shouldFocus = !ui.gSheet && !ui.modal && (force || (!ui.searchSkipFocus && !ui.q && ui.sf.kind === 'all' && !ui.sf.gid && !ui.sf.cat));
    ui.searchSkipFocus = false;
    if (shouldFocus) { const b = document.getElementById('search-box'); b?.focus(); b?.setSelectionRange(b.value.length, b.value.length); }
  } else {
    ui.searchSkipFocus = false;
    ui.searchForceFocus = false;
  }
}
/** Which way a screen change should move: deeper = 'fwd', shallower = 'back', forms open 'up' and close 'down', same level = 'fade'. */
const TAB_ROOTS = ['', 'friends', 'activity', 'account'];
const SHEETS = ['expense', 'payment', 'new-group', 'search'];
let navSeq = 0;
function navKind(oldHash, newHash) {
  const seg = (h) => h.replace(/^#\/?/, '').split('/').filter(Boolean);
  const a = seg(oldHash), b = seg(newHash);
  const sheet = (s) => SHEETS.includes(s[0]);
  if (sheet(b) && !sheet(a)) return 'up';
  if (sheet(a) && !sheet(b)) return 'down';
  const depth = (s) => (s.length <= 1 && TAB_ROOTS.includes(s[0] ?? '') ? 0 : s.length);
  const da = depth(a), db = depth(b);
  return db > da ? 'fwd' : db < da ? 'back' : 'fade';
}
window.addEventListener('hashchange', (ev) => {
  const swap = () => {
    flushPayInfoSave();
    const staleModal = ui.modal;
    ui.modal = null;
    if (staleModal) staleModal.resolve(staleModal.kind === 'prompt' ? null : false);
    ui.viewer = null; ui.rs = null; ui.scanSheet = false; closeCrop(); ui.payerSheet = false; ui.personSheet = null; ui.pinOff = null; ui.gSheet = null; ui.qrSheet = null; ui.mathTarget = null;
    if (!/\/add$/.test(location.hash)) ui.amQ = '';
    if (!invitedHash()) ui.join = null;
    if (ui.draft?.id && /^#\/(expense|payment)\/view$/.test(location.hash)) {
      const list = location.hash.startsWith('#/payment/') ? S?.payments : S?.expenses;
      const saved = list?.find((x) => x.groupId === ui.draft.groupId && x.id === ui.draft.id && !x.deleted);
      if (saved) {
        const curIds = (ui.draft.photos || []).map((x) => x.id).join('|');
        const savedIds = photoList(saved).map((x) => x.id).join('|');
        if (curIds !== savedIds) { ui.draft.photos = draftPhotos(saved); loadDraftPhotos(saved.groupId); }
      }
    }
    render(); window.scrollTo(0, 0);
  };
  // No animation when hidden: a background page would otherwise wait to draw the new screen.
  if (!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { swap(); return; }
  const root = document.documentElement, mine = ++navSeq;
  root.dataset.nav = navKind(new URL(ev.oldURL).hash, location.hash);
  // A quick second tap starts a new transition; only the newest one may clear the direction.
  const t = document.startViewTransition(swap);
  t.ready.catch(() => {}); // a skipped transition is fine: the new screen is still shown
  t.finished.finally(() => { if (mine === navSeq) delete root.dataset.nav; });
});

// Sharing / export
function summaryLines(bal) {
  return bal.flatMap((c) => c.debts.map((d) => ({ d, cur: c.currency })));
}
function summaryText(g, bal) {
  const lines = summaryLines(bal).map(({ d, cur }) => `• ${debtPlain(d.from, d.to, d.amount, cur)}`);
  return `*${groupTitle(g)}* — who owes whom\n${lines.length ? lines.join('\n') : 'Everyone is settled up 🎉'}\n\n_Sent from Split Pay_`;
}
async function shareText(text) {
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
    await navigator.clipboard.writeText(text);
    toast('Copied. Paste it into WhatsApp.');
  } catch (e) {
    if (e?.name !== 'AbortError') toast('Could not share on this device.');
  }
}
function groupCsv(g) {
  const items = itemsOf((x) => x.groupId === g.id).reverse();
  const ids = groupPeople(g, rowsOf(g));
  const head = ['Date', 'Description', 'Category', 'Cost', 'Currency', ...ids.map((id) => person(id).name), 'Paid by', 'Note'];
  const rows = items.map((it) => {
    if (it.kind === 'p') {
      const p = it.p;
      return [p.date, `${person(p.from).name} paid ${person(p.to).name}`, 'Payment', plain(p.amount, p.currency), p.currency,
        ...ids.map((id) => (id === p.from ? plain(p.amount, p.currency) : id === p.to ? plain(-p.amount, p.currency) : plain(0, p.currency))), person(p.from).name, p.note];
    }
    const e = it.e;
    const payers = Array.isArray(e.payers) ? e.payers : [];
    const shares = Array.isArray(e.shares) ? e.shares : [];
    const net = (id) => {
      const p = sumFor(payers, id), s = sumFor(shares, id);
      return Number.isNaN(p) || Number.isNaN(s) ? 'INVALID' : plain(p - s, e.currency);
    };
    return [e.date, e.desc, catName(e.category), plain(e.amount, e.currency), e.currency, ...ids.map(net),
      payers.map((x) => person(x.id).name).join(' + '), e.note];
  });
  const numEnd = 5 + ids.length;
  const encRow = (r, isHead) => r.map((v, i) => csvCell(v, { numeric: !isHead && (i === 3 || (i >= 5 && i < numEnd)) && v !== 'INVALID' })).join(',');
  return '\uFEFF' + [encRow(head, true), ...rows.map((r) => encRow(r, false))].join('\r\n');
}
const fileSafe = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group';

// Backup
/** Your groups, expenses and settings as one file (a copy: the real data is online). */
async function backupText() {
  return JSON.stringify({ app: 'split-pay', version: 3, exportedAt: nowIso(), state: S, photos: await photoAll() });
}
async function legacyPhotosFor(leg) {
  const out = {};
  const rows = [...(leg?.expenses || []), ...(leg?.payments || [])];
  for (const r of rows) {
    for (const p of photoList(r)) {
      if (Object.hasOwn(out, p.id)) continue;
      const d = await photoGet(p.id);
      if (d && isSafePhotoData(d)) out[p.id] = d;
    }
  }
  return out;
}
/** 1.x data found on this phone at the switch to 2.0: kept, and saved online once. */
async function keepLegacy() {
  if (!legacy || !sync.user || (await kvGet('legacy-1x-uploaded')) === sync.user.uid) return;
  try {
    const text = JSON.stringify({ app: 'split-pay', version: 2, exportedAt: nowIso(), state: legacy, photos: await legacyPhotosFor(legacy) });
    await backupOnline(text, { app: '1.x', expenses: (legacy.expenses || []).filter((e) => !e.deleted).length, groups: (legacy.groups || []).filter((g) => !g.deleted && !g.nongroup).length });
    await kvPut('legacy-1x-uploaded', sync.user.uid);
    log('Your data from Split Pay 1.x was saved online. Account → Download your 1.x data saves it as a file.');
    await saveQuiet();
  } catch { /* tries again next start */ }
}
// Lock
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function hashPin(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 150_000, hash: 'SHA-256' }, key, 256));
}
const pinOk = async (pin) => (await hashPin(pin, S.settings.lock.salt)) === S.settings.lock.hash;
async function checkPinWithLimit(pin) {
  const L = S?.settings?.lock;
  if (!L) return { ok: false, waitSec: 0 };
  if (ui.pinBusy) return { ok: false, busy: true };
  if (L.until && Date.now() < L.until) return { ok: false, waitSec: Math.ceil((L.until - Date.now()) / 1000) };
  ui.pinBusy = true;
  if (ui.locked) render();
  try {
    if (await pinOk(pin)) {
      L.fails = 0; L.until = 0;
      await saveQuiet();
      return { ok: true };
    }
    L.fails = (L.fails || 0) + 1;
    if (L.fails >= 10) {
      await saveQuiet();
      await openConfirm({
        title: 'Too many wrong PIN attempts',
        body: 'Please log in again to your account.',
        okLabel: 'Log out',
        noticeOnly: true,
      });
      await doSignOut();
      return { ok: false, signedOut: true };
    }
    L.until = L.fails >= 3 ? Date.now() + Math.min(300_000, 5000 * (2 ** (L.fails - 3))) : 0;
    await saveQuiet();
    return { ok: false, waitSec: L.until > Date.now() ? Math.ceil((L.until - Date.now()) / 1000) : 0, fails: L.fails };
  } finally {
    ui.pinBusy = false;
  }
}
async function bioCheck() {
  const cred = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64(S.settings.lock.bio) }], userVerification: 'required', timeout: 60_000 } });
  return !!cred;
}
document.addEventListener('visibilitychange', () => {
  // Back from the mail app after tapping the verify link: check again.
  if (!document.hidden && sync.user && !sync.user.verified) recheckVerified().catch(() => {});
  if (!S?.settings?.lock) return;
  if (document.hidden) ui.hiddenAt = Date.now();
  else if (ui.hiddenAt && Date.now() - ui.hiddenAt > LOCK_AFTER_MS) { ui.locked = true; render(); }
});

// Online data hooks
function resetUiTransient() {
  clearTimeout(ui.payInfoTimer);
  clearTimeout(ui.payInfoCopyTimer);
  clearTimeout(ui.nameTimer);
  clearTimeout(wbTimer);
  wbTimer = null;
  closeCrop();
  const stale = ui.modal;
  ui.modal = null;
  if (stale) stale.resolve(stale.kind === 'prompt' ? null : false);
  Object.assign(ui, { draft: null, viewer: null, rs: null, scanSheet: false, payerSheet: false, personSheet: null, pinOff: null, scan: null, join: null, q: '', amQ: '', tot: {}, totAll: { period: 'month', cur: '', sel: 5, conv: false }, conv: {}, gf: {}, gSheet: null, qrSheet: null, linkBusy: false, af: { mode: 'all', gid: '' }, settledOpen: false, sf: { kind: 'all', gid: '', cat: '' }, settledFriendsOpen: false, actVisit: false, actPrevSeen: '', searchSkipFocus: false, searchForceFocus: false, mathTarget: null, payInfoTimer: null, payInfoCopyTimer: null, nameTimer: null, lastCopyMsg: '', locked: false, pinBusy: false, auth: freshAuthState(), gateSet: false, gateInAppInit: false, verify: '', obBusy: false, obName: '', obInitFor: '', obErr: '', expectGroup: null, authFailed: false });
}
function saveReceiptItem(keepOpen) {
  const d = ui.draft, s = ui.rs;
  if (!d?.receipt || !s) return;
  const cur = d.currency, name = s.name.trim().slice(0, 60);
  if (!name) return toast('Type the item name.');
  const qty = Math.max(1, Math.min(999, parseInt(s.qty, 10) || 1));
  const amount = s.lineTyped ? money(s.line, cur) : (money(s.unit, cur) ?? null) !== null ? qty * money(s.unit, cur) : money(s.line, cur);
  if (amount === null) return toast('Type the price.');
  const items = d.receipt.items;
  if (s.i >= 0) Object.assign(items[s.i], { name, qty, amount });
  else {
    if (items.length >= 200) return toast('A receipt can have at most 200 items.');
    items.push({ id: rItemId(), name, qty, amount, who: [] });
  }
  if (s.u >= 0) d.receipt.unclear.splice(s.u, 1);
  syncReceiptAutoTotal(d.receipt);
  if (keepOpen) {
    ui.rs = { k: 'item', i: -1, u: -1, raw: '', name: '', qty: '1', unit: '', line: '', lineTyped: false };
    render();
    toast('Item added');
    document.getElementById('rs-name')?.focus();
  } else {
    ui.rs = null;
    render();
  }
}
/** Someone logged in: their own (empty or saved) view on this phone. */
function onAccount(uid) {
  if (S && S.me && S.me !== uid) {
    photoClear().catch(() => {});
    kvDel('legacy-1x').catch(() => {});
    kvDel('legacy-1x-uploaded').catch(() => {});
    clearLocalSyncStorage();
    legacy = null;
    resetUiTransient();
  }
  if (!S || S.me !== uid) { S = freshState(uid, S?.settings?.theme); ui.locked = false; saveQuiet(); }
  keepLegacy();
}
/** sync.js built a new view from Firestore. */
function setView(v, opts = {}) {
  if (!S) return;
  S.groups = v.groups; S.people = v.people; S.expenses = v.expenses; S.payments = v.payments;
  if (sync.profile && !ui.obBusy) S.named = true;
  if (ui.expectGroup && group(ui.expectGroup)) ui.expectGroup = null;
  if (sync.groupsReady) {
    const onAct = location.hash === '#/activity';
    if (!S.settings.activitySeenAt || onAct) {
      const latest = feedMaxTs(activityFeed(S, S.me));
      if (!S.settings.activitySeenAt || (Date.parse(latest) || 0) > (Date.parse(S.settings.activitySeenAt) || 0)) {
        S.settings.activitySeenAt = latest;
      }
    }
    if (!opts.fromPendingEcho && runRepeats()) push(); // copies of repeating expenses that are due
  }
  saveQuiet();
  softRender();
}
async function doSignOut() {
  resetUiTransient();
  S = null; legacy = null;
  const res = await signOut().catch(() => ({ cacheCleared: true }));
  await Promise.allSettled([photoClear(), kvDel('state'), kvDel('legacy-1x'), kvDel('legacy-1x-uploaded')]);
  if (res?.cacheCleared === false) {
    await openConfirm({
      title: 'Close other Split Pay tabs',
      body: 'Could not clear the offline cache because another Split Pay tab is still open. Close other tabs and log out again.',
      okLabel: 'Got it',
      noticeOnly: true,
    });
  }
  history.replaceState(null, '', '#/');
  location.reload();
}

// Actions
async function afterUnlock() { ui.locked = false; render(); }
const actions = {
  go: (d) => { ui.gSheet = null; go(d.to); },
  back,
  'modal-ok': () => {
    const m = ui.modal;
    if (!m) return;
    if (m.kind === 'prompt') {
      const inp = document.getElementById('prompt-input');
      const err = document.getElementById('prompt-err');
      const v = (inp?.value || '').trim();
      if (!v) { m.err = 'Enter a name first.'; if (err) err.textContent = m.err; inp?.focus(); return; }
      settleModal(v);
      return;
    }
    settleModal(true);
  },
  'modal-cancel': dismissModal,
  onboard: async () => {
    if (ui.obBusy) return;
    const rawName = ui.obName || document.getElementById('ob-name')?.value || '';
    const name = suggestDisplayName(rawName);
    if (!name) {
      ui.obErr = 'Please type your name.';
      render();
      document.getElementById('ob-name')?.focus();
      return;
    }
    if (navigator.onLine === false) {
      ui.obErr = 'No internet connection. Connect to save your name.';
      render();
      return;
    }
    ui.obName = name; ui.obErr = ''; ui.obBusy = true; render();
    navigator.storage?.persist?.();
    try {
      await setProfile(name, colorFor(S.me));
      S.named = true;
      await saveQuiet();
    } catch (e) {
      ui.obErr = `Could not save your name: ${syncErrorText(e?.code || String(e))}`;
    } finally {
      ui.obBusy = false;
      render();
    }
  },
  reload: () => location.reload(),
  unlock: async () => {
    const pin = document.getElementById('lock-pin')?.value || '';
    const r = await checkPinWithLimit(pin);
    if (r.busy || r.signedOut) return;
    if (r.ok) return afterUnlock();
    render();
    const err = document.getElementById('lock-err');
    if (err) err.textContent = r.waitSec ? `Too many wrong tries. Wait ${r.waitSec}s.` : 'Wrong PIN. Try again.';
    const inp = document.getElementById('lock-pin');
    if (inp) inp.value = '';
  },
  'unlock-bio': async () => {
    try { if (await bioCheck()) return afterUnlock(); } catch { /* cancelled or not available */ }
    toast('Fingerprint did not work. Use your PIN.');
  },
  'forgot-pin': async () => {
    if (!(await openConfirm({
      title: 'Log out to remove PIN?',
      body: 'Log in again to your account afterwards. Your groups are online, so nothing is lost.',
      okLabel: 'Log out',
      danger: true,
    }))) return;
    await doSignOut();
  },
  'new-group': () => { ui.draft = { type: 'group', name: '', gtype: 'Trip' }; go('#/new-group'); },
  'ng-type': (d) => { ui.draft.gtype = d.t; render(); },
  'ng-save': async () => {
    const d = ui.draft, name = d.name.trim().slice(0, 30); // the rules allow 1 to 30 characters
    if (!name) return toast('Give the group a name.');
    const gid = createGroup({ name, type: d.gtype });
    log(`You created the group “${name}”.`);
    ui.draft = null; ui.expectGroup = gid;
    await saveQuiet();
    history.replaceState(null, '', `#/g/${gid}`);
    render();
  },
  'new-expense': (d) => {
    if (!liveGroups().length) return toast('Create a group first.');
    ui.fromView = false;
    ui.draft = newExpenseDraft(d.gid);
    go('#/expense');
  },
  'view-expense': (d) => {
    const e = S.expenses.find((x) => x.id === d.id && (!d.gid || x.groupId === d.gid)); if (!e) return;
    ui.fromView = false;
    ui.draft = { type: 'expense', id: e.id, groupId: e.groupId, photos: draftPhotos(e) };
    go('#/expense/view');
    loadDraftPhotos(e.groupId);
  },
  'view-receipt': (d) => {
    const e = S.expenses.find((x) => x.id === d.id && (!d.gid || x.groupId === d.gid)); if (!e) return;
    ui.draft = expenseDraft(e);
    go('#/expense/receipt');
    loadDraftPhotos(e.groupId);
  },
  'edit-expense': async (d) => {
    const e = S.expenses.find((x) => x.id === d.id && (!d.gid || x.groupId === d.gid)); if (!e) return;
    ui.fromView = location.hash.includes('/view');
    ui.draft = expenseDraft(e);
    go('#/expense');
    loadDraftPhotos(e.groupId);
  },
  'scan-open': () => { ui.scanSheet = true; render(); },
  'scan-close': () => { ui.scanSheet = false; render(); },
  'crop-cancel': () => { closeCrop(); render(); },
  'crop-rotate': () => {
    if (!ui.crop?.img) return;
    ui.crop.rotation = (ui.crop.rotation + 90) % 360;
    ui.crop.corners = rotateQuadCW(ui.crop.corners);
    ui.crop.hint = `Rotated to ${ui.crop.rotation}°. Drag corners if needed.`;
    drawCropCanvas(); syncCropOverlay();
    announceCrop(`Rotated receipt to ${ui.crop.rotation} degrees.`);
  },
  'crop-auto': () => {
    if (!ui.crop?.img) return;
    let q = ui.crop.autoCorners.map((p) => ({ ...p }));
    for (let i = 0; i < ((ui.crop.rotation % 360) + 360) % 360 / 90; i++) q = rotateQuadCW(q);
    ui.crop.corners = q;
    ui.crop.hint = ui.crop.autoFound ? 'Receipt edges found. Drag corners if needed.' : 'Drag corners to trim background, or tap Scan receipt.';
    syncCropOverlay();
    announceCrop(ui.crop.autoFound ? 'Auto-detected receipt corners restored.' : 'Full photo selected.');
  },
  'crop-full': () => {
    if (!ui.crop?.img) return;
    ui.crop.corners = fullReceiptQuad();
    ui.crop.hint = 'Full photo selected.';
    syncCropOverlay();
    announceCrop('Full photo selected.');
  },
  'crop-reset': () => {
    if (!ui.crop?.img) return;
    ui.crop.rotation = 0;
    ui.crop.corners = ui.crop.autoCorners.map((p) => ({ ...p }));
    ui.crop.hint = ui.crop.autoFound ? 'Receipt edges found. Drag corners if needed.' : 'Drag corners to trim background, or tap Scan receipt.';
    drawCropCanvas(); syncCropOverlay();
    announceCrop('Reset rotation and crop.');
  },
  'crop-scan': () => {
    if (!ui.crop?.img) return;
    const { file, img, corners, rotation } = ui.crop;
    const quad = corners.map((p) => ({ ...p }));
    closeCrop();
    scanFile(file, { img, quad, rotation });
  },
  'r-type': () => { const d = ui.draft; ui.scanSheet = false; d.receipt ||= emptyReceipt(); go('#/expense/receipt'); },
  'r-edit': (ds) => {
    const d = ui.draft, cur = d.currency;
    if (ds.u !== undefined) {
      // A line the reader could not place: guess from it, show it, let the person fix it.
      const raw = d.receipt.unclear[+ds.u], g = parseReceiptGuess(raw, cur);
      ui.rs = { k: 'item', i: -1, u: +ds.u, raw, name: g.name, qty: String(g.qty), unit: '', line: g.amount ? toInput(g.amount, cur) : '', lineTyped: !!g.amount };
    } else if (+ds.i >= 0) {
      const it = d.receipt.items[+ds.i], unit = it.qty > 0 && it.amount % it.qty === 0 ? it.amount / it.qty : null;
      ui.rs = { k: 'item', i: +ds.i, u: -1, raw: '', name: it.name, qty: String(it.qty), unit: unit === null ? '' : toInput(unit, cur), line: toInput(it.amount, cur), lineTyped: unit === null };
    } else ui.rs = { k: 'item', i: -1, u: -1, raw: '', name: '', qty: '1', unit: '', line: '', lineTyped: false };
    render(); document.getElementById('rs-name')?.focus();
  },
  'r-close': () => { ui.rs = null; render(); },
  'r-drop': (ds) => { ui.draft.receipt.unclear.splice(+ds.u, 1); render(); },
  'r-save-item': () => saveReceiptItem(false),
  'r-save-next': () => saveReceiptItem(true),
  'r-match-total': () => {
    const r = ui.draft?.receipt;
    if (!r) return;
    const cr = receiptCheck(receiptDoc(r));
    if (!cr.ok) return toast(cr.error || 'Could not match total.');
    r.total = Math.max(0, cr.data.expected_total || 0);
    r.guessed = false; r.printedSub = null; r.autoTotal = false;
    render();
    toast('Total updated');
  },
  'r-del-item': () => { const d = ui.draft; d.receipt.items.splice(ui.rs.i, 1); syncReceiptAutoTotal(d.receipt); ui.rs = null; render(); },
  'r-totals': () => {
    const r = ui.draft.receipt, cur = ui.draft.currency, v = (x) => (x ? toInput(x, cur) : '');
    const cr = receiptCheck(receiptDoc(r));
    ui.rs = {
      k: 'totals', taxInc: false,
      totalEdited: Boolean(r.total && cr.ok && r.total !== cr.data.expected_total),
      service: v(r.service), tax: v(r.tax), tax_label: r.tax_label || '', discount: v(r.discount),
      rounding: r.rounding ? `${r.rounding < 0 ? '-' : ''}${toInput(Math.abs(r.rounding), cur)}` : '',
      total: v(r.total),
    };
    render();
  },
  'r-tax-inc': () => {
    if (!ui.rs || ui.rs.k !== 'totals') return;
    ui.rs.taxInc = !ui.rs.taxInc;
    refreshReceiptTotalsSheet();
  },
  'r-svc-preset': (ds) => {
    if (!ui.rs || ui.rs.k !== 'totals') return;
    ui.rs.service = `${ds.pct}%`;
    const inp = document.getElementById('rs-service');
    if (inp) inp.value = ui.rs.service;
    refreshReceiptTotalsSheet();
  },
  'r-tax-preset': (ds) => {
    if (!ui.rs || ui.rs.k !== 'totals') return;
    ui.rs.tax = `${ds.pct}%`;
    ui.rs.tax_label = ds.lbl || '';
    const inp = document.getElementById('rs-tax');
    if (inp) inp.value = ui.rs.tax;
    refreshReceiptTotalsSheet();
  },
  'r-save-totals': () => {
    const d = ui.draft, s = ui.rs, v = totalsValues(s, d);
    if ([v.service, v.tax, v.discount, v.rounding].some((x) => x === null) || (!v.totalRawEmpty && v.total === null)) {
      return toast('Check the numbers.');
    }
    const exp = v.sub + v.service + v.tax - v.discount + v.rounding;
    Object.assign(d.receipt, {
      service: v.service, tax: v.tax, tax_label: s.taxInc ? '' : String(s.tax_label || '').trim().slice(0, 40),
      discount: v.discount, rounding: v.rounding,
      total: v.totalRawEmpty ? Math.max(0, exp) : v.total,
      autoTotal: !s.totalEdited && !d.receipt.printedSub,
      guessed: false, printedSub: null, derived: false,
    });
    ui.rs = null; render();
  },
  'r-who': (ds) => {
    const who = ui.draft.receipt.items[+ds.i].who, k = who.indexOf(ds.id);
    if (k >= 0) who.splice(k, 1); else who.push(ds.id);
    render();
  },
  'r-who-all': (ds) => {
    const d = ui.draft, it = d.receipt.items[+ds.i], m = draftMembers(d);
    it.who = m.every((id) => it.who.includes(id)) ? [] : [...m];
    render();
  },
  'r-assign-rem': () => {
    const d = ui.draft, m = draftMembers(d);
    let filled = 0;
    for (const it of d.receipt?.items || []) {
      if (!Array.isArray(it.who) || !it.who.length) { it.who = [...m]; filled++; }
    }
    if (!filled) return;
    render();
    toast('Remaining items split equally');
  },
  'r-use': () => {
    const d = ui.draft;
    d.method = 'receipt'; d.amountStr = toInput(d.receipt.total, d.currency);
    if (location.hash.endsWith('/assign')) history.go(-2); else go('#/expense');
  },
  'payer-open': () => { if (!ui.draft) return; ui.payerSheet = true; render(); },
  'payer-close': () => { ui.payerSheet = false; render(); },
  'payer-pick': (d) => {
    const x = ui.draft;
    if (!x) return;
    ui.payerSheet = false;
    if (d.id === '*') {
      x.payerMode = 'multi';
      if (!location.hash.endsWith('/split')) { go('#/expense/split'); return; }
    } else {
      x.payerMode = 'single';
      x.payerId = d.id;
    }
    render();
  },
  'person-open': (d) => {
    if (!ui.draft || ui.draft.type !== 'payment') return;
    const field = d.field === 'to' ? 'to' : 'from';
    ui.personSheet = { field, title: field === 'to' ? 'Paid to whom?' : 'Who paid?' };
    render();
  },
  'person-close': () => { ui.personSheet = null; render(); },
  'person-pick': (d) => {
    const x = ui.draft, s = ui.personSheet;
    if (!x || x.type !== 'payment' || !s) return;
    const picked = d.id;
    if (s.field === 'from') {
      if (picked === x.to) x.to = x.from;
      x.from = picked;
    } else {
      if (picked === x.from) x.from = x.to;
      x.to = picked;
    }
    ui.personSheet = null;
    render();
  },
  'x-method': (d) => {
    const x = ui.draft;
    x.method = d.m; x.vals = {};
    if (d.m === 'shares') draftMembers(x).forEach((id) => { x.vals[id] = '1'; });
    if (d.m === 'receipt') { x.receipt ||= emptyReceipt(); history.replaceState(null, '', '#/expense/receipt'); render(); return; }
    render();
  },
  'x-inc': (d) => { const x = ui.draft; x.inc[d.id] = x.inc[d.id] === false; render(); },
  // Select all / Deselect all: when everyone is ticked it clears the list, otherwise it ticks everyone.
  'x-all': () => {
    const x = ui.draft, m = draftMembers(x), all = m.every((id) => x.inc[id] !== false);
    x.inc = {}; if (all) m.forEach((id) => { x.inc[id] = false; });
    render();
  },
  'x-preset': (d) => {
    const p = S.settings.presets.find((x) => x.id === d.id), x = ui.draft;
    const m = draftMembers(x), hits = m.filter((id) => p.ids.includes(id));
    if (!hits.length) return toast('Nobody from this preset is in the group.');
    x.inc = {}; m.forEach((id) => { if (!p.ids.includes(id)) x.inc[id] = false; });
    render(); toast(`Using “${p.name}”`);
  },
  'x-preset-save': async () => {
    const x = ui.draft, ids = draftMembers(x).filter((id) => x.inc[id] !== false);
    if (ids.length < 2) return toast('Tick at least two people first.');
    const name = await openPrompt({
      title: 'Save split preset',
      label: 'Name this preset, e.g. “The usual 4”',
      value: `${ids.length} people`,
      okLabel: 'Save preset',
      maxLength: 30,
    });
    if (!name) return;
    S.settings.presets.push({ id: uid(), name: name.slice(0, 30), ids });
    await saveState(); render(); toast('Preset saved');
  },
  'photo-remove': (d) => { ui.draft.photos.splice(+d.i, 1); render(); },
  'view-photo': (d) => {
    const list = ui.draft.photos.filter((p) => p.data && photoSrc(p.data));
    if (!list.length) return;
    const i = list.indexOf(ui.draft.photos[+d.i]);
    ui.viewer = { list: list.map((p) => p.data), i: Math.max(0, i) }; render();
  },
  'viewer-step': (d) => { stepViewer(+d.d); },
  'viewer-share': async () => {
    const v = ui.viewer, data = v?.list?.[v.i];
    const blob = dataUrlToBlob(data);
    if (!blob) return toast('Could not share this photo.');
    const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
    const r = await shareFile(blob, `split-pay-photo.${ext}`, blob.type);
    if (r === 'downloaded') toast('Photo saved to Downloads');
  },
  'close-viewer': () => { ui.viewer = null; render(); },
  'save-expense': async () => {
    const d = ui.draft, c = draftCalc(d), desc = d.desc.trim();
    if (!desc) return toast('Type what the expense was for.');
    if (c.mathErr) return toast(c.mathErr);
    if (!c.amount) return toast('Enter an amount.');
    if (c.err) return toast(c.err);
    if (c.payErr) return toast(c.payErr);
    const g = group(d.groupId);
    // A new photo always gets a new ID, so shared groups upload it once.
    if (d.id && viewState(S.expenses, d.id, d.groupId) !== 'ok') return leaveDeleted(d);
    const normMap = (obj) => {
      const out = {};
      for (const [k, v] of Object.entries(obj || {})) {
        if (typeof v === 'string' && hasMathOp(v)) {
          const r = parseAmtResult(v, d.currency);
          out[k] = r.ok ? (r.amount ? toInput(r.amount, d.currency) : '0') : v;
        } else out[k] = v;
      }
      return out;
    };
    const savedVals = d.method === 'exact' || d.method === 'adjust' ? normMap(d.vals) : d.vals;
    const savedPayAmts = d.payerMode === 'multi' ? normMap(d.payAmts) : d.payAmts;
    const { photos, removed } = await savePhotos(d, d.id && S.expenses.find((x) => x.groupId === d.groupId && x.id === d.id));
    const date = parseIsoDate(d.date) ? d.date : today();
    const repeat = REPEAT_KINDS.has(d.repeat) ? d.repeat : 'none';
    const rec = { groupId: d.groupId, desc, category: d.category, amount: c.amount, currency: d.currency, date, note: d.note.trim(), payers: c.payers, shares: c.shares,
      repeat, repeatDay: Number(date.slice(8, 10)), photos, receipt: d.method === 'receipt' && d.receipt ? receiptDoc(d.receipt) : null,
      input: { method: d.method, inc: d.inc, vals: savedVals, payerMode: d.payerMode, payerId: d.payerId, payAmts: savedPayAmts, with: d.with }, updatedAt: nowIso(), updatedBy: S.me, deleted: false };
    if (d.id) Object.assign(S.expenses.find((x) => x.groupId === d.groupId && x.id === d.id), { ...rec, edited: true });
    else S.expenses.push({ id: uid(), createdAt: nowIso(), createdBy: S.me, ...rec });
    const repeated = runRepeats();
    const toView = ui.fromView; ui.fromView = false;
    if (!toView) ui.draft = null;
    await saveState();
    deletePhotos(g.id, removed);
    if (location.hash.includes('/split')) history.go(-2); else back();
    setTimeout(() => { if (location.hash.startsWith('#/expense') && !location.hash.includes('/view')) { history.replaceState(null, '', `#/g/${g.id}`); render(); } }, 150);
    toast(repeated ? `Saved, plus ${repeated} repeat${repeated === 1 ? '' : 's'} that were due` : d.id ? 'Expense updated' : 'Expense added');
  },
  'delete-expense': async () => {
    const e = S.expenses.find((x) => x.groupId === ui.draft.groupId && x.id === ui.draft.id);
    if (!e) return;
    if (!(await openConfirm({
      title: `Delete “${e.desc}”?`,
      body: 'This removes the expense and its photos for everyone in the group.',
      okLabel: 'Delete expense',
      danger: true,
    }))) return;
    e.deleted = true; e.repeat = 'none'; e.updatedAt = nowIso(); e.updatedBy = S.me;
    await dropPhotos(e);
    ui.draft = null; ui.fromView = false; await saveState(); go('#/g/' + e.groupId); toast('Expense deleted');
  },
  'new-payment': (d) => {
    const g = group(d.gid);
    const from = d.from || g.memberIds.find((id) => id !== S.me), to = d.to || S.me;
    if (!from) return toast('Add a friend first.');
    const cur = d.cur || S.settings.currency;
    ui.fromView = false;
    ui.draft = { type: 'payment', id: null, groupId: g.id, from, to, amountStr: d.amount ? toInput(+d.amount, cur) : '', currency: cur, date: today(), note: '', photos: [] };
    go('#/payment');
  },
  'view-payment': (d) => {
    const p = S.payments.find((x) => x.id === d.id && !x.deleted && (!d.gid || x.groupId === d.gid)); if (!p) return;
    ui.fromView = false;
    ui.draft = { type: 'payment', id: p.id, groupId: p.groupId, photos: draftPhotos(p) };
    go('#/payment/view');
    loadDraftPhotos(p.groupId);
  },
  'edit-payment': (d) => {
    const p = S.payments.find((x) => x.id === d.id && !x.deleted && (!d.gid || x.groupId === d.gid)); if (!p) return;
    ui.fromView = location.hash.includes('/view');
    ui.draft = paymentDraft(p);
    go('#/payment');
    loadDraftPhotos(p.groupId);
  },
  'save-payment': async () => {
    const d = ui.draft, ar = parseAmtResult(d.amountStr, d.currency);
    if (d.from === d.to) return toast('Pick two different people.');
    if (!ar.ok) return toast(ar.err || 'Check amount.');
    const amount = ar.amount;
    if (!amount) return toast('Enter an amount.');
    if (d.id && viewState(S.payments, d.id, d.groupId) !== 'ok') return leaveDeleted(d);
    const { photos, removed } = await savePhotos(d, d.id && S.payments.find((x) => x.groupId === d.groupId && x.id === d.id));
    const rec = { groupId: d.groupId, from: d.from, to: d.to, amount, currency: d.currency, date: d.date || today(), note: d.note.trim(), photos, updatedAt: nowIso(), updatedBy: S.me, deleted: false };
    if (d.id) Object.assign(S.payments.find((x) => x.groupId === d.groupId && x.id === d.id), { ...rec, edited: true });
    else S.payments.push({ id: uid(), createdAt: nowIso(), createdBy: S.me, ...rec });
    const toView = ui.fromView; ui.fromView = false;
    if (!toView) ui.draft = null;
    await saveState(); deletePhotos(d.groupId, removed); back();
    setTimeout(() => { if (location.hash.startsWith('#/payment') && !location.hash.includes('/view')) { history.replaceState(null, '', `#/g/${d.groupId}`); render(); } }, 150);
    toast(d.id ? 'Payment updated' : 'Payment saved');
  },
  'delete-payment': async () => {
    const p = S.payments.find((x) => x.groupId === ui.draft.groupId && x.id === ui.draft.id);
    if (!p) return;
    if (!(await openConfirm({
      title: 'Delete this payment?',
      body: 'This removes the payment and its photos for everyone in the group.',
      okLabel: 'Delete payment',
      danger: true,
    }))) return;
    p.deleted = true; p.updatedAt = nowIso(); p.updatedBy = S.me;
    await dropPhotos(p);
    ui.draft = null; ui.fromView = false; await saveState(); go('#/g/' + p.groupId); toast('Payment deleted');
  },
  'toggle-simplify': async (d) => { const g = group(d.gid); g.simplify = !g.simplify; g.updatedAt = nowIso(); await commit(); toast(g.simplify ? 'Simplify debts turned on' : 'Simplify debts turned off'); },
  'toggle-conv': (d) => { ui.conv[d.gid] = !ui.conv[d.gid]; render(); },
  'share-summary': (d) => {
    if (ui.gSheet) { ui.gSheet = null; render(); }
    const g = group(d.gid);
    const res = groupBalResult(g);
    if (!res.ok) return toast('Balances could not be calculated: ' + res.error);
    shareText(summaryText(g, res.data));
  },
  'share-image': async (d) => {
    if (ui.gSheet) { ui.gSheet = null; render(); }
    const g = group(d.gid);
    if (!g) return;
    const res = groupBalResult(g);
    if (!res.ok) return toast('Balances could not be calculated: ' + res.error);
    const lines = summaryLines(res.data).map(({ d: x, cur }) => ({ text: `${person(x.from).name} owes ${person(x.to).name}`, amount: fmt(x.amount, cur), tone: x.to === S.me ? 'pos' : x.from === S.me ? 'neg' : '' }));
    const exps = S.expenses.filter((e) => e.groupId === g.id && !e.deleted);
    const curs = [...new Set(exps.map((e) => e.currency))];
    let stats = [], categories = [], curNote = '';
    if (exps.length) {
      let finalCur = curs[0], convFn = null;
      if (curs.length > 1) {
        const fxState = totalsFx(curs, true);
        if (fxState.showConv) { finalCur = fxState.target; convFn = fxState.convFn; }
        else {
          const counts = Object.create(null);
          for (const e of exps) counts[e.currency] = (counts[e.currency] || 0) + 1;
          finalCur = curs.includes(S.settings.currency) ? S.settings.currency : curs.sort((a, b) => counts[b] - counts[a])[0];
          curNote = ` · ${safeCur(finalCur)} totals`;
        }
      }
      const scope = convFn ? exps : exps.filter((e) => e.currency === finalCur);
      const summary = totalsBreakdown(scope, { me: S.me, currency: finalCur, convFn });
      if (summary.ok) {
        stats = [
          { label: 'Total spent', value: fmt(summary.spent, finalCur) },
          { label: 'Items', value: String(summary.count) },
          { label: 'People', value: String(g.memberIds.length) },
        ];
        const catMax = Math.max(1, summary.byCat[0]?.[1] || 1);
        categories = summary.byCat.slice(0, 3).map(([c, v]) => ({
          label: `${c} ${catName(c)}`,
          amount: fmt(v, finalCur),
          ratio: Math.max(0.04, Math.max(0, v) / catMax),
        }));
      }
    }
    const payInfo = recapPayInfo({ bal: res.data, me: S.me, payInfo: S.settings.payInfo });
    const subtitle = `Trip recap · ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}${curNote}`;
    const blob = await summaryImage(groupTitle(g), subtitle, lines, { stats, categories, payInfo });
    const r = await shareFile(blob, `split-pay-${fileSafe(groupTitle(g))}.png`, 'image/png');
    if (r === 'downloaded') toast('Picture saved to Downloads');
  },
  'export-csv': async (d) => {
    if (ui.gSheet) { ui.gSheet = null; render(); }
    const g = group(d.gid);
    if (!hasItems(g)) return toast('Nothing to export yet.');
    const r = await shareFile(new Blob([groupCsv(g)], { type: 'text/csv' }), `split-pay-${fileSafe(groupTitle(g))}-${today()}.csv`, 'text/csv');
    if (r === 'downloaded') toast('Spreadsheet saved to Downloads');
  },
  remind: (d) => {
    const g = group(d.gid);
    if (!g) return;
    const pi = cleanPayInfo(S.settings.payInfo);
    const text = buildRemindText({
      fromName: person(d.from).name,
      toName: person(d.to).name,
      isMeTo: d.to === S.me,
      groupName: groupTitle(g),
      amountText: fmt(+d.amount, d.cur),
      payInfoText: pi.text,
      includePayInfo: pi.autoRemind,
    });
    shareText(text);
  },
  'tot-period': (d) => { ui.tot[d.gid].period = d.p; render(); },
  'tot-cur': (d) => { ui.tot[d.gid].cur = d.c; render(); },
  'tot-month': (d) => { ui.tot[d.gid].sel = +d.i; render(); },
  'tot-conv': (d) => { ui.tot[d.gid].conv = !ui.tot[d.gid].conv; render(); },
  'tot-cat-go': (d) => {
    const g = group(d.gid);
    if (!g) return;
    const period = ui.tot[d.gid]?.period;
    ui.gf[d.gid] = { mode: 'all', cat: d.c || '' };
    go(`#/g/${d.gid}`);
    if (period && period !== 'all') toast(`Showing all ${catName(d.c)} expenses in ${groupTitle(g)}`);
  },
  'tot-me-go': (d) => {
    const g = group(d.gid);
    if (!g) return;
    const period = ui.tot[d.gid]?.period;
    ui.gf[d.gid] = { mode: 'involved', cat: '' };
    go(`#/g/${d.gid}`);
    if (period && period !== 'all') toast(`Showing all your items in ${groupTitle(g)}`);
  },
  'otot-period': (d) => { ui.totAll.period = d.p; render(); },
  'otot-cur': (d) => { ui.totAll.cur = d.c; render(); },
  'otot-month': (d) => { ui.totAll.sel = +d.i; render(); },
  'otot-conv': () => { ui.totAll.conv = !ui.totAll.conv; render(); },
  'otot-cat-go': (d) => {
    ui.q = '';
    ui.sf = { kind: 'e', gid: '', cat: d.c || '' };
    ui.searchSkipFocus = true;
    go('#/search');
  },
  'pay-fill': (d) => {
    if (!ui.draft || ui.draft.type !== 'payment') return;
    const amt = Number(d.amount);
    if (!Number.isSafeInteger(amt) || amt <= 0) return;
    const next = toInput(amt, ui.draft.currency);
    const el = document.getElementById('p-amount-in');
    if (el) applyDraftInputValue(el, next);
    else { ui.draft.amountStr = next; render(); }
  },
  'payinfo-toggle': async () => {
    const pi = cleanPayInfo(S.settings.payInfo);
    pi.autoRemind = !pi.autoRemind;
    S.settings.payInfo = pi;
    clearTimeout(ui.payInfoTimer);
    ui.payInfoTimer = null;
    await saveQuiet();
    render();
  },
  'payinfo-copy': async () => {
    const text = cleanPayInfo(S.settings.payInfo).text.trim();
    const statusEl = document.getElementById('payinfo-copy-status');
    const reportStatus = (msg) => {
      if (!statusEl) return;
      clearTimeout(ui.payInfoCopyTimer);
      const next = msg === ui.lastCopyMsg ? `${msg}\u00A0` : msg;
      ui.lastCopyMsg = next;
      statusEl.textContent = '';
      requestAnimationFrame(() => { statusEl.textContent = next; });
      ui.payInfoCopyTimer = setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 2000);
    };
    if (!text) {
      reportStatus('Nothing to copy yet');
      toast('Add your payment details first.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      reportStatus('Copied');
      toast('Payment details copied.');
    } catch {
      reportStatus('Copy failed');
      toast('Could not copy on this device.');
    }
  },
  'send-slot': (d) => {
    const g = group(d.gid);
    shareText(`Join “${g.name}” on Split Pay. This link is just for you: ${slotLink(g, d.id)}`);
  },
  'slot-rotate': async (d) => {
    const g = group(d.gid);
    if (!g) return;
    if (!(await openConfirm({
      title: `Reset ${person(d.id).name}’s link?`,
      body: 'The old invite link stops working immediately. Existing expenses stay under this invite until they join with the new link.',
      okLabel: 'Reset link',
      danger: true,
    }))) return;
    try { await rotateSlotCode(g, d.id); toast('Invite link reset'); }
    catch (e) { toast(e?.code === 'permission-denied' ? 'Could not reset link. Publish the updated Firestore rules first.' : syncErrorText(e?.code || String(e))); }
  },
  'slot-revoke': async (d) => {
    const g = group(d.gid);
    if (!(await openConfirm({
      title: `Remove ${person(d.id).name}?`,
      body: `Remove ${person(d.id).name} from “${g.name}”? Their invite link stops working.`,
      okLabel: 'Remove invite',
      danger: true,
    }))) return;
    revokeSlot(g, d.id);
  },
  'g-reset-link': async (d) => {
    const g = group(d.gid);
    if (!g) return;
    if (!(await openConfirm({
      title: 'Reset group link?',
      body: 'The old link stops working immediately. Departed members cannot rejoin unless you share this new link.',
      okLabel: 'Reset link',
      danger: true,
    }))) return;
    try { await resetGroupLink(g); toast('Group link reset'); }
    catch (e) { toast(e?.code === 'permission-denied' ? 'Could not reset link. Publish the updated Firestore rules first.' : syncErrorText(e?.code || String(e))); }
  },
  'g-leave': async (d) => {
    const g = group(d.gid);
    if (sync.user && sync.groupState && Object.hasOwn(sync.groupState, g.id) && sync.groupState[g.id] !== 'ready') {
      return toast('Wait until this group finishes loading before leaving.');
    }
    const res = groupBalResult(g);
    if (!res.ok) return toast('Could not check your balance: ' + res.error);
    const nets = myNets(res.data);
    if (Object.values(nets).some((v) => v !== 0)) return toast('Settle up first: you still owe or are owed money in this group.');
    if (!(await openConfirm({
      title: `Leave “${g.name}”?`,
      body: 'You can only come back with a new invite link from the owner.',
      okLabel: 'Leave group',
      danger: true,
    }))) return;
    leaveGroup(g);
    log(`You left the group “${g.name}”.`);
    await saveQuiet(); history.replaceState(null, '', '#/'); render();
  },
  'g-delete': async (d) => {
    const g = group(d.gid);
    if (!(await openConfirm({
      title: `Delete “${g.name}”?`,
      body: 'Members will no longer see this group or add expenses to it.',
      okLabel: 'Delete group',
      danger: true,
    }))) return;
    g.deleted = true; g.updatedAt = nowIso();
    log(`You deleted the group “${g.name}”.`);
    await saveState(); history.replaceState(null, '', '#/'); render();
  },
  'cat-add': async () => {
    const e = document.getElementById('cat-e').value.trim(), n = document.getElementById('cat-n').value.trim();
    if (!e || !n) return toast('Type an emoji and a name.');
    if (S.settings.categories.some((c) => c.e === e)) return toast('That emoji is already used.');
    S.settings.categories.push({ e, n }); await commit();
  },
  'cat-del': async (d) => { S.settings.categories.splice(+d.i, 1); await commit(); },
  'preset-del': async (d) => { S.settings.presets = S.settings.presets.filter((p) => p.id !== d.id); S.settings.groupDefaults = cleanGroupDefaults(S.settings.groupDefaults, null, S.settings.presets); await commit(); },
  'lock-on': async () => {
    const a = document.getElementById('pin1').value, b = document.getElementById('pin2').value, err = document.getElementById('pin-err');
    if (!/^\d{4,8}$/.test(a)) { err.textContent = 'Use 4 to 8 digits.'; return; }
    if (a !== b) { err.textContent = 'The two PINs are different.'; return; }
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    S.settings.lock = { salt, hash: await hashPin(a, salt), bio: null, fails: 0, until: 0 };
    await commit(); toast('App lock is on');
  },
  'lock-off': () => { ui.pinOff = { err: '' }; render(); },
  'lock-off-close': () => { ui.pinOff = null; render(); },
  'lock-off-confirm': async () => {
    const input = document.getElementById('pin-off-input');
    const errEl = document.getElementById('pin-off-err');
    const btn = document.getElementById('pin-off-submit');
    if (!input || !ui.pinOff) return;
    if (btn) btn.disabled = true;
    const r = await checkPinWithLimit(input.value);
    if (btn) btn.disabled = false;
    if (r.busy || r.signedOut) return;
    if (!r.ok) {
      const msg = r.waitSec ? `Too many wrong tries. Wait ${r.waitSec}s.` : 'Wrong PIN.';
      if (ui.pinOff) ui.pinOff.err = msg;
      if (errEl) errEl.textContent = msg;
      input.value = '';
      input.focus();
      return;
    }
    ui.pinOff = null;
    S.settings.lock = null;
    await commit();
    toast('App lock is off');
  },
  'toggle-bio': async () => {
    const L = S.settings.lock;
    if (L.bio) { L.bio = null; await commit(); return; }
    try {
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: 'Split Pay' },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: person(S.me).name, displayName: person(S.me).name },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60_000,
      } });
      L.bio = b64(cred.rawId); await commit(); toast('Fingerprint unlock is on');
    } catch { toast('This phone did not allow fingerprint unlock.'); }
  },
  'toggle-theme': async () => { S.settings.theme = S.settings.theme === 'light' ? 'dark' : 'light'; await commit(); },
  backup: async () => {
    const blob = new Blob([await backupText()], { type: 'application/json' });
    const r = await shareFile(blob, `split-pay-backup-${today()}.json`, 'application/json');
    if (r === 'downloaded') toast('Backup file saved to Downloads');
  },
  'legacy-download': async () => {
    const text = JSON.stringify({ app: 'split-pay', version: 2, exportedAt: nowIso(), state: legacy, photos: await legacyPhotosFor(legacy) });
    const r = await shareFile(new Blob([text], { type: 'application/json' }), 'split-pay-1x-data.json', 'application/json');
    if (r === 'downloaded') toast('File saved to Downloads');
  },

  // ---- log-in and joining
  'auth-google': async () => {
    const a = ui.auth;
    if (a.busy) return;
    a.err = ''; a.googleErr = ''; a.info = '';
    a.busy = 'google'; render();
    try {
      await logInWithGoogle();
      toast('Signed in with Google');
    } catch (e) {
      const code = e?.code || String(e);
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        sync.error = '';
        a.googleErr = syncErrorText(code);
        if (['auth/popup-blocked', 'auth/operation-not-allowed', 'auth/unauthorized-domain', 'auth/account-exists-with-different-credential'].includes(code)) {
          a.emailOpen = true;
        }
      }
    } finally {
      a.busy = '';
      render();
    }
  },
  'auth-email-toggle': () => {
    const a = ui.auth;
    if (a.busy) return;
    a.emailOpen = !a.emailOpen;
    a.err = ''; a.info = '';
    render();
    if (a.emailOpen) document.getElementById('auth-email')?.focus();
  },
  'auth-pw-toggle': () => {
    ui.auth.showPw = !ui.auth.showPw;
    render();
    document.getElementById('auth-password')?.focus();
  },
  'auth-mode': (d) => {
    if (ui.auth.busy) return;
    Object.assign(ui.auth, { mode: d.m, err: '', info: '', password: '', showPw: false });
    render();
  },
  'auth-submit': async () => {
    const a = ui.auth;
    if (a.busy) return;
    a.err = ''; a.info = '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email.trim())) {
      a.err = 'Type your email address.';
      render();
      document.getElementById('auth-email')?.focus();
      return;
    }
    if (a.mode !== 'reset' && a.password.length < 6) {
      a.err = 'Use a password of at least 6 characters.';
      render();
      document.getElementById('auth-password')?.focus();
      return;
    }
    a.busy = 'email'; render();
    try {
      if (a.mode === 'reset') { await resetPassword(a.email); a.info = 'If this email has an account, a reset link is on its way. Check your inbox (and spam).'; a.mode = 'login'; }
      else {
        const mode = a.mode;
        if (mode === 'signup') await createAccount(a.email, a.password); else await logIn(a.email, a.password);
        Object.assign(a, { password: '', showPw: false });
        toast(mode === 'signup' ? 'Account created' : 'Logged in');
      }
    } catch (e) { sync.error = ''; a.err = syncErrorText.call(null, e.code || String(e)); }
    finally { a.busy = ''; render(); }
  },
  'sign-out': async () => {
    if (!(await openConfirm({
      title: 'Log out?',
      body: 'Your groups stay online. Log in again to see them.',
      okLabel: 'Log out',
    }))) return;
    await doSignOut();
  },
  'send-invite': (d) => {
    const g = group(d.gid);
    if (!g) return;
    shareText(`Join “${g.name}” on Split Pay, so we can all add expenses: ${groupLink(g)}`);
  },
  'qr-open': (d) => {
    if (!d.gid || !group(d.gid)) return;
    ui.gSheet = null;
    ui.qrSheet = d.gid;
    render();
  },
  'qr-close': () => { ui.qrSheet = null; render(); },
  'qr-copy': async (d) => {
    const g = group(d.gid);
    if (!g) return;
    try {
      await navigator.clipboard.writeText(groupLink(g));
      toast('Invite link copied.');
    } catch {
      toast('Could not copy on this device.');
    }
  },
  'link-google': async () => {
    if (ui.linkBusy || !sync.user) return;
    if (navigator.onLine === false) return toast('No internet connection.');
    ui.linkBusy = true;
    render();
    try {
      await linkWithGoogle();
      toast('Google account linked');
    } catch (e) {
      const code = e?.code || String(e);
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        sync.error = '';
        toast(syncErrorText(code));
      }
    } finally {
      ui.linkBusy = false;
      render();
    }
  },
  'join-go': async () => {
    const j = ui.join;
    if (!j || j.state === 'busy' || j.state === 'done' || !S || !sync.user || sync.user.uid !== S.me) return;
    const { key, gid, code, sid } = j;
    j.state = 'busy'; j.err = '';
    render();
    try {
      if (sid) await claimSlot(gid, sid, code); else await joinGroup(gid, code);
      if (ui.join?.key === key) ui.join.state = 'done';
      log('You joined a group with an invite link.');
      await saveQuiet();
    } catch (e) {
      if (ui.join?.key === key) Object.assign(ui.join, { state: 'err', err: syncErrorText(e.code || String(e)) });
    }
    render();
  },
  'join-cancel': () => { ui.join = null; history.replaceState(null, '', '#/'); render(); },

  // Adding people and verifying email
  'am-email': (d) => mailInvite([d.email], group(d.gid)),
  'am-add': (d) => {
    const g = group(d.gid);
    if (addFriend(g.id, d.id)) { toast(`${person(d.id).name} was added`); log(`You added ${person(d.id).name} to “${g.name}”.`); }
    else toast('Could not add them. Share the group link instead.');
  },
  'am-contacts': async (d) => {
    const g = group(d.gid);
    let picked;
    try { picked = await navigator.contacts.select(['name', 'email'], { multiple: true }); } catch { return toast('Could not open your contacts.'); }
    if (!picked?.length) return;
    const emails = picked.map((c) => (c.email || []).find((e) => EMAIL_RE.test(e.trim()))).filter(Boolean);
    const missing = picked.length - emails.length;
    if (missing) toast(`${missing === 1 ? '1 contact has' : `${missing} contacts have`} no email. Share the group link with them instead.`);
    if (emails.length) mailInvite(emails, g);
  },
  'verify-send': async () => {
    ui.verify = 'busy'; softRender();
    try { await sendVerifyEmail(); ui.verify = 'sent'; } catch (e) { ui.verify = ''; toast(syncErrorText(e.code || String(e))); }
    softRender();
  },
  'verify-check': async () => {
    if (await recheckVerified()) toast('Email verified');
    else toast('Not verified yet. Open the link in the email first.');
  },
  'dup-expense': (d) => {
    const e = S.expenses.find((x) => x.id === d.id && (!d.gid || x.groupId === d.gid));
    const g = e && group(e.groupId);
    if (!e || !g) return;
    ui.fromView = false;
    ui.draft = cloneExpenseToDraft(e, g, { keepReceipt: true });
    ui.payerSheet = false; ui.scanSheet = false;
    history.replaceState(null, '', '#/expense');
    render();
    toast('Copied from previous expense');
  },
  'x-tpl': (d) => {
    const e = S.expenses.find((x) => x.id === d.id && x.groupId === d.gid && !x.deleted);
    const g = e && group(e.groupId);
    if (!e || !g) return;
    ui.draft = cloneExpenseToDraft(e, g, { keepReceipt: false });
    render();
    toast(`Filled from “${e.desc}”`);
  },
  'gbal-toggle': async (d) => {
    if (!d.gid || d.gid === '__proto__' || !group(d.gid)) return;
    S.settings.balMin = cleanPlainMap(S.settings.balMin);
    if (S.settings.balMin[d.gid]) delete S.settings.balMin[d.gid];
    else S.settings.balMin[d.gid] = true;
    await saveQuiet();
    render();
  },
  'gmore-open': () => { ui.gSheet = 'more'; render(); },
  'gfilter-open': () => { ui.gSheet = 'filter'; render(); },
  'afilter-open': () => { ui.gSheet = 'afilter'; render(); },
  'sfilter-open': () => { ui.gSheet = 'sfilter'; ui.searchSkipFocus = true; render(); },
  'gsheet-close': () => { if (ui.gSheet === 'sfilter') ui.searchSkipFocus = true; ui.gSheet = null; render(); },
  'g-search': (d) => {
    ui.gSheet = null; ui.q = '';
    ui.sf = { kind: 'all', gid: d.gid || '', cat: '' };
    ui.searchForceFocus = true; ui.searchSkipFocus = false;
    go('#/search');
  },
  'gf-mode': (d) => { ui.gf[d.gid] = { ...(ui.gf[d.gid] || { cat: '' }), mode: d.m }; render(); },
  'gf-clear': (d) => { delete ui.gf[d.gid]; render(); },
  'af-mode': (d) => { ui.af.mode = d.m; render(); },
  'af-clear': () => { ui.af = { mode: 'all', gid: '' }; render(); },
  'search-clear': () => { ui.q = ''; ui.searchSkipFocus = true; render(); document.getElementById('search-box')?.focus(); },
  'sf-kind': (d) => { ui.sf.kind = d.k; ui.searchSkipFocus = true; render(); },
  'sf-reset': () => { ui.sf = { kind: 'all', gid: '', cat: '' }; ui.searchSkipFocus = true; render(); },
  'sf-clear': () => { ui.q = ''; ui.sf = { kind: 'all', gid: '', cat: '' }; ui.searchSkipFocus = true; render(); },
  'math-op': (d) => {
    if (!ui.draft) return;
    const el = resolveMathInput(d.target);
    if (!el || el.readOnly) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + d.op + el.value.slice(end);
    if (next.length > 80) return;
    applyDraftInputValue(el, next);
    el.focus();
    const caret = start + d.op.length;
    try { el.setSelectionRange(caret, caret); } catch {}
  },
  'math-eq': (d) => {
    if (!ui.draft) return;
    const el = resolveMathInput(d.target);
    if (!el || el.readOnly) return;
    const r = parseAmtResult(el.value, ui.draft.currency);
    if (!r.ok) { toast(r.err || 'Check expression.'); el.focus(); return; }
    if (!r.isExpr) return;
    const next = r.amount ? toInput(r.amount, ui.draft.currency) : '0';
    applyDraftInputValue(el, next);
    el.focus();
    try { el.setSelectionRange(next.length, next.length); } catch {}
  },
};

function stepViewer(dir) {
  const v = ui.viewer;
  if (!v || v.list.length < 2) return;
  v.i = (v.i + dir + v.list.length) % v.list.length;
  render();
}
// Swipe left or right in the photo viewer.
let swipeX = null;
document.addEventListener('touchstart', (e) => { swipeX = ui.viewer ? e.touches[0].clientX : null; }, { passive: true });
document.addEventListener('touchend', (e) => {
  if (swipeX === null || !ui.viewer) return;
  const dx = e.changedTouches[0].clientX - swipeX;
  swipeX = null;
  if (Math.abs(dx) > 50) { ui.swiped = Date.now(); stepViewer(dx < 0 ? 1 : -1); }
});
document.addEventListener('pointerdown', (e) => {
  // Keep focus inside the active amount input while tapping Quick Math buttons on touch screens.
  if (e.target.closest?.('.math-btn')) e.preventDefault();
});
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (el?.matches?.('input[data-in="x-val"], input[data-in="x-pay"]') && ui.draft?.type === 'expense') {
    ui.mathTarget = { kind: el.dataset.in, id: el.dataset.id };
    updateMathUi('s-math', el.value, ui.draft.currency);
  }
});
document.addEventListener('focusout', (e) => {
  if (e.target?.dataset?.in === 'payinfo-text') flushPayInfoSave();
});
document.addEventListener('click', (e) => {
  if (ui.swiped && Date.now() - ui.swiped < 400) return; // the tap that ended a swipe must not close the viewer
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el.dataset, el);
});

// Inputs
let wbTimer;
const inputs = {
  d: (v, ds) => { ui.draft[ds.k] = v; if (ds.re) render(); },
  'x-amount': (v) => { ui.draft.amountStr = v; refreshSplit(); },
  'x-cur': (v) => { ui.draft.currency = v; refreshSplit(); },
  'p-amount': (v) => { ui.draft.amountStr = v; updateMathUi('p-math', v, ui.draft.currency); refreshPayment(); },
  'p-cur': (v) => { ui.draft.currency = v; render(); },
  'payinfo-text': (v) => {
    const pi = cleanPayInfo(S.settings.payInfo);
    pi.text = v.slice(0, 240);
    S.settings.payInfo = pi;
    const cnt = document.getElementById('payinfo-count');
    const meta = document.getElementById('payinfo-meta');
    const prev = document.getElementById('payinfo-preview');
    if (cnt) cnt.textContent = `${pi.text.length} / 240`;
    if (meta) meta.classList.toggle('warn', pi.text.length >= 220);
    if (prev) prev.textContent = payInfoPreviewText(pi);
    clearTimeout(ui.payInfoTimer);
    ui.payInfoTimer = setTimeout(() => { ui.payInfoTimer = null; saveQuiet(); }, 200);
  },
  'x-group': (v) => { const x = ui.draft, def = groupDefaultSplit(v); x.groupId = v; x.keep = []; x.inc = def.inc; x.vals = def.vals; x.payAmts = {}; x.with = {}; x.payerMode = 'single'; x.payerId = S.me; x.method = def.method; ui.mathTarget = null; render(); },
  'gf-cat': (v, ds) => { ui.gf[ds.gid] = { ...(ui.gf[ds.gid] || { mode: 'all' }), cat: v }; render(); },
  'af-gid': (v) => { ui.af.gid = v; render(); },
  'g-def-split': async (v, ds) => {
    S.settings.groupDefaults ||= {};
    if (v) S.settings.groupDefaults[ds.gid] = v;
    else delete S.settings.groupDefaults[ds.gid];
    await saveQuiet();
    toast('Default split saved');
  },
  'x-val': (v, ds) => { ui.draft.vals[ds.id] = v; refreshSplit(); },
  'x-pay': (v, ds) => { ui.draft.payAmts[ds.id] = v; refreshSplit(); },
  // Typing changes the screen at once; the upload waits until typing pauses.
  'g-name': (v, ds) => { const g = group(ds.gid); if (v.trim()) { g.name = v.trim().slice(0, 30); clearTimeout(wbTimer); wbTimer = setTimeout(saveState, 600); } },
  'g-type': async (v, ds) => { const g = group(ds.gid); g.type = v; await commit(); },
  'g-date': (v, ds) => { const g = group(ds.gid); g[ds.k] = v; saveState(); },
  'am-q': (v, ds) => {
    const g = group(ds.gid); ui.amQ = v;
    document.getElementById('am-mail').innerHTML = mailRow(g);
    document.getElementById('am-results').innerHTML = addResults(g);
  },
  'slot-link': async (v, ds, el) => {
    if (!v) return;
    const g = group(ds.gid);
    const ok = await openConfirm({
      title: `Is ${person(ds.id).name} really ${person(v).name}?`,
      body: `Everything under ${person(ds.id).name} becomes ${person(v).name}'s. This cannot be undone.`,
      okLabel: `Yes, link to ${person(v).name}`,
    });
    if (ok) linkSlot(g, ds.id, v);
    else if (el) el.value = '';
  },
  wb: (v, ds) => {
    const g = group(ds.gid);
    g.whiteboard = v.slice(0, 10000);
    const cnt = document.getElementById('wb-count'), meta = document.getElementById('wb-meta');
    if (cnt) cnt.textContent = `${g.whiteboard.length.toLocaleString('en-US')} / 10,000`;
    if (meta) meta.classList.toggle('warn', g.whiteboard.length >= 9500);
    clearTimeout(wbTimer); wbTimer = setTimeout(saveState, 600);
  },
  search: (v) => {
    ui.q = v;
    const data = searchMatchData();
    const res = document.getElementById('results');
    if (res) res.innerHTML = searchResults(data);
    const sfb = document.getElementById('sf-bar');
    if (sfb) sfb.innerHTML = searchBarHtml(data);
    const wrap = document.getElementById('search-box')?.closest('.search-wrap');
    if (!wrap) return;
    const x = wrap.querySelector('.search-x');
    if (ui.q && !x) wrap.insertAdjacentHTML('beforeend', '<button type="button" class="search-x" data-act="search-clear" aria-label="Clear search">×</button>');
    else if (!ui.q && x) x.remove();
  },
  'sf-gid': (v) => { ui.sf.gid = v; ui.searchSkipFocus = true; render(); },
  'sf-cat': (v) => { ui.sf.cat = v; ui.searchSkipFocus = true; render(); },
  rate: (v, ds) => { if (!Object.hasOwn(CUR, ds.c)) return; S.settings.rates[ds.c] = v.trim(); saveState(); },
  'me-name': (v) => {
    if (!v.trim()) return;
    clearTimeout(ui.nameTimer);
    ui.nameTimer = setTimeout(() => setProfile(v.trim().slice(0, 30), person(S.me).color || colorFor(S.me)).catch(() => toast('Could not save your name. It will retry when you change it again.')), 700);
  },
  'set-cur': (v) => { S.settings.currency = v; saveState(); },
  auth: (v, ds) => {
    ui.auth[ds.k] = v;
    ui.auth.err = '';
    const err = document.getElementById('auth-err');
    if (err) err.textContent = '';
  },
  'ob-name': (v) => {
    ui.obName = v;
    ui.obErr = '';
    const err = document.getElementById('ob-err');
    if (err) err.textContent = '';
  },
  // Receipt edit sheets: typing changes the sheet's values; the receipt changes on Save.
  rs: (v, ds) => {
    const s = ui.rs; if (!s) return;
    s[ds.k] = v;
    const cur = ui.draft.currency;
    if (s.k === 'item') {
      if (ds.k === 'line') s.lineTyped = true;
      else if ((ds.k === 'qty' || ds.k === 'unit') && money(s.unit, cur) !== null) {
        s.lineTyped = false;
        s.line = toInput(Math.max(1, parseInt(s.qty, 10) || 1) * money(s.unit, cur), cur);
        const el = document.getElementById('rs-line'); if (el) el.value = s.line;
      }
    } else {
      if (ds.k === 'tax') {
        const norm = normPct(v);
        const hit = TAX_PRESETS.find(([p]) => norm === `${p}%`);
        s.tax_label = hit ? hit[1] : '';
      } else if (ds.k === 'total') {
        s.totalEdited = true;
      }
      refreshReceiptTotalsSheet();
    }
  },
};
document.addEventListener('submit', (e) => {
  const id = e.target?.id;
  if (id === 'auth-form') { e.preventDefault(); actions['auth-submit'](); }
  else if (id === 'ob-form') { e.preventDefault(); actions.onboard(); }
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-in]');
  if (!el || el.dataset.in === 'slot-link') return; // handled on "change"
  if (inputs[el.dataset.in]) inputs[el.dataset.in](el.value, el.dataset, el);
});
document.addEventListener('change', async (e) => {
  if (e.target.dataset?.receipt && e.target.files[0] && ui.draft) { const f = e.target.files[0]; e.target.value = ''; openCropPreview(f); return; }
  if (e.target.id === 'x-photo-file' && e.target.files[0]) {
    const d = ui.draft;
    try {
      const data = await compressImage(e.target.files[0]);
      if (ui.draft === d && d.photos.length < MAX_PHOTOS) { d.photos.push({ id: null, at: nowIso(), data, loaded: true, isNew: true }); render(); }
    } catch { toast('Could not read that picture.'); }
    return;
  }
  // Selects that act on "change" (a pick, not every keystroke).
  const el = e.target.closest('select[data-in="slot-link"]');
  if (el) inputs[el.dataset.in](el.value, el.dataset, el);
});
$app.addEventListener('toggle', (e) => {
  if (e.target?.id === 'settled-details') ui.settledOpen = e.target.open;
  else if (e.target?.id === 'settled-friends') ui.settledFriendsOpen = e.target.open;
}, true);
document.addEventListener('keydown', (e) => {
  if (ui.viewer) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); stepViewer(-1); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); stepViewer(1); return; }
  }
  if (e.key !== 'Enter' || e.isComposing) return;
  if (e.target.id === 'prompt-input') { e.preventDefault(); actions['modal-ok'](); }
  if (e.target.id === 'lock-pin') actions.unlock();
  if (e.target.id === 'pin-off-input') actions['lock-off-confirm']();
  if (e.target.matches?.('#x-amount-in, #p-amount-in, input[data-in="x-val"], input[data-in="x-pay"]') && hasMathOp(e.target.value)) {
    e.preventDefault();
    const target = e.target.id === 'x-amount-in' ? 'x-amount' : e.target.id === 'p-amount-in' ? 'p-amount' : 'split';
    actions['math-eq']({ target });
  }
});
window.addEventListener('resize', () => { if (ui.crop?.img) { drawCropCanvas(); syncCropOverlay(); } });

// Boot
(async () => {
  try {
    await loadCore();
    const saved = await kvGet('state');
    if (saved && (saved.version || 0) < 3) {
      // 1.x data: 2.0 starts fresh. Keep the old data so it can be saved online and downloaded.
      await kvPut('legacy-1x', saved);
      await kvPut('state', null);
      S = null;
    } else S = saved ? migrate(saved) : null;
    legacy = await kvGet('legacy-1x');
    if (S) ui.locked = !!S.settings.lock;
    initSync({
      getS: () => S, setView, onUser: onAccount,
      onRemoteSignOut: () => { resetUiTransient(); S = null; legacy = null; location.reload(); },
      onSyncStatus: refreshSyncPill,
      saveQuiet, rerender: (soft) => (soft ? softRender() : render()), toast, log, nm,
    });
    render(); // this phone's copy, or "Split Pay" while the log-in check runs
    start().catch(() => { ui.authFailed = true; }).then(() => render());
  } catch (err) {
    $app.innerHTML = `<div class="page"><div class="empty"><b>Split Pay could not start</b>${esc(err.message || err)}</div></div>`;
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
