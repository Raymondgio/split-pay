// A pretend Firebase for testing Split Pay on this PC only (loaded by sync.js on localhost with ?fake).
// Data lives in localStorage, so two browser tabs act like two phones; each tab has its own log-in.
// It copies the parts of the Firebase API the app uses, plus the main join checks of firestore.rules.
const DB = 'fake:db', USERS = 'fake:users', ME = 'fake:me';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const err = (code) => Object.assign(new Error(code), { code });
const tsOut = (v) => (v && typeof v === 'object' ? (v.__ts ? { toDate: () => new Date(v.__ts) } : Array.isArray(v) ? v.map(tsOut) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tsOut(x)]))) : v);

// ------------------------------------------------------------------ auth
let authCb = null;
// The logged-in user, read fresh each time. "Clicking" a verify link in a test: fakeVerify('a@b.co').
function providersOf(m, rec) {
  if (Array.isArray(m?.providerData) && m.providerData.length) {
    return m.providerData;
  }
  const ids = Array.isArray(rec?.providers) && rec.providers.length
    ? rec.providers
    : [rec?.providerId || 'password'];
  return ids.map((providerId) => ({ providerId }));
}
function userNow() {
  const m = JSON.parse(sessionStorage.getItem(ME) || 'null');
  if (!m) return null;
  const rec = load(USERS, {})[m.email];
  return {
    ...m,
    emailVerified: !!rec?.verified,
    displayName: m.displayName ?? rec?.displayName ?? '',
    providerData: providersOf(m, rec),
    async reload() {},
  };
}
window.fakeVerify = (email) => { const users = load(USERS, {}); if (users[email]) { users[email].verified = true; save(USERS, users); } };
function setUser(u) { sessionStorage.setItem(ME, JSON.stringify(u)); authCb?.(userNow()); }
const auth = {
  getAuth: () => ({ get currentUser() { return userNow(); } }),
  onAuthStateChanged: (_, cb) => { authCb = cb; setTimeout(() => cb(userNow()), 50); },
  GoogleAuthProvider: class GoogleAuthProvider {
    setCustomParameters(params) { this.customParameters = params; return this; }
  },
  async signInWithPopup() {
    if (window.fakeGoogleError) throw err(window.fakeGoogleError);
    const src = window.fakeGoogleUser || { email: 'google-user@gmail.com', displayName: 'Google Tester' };
    const email = String(src.email || '').trim().toLowerCase();
    const displayName = typeof src.displayName === 'string' ? src.displayName : '';
    const users = load(USERS, {});
    const existing = users[email];
    const uid = existing?.uid || ('u' + Math.random().toString(36).slice(2, 12));
    const prevProviders = Array.isArray(existing?.providers) ? existing.providers : existing?.providerId ? [existing.providerId] : [];
    const providers = [...new Set([...prevProviders, 'google.com'])];
    users[email] = { ...(existing || {}), uid, verified: true, displayName: existing?.displayName || displayName, providerId: 'google.com', providers };
    save(USERS, users);
    setUser({ uid, email, displayName: users[email].displayName, providerData: providers.map((providerId) => ({ providerId })) });
  },
  async linkWithPopup(user) {
    const fakeErr = window.fakeLinkError || window.fakeGoogleError;
    if (fakeErr) throw err(fakeErr);
    if (!user?.email) throw err('auth/no-current-user');
    const src = window.fakeGoogleUser || { email: user.email, displayName: user.displayName || 'Google Tester' };
    const targetEmail = String(src.email || user.email).trim().toLowerCase();
    const users = load(USERS, {});
    const owner = users[targetEmail];
    if (owner && owner.uid !== user.uid) throw err('auth/credential-already-in-use');
    const rec = users[user.email] || { uid: user.uid, providerId: 'password', providers: ['password'] };
    const prevProviders = Array.isArray(rec.providers) ? rec.providers : [rec.providerId || 'password'];
    if (prevProviders.includes('google.com')) throw err('auth/provider-already-linked');
    const providers = [...prevProviders, 'google.com'];
    const displayName = rec.displayName || (typeof src.displayName === 'string' ? src.displayName : '');
    users[user.email] = { ...rec, verified: true, displayName, providers };
    save(USERS, users);
    setUser({ uid: user.uid, email: user.email, displayName, providerData: providers.map((providerId) => ({ providerId })) });
    return { user: userNow() };
  },
  async sendEmailVerification(user) {
    const users = load(USERS, {});
    if (users[user.email]) { users[user.email].mails = (users[user.email].mails || 0) + 1; save(USERS, users); }
  },
  async createUserWithEmailAndPassword(_, email, pw) {
    const users = load(USERS, {});
    if (users[email]) throw err('auth/email-already-in-use');
    users[email] = { uid: 'u' + Math.random().toString(36).slice(2, 12), pw, providerId: 'password', providers: ['password'] };
    save(USERS, users); setUser({ uid: users[email].uid, email, displayName: '', providerData: [{ providerId: 'password' }] });
  },
  async signInWithEmailAndPassword(_, email, pw) {
    const u = load(USERS, {})[email];
    if (!u || u.pw !== pw) throw err('auth/invalid-credential');
    const providers = Array.isArray(u.providers) && u.providers.length ? u.providers : [u.providerId || 'password'];
    setUser({ uid: u.uid, email, displayName: u.displayName || '', providerData: providers.map((providerId) => ({ providerId })) });
  },
  async sendPasswordResetEmail() {},
  async signOut() { sessionStorage.removeItem(ME); authCb?.(null); },
};

// ------------------------------------------------------------- firestore
const SENT = Symbol('sentinel');
let fakePendingPaths = new Set();
const me = () => JSON.parse(sessionStorage.getItem(ME) || 'null')?.uid;
const join = (parts) => parts.filter(Boolean).join('/');
const fs = {
  initializeFirestore: () => ({}), persistentLocalCache: () => ({}), persistentMultipleTabManager: () => ({}),
  async terminate() {}, async clearIndexedDbPersistence() {},
  doc: (_, ...p) => ({ path: join(p), id: p[p.length - 1] }),
  collection: (_, ...p) => ({ path: join(p), coll: true }),
  where: (field, op, value) => ({ field, op, value }),
  query: (c, w) => ({ path: c.path, coll: true, where: w }),
  serverTimestamp: () => ({ [SENT]: 'ts' }),
  arrayUnion: (...v) => ({ [SENT]: 'union', v }),
  arrayRemove: (...v) => ({ [SENT]: 'remove', v }),
  async getDoc(ref) { return docSnap(ref.path, load(DB, {})[ref.path]); },
  async setDoc(ref, data) { write(ref.path, (old) => resolve(data, undefined), 'set'); },
  async updateDoc(ref, data) { write(ref.path, (old) => applyUpdate(old, data), 'update'); },
  // Only photos may be deleted, and only by members of the group.
  async deleteDoc(ref) {
    const m = ref.path.match(/^groups2\/([^/]+)\/photos\/[^/]+$/);
    const db = load(DB, {});
    if (!m || !db['groups2/' + m[1]]?.memberUids.includes(me())) throw err('permission-denied');
    delete db[ref.path]; save(DB, db);
    setTimeout(fireAll, 0);
  },
  onSnapshot(target, optsOrCb, cbOrErr, maybeErr) {
    const hasOpts = typeof optsOrCb === 'object' && optsOrCb !== null;
    const cb = hasOpts ? cbOrErr : optsOrCb;
    const onErr = hasOpts ? maybeErr : cbOrErr;
    const l = { target, cb, onErr, prev: null, includeMeta: !!(hasOpts && optsOrCb.includeMetadataChanges) };
    listeners.add(l); setTimeout(() => fire(l), 10);
    return () => listeners.delete(l);
  },
};
window.fakeSetPending = (countOrBool) => {
  const db = load(DB, {});
  const paths = Object.keys(db).filter((p) => p.startsWith('groups2/'));
  const itemPaths = paths.filter((p) => p.includes('/items/'));
  const ordered = [...itemPaths, ...paths.filter((p) => !p.includes('/items/'))];
  const count = typeof countOrBool === 'number' ? Math.max(0, Math.floor(countOrBool)) : (countOrBool ? 1 : 0);
  fakePendingPaths = new Set(ordered.slice(0, count));
  fireAll(true);
};

function resolve(v, old) {
  if (v && typeof v === 'object' && v[SENT]) {
    if (v[SENT] === 'ts') return { __ts: new Date().toISOString() };
    const base = Array.isArray(old) ? [...old] : [];
    if (v[SENT] === 'union') { for (const x of v.v) if (!base.includes(x)) base.push(x); return base; }
    return base.filter((x) => !v.v.includes(x));
  }
  if (Array.isArray(v)) return v.map((x) => resolve(x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, resolve(x, old?.[k])]));
  return v;
}
function applyUpdate(old, data) {
  if (!old) throw err('not-found');
  const out = structuredClone(old);
  for (const [path, v] of Object.entries(data)) {
    const keys = path.split('.');
    let o = out;
    for (const k of keys.slice(0, -1)) o = (o[k] ||= {});
    const last = keys[keys.length - 1];
    o[last] = resolve(v, o[last]);
  }
  return out;
}
const tsMs = (v) => (typeof v === 'string' ? Date.parse(v) : v?.__ts ? Date.parse(v.__ts) : NaN);
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const RASTER_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
/** Mirrors key checks of firestore.rules so ?fake tests reflect live security behavior. */
function check(path, old, next, kind) {
  const pm = path.match(/^groups2\/([^/]+)\/photos\/([^/]+)$/);
  const uid = me();
  if (pm) {
    const g = load(DB, {})['groups2/' + pm[1]];
    if (!g?.memberUids.includes(uid) || g.deleted || old) throw err('permission-denied');
    if (!SAFE_ID_RE.test(pm[2]) || next.by !== uid || typeof next.data !== 'string' || next.data.length > 250_000 || !RASTER_RE.test(next.data)) throw err('permission-denied');
    return;
  }
  const m = path.match(/^groups2\/([^/]+)(\/items\/([^/]+))?$/);
  if (!m) return;
  if (m[2]) {
    const g = load(DB, {})['groups2/' + m[1]];
    if (!g?.memberUids.includes(uid) || g.deleted) throw err('permission-denied');
    if (!SAFE_ID_RE.test(m[3]) || ['constructor', '__proto__', 'prototype'].includes(m[3])) throw err('permission-denied');
    return;
  }
  if (kind === 'set') {
    if (old || !/^[A-Za-z0-9_-]{16,64}$/.test(m[1])) throw err('permission-denied');
    if (!next.slots || Object.keys(next.slots).length > 0) throw err('permission-denied');
    return;
  }
  if (old.deleted) throw err('permission-denied');
  if (old.memberUids.includes(uid)) {
    if (next.deleted !== old.deleted && old.ownerUid !== uid) throw err('permission-denied');
    if (next.inviteCode !== old.inviteCode) {
      if (old.ownerUid !== uid || typeof next.inviteCode !== 'string' || next.inviteCode.length < 16 || next.inviteCode.length > 40 || !next.inviteRotatedAt) throw err('permission-denied');
    }
    const op = next.slotOp;
    if (op && JSON.stringify(next.slots) !== JSON.stringify(old.slots)) {
      const s = op.slot;
      if (op.action === 'rotate') {
        const os = old.slots?.[s], ns = next.slots?.[s];
        const can = os && (os.createdBy === uid || old.ownerUid === uid);
        if (!can || os.revoked || old.claims?.[s] || !ns || ns.code === os.code || ns.code.length < 16 || ns.code.length > 40) throw err('permission-denied');
      } else if (op.action === 'purge') {
        if (old.ownerUid !== uid || !old.slots?.[s]?.revoked || old.claims?.[s]) throw err('permission-denied');
      }
    }
    if (next.addOp && JSON.stringify(next.addOp) !== JSON.stringify(old.addOp)) {
      const via = load(DB, {})['groups2/' + next.addOp.via];
      if (next.addOp.via === m[1] || !via || via.deleted || !via.memberUids.includes(uid) || !via.memberUids.includes(next.addOp.uid)) throw err('permission-denied');
      if ((old.pastUids || []).includes(next.addOp.uid)) throw err('permission-denied');
    }
    return;
  }
  const j = next.joins?.[uid];
  if (!j || !next.memberUids.includes(uid)) throw err('permission-denied');
  const isPast = (old.pastUids || []).includes(uid);
  if (j.slot) {
    const s = old.slots?.[j.slot];
    if (isPast || !s || s.revoked || old.claims?.[j.slot] || s.code !== j.code || next.claims?.[j.slot] !== uid) throw err('permission-denied');
  } else {
    if (j.code !== old.inviteCode) throw err('permission-denied');
    if (isPast) {
      const rot = tsMs(old.inviteRotatedAt);
      const left = tsMs(old.leftAt?.[uid]);
      if (!Number.isFinite(rot) || (Number.isFinite(left) && !(rot > left))) throw err('permission-denied');
    }
  }
}
function write(path, make, kind) {
  const db = load(DB, {});
  const old = db[path];
  const next = make(old);
  check(path, old, next, kind);
  db[path] = next; save(DB, db);
  setTimeout(fireAll, 0);
}

function docSnap(path, d) {
  return { id: path.split('/').pop(), ref: { path }, exists: () => d !== undefined, data: () => (d === undefined ? undefined : tsOut(structuredClone(d))), metadata: { hasPendingWrites: fakePendingPaths.has(path), fromCache: false } };
}
const listeners = new Set();
function fire(l, forceMeta = false) {
  const db = load(DB, {}), t = l.target;
  if (!t.coll) {
    const s = JSON.stringify(db[t.path] ?? null);
    if (s === l.prev && !(forceMeta && l.includeMeta)) return;
    l.prev = s; l.cb(docSnap(t.path, db[t.path])); return;
  }
  const depth = t.path.split('/').length + 1;
  const uid = me();
  const docs = Object.keys(db).filter((p) => p.startsWith(t.path + '/') && p.split('/').length === depth).filter((p) => {
    if (!t.where) return true;
    const v = db[p][t.where.field];
    return t.where.op === 'array-contains' ? Array.isArray(v) && v.includes(t.where.value) : v === t.where.value;
  });
  if (t.path.startsWith('groups2/') && t.path.endsWith('/items')) {
    const g = db[t.path.slice(0, -6)];
    if (!g?.memberUids.includes(uid)) { if (l.prev !== 'denied') { l.prev = 'denied'; l.onErr?.(err('permission-denied')); } return; }
  }
  const now = Object.fromEntries(docs.map((p) => [p, JSON.stringify(db[p])]));
  const before = l.prevMap || {};
  const changes = [];
  for (const p of docs) if (before[p] !== now[p]) changes.push({ type: before[p] === undefined ? 'added' : 'modified', doc: docSnap(p, db[p]) });
  for (const p of Object.keys(before)) if (!(p in now)) changes.push({ type: 'removed', doc: docSnap(p, undefined) });
  if (!changes.length && l.prevMap && !(forceMeta && l.includeMeta)) return;
  l.prevMap = now;
  l.cb({ docs: docs.map((p) => docSnap(p, db[p])), docChanges: () => changes });
}
function fireAll(forceMeta = false) { for (const l of listeners) fire(l, forceMeta); }
window.addEventListener('storage', (e) => { if (e.key === DB) fireAll(); });

export function modules() {
  return [{ initializeApp: () => ({}) }, auth, fs];
}
