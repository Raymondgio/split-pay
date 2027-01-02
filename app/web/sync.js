// Split Pay 2.0: Firestore is the only source of truth (docs/08-central-db.md).
// This file listens to Firestore, builds the app's view with model.js, and writes changes back.
// Firestore keeps its own offline cache, so the app works without signal and uploads later.
import { firebaseConfig } from './firebase-config.js';
import { derive, overlay, sigs, pending, itemDoc, itemDocValid, groupEdit, inviteCode, newSlotId, isSlot, groupKey, itemKey, rowSig, photoList, photoCutoff, photoExpired, isSafePhotoId, isSafePhotoData, suggestDisplayName } from './model.js';
import { photoGet, photoPut, shrinkDataUrl } from './media.js';

const CDN = 'https://www.gstatic.com/firebasejs/10.14.1';
const G = 'groups2';
let fb = null, loading = null, H = null;
const dict = () => Object.create(null);
const hasOwn = (o, k) => !!o && Object.hasOwn(o, k);

/** Live status, read by the screens. profile: undefined = still loading, null = this account has no name yet. */
export const sync = {
  user: null, ready: false, error: '', busy: '', profile: undefined, groupsReady: false, groupState: dict(),
  online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  pendingCount: 0,
  justSynced: false,
};

/** hooks: getS(), setView(view), onUser(uid), onRemoteSignOut(), onSyncStatus(), saveQuiet(), rerender(soft), toast(msg), log(text), nm(id) */
export function initSync(hooks) { H = hooks; }

// Local test double (never on the real site): http://localhost…/web/?fake loads ../dev/fake-firebase.js.
const FAKE = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('fake');
const authChannel = !FAKE && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('split-pay-auth') : null;
if (authChannel) {
  authChannel.onmessage = (ev) => {
    if (ev.data?.type !== 'signout') return;
    stopAll();
    clearLocalSyncStorage();
    closeDb().then(() => H?.onRemoteSignOut?.());
  };
}

async function closeDb() {
  const cur = fb;
  fb = null; loading = null;
  if (cur?.fs?.terminate && cur.db) { try { await cur.fs.terminate(cur.db); } catch {} }
}

const extractProviders = (u) => [...new Set((u?.providerData || []).map((p) => p?.providerId).filter(Boolean))];
function applyUserProviders(u) {
  if (!sync.user || !u) return false;
  const providers = extractProviders(u);
  const provider = providers[0] || '';
  const verified = !!u.emailVerified || providers.includes('google.com');
  const changed = verified !== sync.user.verified
    || provider !== sync.user.provider
    || providers.join(',') !== (sync.user.providers || []).join(',');
  sync.user.providers = providers;
  sync.user.provider = provider;
  sync.user.verified = verified;
  if (!sync.user.name && u.displayName) sync.user.name = suggestDisplayName(u.displayName);
  return changed;
}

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
        const providers = extractProviders(u);
        sync.user = u ? {
          uid: u.uid,
          email: u.email || '',
          verified: !!u.emailVerified || providers.includes('google.com'),
          name: suggestDisplayName(u.displayName),
          provider: providers[0] || '',
          providers,
        } : null;
        sync.ready = true;
        onUser();
        resolve();
      });
    });
    return fb;
  })();
  try { return await loading; } catch (e) { loading = null; throw e; }
}

/** Called at start-up: everyone must be logged in. Throws when Firebase cannot load (offline, first time). */
export async function start() { await load(); }

const cleanEmail = (e) => String(e || '').trim().toLowerCase();
export async function logInWithGoogle() {
  const { auth, au } = await load();
  const provider = new auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await auth.signInWithPopup(au, provider);
}
export async function linkWithGoogle() {
  const { auth, au } = await load();
  if (!au.currentUser) throw Object.assign(new Error('Not logged in'), { code: 'auth/no-current-user' });
  const provider = new auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const res = await auth.linkWithPopup(au.currentUser, provider);
  const u = res?.user || au.currentUser;
  if (u && applyUserProviders(u)) H?.rerender?.(true);
}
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
  if (applyUserProviders(au.currentUser)) H.rerender(true);
  return !!sync.user?.verified;
}
export async function resetPassword(email) { const { auth, au } = await load(); await auth.sendPasswordResetEmail(au, cleanEmail(email)); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Log out and wipe Firestore's copy on this phone, so the next person can't read it offline. */
export async function signOut() {
  stopAll();
  clearLocalSyncStorage();
  authChannel?.postMessage({ type: 'signout' });
  const cur = fb || await load().catch(() => null);
  let cacheCleared = true;
  if (cur) {
    const { auth, au, fs, db } = cur;
    stopAll();
    try { await auth.signOut(au); } catch {}
    stopAll();
    clearLocalSyncStorage();
    if (authChannel) await sleep(250);
    cacheCleared = false;
    try { await fs.terminate(db); } catch {}
    try { await fs.clearIndexedDbPersistence(db); cacheCleared = true; } catch {
      await sleep(300);
      try { await fs.clearIndexedDbPersistence(db); cacheCleared = true; } catch { cacheCleared = false; }
    }
  }
  fb = null; loading = null;
  return { cacheCleared };
}

// Listening
const MAX_WRITES_PER_MIN = 80;
const MAX_AUTO_DELETES = 30;
const MISSING_TTL_MS = 5 * 60_000;
const raw = { groups: dict(), items: dict(), profiles: dict() };
let hints = dict();
let mirror = dict();        // fingerprints of the last view built from Firestore
let sent = dict();          // fingerprints already written (waiting for Firestore to echo them)
const drop = new Set();     // keys Firebase refused: show the online version again
const refusedSigs = new Map(); // key -> { sig, until, count } to stop infinite rejected retries
const writeTimes = [];
let rateWarned = false;
let anyNonPending = false;
let sessionGen = 0;
let sessionDeletes = 0;
const cleanTimers = new Map();
const missingPhotos = new Map();
const deleteFailed = new Set();
const subs = { groups: null, hints: null, items: new Map(), profiles: new Map() };
let groupsPrimed = false;
const itemsPrimed = new Set();
const pendingGroupIds = new Set();
const pendingItemKeys = new Map();
let hadPending = false;
let syncedTimer = null;

function computePendingCount() {
  const counted = new Set();
  for (const gid of pendingGroupIds) counted.add(groupKey(gid));
  for (const [gid, ids] of pendingItemKeys.entries()) {
    for (const id of ids) counted.add(itemKey(gid, id));
  }
  const S = H?.getS?.();
  if (S) {
    const { groups, items } = pending(S, mirror, {}, new Set(Object.keys(raw.groups)));
    for (const g of groups) counted.add(g.key);
    for (const it of items) counted.add(it.key);
  }
  return counted.size;
}

function refreshSyncStatus() {
  const prevOnline = sync.online;
  const prevCount = sync.pendingCount;
  const prevSynced = sync.justSynced;
  const nextOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  const nextCount = sync.user ? computePendingCount() : 0;

  if (!sync.user) {
    clearTimeout(syncedTimer); syncedTimer = null;
    hadPending = false;
    sync.justSynced = false;
  } else if (!nextOnline || nextCount > 0) {
    clearTimeout(syncedTimer); syncedTimer = null;
    sync.justSynced = false;
    if (nextCount > 0) hadPending = true;
  } else if (hadPending) {
    hadPending = false;
    sync.justSynced = true;
    clearTimeout(syncedTimer);
    syncedTimer = setTimeout(() => {
      syncedTimer = null;
      sync.justSynced = false;
      H?.onSyncStatus?.();
    }, 3000);
  }

  sync.online = nextOnline;
  sync.pendingCount = nextCount;
  if (prevOnline !== sync.online || prevCount !== sync.pendingCount || prevSynced !== sync.justSynced) {
    H?.onSyncStatus?.();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', refreshSyncStatus);
  window.addEventListener('offline', refreshSyncStatus);
}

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

function clearCleanTimer(id) {
  const t = cleanTimers.get(id);
  if (t) { clearTimeout(t); cleanTimers.delete(id); }
}

function stopAll() {
  sessionGen++;
  subs.groups?.(); subs.hints?.();
  subs.groups = subs.hints = null;
  for (const u of subs.items.values()) u();
  for (const u of subs.profiles.values()) u();
  for (const t of cleanTimers.values()) clearTimeout(t);
  cleanTimers.clear();
  clearTimeout(syncedTimer); syncedTimer = null;
  pendingGroupIds.clear(); pendingItemKeys.clear();
  hadPending = false; sync.pendingCount = 0; sync.justSynced = false;
  fetching.clear(); missingPhotos.clear(); deleteFailed.clear();
  sessionDeletes = 0;
  subs.items.clear(); subs.profiles.clear(); itemsPrimed.clear();
  raw.groups = dict(); raw.items = dict(); raw.profiles = dict(); hints = dict();
  mirror = dict(); sent = dict();
  drop.clear(); refusedSigs.clear(); writeTimes.length = 0;
  rateWarned = false; anyNonPending = false;
  groupsPrimed = false;
  sync.groupsReady = false;
  sync.groupState = dict();
  sync.profile = undefined;
}

const data = (snap) => snap.data({ serverTimestamps: 'estimate' });

function onUser() {
  stopAll();
  sync.error = '';
  if (!sync.user) { refreshSyncStatus(); H.rerender(); return; }
  const me = sync.user.uid;
  const gen = sessionGen;
  H.onUser(me);
  const S = H.getS();
  mirror = S ? sigs(S) : dict(); // what this phone saved last time counts as already online
  const { fs, db } = fb;
  watchProfile(me);
  subs.hints = fs.onSnapshot(fs.collection(db, 'users', me, 'hints'), (snap) => {
    if (gen !== sessionGen) return;
    const nextHints = dict();
    for (const d of snap.docs) nextHints[d.id] = d.data().text || '';
    hints = nextHints;
    rebuild();
  }, () => {});
  const q = fs.query(fs.collection(db, G), fs.where('memberUids', 'array-contains', me));
  subs.groups = fs.onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    if (gen !== sessionGen) return;
    pendingGroupIds.clear();
    for (const docSnap of snap.docs) {
      if (docSnap.metadata?.hasPendingWrites) pendingGroupIds.add(docSnap.id);
    }
    const changes = snap.docChanges();
    if (groupsPrimed && changes.length === 0) {
      refreshSyncStatus();
      return;
    }
    const hasPending = !!(snap.metadata?.hasPendingWrites || changes.some((c) => c.doc.metadata?.hasPendingWrites));
    for (const ch of changes) {
      const id = ch.doc.id;
      if (ch.type === 'removed') {
        delete raw.groups[id]; delete raw.items[id]; delete sync.groupState[id];
        pendingItemKeys.delete(id);
        clearCleanTimer(id);
        subs.items.get(id)?.(); subs.items.delete(id); itemsPrimed.delete(id);
        continue;
      }
      const d = data(ch.doc);
      if (ch.type === 'added' && groupsPrimed && !ch.doc.metadata.hasPendingWrites && d.ownerUid !== me) H.log(`You are now in “${d.name}”.`);
      raw.groups[id] = d;
      if (d.deleted) {
        clearCleanTimer(id); delete sync.groupState[id]; pendingItemKeys.delete(id);
        subs.items.get(id)?.(); subs.items.delete(id); itemsPrimed.delete(id); delete raw.items[id];
        continue;
      }
      if (!subs.items.has(id)) watchItems(id);
      for (const u of [...(d.memberUids || []), ...(d.pastUids || []), ...Object.values(d.claims || {})]) watchProfile(u);
    }
    groupsPrimed = true;
    sync.groupsReady = true;
    sync.error = '';
    refreshSyncStatus();
    rebuild(hasPending);
  }, (err) => { if (gen === sessionGen) { sync.error = err.code || String(err); H.rerender(true); } });
  H.rerender(true);
}

function watchProfile(uid) {
  if (!uid || subs.profiles.has(uid)) return;
  const { fs, db } = fb;
  const gen = sessionGen;
  subs.profiles.set(uid, fs.onSnapshot(fs.doc(db, 'profiles', uid), (snap) => {
    if (gen !== sessionGen) return;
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
  const gen = sessionGen;
  sync.groupState[gid] = 'loading';
  subs.items.set(gid, fs.onSnapshot(fs.collection(db, G, gid, 'items'), { includeMetadataChanges: true }, (snap) => {
    if (gen !== sessionGen) return;
    const pend = new Set();
    for (const docSnap of snap.docs) {
      if (docSnap.metadata?.hasPendingWrites) pend.add(docSnap.id);
    }
    if (pend.size) pendingItemKeys.set(gid, pend);
    else pendingItemKeys.delete(gid);
    const changes = snap.docChanges();
    if (itemsPrimed.has(gid) && changes.length === 0) {
      refreshSyncStatus();
      return;
    }
    const items = (raw.items[gid] ||= dict());
    const cutoff = photoCutoff();
    const hasPending = !!(snap.metadata?.hasPendingWrites || changes.some((c) => c.doc.metadata?.hasPendingWrites));
    for (const ch of changes) {
      if (ch.type === 'removed') { delete items[ch.doc.id]; continue; }
      const d = data(ch.doc);
      items[ch.doc.id] = d;
      if (!d.deleted) {
        for (const p of photoList(d)) if (!photoExpired(p, cutoff)) fetchPhoto(gid, p.id); // keep a copy, so it also shows offline
      }
    }
    if (!itemsPrimed.has(gid)) {
      clearCleanTimer(gid);
      cleanTimers.set(gid, setTimeout(() => { cleanTimers.delete(gid); cleanOldPhotos(gid, gen); }, 5000)); // once per start, after things settle
    }
    sync.groupState[gid] = 'ready';
    itemsPrimed.add(gid);
    refreshSyncStatus();
    rebuild(hasPending);
  }, (err) => {
    if (gen !== sessionGen) return;
    sync.groupState[gid] = 'error';
    sync.error = err.code || String(err);
    H.rerender(true);
  }));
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
    const prev = H.getS();
    const next = derive(raw, sync.user.uid, hints);
    const fresh = sigs(next);
    // Keep previously synced cached items for live groups whose items listener is still loading or errored.
    if (prev) {
      for (const g of next.groups) {
        if (g.deleted || itemsPrimed.has(g.id)) continue;
        for (const [list, nlist] of [[prev.expenses || [], next.expenses], [prev.payments || [], next.payments]]) {
          for (const r of list) {
            if (r.groupId !== g.id) continue;
            const key = itemKey(r.groupId, r.id);
            if (!hasOwn(mirror, key) || mirror[key] !== rowSig(r)) continue;
            if (!nlist.some((x) => x.groupId === r.groupId && x.id === r.id)) {
              nlist.push(r);
              fresh[key] = mirror[key];
            }
          }
        }
      }
    }
    overlay(next, prev, mirror, drop); // keep changes made here that are not online yet
    drop.clear();
    mirror = fresh;
    H.setView(next, { fromPendingEcho });
    push();
    refreshSyncStatus();
  });
}

// Writing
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
  refreshSyncStatus();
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
  const uid = me();
  const p = { name, color, updatedAt: fs.serverTimestamp() };
  await fs.setDoc(fs.doc(db, 'profiles', uid), p);
  if (sync.user?.uid === uid) {
    sync.profile = { name, color };
    raw.profiles[uid] = { name, color };
    rebuild();
  }
}

/** New group: you, friends you already share a group with, and invite slots added after creation. */
export function createGroup({ name, type, friendUids = [], hintsList = [] }) {
  const { fs, db } = fb;
  const gid = crypto.randomUUID(), now = new Date().toISOString();
  const created = fs.setDoc(fs.doc(db, G, gid), {
    name, type, simplify: false, whiteboard: '', tripStart: '', tripEnd: '', deleted: false,
    ownerUid: me(), memberUids: [me()], pastUids: [], slots: {}, claims: {}, joins: {}, inviteCode: inviteCode(),
    createdAt: now, updatedAt: fs.serverTimestamp(), updatedBy: me() });
  write(created);
  if (hintsList.length || friendUids.length) {
    created.then(async () => {
      for (let i = 0; i < hintsList.length; i++) {
        const s = newSlotId();
        await fs.updateDoc(fs.doc(db, G, gid), {
          [`slots.${s}`]: { createdBy: me(), code: inviteCode(), revoked: false, n: i + 1 },
          slotOp: { slot: s, action: 'add', uid: '' }, updatedAt: fs.serverTimestamp(), updatedBy: me(),
        });
        if (hintsList[i]) setHint(s, hintsList[i]);
      }
      for (const u of friendUids) addFriend(gid, u);
    }).catch(() => {});
  }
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
/** Rotate a pending slot's invite code so the old link stops working (owner or slot creator). */
export function rotateSlotCode(g, s) {
  const { fs, db } = fb;
  return fs.updateDoc(fs.doc(db, G, g.id), {
    [`slots.${s}.code`]: inviteCode(),
    slotOp: { slot: s, action: 'rotate', uid: '' },
    updatedAt: fs.serverTimestamp(), updatedBy: me(),
  });
}
/** Rotate the group's invite code (owner only). Old links stop working and departed members cannot reuse them. */
export function resetGroupLink(g) {
  const { fs, db } = fb;
  return fs.updateDoc(fs.doc(db, G, g.id), {
    inviteCode: inviteCode(),
    inviteRotatedAt: fs.serverTimestamp(),
    updatedAt: fs.serverTimestamp(), updatedBy: me(),
  });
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
  write(fs.updateDoc(fs.doc(db, G, g.id), {
    memberUids: fs.arrayRemove(me()), pastUids: fs.arrayUnion(me()),
    [`leftAt.${me()}`]: fs.serverTimestamp(), updatedAt: fs.serverTimestamp(), updatedBy: me(),
  }));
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

// Photos
// A photo lives at groups2/{gid}/photos/{photoId} as a small WebP/JPEG; an item lists up to 3 as
// photos: [{ id, at }]. A photo is uploaded once and never edited. It is deleted online when it is
// removed from its item, when the item is deleted, or 12 months after it was added (free-plan space).
const LOCAL_PHOTOS_KEY = 'split-pay:local-photos';
const localPhotos = new Set((() => { try { return JSON.parse(localStorage.getItem(LOCAL_PHOTOS_KEY)) || []; } catch { return []; } })());
function saveLocalPhotos() { try { localStorage.setItem(LOCAL_PHOTOS_KEY, JSON.stringify([...localPhotos].slice(-500))); } catch { /* harmless */ } }
const localPhotoKey = (uid, gid, photoId) => `${uid}:${gid}:${photoId}`;
export function markLocalPhoto(gid, photoId) {
  if (!sync.user || !gid || !isSafePhotoId(photoId)) return;
  localPhotos.add(localPhotoKey(sync.user.uid, gid, photoId));
  saveLocalPhotos();
}
const isLocalPhoto = (uid, gid, photoId) => localPhotos.has(localPhotoKey(uid, gid, photoId));
function unmarkLocalPhoto(uid, gid, photoId) {
  if (localPhotos.delete(localPhotoKey(uid, gid, photoId))) saveLocalPhotos();
}

/** Photo IDs this phone removed online, kept between starts so each is deleted (and never fetched) once. */
const GONE_KEY = 'split-pay:photos-gone';
const gone = new Set((() => { try { return JSON.parse(localStorage.getItem(GONE_KEY)) || []; } catch { return []; } })());
function saveGone() { try { localStorage.setItem(GONE_KEY, JSON.stringify([...gone].slice(-5000))); } catch { /* storage full: harmless */ } }
const fetching = new Map();

export function clearLocalSyncStorage() {
  gone.clear();
  localPhotos.clear();
  missingPhotos.clear();
  deleteFailed.clear();
  try { localStorage.removeItem(GONE_KEY); } catch {}
  try { localStorage.removeItem(LOCAL_PHOTOS_KEY); } catch {}
}

async function pushPhotos() {
  const S = H.getS();
  if (!fb || !sync.user || !S) return;
  const { fs, db } = fb;
  const gen = sessionGen, uid = sync.user.uid, cutoff = photoCutoff();
  S.sync ||= { pushed: {} };
  for (const r of [...S.expenses, ...S.payments]) {
    if (r.deleted || !isSafePhotoId(r.id) || !hasOwn(raw.groups, r.groupId) || raw.groups[r.groupId]?.deleted) continue;
    for (const p of r.photos || []) {
      if (!isSafePhotoId(p.id) || !isLocalPhoto(uid, r.groupId, p.id) || gone.has(p.id) || photoExpired(p, cutoff)) continue;
      if (S.sync.pushed['ph:' + p.id]) continue;
      S.sync.pushed['ph:' + p.id] = true;
      const data = await photoGet(p.id);
      if (gen !== sessionGen || !fb || !sync.user || sync.user.uid !== uid) return;
      if (!data) { delete S.sync.pushed['ph:' + p.id]; continue; } // the photo lives on another phone
      const small = await shrinkDataUrl(data);
      if (gen !== sessionGen || !fb || !sync.user || sync.user.uid !== uid) return;
      if (!small || !isSafePhotoData(small, 200_000)) continue;
      fs.setDoc(fs.doc(db, G, r.groupId, 'photos', p.id), { data: small, itemId: r.id, by: uid, updatedAt: new Date().toISOString() })
        .then(() => { if (gen === sessionGen) unmarkLocalPhoto(uid, r.groupId, p.id); })
        .catch((err) => { if (gen === sessionGen) { delete S.sync.pushed['ph:' + p.id]; fail(err); } });
    }
  }
  if (gen === sessionGen) await H.saveQuiet();
}
/** Remove photos online (queued by Firestore when offline). Copies already on phones stay there. */
export function deletePhotos(gid, ids) {
  if (!fb || !Array.isArray(ids) || !ids.length) return;
  const safeIds = ids.filter((id) => isSafePhotoId(id) && !deleteFailed.has(id));
  if (!safeIds.length) return;
  const { fs, db } = fb;
  const gen = sessionGen;
  for (const id of safeIds) {
    gone.add(id);
    // Remember failures for this session only (e.g. rules not published yet) so we do not retry-loop.
    fs.deleteDoc(fs.doc(db, G, gid, 'photos', id)).catch(() => {
      if (gen !== sessionGen) return;
      gone.delete(id);
      deleteFailed.add(id);
      saveGone();
    });
  }
  saveGone();
}
/** Photos older than 12 months: removed online by whichever member's app opens the group first. */
function cleanOldPhotos(gid, gen = sessionGen) {
  if (gen !== sessionGen || !hasOwn(raw.groups, gid) || raw.groups[gid]?.deleted || !hasOwn(raw.items, gid)) return;
  const remaining = MAX_AUTO_DELETES - sessionDeletes;
  if (remaining <= 0) return;
  const cutoff = photoCutoff();
  const activeRefs = new Set();
  const allItems = Object.values(raw.items[gid]);
  for (const d of allItems) {
    if (d?.deleted) continue;
    for (const p of photoList(d)) if (!photoExpired(p, cutoff)) activeRefs.add(p.id);
  }
  const old = [];
  for (const d of allItems) {
    for (const p of photoList(d)) {
      if (activeRefs.has(p.id) || gone.has(p.id) || deleteFailed.has(p.id)) continue;
      if (d?.deleted || photoExpired(p, cutoff)) old.push(p.id);
    }
  }
  const batch = [...new Set(old)].slice(0, remaining);
  if (!batch.length) return;
  sessionDeletes += batch.length;
  deletePhotos(gid, batch);
}
/** Get a receipt photo from Firebase and keep it on this phone. Returns the picture or null. */
export function fetchPhoto(gid, photoId) {
  if (!fb || !sync.user || !isSafePhotoId(photoId)) return Promise.resolve(null);
  const missUntil = missingPhotos.get(photoId);
  if (missUntil && missUntil > Date.now()) return Promise.resolve(null);
  if (fetching.has(photoId)) return fetching.get(photoId);
  const gen = sessionGen;
  const p = (async () => {
    const have = await photoGet(photoId);
    if (gen !== sessionGen) return null;
    if (have) {
      if (!isSafePhotoData(have)) return null;
      const S = H.getS();
      if (S) {
        S.sync ||= { pushed: {} };
        if (!S.sync.pushed['ph:' + photoId]) { S.sync.pushed['ph:' + photoId] = true; await H.saveQuiet(); }
      }
      return have;
    }
    if (gone.has(photoId)) return null; // gone: this app removed it online
    // A missing photo may simply not be uploaded yet by the other phone: cache briefly to avoid read storms.
    const { fs, db } = fb;
    const snap = await fs.getDoc(fs.doc(db, G, gid, 'photos', photoId));
    if (gen !== sessionGen) return null;
    if (!snap.exists()) {
      missingPhotos.set(photoId, Date.now() + MISSING_TTL_MS);
      return null;
    }
    const d = snap.data()?.data;
    if (!isSafePhotoData(d)) return null;
    await photoPut(photoId, d);
    if (gen !== sessionGen) return null;
    const S = H.getS();
    if (S) { S.sync ||= { pushed: {} }; S.sync.pushed['ph:' + photoId] = true; await H.saveQuiet(); }
    H.rerender(true);
    return d;
  })().catch(() => null).finally(() => { if (gen === sessionGen) fetching.delete(photoId); });
  fetching.set(photoId, p);
  return p;
}

// Online backup
// users/{uid}/backups/{id} (header) + /parts/{n}. Used in 2.0 to keep the 1.x data safe.
const PART = 800_000;
export async function backupOnline(json, meta = {}) {
  await load();
  const { fs, db } = fb;
  const id = new Date().toISOString().replace(/[:.]/g, '-');
  const parts = Math.max(1, Math.ceil(json.length / PART));
  if (parts > 20) throw new Error('Backup is too large to store online.');
  for (let i = 0; i < parts; i++) await fs.setDoc(fs.doc(db, 'users', me(), 'backups', id, 'parts', String(i)), { data: json.slice(i * PART, (i + 1) * PART) });
  await fs.setDoc(fs.doc(db, 'users', me(), 'backups', id), { createdAt: new Date().toISOString(), parts, size: json.length, ...meta });
  return id;
}
