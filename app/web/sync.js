// Split Pay 2.0: Firestore is the only source of truth (docs/08-central-db.md).
// This file listens to Firestore, builds the app's view with model.js, and writes changes back.
// Firestore keeps its own offline cache, so the app works without signal and uploads later.
import { firebaseConfig } from './firebase-config.js';
import { derive, overlay, sigs, pending, itemDoc, itemDocValid, groupEdit, inviteCode, newSlotId, isSlot, photoList, photoCutoff, photoExpired } from './model.js';
import { photoGet, photoPut, shrinkDataUrl } from './media.js';

const CDN = 'https://www.gstatic.com/firebasejs/10.14.1';
const G = 'groups2';
let fb = null, loading = null, H = null;

/** Live status, read by the screens. profile: undefined = still loading, null = this account has no name yet. */
export const sync = { user: null, ready: false, error: '', busy: '', profile: undefined, groupsReady: false };

/** hooks: getS(), setView(view), onUser(uid), saveQuiet(), rerender(soft), toast(msg), log(text), nm(id) */
export function initSync(hooks) { H = hooks; }

// Local test double (never on the real site): http://localhost…/web/?fake loads ../dev/fake-firebase.js.
const FAKE = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('fake');

async function load() {
  if (fb) return fb;
  loading ||= (async () => {
    const [app, auth, fs] = FAKE
      ? await import('../dev/fake-firebase.js').then((m) => m.modules())
      : await Promise.all([import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`)]);
    const a = app.initializeApp(firebaseConfig);
    const db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
    const au = auth.getAuth(a);
    fb = { auth, fs, db, au };
    await new Promise((resolve) => {
      auth.onAuthStateChanged(au, (u) => {
        sync.user = u ? { uid: u.uid, email: u.email || '', verified: !!u.emailVerified } : null;
        sync.ready = true;
        onUser();
        resolve();
      });
    });
    return fb;
  })();
  try { return await loading; } catch (e) { loading = null; throw e; }
}

/** Start loading Firebase early. */
export function warm() { if (!fb) load().catch(() => {}); }
/** Called at start-up: everyone must be logged in. Throws when Firebase cannot load (offline, first time). */
export async function start() { await load(); }

const cleanEmail = (e) => String(e || '').trim().toLowerCase();
export async function logIn(email, password) { const { auth, au } = await load(); await auth.signInWithEmailAndPassword(au, cleanEmail(email), password); }
export async function createAccount(email, password) {
  const { auth, au } = await load();
  await auth.createUserWithEmailAndPassword(au, cleanEmail(email), password);
  await sendVerifyEmail().catch(() => {}); // the banner offers "Send again" if this one fails
}
/** Email a "verify your address" link (Firebase sends it; free plan allows about 1,000 a day). */
export async function sendVerifyEmail() { const { auth, au } = await load(); if (au.currentUser) await auth.sendEmailVerification(au.currentUser); }
/** After the link was clicked (on any device): ask Firebase again. Returns true when verified. */
export async function recheckVerified() {
  const { au } = await load();
  if (!au.currentUser || !sync.user) return false;
  try { await au.currentUser.reload(); } catch { /* offline: keep what we knew */ }
  const v = !!au.currentUser?.emailVerified;
  if (sync.user && v !== sync.user.verified) { sync.user.verified = v; H.rerender(true); }
  return v;
}
export async function resetPassword(email) { const { auth, au } = await load(); await auth.sendPasswordResetEmail(au, cleanEmail(email)); }
/** Log out and wipe Firestore's copy on this phone, so the next person can't read it offline. */
export async function signOut() {
  const { auth, au, fs, db } = await load();
  stopAll();
  await auth.signOut(au);
  try { await fs.terminate(db); await fs.clearIndexedDbPersistence(db); } catch { /* another tab still has it open */ }
}

// ------------------------------------------------------------- listening
const dict = () => Object.create(null);
const hasOwn = (o, k) => !!o && Object.hasOwn(o, k);
const MAX_WRITES_PER_MIN = 80;
const raw = { groups: dict(), items: dict(), profiles: dict() };
let hints = dict();
let mirror = dict();        // fingerprints of the last view built from Firestore
let sent = dict();          // fingerprints already written (waiting for Firestore to echo them)
const drop = new Set();     // keys Firebase refused: show the online version again
const refusedSigs = new Map(); // key -> { sig, until, count } to stop infinite rejected retries
const writeTimes = [];
let rateWarned = false;
let anyNonPending = false;
const subs = { groups: null, hints: null, items: new Map(), profiles: new Map() };
let groupsPrimed = false;
const itemsPrimed = new Set();

function isSuppressed(key, sig) {
  const r = refusedSigs.get(key);
  return !!(r && r.sig === sig && Date.now() < r.until);
}
function canWrite() {
  const cutoff = Date.now() - 60_000;
  while (writeTimes.length && writeTimes[0] < cutoff) writeTimes.shift();
  if (writeTimes.length >= MAX_WRITES_PER_MIN) return false;
  writeTimes.push(Date.now());
  return true;
}

function stopAll() {
  subs.groups?.(); subs.hints?.();
  subs.groups = subs.hints = null;
  for (const u of subs.items.values()) u();
  for (const u of subs.profiles.values()) u();
  subs.items.clear(); subs.profiles.clear(); itemsPrimed.clear();
  raw.groups = dict(); raw.items = dict(); raw.profiles = dict(); hints = dict();
  mirror = dict(); sent = dict();
  drop.clear(); refusedSigs.clear(); writeTimes.length = 0;
  rateWarned = false; anyNonPending = false;
  groupsPrimed = false;
  sync.groupsReady = false;
  sync.profile = undefined;
}

const data = (snap) => snap.data({ serverTimestamps: 'estimate' });

function onUser() {
  stopAll();
  sync.error = '';
  if (!sync.user) { H.rerender(); return; }
  const me = sync.user.uid;
  H.onUser(me);
  const S = H.getS();
  mirror = S ? sigs(S) : dict(); // what this phone saved last time counts as already online
  const { fs, db } = fb;
  watchProfile(me);
  subs.hints = fs.onSnapshot(fs.collection(db, 'users', me, 'hints'), (snap) => {
    const nextHints = dict();
    for (const d of snap.docs) nextHints[d.id] = d.data().text || '';
    hints = nextHints;
    rebuild();
  }, () => {});
  const q = fs.query(fs.collection(db, G), fs.where('memberUids', 'array-contains', me));
  subs.groups = fs.onSnapshot(q, (snap) => {
    const hasPending = !!(snap.metadata?.hasPendingWrites || snap.docChanges().some((c) => c.doc.metadata?.hasPendingWrites));
    for (const ch of snap.docChanges()) {
      const id = ch.doc.id;
      if (ch.type === 'removed') {
        delete raw.groups[id]; delete raw.items[id];
        subs.items.get(id)?.(); subs.items.delete(id); itemsPrimed.delete(id);
        continue;
      }
      const d = data(ch.doc);
      if (ch.type === 'added' && groupsPrimed && !ch.doc.metadata.hasPendingWrites && d.ownerUid !== me) H.log(`You are now in “${d.name}”.`);
      raw.groups[id] = d;
      if (d.deleted) {
        subs.items.get(id)?.(); subs.items.delete(id); itemsPrimed.delete(id); delete raw.items[id];
        continue;
      }
      if (!subs.items.has(id)) watchItems(id);
      for (const u of [...(d.memberUids || []), ...(d.pastUids || []), ...Object.values(d.claims || {})]) watchProfile(u);
    }
    groupsPrimed = true;
    sync.groupsReady = true;
    sync.error = '';
    rebuild(hasPending);
  }, (err) => { sync.error = err.code || String(err); H.rerender(true); });
  H.rerender(true);
}

function watchProfile(uid) {
  if (!uid || subs.profiles.has(uid)) return;
  const { fs, db } = fb;
  subs.profiles.set(uid, fs.onSnapshot(fs.doc(db, 'profiles', uid), (snap) => {
    if (snap.exists()) raw.profiles[uid] = snap.data();
    else delete raw.profiles[uid];
    if (uid === sync.user?.uid) {
      // A missing profile read from the offline cache may just not be downloaded yet.
      sync.profile = snap.exists() ? snap.data() : snap.metadata.fromCache ? sync.profile : null;
    }
    rebuild();
  }, () => {}));
}

function watchItems(gid) {
  const { fs, db } = fb;
  subs.items.set(gid, fs.onSnapshot(fs.collection(db, G, gid, 'items'), (snap) => {
    const items = (raw.items[gid] ||= dict());
    const hasPending = !!(snap.metadata?.hasPendingWrites || snap.docChanges().some((c) => c.doc.metadata?.hasPendingWrites));
    for (const ch of snap.docChanges()) {
      if (ch.type === 'removed') { delete items[ch.doc.id]; continue; }
      const d = data(ch.doc);
      items[ch.doc.id] = d;
      if (!d.deleted) for (const p of photoList(d)) fetchPhoto(gid, p.id); // keep a copy, so it also shows offline
    }
    if (!itemsPrimed.has(gid)) setTimeout(() => cleanOldPhotos(gid), 5000); // once per start, after things settle
    itemsPrimed.add(gid);
    rebuild(hasPending);
  }, (err) => { sync.error = err.code || String(err); }));
}

let rebuildQueued = false;
function rebuild(fromPending = false) {
  if (!fromPending) anyNonPending = true;
  if (rebuildQueued) return;
  rebuildQueued = true;
  queueMicrotask(() => {
    rebuildQueued = false;
    const fromPendingEcho = !anyNonPending;
    anyNonPending = false;
    if (!sync.user || !sync.groupsReady) return;
    const next = derive(raw, sync.user.uid, hints);
    const fresh = sigs(next);
    overlay(next, H.getS(), mirror, drop); // keep changes made here that are not online yet
    drop.clear();
    mirror = fresh;
    H.setView(next, { fromPendingEcho });
    push();
  });
}

// ---------------------------------------------------------------- writing
/** Write whatever changed on this phone. Call right after changing the view (before any await). */
export function push() {
  const S = H.getS();
  if (!fb || !sync.user || !S) return;
  const me = sync.user.uid, { fs, db } = fb;
  const { groups, items } = pending(S, mirror, sent, new Set(Object.keys(raw.groups)));
  for (const { key, sig, g } of groups) {
    if (isSuppressed(key, sig)) continue;
    if (!canWrite()) {
      sync.error = 'rate-limited';
      if (!rateWarned) { rateWarned = true; H.toast('Too many changes at once. Paused syncing for a minute.'); }
      return;
    }
    sent[key] = sig;
    fs.updateDoc(fs.doc(db, G, g.id), { ...groupEdit(g), updatedAt: fs.serverTimestamp(), updatedBy: me }).catch((e) => refused(key, sig, e));
  }
  for (const { key, sig, kind, row } of items) {
    if (isSuppressed(key, sig)) continue;
    const docData = itemDoc(row, kind, me);
    if (!itemDocValid(docData)) {
      refusedSigs.set(key, { sig, until: Infinity, count: 99 });
      continue;
    }
    if (!canWrite()) {
      sync.error = 'rate-limited';
      if (!rateWarned) { rateWarned = true; H.toast('Too many changes at once. Paused syncing for a minute.'); }
      return;
    }
    sent[key] = sig;
    fs.setDoc(fs.doc(db, G, row.groupId, 'items', row.id), { ...docData, updatedAt: fs.serverTimestamp() }).catch((e) => refused(key, sig, e));
  }
  pushPhotos();
}
function refused(key, sig, err) {
  delete sent[key];
  drop.add(key);
  const code = err?.code || '';
  const prev = refusedSigs.get(key);
  const count = prev && prev.sig === sig ? prev.count + 1 : 1;
  const perm = code === 'permission-denied' || code === 'invalid-argument' || count >= 3;
  refusedSigs.set(key, { sig, count, until: perm ? Infinity : Date.now() + 2000 * (2 ** count) });
  rebuild(true);
  fail(err);
}
function fail(err) {
  sync.error = err?.code || String(err);
  H.toast(sync.error === 'permission-denied' ? 'That change was refused. Are you still in this group?' : 'Sync problem. It will retry when online.');
  H.rerender(true);
}
const me = () => sync.user.uid;
const write = (p) => p.catch(fail);

/** Your own name and colour. */
export async function setProfile(name, color) {
  await load();
  const { fs, db } = fb;
  const p = { name, color, updatedAt: fs.serverTimestamp() };
  sync.profile = { name, color };
  raw.profiles[me()] = { name, color };
  rebuild();
  return fs.setDoc(fs.doc(db, 'profiles', me()), p);
}

/** New group: you, friends you already share a group with, and invite slots (with your private hints). */
export function createGroup({ name, type, friendUids = [], hintsList = [] }) {
  const { fs, db } = fb;
  const gid = crypto.randomUUID(), now = new Date().toISOString();
  const slots = {}, slotIds = [];
  hintsList.forEach((h, i) => { const s = newSlotId(); slotIds.push(s); slots[s] = { createdBy: me(), code: inviteCode(), revoked: false, n: i + 1 }; });
  write(fs.setDoc(fs.doc(db, G, gid), {
    name, type, simplify: false, whiteboard: '', tripStart: '', tripEnd: '', deleted: false,
    ownerUid: me(), memberUids: [me()], pastUids: [], slots, claims: {}, joins: {}, inviteCode: inviteCode(),
    createdAt: now, updatedAt: fs.serverTimestamp(), updatedBy: me() }));
  slotIds.forEach((s, i) => { if (hintsList[i]) setHint(s, hintsList[i]); });
  for (const u of friendUids) addFriend(gid, u);
  return gid;
}

/** A group you share with this friend, needed as proof to add them elsewhere. */
function sharedGroupWith(uid, notGid) {
  return Object.entries(raw.groups).find(([id, d]) => id !== notGid && !d?.deleted && (d.memberUids || []).includes(me()) && (d.memberUids || []).includes(uid))?.[0];
}
export function addFriend(gid, uid) {
  const via = sharedGroupWith(uid, gid);
  if (!via) return false;
  const { fs, db } = fb;
  write(fs.updateDoc(fs.doc(db, G, gid), { memberUids: fs.arrayUnion(uid), addOp: { uid, via }, updatedAt: fs.serverTimestamp(), updatedBy: me() }));
  return true;
}

export function addSlot(g, hint) {
  const { fs, db } = fb;
  const s = newSlotId();
  const n = Math.max(0, ...Object.values(g.slots || {}).map((x) => x.n || 0)) + 1;
  write(fs.updateDoc(fs.doc(db, G, g.id), { [`slots.${s}`]: { createdBy: me(), code: inviteCode(), revoked: false, n },
    slotOp: { slot: s, action: 'add', uid: '' }, updatedAt: fs.serverTimestamp(), updatedBy: me() }));
  if (hint) setHint(s, hint);
  return s;
}
export function revokeSlot(g, s) {
  const { fs, db } = fb;
  write(fs.updateDoc(fs.doc(db, G, g.id), { [`slots.${s}.revoked`]: true, slotOp: { slot: s, action: 'revoke', uid: '' }, updatedAt: fs.serverTimestamp(), updatedBy: me() }));
}
/** "This is Nico": tie a pending invite to someone already in the group. */
export function linkSlot(g, s, uid) {
  const { fs, db } = fb;
  write(fs.updateDoc(fs.doc(db, G, g.id), { [`claims.${s}`]: uid, slotOp: { slot: s, action: 'link', uid }, updatedAt: fs.serverTimestamp(), updatedBy: me() }));
}
export function setHint(s, text) {
  const { fs, db } = fb;
  hints[s] = text; rebuild();
  write(fs.setDoc(fs.doc(db, 'users', me(), 'hints', s), { text }));
}
export function leaveGroup(g) {
  const { fs, db } = fb;
  write(fs.updateDoc(fs.doc(db, G, g.id), { memberUids: fs.arrayRemove(me()), pastUids: fs.arrayUnion(me()), updatedAt: fs.serverTimestamp(), updatedBy: me() }));
}

export const groupLink = (g) => `${location.origin}${location.pathname}#/join/${g.id}/${g.inviteCode}`;
export const slotLink = (g, s) => `${location.origin}${location.pathname}#/slot/${g.id}/${s}/${g.slots[s].code}`;

/** Group link: join as yourself. Needs the internet (the group can't be read before joining). */
export async function joinGroup(gid, code) {
  await load();
  const { fs, db } = fb;
  await fs.updateDoc(fs.doc(db, G, gid), { memberUids: fs.arrayUnion(me()), [`joins.${me()}`]: { code, slot: '', at: fs.serverTimestamp() } });
}
/** Slot link: join and become that pending invite; its expenses become yours. */
export async function claimSlot(gid, s, code) {
  await load();
  const { fs, db } = fb;
  await fs.updateDoc(fs.doc(db, G, gid), { memberUids: fs.arrayUnion(me()), [`joins.${me()}`]: { code, slot: s, at: fs.serverTimestamp() }, [`claims.${s}`]: me() });
}
export { isSlot };

// ---------------------------------------------------------------- photos
// A photo lives at groups2/{gid}/photos/{photoId} as a small WebP/JPEG; an item lists up to 3 as
// photos: [{ id, at }]. A photo is uploaded once and never edited. It is deleted online when it is
// removed from its item, when the item is deleted, or 12 months after it was added (free-plan space).
async function pushPhotos() {
  const S = H.getS();
  const { fs, db } = fb;
  S.sync ||= { pushed: {} };
  for (const r of [...S.expenses, ...S.payments]) {
    if (r.deleted || !hasOwn(raw.groups, r.groupId) || raw.groups[r.groupId]?.deleted) continue;
    for (const p of r.photos || []) {
      if (S.sync.pushed['ph:' + p.id]) continue;
      S.sync.pushed['ph:' + p.id] = true;
      const data = await photoGet(p.id);
      if (!data) { delete S.sync.pushed['ph:' + p.id]; continue; } // the photo lives on another phone
      const small = await shrinkDataUrl(data);
      if (!small) continue;
      fs.setDoc(fs.doc(db, G, r.groupId, 'photos', p.id), { data: small, itemId: r.id, by: me(), updatedAt: new Date().toISOString() })
        .catch((err) => { delete S.sync.pushed['ph:' + p.id]; fail(err); });
    }
  }
  await H.saveQuiet();
}
/** Remove photos online (queued by Firestore when offline). Copies already on phones stay there. */
export function deletePhotos(gid, ids) {
  if (!fb || !ids.length) return;
  const { fs, db } = fb;
  for (const id of ids) {
    gone.add(id);
    // Forget it on failure (e.g. rules not published yet), so a later start tries again.
    fs.deleteDoc(fs.doc(db, G, gid, 'photos', id)).catch(() => { gone.delete(id); saveGone(); });
  }
  saveGone();
}
/** Photos older than 12 months: removed online by whichever member's app opens the group first. */
function cleanOldPhotos(gid) {
  if (!hasOwn(raw.groups, gid) || raw.groups[gid]?.deleted || !hasOwn(raw.items, gid)) return;
  const cutoff = photoCutoff();
  const old = [];
  for (const d of Object.values(raw.items[gid])) {
    for (const p of photoList(d)) if (photoExpired(p, cutoff) && !gone.has(p.id)) old.push(p.id);
  }
  // Deleted items' photos too, in case the phone that deleted the item was offline or on 2.1.
  for (const d of Object.values(raw.items[gid])) if (d.deleted) for (const p of photoList(d)) if (!gone.has(p.id)) old.push(p.id);
  deletePhotos(gid, [...new Set(old)]);
}
/** Photo IDs this phone removed online, kept between starts so each is deleted (and never fetched) once. */
const GONE_KEY = 'split-pay:photos-gone';
const gone = new Set((() => { try { return JSON.parse(localStorage.getItem(GONE_KEY)) || []; } catch { return []; } })());
function saveGone() { try { localStorage.setItem(GONE_KEY, JSON.stringify([...gone].slice(-5000))); } catch { /* storage full: harmless */ } }
const fetching = new Map();
/** Get a receipt photo from Firebase and keep it on this phone. Returns the picture or null. */
export function fetchPhoto(gid, photoId) {
  if (!fb || !photoId) return Promise.resolve(null);
  if (fetching.has(photoId)) return fetching.get(photoId);
  const p = (async () => {
    const have = await photoGet(photoId);
    if (have || gone.has(photoId)) return have || null; // gone: this app removed it online
    // A missing photo may simply not be uploaded yet by the other phone: no mark, try again next time.
    const { fs, db } = fb;
    const snap = await fs.getDoc(fs.doc(db, G, gid, 'photos', photoId));
    const d = snap.exists() ? snap.data().data : null;
    if (d) {
      await photoPut(photoId, d);
      const S = H.getS();
      if (S) { S.sync ||= { pushed: {} }; S.sync.pushed['ph:' + photoId] = true; await H.saveQuiet(); }
      H.rerender(true);
    }
    return d;
  })().catch(() => null).finally(() => fetching.delete(photoId));
  fetching.set(photoId, p);
  return p;
}

// ---------------------------------------------------------- online backup
// users/{uid}/backups/{id} (header) + /parts/{n}. Used in 2.0 to keep the 1.x data safe.
const PART = 800_000;
export async function backupOnline(json, meta = {}) {
  await load();
  const { fs, db } = fb;
  const id = new Date().toISOString().replace(/[:.]/g, '-');
  const parts = Math.max(1, Math.ceil(json.length / PART));
  for (let i = 0; i < parts; i++) await fs.setDoc(fs.doc(db, 'users', me(), 'backups', id, 'parts', String(i)), { data: json.slice(i * PART, (i + 1) * PART) });
  await fs.setDoc(fs.doc(db, 'users', me(), 'backups', id), { createdAt: new Date().toISOString(), parts, size: json.length, ...meta });
  return id;
}
