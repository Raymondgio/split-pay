// Tests for web/model.js (no Firebase). Run: node app/dev/model.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { derive, sigs, overlay, pending, itemDoc, itemDocValid, groupKey, itemKey, rowSig, groupSig, stable, inviteCode, newSlotId, groupPeople, photoList, photoCutoff, photoExpired, expensePayerIds, expenseImpact, paymentImpact, itemAction, activityFeed, esc, photoSrc, safeCur, viewState, repeatCopy, addInterval, expandRepeats, MAX_REPEAT_COPIES, sumFor, csvCell, isSafePhotoData, renameInRow, friendItems, filterGroupItems, activeGroupFilterCount, activeActivityFilterCount, activeSearchFilterCount, evalMoneyExpr, filterActivity, splitSettledGroups, applyGroupDefault, cleanGroupDefaults, totalsBreakdown, splitSettledFriends, filterSearchItems, unreadActivityCount, recentTemplates, pairDebt, buildRemindText, cleanPayInfo, isInAppBrowser, suggestDisplayName, syncBannerState, parseReceiptCharge, recapPayInfo, fullReceiptQuad, isNearFullQuad, isValidQuad, clampQuadCorner, rotateQuadCW, solveHomography, parseTsvWords, rebuildReceiptLines } from '../web/model.js';
import { qrMatrix, qrSvg } from '../web/qr.js';

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };
const ts = (iso) => ({ toDate: () => new Date(iso) });

const A = 'uidRaymond', B = 'uidJuju', C = 'uidNico';
const S1 = 's_AAAAAAAAAAAAAAAAAAAA', S2 = 's_BBBBBBBBBBBBBBBBBBBB';
function rawData() {
  return {
    profiles: { [A]: { name: 'Raymond', color: '#C8F135' }, [B]: { name: 'Juju', color: '#8AB4FF' } },
    groups: {
      g1: { name: 'Bali', type: 'Trip', simplify: false, whiteboard: '', tripStart: '', tripEnd: '', deleted: false, ownerUid: A,
        memberUids: [A, B], pastUids: [], inviteCode: 'x'.repeat(20), updatedAt: ts('2026-12-07T10:00:00Z'),
        slots: { [S1]: { createdBy: A, code: 'c1', revoked: false, n: 1 }, [S2]: { createdBy: A, code: 'c2', revoked: false, n: 2 } },
        claims: { [S1]: B } },
    },
    items: {
      g1: {
        e1: { kind: 'expense', desc: 'Dinner', amount: 300, currency: 'IDR', date: '2026-12-07', category: '🍽️', note: '',
          payers: [{ id: A, amount: 300 }], shares: [{ id: A, amount: 100 }, { id: S1, amount: 100 }, { id: S2, amount: 100 }],
          input: { method: 'equal', inc: {}, vals: {}, payerMode: 'single', payerId: A, payAmts: {}, with: {} },
          repeat: 'none', photoId: null, deleted: false, createdAt: '2026-12-07T09:00:00Z', createdBy: A, updatedBy: A, ids: [A, S1, S2], updatedAt: ts('2026-12-07T10:00:00Z') },
        p1: { kind: 'payment', from: S1, to: A, amount: 100, currency: 'IDR', date: '2026-12-07', note: '', deleted: false, createdBy: B, updatedBy: B, ids: [S1, A], updatedAt: ts('2026-12-07T11:00:00Z') },
      },
    },
  };
}

test('claimed slot reads as the account that claimed it', () => {
  const v = derive(rawData(), A, {});
  const e = v.expenses[0];
  assert.deepEqual(e.shares.map((s) => s.id), [A, B, S2]);
  assert.equal(v.payments[0].from, B);
  const g = v.groups[0];
  assert.deepEqual(g.memberIds, [A, B, S2]); // claimed slot is not listed twice
});

test('people: profiles for accounts, "Invite n" or my private hint for open slots', () => {
  const v1 = derive(rawData(), A, {});
  assert.equal(v1.people.find((p) => p.id === S2).name, 'Invite 2');
  assert.equal(v1.people.find((p) => p.id === S2).pending, true);
  const v2 = derive(rawData(), A, { [S2]: 'Nico' });
  assert.equal(v2.people.find((p) => p.id === S2).name, 'Nico');
  assert.equal(v2.people.find((p) => p.id === B).name, 'Juju');
  assert.equal(v2.people.some((p) => p.id === S1), false); // claimed: only the account remains
});

test('one person = one row: no duplicate Juju however many groups', () => {
  const r = rawData();
  r.groups.g2 = { ...r.groups.g1, name: 'Home', slots: {}, claims: {} };
  const v = derive(r, A, {});
  assert.equal(v.people.filter((p) => p.name === 'Juju').length, 1);
});

test('fingerprints ignore who/when and key order', () => {
  const v = derive(rawData(), A, {});
  const e = v.expenses[0];
  const shuffled = Object.fromEntries(Object.entries(e).reverse());
  assert.equal(rowSig(e), rowSig({ ...shuffled, updatedAt: 'later', updatedBy: 'someone' }));
  assert.equal(stable({ b: 1, a: [1, { d: 2, c: 3 }] }), stable({ a: [1, { c: 3, d: 2 }], b: 1 }));
});

test('nothing pending right after building from Firestore', () => {
  const v = derive(rawData(), A, {});
  const m = sigs(v);
  const p = pending(v, m, {}, new Set(['g1']));
  assert.equal(p.groups.length + p.items.length, 0);
});

test('a local edit is pending once, and survives a rebuild until Firestore has it', () => {
  const raw = rawData();
  let view = derive(raw, A, {});
  let mirror = sigs(view);
  const sent = {};
  view.expenses[0].desc = 'Dinner at Jimbaran';
  view.groups[0].name = 'Bali 2026';
  view.expenses.push({ id: 'e2', groupId: 'g1', desc: 'Taxi', amount: 50, currency: 'IDR', payers: [{ id: A, amount: 50 }], shares: [{ id: A, amount: 50 }], deleted: false });
  let p = pending(view, mirror, sent, new Set(['g1']));
  assert.deepEqual(p.items.map((x) => x.key).sort(), [itemKey('g1', 'e1'), itemKey('g1', 'e2')].sort());
  assert.equal(p.groups.length, 1);
  for (const x of [...p.items, ...p.groups]) sent[x.key] = x.sig;
  assert.equal(pending(view, mirror, sent, new Set(['g1'])).items.length, 0, 'not sent twice');
  // A friend's change arrives before ours is echoed: ours must not be lost.
  raw.items.g1.p1.note = 'thanks';
  let next = derive(raw, A, {});
  const fresh = sigs(next);
  overlay(next, view, mirror);
  mirror = fresh; view = next;
  assert.equal(view.expenses.find((e) => e.id === 'e1').desc, 'Dinner at Jimbaran');
  assert.ok(view.expenses.find((e) => e.id === 'e2'));
  assert.equal(view.groups[0].name, 'Bali 2026');
  assert.equal(view.payments[0].note, 'thanks');
  // Firestore echoes our writes: now clean.
  raw.items.g1.e1.desc = 'Dinner at Jimbaran';
  raw.items.g1.e2 = { ...itemDoc(view.expenses.find((e) => e.id === 'e2'), 'expense', A), updatedAt: ts('2026-12-07T12:00:00Z') };
  raw.groups.g1.name = 'Bali 2026';
  next = derive(raw, A, {});
  const fresh2 = sigs(next);
  overlay(next, view, mirror);
  mirror = fresh2; view = next;
  assert.equal(pending(view, mirror, {}, new Set(['g1'])).items.length, 0);
  assert.equal(pending(view, mirror, {}, new Set(['g1'])).groups.length, 0);
});

test('photos: an old single photoId reads as one photo; at most 3; 12-month cutoff', () => {
  const r = rawData();
  r.items.g1.e1.photoId = 'ph1';
  const e = derive(r, A, {}).expenses[0];
  assert.deepEqual(e.photos, [{ id: 'ph1', at: '2026-12-07T09:00:00Z' }]);
  assert.equal('photoId' in e, false);
  assert.equal(photoList({ photos: [1, 2, 3, 4].map((n) => ({ id: 'p' + n, at: '' })) }).length, 3);
  const cut = photoCutoff(new Date('2026-12-08T00:00:00Z'));
  assert.equal(cut.slice(0, 10), '2025-12-08');
  assert.equal(photoExpired({ id: 'a', at: '2025-12-07T23:00:00Z' }, cut), true);
  assert.equal(photoExpired({ id: 'a', at: '2026-01-01T00:00:00Z' }, cut), false);
  assert.equal(photoExpired({ id: 'a', at: '' }, cut), false); // unknown date: keep
  assert.equal(rowSig({ id: 'x', photos: [] }), rowSig({ id: 'x' })); // "no photos" is one state
});

test('a refused change is dropped: the online version shows again', () => {
  const raw = rawData();
  const view = derive(raw, A, {});
  const mirror = sigs(view);
  view.expenses[0].amount = 999;
  const next = derive(raw, A, {});
  overlay(next, view, mirror, new Set([itemKey('g1', 'e1')]));
  assert.equal(next.expenses[0].amount, 300);
});

test('rows of a group you left are not carried over', () => {
  const raw = rawData();
  const view = derive(raw, A, {});
  const mirror = sigs(view);
  view.expenses[0].desc = 'changed';
  delete raw.groups.g1; delete raw.items.g1;
  const next = derive(raw, A, {});
  overlay(next, view, mirror);
  assert.equal(next.expenses.length, 0);
});

test('item document: ids are everyone named, createdBy kept, meta not duplicated', () => {
  const v = derive(rawData(), A, {});
  const d = itemDoc(v.expenses[0], 'expense', B);
  assert.deepEqual(d.ids.sort(), [A, B, S2].sort());
  assert.equal(d.createdBy, A);
  assert.equal(d.updatedBy, B);
  assert.equal(d.kind, 'expense');
  assert.equal('updatedAt' in d, false);
  const p = itemDoc(v.payments[0], 'payment', A);
  assert.deepEqual(p.ids, [B, A]);
  const fresh = itemDoc({ id: 'e9', groupId: 'g1', payers: [{ id: A, amount: 1 }], shares: [{ id: A, amount: 1 }] }, 'expense', A);
  assert.equal(fresh.createdBy, A);
});

test('group fingerprint only covers editable settings', () => {
  const v = derive(rawData(), A, {});
  const g = v.groups[0];
  const s = groupSig(g);
  g.memberUids = []; g.updatedAt = 'x';
  assert.equal(groupSig(g), s);
});

test('codes and slot IDs have the shape the rules require', () => {
  assert.match(inviteCode(), /^[a-z0-9]{20}$/);
  assert.match(newSlotId(), /^s_[A-Za-z0-9]{20}$/);
});

test('group people include past members still named in expenses', () => {
  const v = derive(rawData(), A, {});
  const g = { ...v.groups[0], memberIds: [A] };
  assert.deepEqual(groupPeople(g, [...v.expenses, ...v.payments]), [A, B, S2]);
});

test('expenseImpact covers all states and claimed invite slots', () => {
  assert.deepEqual(
    expenseImpact({ amount: 300, currency: 'IDR', payers: [{ id: A, amount: 300 }], shares: [{ id: A, amount: 100 }, { id: B, amount: 200 }] }, A),
    { total: 300, currency: 'IDR', paid: 300, owed: 100, diff: 200, kind: 'lent', tone: 'pos' }
  );
  assert.deepEqual(
    expenseImpact({ amount: 300, currency: 'IDR', payers: [{ id: A, amount: 50 }, { id: B, amount: 250 }], shares: [{ id: A, amount: 150 }, { id: B, amount: 150 }] }, A),
    { total: 300, currency: 'IDR', paid: 50, owed: 150, diff: -100, kind: 'paid_owe', tone: 'neg' }
  );
  assert.deepEqual(
    expenseImpact({ amount: 200, currency: 'IDR', payers: [{ id: B, amount: 200 }], shares: [{ id: A, amount: 80 }, { id: B, amount: 120 }] }, A),
    { total: 200, currency: 'IDR', paid: 0, owed: 80, diff: -80, kind: 'owe', tone: 'neg' }
  );
  assert.deepEqual(
    expenseImpact({ amount: 100, currency: 'IDR', payers: [{ id: A, amount: 100 }], shares: [{ id: A, amount: 100 }] }, A),
    { total: 100, currency: 'IDR', paid: 100, owed: 100, diff: 0, kind: 'even', tone: 'mut' }
  );
  assert.deepEqual(
    expenseImpact({ amount: 100, currency: 'IDR', payers: [{ id: B, amount: 100 }], shares: [{ id: C, amount: 100 }] }, A),
    { total: 100, currency: 'IDR', paid: 0, owed: 0, diff: 0, kind: 'none', tone: 'mut' }
  );
  assert.deepEqual(
    expenseImpact({ amount: 100, currency: 'IDR', deleted: true, payers: [{ id: A, amount: 100 }], shares: [{ id: B, amount: 100 }] }, A),
    { total: 100, currency: 'IDR', paid: 100, owed: 0, diff: 100, kind: 'deleted', tone: 'mut' }
  );
  // Claimed slot resolves to account B before computing impact.
  const v = derive(rawData(), B, {});
  assert.equal(expenseImpact(v.expenses[0], B).kind, 'owe');
  assert.equal(expenseImpact(v.expenses[0], B).diff, -100);
});

test('paymentImpact covers all states and claimed invite slots', () => {
  assert.deepEqual(
    paymentImpact({ from: A, to: B, amount: 50000, currency: 'IDR' }, A),
    { amount: 50000, currency: 'IDR', kind: 'paid', tone: 'pos' }
  );
  assert.deepEqual(
    paymentImpact({ from: B, to: A, amount: 50000, currency: 'IDR' }, A),
    { amount: 50000, currency: 'IDR', kind: 'received', tone: 'pos' }
  );
  assert.deepEqual(
    paymentImpact({ from: B, to: C, amount: 50000, currency: 'IDR' }, A),
    { amount: 50000, currency: 'IDR', kind: 'none', tone: 'mut' }
  );
  assert.deepEqual(
    paymentImpact({ from: A, to: B, amount: 50000, currency: 'IDR', deleted: true }, A),
    { amount: 50000, currency: 'IDR', kind: 'deleted', tone: 'mut' }
  );
  // Claimed slot S1 resolves to B before computing impact.
  const v = derive(rawData(), B, {});
  assert.equal(paymentImpact(v.payments[0], B).kind, 'paid');
  assert.equal(paymentImpact(v.payments[0], A).kind, 'received');
});

test('activityFeed merges, sorts, detects edits/deletes, filters groups and legacy item logs, and respects limit', () => {
  assert.equal(itemAction({ deleted: true, createdAt: '2026-12-07T09:00:00Z', updatedAt: '2026-12-07T09:01:00Z' }), 'deleted');
  assert.equal(itemAction({ edited: true, createdBy: A, updatedBy: A }), 'edited');
  assert.equal(itemAction({ createdBy: A, updatedBy: B }), 'edited');
  assert.equal(itemAction({ createdAt: '2026-12-07T09:00:00Z', updatedAt: '2026-12-07T09:05:00Z' }), 'edited');
  assert.equal(itemAction({ createdBy: A, updatedBy: A, createdAt: '2026-12-07T09:00:00Z', updatedAt: '2026-12-07T09:00:30Z' }), 'added');

  const state = {
    groups: [{ id: 'g1', name: 'Bali', deleted: false }, { id: 'g2', name: 'Old', deleted: true }],
    expenses: [
      { id: 'e1', groupId: 'g1', desc: 'Dinner', amount: 300, currency: 'IDR', payers: [{ id: A, amount: 300 }], shares: [{ id: A, amount: 100 }, { id: B, amount: 200 }], createdBy: A, updatedBy: A, createdAt: '2026-12-07T10:00:00Z', updatedAt: '2026-12-07T10:00:10Z' },
      { id: 'e2', groupId: 'g1', desc: 'Deleted', amount: 50, currency: 'IDR', deleted: true, payers: [{ id: A, amount: 50 }], shares: [{ id: B, amount: 50 }], createdBy: A, updatedBy: B, updatedAt: '2026-12-07T12:00:00Z' },
      { id: 'e3', groupId: 'g2', desc: 'Hidden', amount: 10, currency: 'IDR', payers: [{ id: A, amount: 10 }], shares: [{ id: A, amount: 10 }], updatedAt: '2026-12-07T15:00:00Z' },
    ],
    payments: [
      { id: 'p1', groupId: 'g1', from: B, to: A, amount: 100, currency: 'IDR', createdBy: B, updatedBy: B, edited: true, createdAt: '2026-12-07T11:00:00Z', updatedAt: '2026-12-07T11:00:05Z' },
    ],
    activity: [
      { id: 'ev1', kind: 'event', ts: '2026-12-07T13:00:00Z', text: 'You joined a group.' },
      { id: 'ev2', ts: '2026-12-07T09:00:00Z', text: 'You created the group “Bali”.' },
      { id: 'ev3', ts: '2026-12-07T09:30:00Z', text: 'You added Nico to “Bali”.' },
      { id: 'ev4', ts: '2026-12-07T10:01:00Z', text: 'You added “Dinner” (IDR 300) in “Bali”.' },
      { id: 'ev5', ts: '2026-12-07T11:01:00Z', text: 'Juju added a payment of IDR in “Bali”.' },
    ],
  };
  const feed = activityFeed(state, A);
  assert.deepEqual(feed.map((x) => x.id), ['ev1', 'e2', 'p1', 'e1', 'ev3', 'ev2']);
  assert.equal(feed[1].action, 'deleted');
  assert.equal(feed[2].action, 'edited');
  assert.equal(feed[2].impact.kind, 'received');
  assert.equal(feed[3].action, 'added');
  assert.equal(feed[3].impact.kind, 'lent');
  assert.equal(activityFeed(state, A, 2).length, 2);
});

test('shared text cannot become HTML', () => {
  assert.equal(esc('<img src=x onerror="a()">\''), '&lt;img src=x onerror=&quot;a()&quot;&gt;&#39;');
  assert.equal(esc({ toString: null, valueOf: null }), '');
  assert.equal(photoSrc('data:image/webp;base64,AAAA'), 'data:image/webp;base64,AAAA');
  assert.equal(photoSrc('data:image/jpeg;base64,AAAA'), 'data:image/jpeg;base64,AAAA');
  assert.equal(photoSrc('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(photoSrc('data:image/png,"><script>'), '');
  assert.equal(photoSrc('data:image/svg+xml;base64,AAAA'), '');
  assert.equal(isSafePhotoData('data:image/webp;base64,' + 'A'.repeat(250_000)), false);
  assert.equal(photoSrc('x" onerror="a()'), '');
  assert.equal(photoSrc('https://tracker.example/p.png'), '');
  assert.equal(safeCur('IDR'), 'IDR');
  assert.equal(safeCur('<b>'), '???');
});

test('app.js never puts an ID, category or photo into HTML unescaped', () => {
  const src = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const raw = [
    ...(src.match(/data-(id|gid|from|to|cur|amount|c|share)="[^"\n]*?\$\{(?!esc\()[\w.]*(id|from|to|cur|amount|c)\}/g) || []),
    ...(src.match(/src="\$\{(?!photoSrc\()/g) || []),
    ...(src.match(/>\$\{(e|d|c)\.(category|e)\b[^}]*\}</g) || []),
  ];
  assert.deepEqual(raw, []);
});

test('deleted items are told apart from items not loaded yet', () => {
  const list = [{ id: 'a' }, { id: 'b', deleted: true }];
  assert.equal(viewState(list, 'a'), 'ok');
  assert.equal(viewState(list, 'b'), 'deleted');
  assert.equal(viewState(list, 'z'), 'missing');
});

test('a repeat copy of an edited expense counts as added', () => {
  const old = { id: 'e1', date: '2026-11-25', edited: true, repeat: 'monthly', photos: [{ id: 'p' }], createdBy: B, updatedBy: B, payers: [{ id: A, amount: 1 }] };
  const now = '2026-12-25T00:00:00Z';
  const copy = repeatCopy(old, { id: 'r2', date: '2026-12-25', now, me: A });
  assert.equal(itemAction(copy), 'added');
  assert.deepEqual([copy.id, copy.date, copy.repeat, copy.photos, copy.createdBy, 'edited' in copy], ['r2', '2026-12-25', 'monthly', [], A, false]);
  assert.notEqual(copy.payers, old.payers);
});

test('cross-group colliding item IDs and g:<gid> IDs stay isolated in sigs, overlay, pending, and drop', () => {
  const raw = rawData();
  raw.groups.g2 = { ...raw.groups.g1, name: 'Second', slots: {}, claims: {} };
  raw.items.g2 = {
    e1: { ...raw.items.g1.e1, desc: 'Other group dinner' },
    'g:g1': { ...raw.items.g1.e1, desc: 'Looks like group key' },
  };
  const v = derive(raw, A, {});
  const m = sigs(v);
  assert.notEqual(itemKey('g1', 'e1'), itemKey('g2', 'e1'));
  assert.notEqual(groupKey('g1'), itemKey('g2', 'g:g1'));
  assert.equal(pending(v, m, Object.create(null), new Set(['g1', 'g2'])).items.length, 0);
  // Changing e1 in g2 keeps g1/e1 untouched on overlay and drop.
  const prev = derive(raw, A, {});
  prev.expenses.find((e) => e.groupId === 'g2' && e.id === 'e1').desc = 'Edited in g2';
  const next = derive(raw, A, {});
  overlay(next, prev, m, new Set([itemKey('g1', 'e1')]));
  assert.equal(next.expenses.find((e) => e.groupId === 'g1' && e.id === 'e1').desc, 'Dinner');
  assert.equal(next.expenses.find((e) => e.groupId === 'g2' && e.id === 'e1').desc, 'Edited in g2');
  const p = pending(next, m, Object.create(null), new Set(['g1', 'g2']));
  assert.deepEqual(p.items.map((x) => x.key), [itemKey('g2', 'e1')]);
});

test('derive resists constructor gid collision and isolates malformed group/item shapes', () => {
  const raw = rawData();
  raw.groups.constructor = { name: 'Trap', ownerUid: A, memberUids: [A], pastUids: [], slots: { bad: null }, claims: {} };
  raw.items = { g1: raw.items.g1 }; // no own property 'constructor'
  const origEntries = Object.entries;
  const v1 = derive(raw, A, {});
  assert.equal(Object.entries, origEntries);
  assert.ok(v1.groups.some((g) => g.id === 'constructor'));
  // Poisoned items: bad shapes, { toString: null, valueOf: null }, slash photoId, non-cloneable fn.
  const evilObj = { toString: null, valueOf: null };
  raw.items.g1.bad1 = { kind: 'expense', desc: 'Bad arrays', amount: 10, currency: 'IDR', payers: 'oops', shares: [null, { id: A, amount: 10 }], deleted: false };
  raw.items.g1.bad2 = { kind: 'expense', desc: 'Bad photo at', amount: 10, currency: 'IDR', payers: [], shares: [], photos: [{ id: 'p1', at: evilObj }], deleted: false };
  raw.items.g1.bad3 = { kind: 'expense', desc: 'Slash photo', amount: 10, currency: 'IDR', payers: [], shares: [], photoId: 'a/b', createdAt: evilObj, deleted: false };
  raw.items.g1.bad4 = { kind: 'expense', desc: 'Fn field', amount: 10, currency: 'IDR', payers: [], shares: [], extra: { fn: () => {} }, deleted: false };
  raw.items.g1.bad5 = null;
  const v2 = derive(raw, A, {});
  const e1 = v2.expenses.find((e) => e.id === 'bad1');
  assert.deepEqual(e1.payers, []);
  assert.deepEqual(e1.shares, [{ id: A, amount: 10 }]);
  assert.deepEqual(v2.expenses.find((e) => e.id === 'bad2').photos, [{ id: 'p1', at: '' }]);
  assert.deepEqual(v2.expenses.find((e) => e.id === 'bad3').photos, []);
  assert.ok(v2.expenses.find((e) => e.id === 'bad4'));
  assert.equal(v2.expenses.find((e) => e.id === 'bad5'), undefined);
});

test('addInterval and expandRepeats enforce ownership, live groups, valid dates, and total caps', () => {
  assert.equal(addInterval('2026-02-30', 'weekly', 30), null);
  assert.equal(addInterval('1900-01-01', 'weekly', 1), null);
  assert.equal(addInterval('999999-01-01', 'weekly', 1), null);
  assert.equal(addInterval('2026-12-01', 'hourly', 1), null);
  assert.equal(addInterval(null, 'weekly', 1), null);
  assert.equal(addInterval('2026-01-31', 'monthly', 31), '2026-02-28');

  let seq = 0;
  const makeId = () => `r_${++seq}`;
  const state = {
    groups: [{ id: 'g1', deleted: false }, { id: 'g2', deleted: true }],
    expenses: [
      { id: 'ok', groupId: 'g1', date: '2026-12-11', repeat: 'weekly', repeatDay: 11, createdBy: A, payers: [{ id: A, amount: 10 }], shares: [{ id: A, amount: 10 }], deleted: false },
      { id: 'other', groupId: 'g1', date: '2026-12-01', repeat: 'weekly', createdBy: B, payers: [], shares: [], deleted: false },
      { id: 'delg', groupId: 'g2', date: '2026-12-01', repeat: 'weekly', createdBy: A, payers: [], shares: [], deleted: false },
      { id: 'badrep', groupId: 'g1', date: '2026-12-01', repeat: 'bogus', createdBy: A, payers: [], shares: [], deleted: false },
      { id: 'baddate', groupId: 'g1', date: '999999-01-01', repeat: 'weekly', createdBy: A, payers: [], shares: [], deleted: false },
      { id: 'old', groupId: 'g1', date: '1900-01-01', repeat: 'weekly', createdBy: A, payers: [], shares: [], deleted: false },
      { id: 'far', groupId: 'g1', date: '0100-01-01', repeat: 'weekly', createdBy: A, payers: [], shares: [], deleted: false },
      { id: 'nullDate', groupId: 'g1', date: null, repeat: 'weekly', createdBy: A, payers: [], shares: [], deleted: false },
    ],
  };
  const made1 = expandRepeats(state, { me: A, today: '2026-12-25', now: () => '2026-12-25T00:00:00Z', makeId });
  assert.equal(made1, 2);
  assert.equal(state.expenses.find((e) => e.id === 'ok').repeat, 'none');
  assert.equal(state.expenses.find((e) => e.id === 'other').repeat, 'weekly');

  // 60-week backdated series stops at MAX_REPEAT_COPIES and clears repeat on the last copy so echoes cannot chain.
  const back = {
    groups: [{ id: 'g1', deleted: false }],
    expenses: [{ id: 's1', groupId: 'g1', date: '2025-10-01', repeat: 'weekly', repeatDay: 1, createdBy: A, payers: [{ id: A, amount: 1 }], shares: [{ id: A, amount: 1 }], deleted: false }],
  };
  const made2 = expandRepeats(back, { me: A, today: '2026-12-25', now: () => '2026-12-25T00:00:00Z', makeId });
  assert.equal(made2, MAX_REPEAT_COPIES);
  assert.equal(back.expenses.at(-1).repeat, 'none');
  assert.equal(expandRepeats(back, { me: A, today: '2026-12-25', now: () => '2026-12-25T00:00:00Z', makeId }), 0);

  // Duplicate check is scoped by (groupId, id).
  const dup = {
    groups: [{ id: 'g1', deleted: false }, { id: 'g2', deleted: false }],
    expenses: [
      { id: 'x', groupId: 'g1', date: '2026-12-18', repeat: 'weekly', createdBy: A, payers: [], shares: [], deleted: false },
      { id: 'fixed', groupId: 'g2', date: '2026-12-25', repeat: 'none', createdBy: A, payers: [], shares: [], deleted: false },
    ],
  };
  assert.equal(expandRepeats(dup, { me: A, today: '2026-12-25', now: () => '2026-12-25T00:00:00Z', makeId: () => 'fixed' }), 1);
});

test('itemDocValid enforces itemOk rules and viewState scopes by groupId', () => {
  const exp = { kind: 'expense', id: 'e1', groupId: 'g1', desc: 'Dinner', amount: 100, currency: 'IDR', ids: [A], payers: [{ id: A, amount: 100 }], shares: [{ id: A, amount: 100 }] };
  const pay = { kind: 'payment', id: 'p1', groupId: 'g1', from: A, to: B, amount: 100, currency: 'IDR', ids: [A, B] };
  assert.equal(itemDocValid(exp), true);
  assert.equal(itemDocValid(pay), true);
  assert.equal(itemDocValid({ ...exp, id: 'bad/id' }), false);
  assert.equal(itemDocValid({ ...exp, id: 'constructor' }), false);
  assert.equal(itemDocValid({ ...exp, desc: '' }), false);
  assert.equal(itemDocValid({ ...exp, desc: 'x'.repeat(121) }), false);
  assert.equal(itemDocValid({ ...exp, payers: [] }), false);
  assert.equal(itemDocValid({ ...exp, shares: [] }), false);
  assert.equal(itemDocValid({ ...exp, ids: [] }), false);
  assert.equal(itemDocValid({ ...exp, ids: Array.from({ length: 51 }, (_, i) => 'u' + i) }), false);
  assert.equal(itemDocValid({ ...exp, amount: 0 }), false);
  assert.equal(itemDocValid({ ...exp, amount: 1e16 }), false);
  assert.equal(itemDocValid({ ...exp, currency: 'usd' }), false);
  assert.equal(itemDocValid({ ...pay, to: A }), false);
  assert.equal(itemDocValid({ ...pay, ids: [A, C] }), false);

  const list = [{ id: 'same', groupId: 'g1', deleted: true }, { id: 'same', groupId: 'g2', deleted: false }];
  assert.equal(viewState(list, 'same', 'g1'), 'deleted');
  assert.equal(viewState(list, 'same', 'g2'), 'ok');
  assert.equal(viewState(list, 'same', 'g3'), 'missing');
});

test('csvCell neutralizes spreadsheet formulas for text cells while preserving numeric values', () => {
  assert.equal(csvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
  assert.equal(csvCell('+1+2'), "'+1+2");
  assert.equal(csvCell('-100'), "'-100");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('\t=1'), "'\t=1");
  assert.equal(csvCell('\r=1'), '"\'\r=1"');
  assert.equal(csvCell('  =1'), "'  =1");
  assert.equal(csvCell({ toString: null, valueOf: null }), '');
  assert.equal(csvCell('-50.00', { numeric: true }), '-50.00');
  assert.equal(csvCell('Coffee, "hot"'), '"Coffee, ""hot"""');
});

test('mergeAmts, sumFor, expenseImpact, itemAction, activityFeed, photo helpers, and groupPeople handle hostile shapes', () => {
  // mergeAmts avoids silent float64 rounding past MAX_SAFE_INTEGER.
  const row = {
    payers: [{ id: S1, amount: 4503599627370496 }, { id: A, amount: 4503599627370497 }],
    shares: [{ id: A, amount: 10 }, { id: A, amount: 20 }],
  };
  renameInRow(row, S1, A);
  assert.equal(Number.isNaN(row.payers[0].amount), true);
  assert.equal(sumFor([{ id: A, amount: 10 }, null, { id: A, amount: 25 }], A), 35);
  assert.equal(sumFor('bad', A), 0);

  // expenseImpact rejects negative/unbalanced entries and activityFeed survives bad createdAt/payers.
  assert.equal(expenseImpact({ amount: 1, currency: 'IDR', payers: [{ id: A, amount: -500 }, { id: B, amount: 500 }], shares: [] }, A).kind, 'invalid');
  assert.equal(expenseImpact({ amount: 100, currency: 'IDR', payers: [{ id: A, amount: 100 }], shares: [{ id: A, amount: 50 }] }, A).kind, 'invalid');
  assert.equal(expenseImpact({ amount: 100, currency: 'IDR', payers: 'oops', shares: [null] }, A).kind, 'invalid');
  const evil = { toString: null, valueOf: null };
  assert.equal(itemAction({ deleted: false, edited: false, createdBy: A, updatedBy: A, createdAt: evil, updatedAt: '2026-12-01T00:00:00Z' }), 'added');
  const feed = activityFeed({
    groups: [{ id: 'g1', deleted: false }],
    expenses: [{ id: 'bad', groupId: 'g1', amount: 10, currency: 'IDR', payers: {}, shares: [null], createdAt: evil, deleted: false }],
    payments: [],
    activity: [],
  }, A);
  assert.equal(feed.length, 1);
  assert.equal(feed[0].impact.kind, 'invalid');

  // photoList rejects slash/oversized IDs and photoExpired rejects non-ISO timestamps.
  assert.deepEqual(photoList({ photos: [{ id: 'a/b', at: '' }, { id: 'x'.repeat(65), at: '' }, { id: 'ok_1-2', at: '2025-01-01T00:00:00Z' }] }), [{ id: 'ok_1-2', at: '2025-01-01T00:00:00Z' }]);
  assert.deepEqual(photoList({ photoId: 'bad/id' }), []);
  assert.equal(photoExpired({ id: 'p1', at: '0' }, '2025-12-01T00:00:00Z'), false);
  assert.equal(photoExpired({ id: 'p1', at: '2024-01-01T00:00:00Z' }, '2025-12-01T00:00:00Z'), true);
  assert.deepEqual(groupPeople({ memberIds: [A] }, [{ payers: 'bad', shares: [null, { id: B, amount: 1 }] }, null]), [A, B]);
});

test('vJoin requires explicit confirmation and exposes join-go and join-cancel actions', () => {
  const src = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  assert.equal(/setTimeout\([^)]*join-go/.test(src), false);
  assert.equal(src.includes('data-act="join-go"'), true);
  assert.equal(src.includes('data-act="join-cancel"'), true);
});

test('expensePayerIds and activityFeed showPayer follow Option 1 rules', () => {
  assert.deepEqual(
    expensePayerIds({ payers: [{ id: A, amount: 10 }, { id: B, amount: 0 }, { id: C, amount: -5 }, null, { id: A, amount: 20 }, { id: B, amount: 5 }] }),
    [A, B],
  );
  assert.deepEqual(expensePayerIds({ payers: 'bad' }), []);

  const state = {
    groups: [{ id: 'g1', name: 'Bali', deleted: false }],
    expenses: [
      { id: 'same', groupId: 'g1', desc: 'Coffee', amount: 100, currency: 'IDR', payers: [{ id: A, amount: 100 }], shares: [{ id: A, amount: 50 }, { id: B, amount: 50 }], createdBy: A, updatedBy: A, createdAt: '2026-12-01T01:00:00Z', updatedAt: '2026-12-01T01:00:00Z' },
      { id: 'diff', groupId: 'g1', desc: 'Dinner', amount: 100, currency: 'IDR', payers: [{ id: B, amount: 100 }], shares: [{ id: A, amount: 50 }, { id: B, amount: 50 }], createdBy: A, updatedBy: A, createdAt: '2026-12-01T02:00:00Z', updatedAt: '2026-12-01T02:00:00Z' },
      { id: 'multi', groupId: 'g1', desc: 'Villa', amount: 100, currency: 'IDR', payers: [{ id: A, amount: 40 }, { id: B, amount: 60 }], shares: [{ id: A, amount: 50 }, { id: B, amount: 50 }], createdBy: A, updatedBy: A, createdAt: '2026-12-01T03:00:00Z', updatedAt: '2026-12-01T03:00:00Z' },
      { id: 'delDiff', groupId: 'g1', desc: 'Tour', amount: 100, currency: 'IDR', deleted: true, payers: [{ id: B, amount: 100 }], shares: [{ id: A, amount: 100 }], createdBy: B, updatedBy: C, createdAt: '2026-12-01T04:00:00Z', updatedAt: '2026-12-01T04:01:00Z' },
      { id: 'editedByPayer', groupId: 'g1', desc: 'Taxi', amount: 100, currency: 'IDR', payers: [{ id: B, amount: 100 }], shares: [{ id: A, amount: 50 }, { id: B, amount: 50 }], createdBy: A, updatedBy: B, createdAt: '2026-12-01T05:00:00Z', updatedAt: '2026-12-01T05:01:00Z' },
      { id: 'invalid', groupId: 'g1', desc: 'Bad', amount: 100, currency: 'IDR', payers: [{ id: B, amount: 100 }], shares: [{ id: A, amount: 50 }], createdBy: A, updatedBy: A, createdAt: '2026-12-01T06:00:00Z', updatedAt: '2026-12-01T06:00:00Z' },
    ],
    payments: [],
    activity: [],
  };
  const byId = Object.fromEntries(activityFeed(state, A).map((x) => [x.id, x]));
  assert.equal(byId.same.showPayer, false);
  assert.deepEqual(byId.same.payerIds, [A]);
  assert.equal(byId.diff.showPayer, true);
  assert.deepEqual(byId.diff.payerIds, [B]);
  assert.equal(byId.multi.showPayer, true);
  assert.deepEqual(byId.multi.payerIds, [A, B]);
  assert.equal(byId.delDiff.showPayer, true);
  assert.equal(byId.editedByPayer.showPayer, true);
  assert.equal(byId.invalid.showPayer, false);
});

test('Phase 1 & 2 security and accessibility contracts stay intact', () => {
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const htmlSrc = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.equal(appSrc.includes("prompt('Type your current PIN"), false);
  for (const token of ['id="pin-off-sheet"', 'data-modal="pin-off"', 'id="person-sheet"', 'id="scan-sheet"', 'id="receipt-sheet"']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.equal(htmlSrc.includes('<meta http-equiv="Content-Security-Policy"'), true);
  assert.equal(htmlSrc.includes('<main id="app"'), true);
  assert.equal(htmlSrc.includes('aria-live="polite"'), true);
});

test('Phase 3 & 4 rules hooks, native dialogs, accessibility, and hygiene contracts stay intact', () => {
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const syncSrc = readFileSync(new URL('../web/sync.js', import.meta.url), 'utf8');
  const mediaSrc = readFileSync(new URL('../web/media.js', import.meta.url), 'utf8');
  const rulesSrc = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.equal(/\b(confirm|prompt|alert)\(/.test(appSrc), false, 'app.js must not call native browser dialogs');
  for (const token of ['data-modal="confirm"', 'data-modal="prompt"', 'data-modal="viewer"', 'resetGroupLink', 'rotateSlotCode', 'role="switch"', 'aria-current="page"', 'class="bars" role="group"', 'maxlength="10000"']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.equal(appSrc.includes('withRow'), false);
  assert.equal(appSrc.includes('realGroups'), false);
  assert.equal(mediaSrc.includes('photoReplaceAll'), false);
  assert.equal(syncSrc.includes('export function resetGroupLink'), true);
  assert.equal(syncSrc.includes('export function rotateSlotCode'), true);
  assert.equal(syncSrc.includes('slots: {}'), true);
  assert.equal(syncSrc.includes('leftAt.'), true);
  assert.equal(rulesSrc.includes('/users/{userId}/{document=**}'), false);
  assert.equal(rulesSrc.includes('allow update: if false;'), true);
});

test('friendItems returns only live shared expenses and payments sorted newest first', () => {
  const state = {
    groups: [
      { id: 'g1', name: 'Bali', deleted: false },
      { id: 'g2', name: 'Old Trip', deleted: true },
    ],
    expenses: [
      { id: 'e1', groupId: 'g1', date: '2026-12-01', createdAt: '2026-12-01T10:00:00Z', payers: [{ id: A, amount: 100 }], shares: [{ id: B, amount: 100 }] },
      { id: 'e2', groupId: 'g1', date: '2026-12-02', createdAt: '2026-12-02T10:00:00Z', payers: [{ id: A, amount: 100 }], shares: [{ id: C, amount: 100 }] },
      { id: 'e3', groupId: 'g1', deleted: true, date: '2026-12-03', createdAt: '2026-12-03T10:00:00Z', payers: [{ id: A, amount: 100 }], shares: [{ id: B, amount: 100 }] },
      { id: 'e4', groupId: 'g2', date: '2026-12-04', createdAt: '2026-12-04T10:00:00Z', payers: [{ id: A, amount: 100 }], shares: [{ id: B, amount: 100 }] },
    ],
    payments: [
      { id: 'p1', groupId: 'g1', date: '2026-12-05', createdAt: '2026-12-05T10:00:00Z', from: B, to: A, amount: 50 },
      { id: 'p2', groupId: 'g1', date: '2026-12-06', createdAt: '2026-12-06T10:00:00Z', from: B, to: C, amount: 50 },
      { id: 'p3', groupId: 'g2', date: '2026-12-07', createdAt: '2026-12-07T10:00:00Z', from: A, to: B, amount: 50 },
      { id: 'p4', groupId: 'g1', deleted: true, date: '2026-12-08', createdAt: '2026-12-08T10:00:00Z', from: A, to: B, amount: 50 },
    ],
  };
  assert.deepEqual(friendItems(state, A, B).map((x) => (x.kind === 'e' ? x.e.id : x.p.id)), ['p1', 'e1']);
  assert.deepEqual(friendItems(state, A, A), []);
  assert.deepEqual(friendItems(null, A, B), []);
  assert.deepEqual(friendItems({ groups: [null], expenses: 'bad', payments: [null] }, A, B), []);
});

test('filterGroupItems supports mode and category filters safely', () => {
  const items = [
    { kind: 'e', e: { id: 'e1', category: '🍽️', payers: [{ id: A, amount: 100 }], shares: [{ id: A, amount: 50 }, { id: B, amount: 50 }] } },
    { kind: 'e', e: { id: 'e2', category: '🛵', payers: [{ id: B, amount: 100 }], shares: [{ id: A, amount: 50 }, { id: B, amount: 50 }] } },
    { kind: 'e', e: { id: 'e3', category: '🍽️', payers: [{ id: B, amount: 100 }], shares: [{ id: C, amount: 100 }] } },
    { kind: 'e', e: { id: 'e4', category: '🍽️', payers: [{ id: A, amount: 0 }, { id: B, amount: 50 }], shares: [{ id: B, amount: 50 }] } },
    { kind: 'p', p: { id: 'p1', from: A, to: B, amount: 50 } },
    { kind: 'p', p: { id: 'p2', from: B, to: C, amount: 50 } },
    null,
  ];
  const ids = (arr) => arr.map((x) => (x.kind === 'e' ? x.e.id : x.p.id));
  assert.deepEqual(ids(filterGroupItems(items, A)), ['e1', 'e2', 'e3', 'e4', 'p1', 'p2']);
  assert.deepEqual(ids(filterGroupItems(items, A, { mode: 'involved' })), ['e1', 'e2', 'e4', 'p1']);
  assert.deepEqual(ids(filterGroupItems(items, A, { mode: 'paid' })), ['e1', 'p1']);
  assert.deepEqual(ids(filterGroupItems(items, A, { mode: 'payments' })), ['p1', 'p2']);
  assert.deepEqual(ids(filterGroupItems(items, A, { mode: 'all', cat: '🍽️' })), ['e1', 'e3', 'e4']);
  assert.deepEqual(ids(filterGroupItems(items, A, { mode: 'involved', cat: '🍽️' })), ['e1', 'e4']);
  assert.deepEqual(ids(filterGroupItems(items, A, { mode: 'payments', cat: '🍽️' })), []);
  assert.deepEqual(filterGroupItems('bad', A, { mode: 'paid', cat: 123 }), []);
});

test('filterActivity filters by involvement, payment kind, and groupId', () => {
  const feed = [
    { kind: 'expense', id: 'e1', groupId: 'g1', impact: { kind: 'lent' } },
    { kind: 'expense', id: 'e2', groupId: 'g1', impact: { kind: 'none' } },
    { kind: 'payment', id: 'p1', groupId: 'g2', impact: { kind: 'received' } },
    { kind: 'payment', id: 'p2', groupId: 'g2', impact: { kind: 'none' } },
    { kind: 'event', id: 'ev1', groupId: '' },
    null,
  ];
  assert.deepEqual(filterActivity(feed).map((x) => x.id), ['e1', 'e2', 'p1', 'p2', 'ev1']);
  assert.deepEqual(filterActivity(feed, { mode: 'involved' }).map((x) => x.id), ['e1', 'p1', 'ev1']);
  assert.deepEqual(filterActivity(feed, { mode: 'payments' }).map((x) => x.id), ['p1', 'p2']);
  assert.deepEqual(filterActivity(feed, { mode: 'payments', groupId: 'g2' }).map((x) => x.id), ['p1', 'p2']);
  assert.deepEqual(filterActivity(feed, { mode: 'all', groupId: 'g1' }).map((x) => x.id), ['e1', 'e2']);
  assert.deepEqual(filterActivity('bad', { mode: 'payments', groupId: 99 }), []);
});

test('splitSettledGroups keeps empty and balance-error groups active', () => {
  const groups = [{ id: 'active' }, { id: 'settled' }, { id: 'empty' }, { id: 'err' }, { id: 'multiZero' }];
  const status = {
    active: { ok: true, hasItems: true, nets: { IDR: -500 } },
    settled: { ok: true, hasItems: true, nets: { IDR: 0 } },
    empty: { ok: true, hasItems: false, nets: {} },
    err: { ok: false, hasItems: true, nets: {} },
    multiZero: { ok: true, hasItems: true, nets: { IDR: 0, SGD: 0 } },
  };
  const { active, settled } = splitSettledGroups(groups, (g) => status[g.id]);
  assert.deepEqual(active.map((g) => g.id), ['active', 'empty', 'err']);
  assert.deepEqual(settled.map((g) => g.id), ['settled', 'multiZero']);
  assert.deepEqual(splitSettledGroups(null, () => ({})), { active: [], settled: [] });
});

test('applyGroupDefault and cleanGroupDefaults handle methods, presets, stale entries, and __proto__', () => {
  const presets = [{ id: 'pr1', name: 'Pair', ids: [A, B] }, { id: 'pr2', name: 'Other', ids: [C] }];
  const pendingSet = new Set([S1]);
  assert.deepEqual(applyGroupDefault('', [A, B, S1], pendingSet, presets), { method: 'equal', inc: { [S1]: false } });
  assert.deepEqual(applyGroupDefault('method:percent', [A, B, S1], pendingSet, presets), { method: 'percent', inc: { [S1]: false } });
  assert.deepEqual(applyGroupDefault('method:receipt', [A, B, S1], pendingSet, presets), { method: 'equal', inc: { [S1]: false } });
  assert.deepEqual(applyGroupDefault('preset:pr1', [A, B, C, S1], pendingSet, presets), { method: 'equal', inc: { [C]: false, [S1]: false } });
  assert.deepEqual(applyGroupDefault('preset:pr2', [A, B, S1], pendingSet, presets), { method: 'equal', inc: { [S1]: false } });
  assert.deepEqual(applyGroupDefault('preset:missing', [A, B, S1], pendingSet, presets), { method: 'equal', inc: { [S1]: false } });

  const dirty = JSON.parse('{"g1":"method:shares","g2":"preset:pr1","g3":"preset:gone","g4":"method:bogus","dead":"method:exact","__proto__":"method:exact","constructor":"method:exact"}');
  assert.deepEqual(cleanGroupDefaults(dirty, new Set(['g1', 'g2', 'g3', 'g4']), presets), { g1: 'method:shares', g2: 'preset:pr1' });
  assert.deepEqual(cleanGroupDefaults(dirty, null, [{ id: 'pr1' }]), { g1: 'method:shares', g2: 'preset:pr1', dead: 'method:exact' });
  assert.deepEqual(cleanGroupDefaults(null, null, null), {});
});

test('UX contracts for Friend Detail, filters, Duplicate expense, settled drawer, and Default split', () => {
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  for (const token of ['#/friend/', 'settled-box', 'dup-expense', 'g-def-split', 'aria-pressed', 'gf-clear', 'af-clear']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.equal(/\b(confirm|prompt|alert)\(/.test(appSrc), false, 'app.js must not call native browser dialogs');
});

test('totalsBreakdown aggregates integer amounts, converts currencies, handles missing rates and hostile inputs', () => {
  const expenses = [
    { amount: 300000, currency: 'IDR', category: '🍽️', payers: [{ id: A, amount: 300000 }], shares: [{ id: A, amount: 100000 }, { id: B, amount: 200000 }] },
    { amount: 1000, currency: 'SGD', category: '🛵', payers: [{ id: B, amount: 1000 }], shares: [{ id: A, amount: 500 }, { id: B, amount: 500 }] },
    null,
    { amount: 'bad', currency: 'IDR', category: '', payers: [null, { id: '', amount: 5 }], shares: [{ id: C, amount: 0 }] },
  ];
  const convFn = (amt, cur) => (cur === 'SGD' ? { ok: true, data: amt * 120 } : { ok: true, data: amt });
  const r = totalsBreakdown(expenses, { me: A, currency: 'IDR', convFn });
  assert.equal(r.ok, true);
  assert.equal(r.spent, 420000);
  assert.equal(r.paid, 300000);
  assert.equal(r.share, 160000);
  assert.equal(r.count, 3);
  assert.deepEqual(r.byCat, [['🍽️', 300000], ['🛵', 120000], ['📦', 0]]);
  assert.deepEqual(r.byMember, [
    { id: B, paid: 120000, share: 260000 },
    { id: A, paid: 300000, share: 160000 },
  ]);

  const miss = totalsBreakdown(expenses, { me: A, currency: 'IDR', convFn: (_, cur) => (cur === 'SGD' ? { ok: false, error: 'rate:SGD' } : { ok: true, data: 0 }) });
  assert.deepEqual(miss, { ok: false, error: 'rate:SGD' });

  const empty = totalsBreakdown(null, { me: A, currency: 'IDR' });
  assert.deepEqual(empty, { ok: true, error: '', currency: 'IDR', spent: 0, share: 0, paid: 0, count: 0, byCat: [], byMember: [], byGroup: [] });
});

test('splitSettledFriends keeps zero-history and balance-error friends active', () => {
  const people = [{ id: 'owed' }, { id: 'settled' }, { id: 'fresh' }, { id: 'err' }, { id: 'multiZero' }];
  const status = {
    owed: { ok: true, hasItems: true, nets: { IDR: 5000 } },
    settled: { ok: true, hasItems: true, nets: { IDR: 0 } },
    fresh: { ok: true, hasItems: false, nets: {} },
    err: { ok: false, hasItems: true, nets: {} },
    multiZero: { ok: true, hasItems: true, nets: { IDR: 0, SGD: 0 } },
  };
  const { active, settled } = splitSettledFriends(people, (p) => status[p.id]);
  assert.deepEqual(active.map((p) => p.id), ['owed', 'fresh', 'err']);
  assert.deepEqual(settled.map((p) => p.id), ['settled', 'multiZero']);
  assert.deepEqual(splitSettledFriends(null, () => ({})), { active: [], settled: [] });
});

test('filterSearchItems supports filter-only queries and text matching safely', () => {
  const items = [
    { kind: 'e', groupId: 'g1', e: { id: 'e1', category: '🍽️', desc: 'Ramen' } },
    { kind: 'e', groupId: 'g2', e: { id: 'e2', category: '🛵', desc: 'Taxi' } },
    { kind: 'p', groupId: 'g1', p: { id: 'p1', note: 'Bank transfer' } },
    null,
  ];
  const getText = (it) => (it.kind === 'e' ? `${it.e.desc}` : `payment ${it.p.note}`);
  const ids = (arr) => arr.map((x) => (x.kind === 'e' ? x.e.id : x.p.id));
  assert.deepEqual(ids(filterSearchItems(items, { kind: 'p', getText })), ['p1']);
  assert.deepEqual(ids(filterSearchItems(items, { groupId: 'g1', getText })), ['e1', 'p1']);
  assert.deepEqual(ids(filterSearchItems(items, { cat: '🛵', getText })), ['e2']);
  assert.deepEqual(ids(filterSearchItems(items, { q: '  RAMEN ', groupId: 'g1', cat: '🍽️', getText })), ['e1']);
  assert.deepEqual(ids(filterSearchItems(items, { kind: 'p', cat: '🍽️', getText })), []);
  assert.deepEqual(filterSearchItems(items, { q: 'ramen' }), []);
  assert.deepEqual(filterSearchItems('bad', { q: 'x', getText }), []);
});

test('unreadActivityCount ignores own edits, events, and invalid or missing seenAt', () => {
  const feed = [
    { kind: 'expense', actor: B, ts: '2026-12-28T10:00:00Z' },
    { kind: 'payment', actor: C, ts: '2026-12-28T11:00:00Z' },
    { kind: 'expense', actor: A, ts: '2026-12-28T12:00:00Z' },
    { kind: 'event', actor: B, ts: '2026-12-28T13:00:00Z' },
    { kind: 'expense', actor: B, ts: '2026-12-27T09:00:00Z' },
    { kind: 'expense', actor: '', ts: '2026-12-28T14:00:00Z' },
    null,
  ];
  assert.equal(unreadActivityCount(feed, A, '2026-12-28T09:00:00Z'), 2);
  assert.equal(unreadActivityCount(feed, A, '2026-12-28T10:00:00Z'), 1);
  assert.equal(unreadActivityCount(feed, A, '2026-12-28T15:00:00Z'), 0);
  assert.equal(unreadActivityCount(feed, A, ''), 0);
  assert.equal(unreadActivityCount(feed, A, 'not-a-date'), 0);
  assert.equal(unreadActivityCount(feed, '', '2026-12-28T09:00:00Z'), 0);
});

test('recentTemplates deduplicates by desc+category, excludes deleted/other groups, and caps at limit', () => {
  const exps = [
    { id: '1', groupId: 'g1', desc: 'Dinner', category: '🍽️', date: '2026-12-20', createdAt: '2026-12-20T01:00:00Z' },
    { id: '2', groupId: 'g1', desc: ' dinner ', category: '🍽️', date: '2026-12-25', createdAt: '2026-12-25T01:00:00Z' },
    { id: '3', groupId: 'g1', desc: 'Coffee', category: '🥤', date: '2026-12-24', createdAt: '2026-12-24T01:00:00Z' },
    { id: '4', groupId: 'g1', desc: 'Taxi', category: '🛵', date: '2026-12-23', createdAt: '2026-12-23T01:00:00Z' },
    { id: '5', groupId: 'g1', desc: 'Hotel', category: '🏠', date: '2026-12-22', createdAt: '2026-12-22T01:00:00Z' },
    { id: '6', groupId: 'g1', desc: 'Snacks', category: '🍽️', date: '2026-12-21', createdAt: '2026-12-21T01:00:00Z' },
    { id: '7', groupId: 'g1', desc: 'Ghost', category: '🧾', deleted: true, date: '2026-12-28', createdAt: '2026-12-28T01:00:00Z' },
    { id: '8', groupId: 'g2', desc: 'Other', category: '🧾', date: '2026-12-28', createdAt: '2026-12-28T01:00:00Z' },
    { id: '9', groupId: 'g1', desc: '   ', category: '🧾', date: '2026-12-28', createdAt: '2026-12-28T01:00:00Z' },
  ];
  assert.deepEqual(recentTemplates(exps, 'g1').map((e) => e.id), ['2', '3', '4', '5']);
  assert.deepEqual(recentTemplates(exps, 'g2').map((e) => e.id), ['8']);
  assert.deepEqual(recentTemplates(exps, '', 4), []);
  assert.deepEqual(recentTemplates(null, 'g1', 4), []);
});

test('UX contracts for Totals FX/member breakdown, Settled friends, Search filters, unread dot, and Quick fill', () => {
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  for (const token of ['tot-conv', 'By member', 'settled-friends', 'sf-kind', 'sf-clear', 'search-clear', 'tab-dot', 'act-new', 'x-tpl', 'Quick fill']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.equal(/\b(confirm|prompt|alert)\(/.test(appSrc), false, 'app.js must not call native browser dialogs');
});

test('activeGroupFilterCount handles empty, invalid, single, and combined group filters', () => {
  assert.equal(activeGroupFilterCount(undefined), 0);
  assert.equal(activeGroupFilterCount(null), 0);
  assert.equal(activeGroupFilterCount(42), 0);
  assert.equal(activeGroupFilterCount({ mode: 'all', cat: '' }), 0);
  assert.equal(activeGroupFilterCount({ mode: 'bogus', cat: '   ' }), 0);
  assert.equal(activeGroupFilterCount({ mode: 'paid', cat: '' }), 1);
  assert.equal(activeGroupFilterCount({ mode: 'all', cat: '🍽️' }), 1);
  assert.equal(activeGroupFilterCount({ mode: 'involved', cat: '🍽️' }), 2);
  assert.equal(activeGroupFilterCount({ mode: 'payments', cat: '🥤' }), 2);
});

test('UX contracts for compact Group layout, collapsible balances, and strict 1-row bar', () => {
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../web/styles.css', import.meta.url), 'utf8');
  for (const token of ['gbal-toggle', 'gsum-lines', 'gbar', 'group-filter-sheet', 'group-more-sheet', 'gfilt-bar', 'gmore-open', 'gfilter-open', 'gsheet-close', 'aria-pressed', 'gf-clear']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.match(cssSrc, /\.gbar\s*\{[^}]*flex-wrap:\s*nowrap/);
  assert.equal(/\b(confirm|prompt|alert)\(/.test(appSrc), false, 'app.js must not call native browser dialogs');
});

test('evalMoneyExpr parses arithmetic expressions with Rust separator rules, leading decimals, and safe rounding', () => {
  assert.deepEqual(evalMoneyExpr('120.000*1.11', 0), { ok: true, amount: 133200, isExpr: true, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('0.5*100000', 0), { ok: true, amount: 50000, isExpr: true, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('0.125*80000', 0), { ok: true, amount: 10000, isExpr: true, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('12.50+7.50', 2), { ok: true, amount: 2000, isExpr: true, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('2.01/2', 2), { ok: true, amount: 101, isExpr: true, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('1.005', 2), { ok: true, amount: 100500, isExpr: false, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('(45000+32000)*1.1', 0), { ok: true, amount: 84700, isExpr: true, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('150000÷3−1000×2', 0), { ok: true, amount: 48000, isExpr: true, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('100000+(-20000)', 0), { ok: true, amount: 80000, isExpr: true, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('0', 0), { ok: true, amount: 0, isExpr: false, incomplete: false, err: '' });
  assert.deepEqual(evalMoneyExpr('', 0), { ok: false, amount: 0, isExpr: false, incomplete: false, err: '' });
});

test('evalMoneyExpr reports calm incomplete states and rejects unsafe or invalid expressions', () => {
  for (const s of ['120000+', '(50000+', '120000*1.', '(50000']) {
    const r = evalMoneyExpr(s, 0);
    assert.equal(r.ok, false, s);
    assert.equal(r.incomplete, true, s);
  }
  assert.equal(evalMoneyExpr('100/0', 0).err, 'Cannot divide by 0');
  assert.equal(evalMoneyExpr('10-50', 0).err, 'Cannot be negative');
  assert.equal(evalMoneyExpr('-5', 0).err, 'Cannot be negative');
  assert.equal(evalMoneyExpr('1000000000000000+1', 0).err, 'Amount too large');
  assert.equal(evalMoneyExpr('1+'.repeat(41) + '1', 0).err, 'Expression too long');
  assert.equal(evalMoneyExpr('(((((((((1)))))))))', 0).err, 'Too many brackets');
  assert.equal(evalMoneyExpr('alert(1)', 0).err, 'Invalid symbol');
  assert.equal(evalMoneyExpr('12(3)', 0).err, 'Check expression');
  assert.equal(evalMoneyExpr('1+1', 9).err, 'Unknown currency');
});

test('activeActivityFilterCount and activeSearchFilterCount count valid active filters', () => {
  assert.equal(activeActivityFilterCount(null), 0);
  assert.equal(activeActivityFilterCount({ mode: 'all', gid: '' }), 0);
  assert.equal(activeActivityFilterCount({ mode: 'bogus', gid: '   ' }), 0);
  assert.equal(activeActivityFilterCount({ mode: 'involved', gid: '' }), 1);
  assert.equal(activeActivityFilterCount({ mode: 'payments', gid: 'g1' }), 2);

  assert.equal(activeSearchFilterCount(undefined), 0);
  assert.equal(activeSearchFilterCount({ kind: 'all', gid: '', cat: '' }), 0);
  assert.equal(activeSearchFilterCount({ kind: 'x', gid: ' ', cat: ' ' }), 0);
  assert.equal(activeSearchFilterCount({ kind: 'e', gid: '', cat: '' }), 1);
  assert.equal(activeSearchFilterCount({ kind: 'p', gid: 'g1', cat: '' }), 2);
  assert.equal(activeSearchFilterCount({ kind: 'e', gid: 'g1', cat: '🍽️' }), 3);
});

test('UX contracts for Phase A Quick Math, Activity/Search Filter sheets, and Search in group', () => {
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../web/styles.css', import.meta.url), 'utf8');
  for (const token of ['evalMoneyExpr', 'parseAmtResult', 'math-bar', 'math-btn', 'math-op', 'math-eq', 'math-readout', 'activity-filter-sheet', 'search-filter-sheet', 'afilter-open', 'sfilter-open', 'g-search', 'Search in group', 'filterSheetHtml', 'filterBarHtml', 'p-cur', 'p-amount']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.match(cssSrc, /\.top\s+\.gbtn\s*\{[^}]*flex:\s*none/);
  assert.match(cssSrc, /\.math-btn\s*\{[^}]*min-height:\s*44px/);
  assert.equal(/\b(confirm|prompt|alert)\(/.test(appSrc), false, 'app.js must not call native browser dialogs');
});

test('totalsBreakdown aggregates byGroup in the same pass with safe sorting and proto resistance', () => {
  const expenses = [
    { groupId: 'g2', amount: 200000, currency: 'IDR', category: '🍽️', payers: [{ id: A, amount: 200000 }], shares: [{ id: A, amount: 100000 }, { id: B, amount: 100000 }] },
    { groupId: 'g1', amount: 1000, currency: 'SGD', category: '🛵', payers: [{ id: B, amount: 1000 }], shares: [{ id: A, amount: 1000 }] },
    { groupId: 'g3', amount: 50000, currency: 'IDR', category: '📦', payers: [{ id: B, amount: 50000 }], shares: [{ id: B, amount: 50000 }] },
    { groupId: 'g0', amount: 50000, currency: 'IDR', category: '📦', payers: [{ id: B, amount: 50000 }], shares: [{ id: B, amount: 50000 }] },
    { groupId: '__proto__', amount: 1000, currency: 'IDR', category: '📦', payers: [{ id: A, amount: 1000 }], shares: [{ id: A, amount: 1000 }] },
    { groupId: 'constructor', amount: 2000, currency: 'IDR', category: '📦', payers: [{ id: A, amount: 2000 }], shares: [{ id: A, amount: 2000 }] },
    { groupId: '', amount: 5000, currency: 'IDR', category: '📦', payers: [{ id: A, amount: 5000 }], shares: [{ id: A, amount: 5000 }] },
  ];
  const convFn = (amt, cur) => (cur === 'SGD' ? { ok: true, data: amt * 120 } : { ok: true, data: amt });
  const r = totalsBreakdown(expenses, { me: A, currency: 'IDR', convFn });
  assert.equal(r.ok, true);
  assert.deepEqual(r.byGroup, [
    { id: 'g1', spent: 120000, share: 120000, paid: 0, count: 1 },
    { id: 'g2', spent: 200000, share: 100000, paid: 200000, count: 1 },
    { id: 'constructor', spent: 2000, share: 2000, paid: 2000, count: 1 },
    { id: '__proto__', spent: 1000, share: 1000, paid: 1000, count: 1 },
    { id: 'g0', spent: 50000, share: 0, paid: 0, count: 1 },
    { id: 'g3', spent: 50000, share: 0, paid: 0, count: 1 },
  ]);
});

test('pairDebt finds direct and reverse debts safely for currency', () => {
  const bal = [
    { currency: 'IDR', debts: [{ from: B, to: A, amount: 150000 }, { from: A, to: C, amount: 20000 }, null, { from: B, to: A, amount: -5 }] },
    { currency: 'SGD', debts: [{ from: A, to: B, amount: 1250 }] },
  ];
  assert.deepEqual(pairDebt(bal, B, A, 'IDR'), { owed: 150000, reverse: 0 });
  assert.deepEqual(pairDebt(bal, A, B, 'IDR'), { owed: 0, reverse: 150000 });
  assert.deepEqual(pairDebt(bal, A, B, 'SGD'), { owed: 1250, reverse: 0 });
  assert.deepEqual(pairDebt(bal, B, C, 'IDR'), { owed: 0, reverse: 0 });
  assert.deepEqual(pairDebt(bal, A, A, 'IDR'), { owed: 0, reverse: 0 });
  assert.deepEqual(pairDebt(bal, B, A, 'MYR'), { owed: 0, reverse: 0 });
  assert.deepEqual(pairDebt(null, B, A, 'IDR'), { owed: 0, reverse: 0 });
});

test('cleanPayInfo and buildRemindText enforce length cap and isMeTo privacy guard', () => {
  assert.deepEqual(cleanPayInfo(null), { text: '', autoRemind: false });
  assert.deepEqual(cleanPayInfo({ text: 123, autoRemind: 1 }), { text: '', autoRemind: true });
  assert.equal(cleanPayInfo({ text: 'a'.repeat(300), autoRemind: true }).text.length, 240);

  const info = 'BCA 1234567890 a/n Alex';
  assert.equal(
    buildRemindText({ fromName: 'Budi', toName: 'Alex', isMeTo: true, groupName: 'Bali', amountText: 'IDR 150,000', payInfoText: info, includePayInfo: true }),
    `Hi Budi, a friendly reminder: you owe me IDR 150,000 for “Bali”. Thanks!\n\nPayment details:\n${info}`,
  );
  // Never leak payment details when reminding someone about a debt to a third party or to them.
  assert.equal(
    buildRemindText({ fromName: 'Alex', toName: 'Budi', isMeTo: false, groupName: 'Bali', amountText: 'IDR 150,000', payInfoText: info, includePayInfo: true }),
    'Reminder for “Bali”: Alex owes Budi IDR 150,000.',
  );
  assert.equal(
    buildRemindText({ fromName: 'Budi', toName: 'Alex', isMeTo: true, groupName: 'Bali', amountText: 'IDR 150,000', payInfoText: info, includePayInfo: false }),
    'Hi Budi, a friendly reminder: you owe me IDR 150,000 for “Bali”. Thanks!',
  );
  assert.equal(
    buildRemindText({ fromName: 'Budi', toName: 'Alex', isMeTo: true, groupName: 'Bali', amountText: 'IDR 150,000', payInfoText: '   \n  ', includePayInfo: true }),
    'Hi Budi, a friendly reminder: you owe me IDR 150,000 for “Bali”. Thanks!',
  );
});

test('UX contracts for Phase B Totals drill-downs, Overall Totals, Payment details, and Settle-Up preview', () => {
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../web/styles.css', import.meta.url), 'utf8');
  for (const token of ['vOverallTotals', 'vPayInfo', 'tot-cat-go', 'tot-me-go', 'otot-cat-go', 'pay-fill', 'pay-preview', 'payinfo-toggle', 'payinfo-copy', 'buildRemindText', 'pairDebt']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.equal(cssSrc.includes('clamp(14px, 4.2vw, 17px)'), true, 'Missing responsive .stat b clamp in styles.css');
  assert.equal(/\b(confirm|prompt|alert)\(/.test(appSrc), false, 'app.js must not call native browser dialogs');
});

test('isInAppBrowser and suggestDisplayName handle common UAs and display names safely', () => {
  assert.equal(isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Safari/604.1'), false);
  assert.equal(isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile Safari/537.36'), false);
  assert.equal(isInAppBrowser('Mozilla/5.0 (iPhone) Instagram 310.0.0'), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/440.0]'), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 Line/13.20.0'), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36'), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 MicroMessenger/8.0'), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 TikTok 32.0'), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 Snapchat/12.60'), true);
  assert.equal(isInAppBrowser('WhatsApp/2.23.25'), true);
  assert.equal(isInAppBrowser(null), false);
  assert.equal(isInAppBrowser(123), false);

  assert.equal(suggestDisplayName('  Raymond   Test  '), 'Raymond Test');
  assert.equal(suggestDisplayName('A'.repeat(40)), 'A'.repeat(30));
  assert.equal(suggestDisplayName('   '), '');
  assert.equal(suggestDisplayName(null), '');
  assert.equal(suggestDisplayName(42), '');
});

test('Google Sign-In CSP, offline-safe signOut, semantic auth forms, and auth cleanup contracts', () => {
  const htmlSrc = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const syncSrc = readFileSync(new URL('../web/sync.js', import.meta.url), 'utf8');
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../web/styles.css', import.meta.url), 'utf8');

  assert.equal(htmlSrc.includes('https://apis.google.com'), true, 'CSP must allow apis.google.com in script-src');
  assert.equal(htmlSrc.includes("frame-src 'self' https://split-pay-5cf1a.firebaseapp.com https://accounts.google.com"), true, 'CSP must allow Firebase and Google Auth frames');
  assert.equal(htmlSrc.includes("object-src 'none'"), true);
  assert.equal(htmlSrc.includes("base-uri 'self'"), true);
  assert.equal(htmlSrc.includes("form-action 'self'"), true);
  assert.equal(/script-src[^;]*unsafe-inline/.test(htmlSrc), false, 'script-src must not allow unsafe-inline');

  assert.equal(syncSrc.includes('export async function logInWithGoogle()'), true);
  assert.equal(syncSrc.includes('export function warm('), false, 'Unused warm() should be removed');
  assert.equal(syncSrc.includes('await load().catch(() => null)'), true, 'signOut must tolerate offline load failure');

  for (const token of ['id="auth-form"', 'id="ob-form"', 'role="alert"', 'data-act="auth-google"', 'data-act="auth-email-toggle"', 'data-act="auth-pw-toggle"', 'isInAppBrowser', 'suggestDisplayName']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.equal(appSrc.includes('afterLogin'), false, 'Dead afterLogin state should be removed');
  assert.equal(appSrc.includes('email and password afterwards'), false, 'Stale forgot-pin prompt should be updated');
  assert.equal(appSrc.includes('email and password to see them'), false, 'Stale sign-out prompt should be updated');
  assert.equal(appSrc.includes('with your email and password.'), false, 'Stale lock/PIN prompt should be updated');
  assert.equal(/\b(confirm|prompt|alert)\(/.test(appSrc), false, 'app.js must not call native browser dialogs');

  assert.equal(cssSrc.includes('.input { width: 100%; background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 12px; font-size: 16px; outline: 0; }'), true);
  assert.equal(cssSrc.includes('min-height: 44px'), true);
  assert.equal(cssSrc.includes('.btn-google'), true);
});

test('syncBannerState covers offline, pending, syncing, synced, and invalid counts', () => {
  assert.deepEqual(syncBannerState({ online: true, pendingCount: 0, justSynced: false }), { show: false, kind: '', text: '' });
  assert.deepEqual(syncBannerState({ online: true, pendingCount: -3, justSynced: false }), { show: false, kind: '', text: '' });
  assert.deepEqual(syncBannerState({ online: true, pendingCount: 0, justSynced: true }), { show: true, kind: 'synced', text: 'All changes synced' });
  assert.deepEqual(syncBannerState({ online: true, pendingCount: 1 }), { show: true, kind: 'syncing', text: 'Syncing 1 change…' });
  assert.deepEqual(syncBannerState({ online: true, pendingCount: 3 }), { show: true, kind: 'syncing', text: 'Syncing 3 changes…' });
  assert.deepEqual(syncBannerState({ online: false, pendingCount: 0 }), { show: true, kind: 'offline', text: 'Offline. Changes will save when back online.' });
  assert.deepEqual(syncBannerState({ online: false, pendingCount: 1 }), { show: true, kind: 'offline', text: 'Offline. 1 change waiting to sync.' });
  assert.deepEqual(syncBannerState({ online: false, pendingCount: 2 }), { show: true, kind: 'offline', text: 'Offline. 2 changes waiting to sync.' });
});

test('parseReceiptCharge parses custom percentages, flat amounts, rounding, and rejects invalid text', () => {
  const parseMoney = (s) => (/^\d+$/.test(s.replace(/[.,]/g, '')) ? Number(s.replace(/[.,]/g, '')) : null);
  assert.equal(parseReceiptCharge('', 180000, { parseMoney }), 0);
  assert.equal(parseReceiptCharge('5%', 180000, { parseMoney }), 9000);
  assert.equal(parseReceiptCharge('7.5%', 180000, { parseMoney }), 13500);
  assert.equal(parseReceiptCharge('7,5%', 180000, { parseMoney }), 13500);
  assert.equal(parseReceiptCharge('12.500', 180000, { parseMoney }), 12500);
  assert.equal(parseReceiptCharge('-200', 0, { parseMoney, allowNeg: true }), -200);
  assert.equal(parseReceiptCharge('-200', 180000, { parseMoney, allowNeg: false }), null);
  assert.equal(parseReceiptCharge('10abc%', 180000, { parseMoney }), null);
  assert.equal(parseReceiptCharge('-5%', 180000, { parseMoney }), null);
  assert.equal(parseReceiptCharge('1001%', 180000, { parseMoney }), null);
  assert.equal(parseReceiptCharge('1.2.3%', 180000, { parseMoney }), null);
});

test('recapPayInfo includes payment details only when opted in and someone owes me', () => {
  const pi = { text: '  BCA 1234567890 a/n Ray  ', autoRemind: true };
  assert.equal(recapPayInfo({ bal: [{ currency: 'IDR', debts: [{ from: B, to: A, amount: 50000 }] }], me: A, payInfo: pi }), 'BCA 1234567890 a/n Ray');
  assert.equal(recapPayInfo({ bal: [{ currency: 'IDR', debts: [{ from: A, to: B, amount: 50000 }] }], me: A, payInfo: pi }), '');
  assert.equal(recapPayInfo({ bal: [{ currency: 'IDR', debts: [{ from: B, to: C, amount: 50000 }] }], me: A, payInfo: pi }), '');
  assert.equal(recapPayInfo({ bal: [{ currency: 'IDR', debts: [] }], me: A, payInfo: pi }), '');
  assert.equal(recapPayInfo({ bal: [{ currency: 'IDR', debts: [{ from: B, to: A, amount: 50000 }] }], me: A, payInfo: { text: 'BCA 123', autoRemind: false } }), '');
  assert.equal(recapPayInfo({ bal: [{ currency: 'IDR', debts: [{ from: B, to: A, amount: 50000 }] }], me: A, payInfo: { text: '   ', autoRemind: true } }), '');
});

test('qrMatrix and qrSvg cover versions 1-10, quiet zone, escaping, and bounds', () => {
  const v1 = qrMatrix('https://a.co');
  assert.equal(v1.version, 1);
  assert.equal(v1.size, 21);
  const invite = `https://raymondgio.github.io/split-pay/#/join/${'a1b2c3d4-e5f6-7890-abcd-ef1234567890'}/${'x'.repeat(20)}`;
  const vm = qrMatrix(invite);
  assert.equal(vm.version, 6);
  assert.equal(vm.size, 41);
  // Finder pattern corners and dark module invariants
  assert.equal(vm.modules[0][0], true);
  assert.equal(vm.modules[0][6], true);
  assert.equal(vm.modules[1][1], false);
  assert.equal(vm.modules[3][3], true);
  assert.equal(vm.modules[4 * vm.version + 9][8], true);
  // Timing pattern alternation
  assert.equal(vm.modules[6][8], true);
  assert.equal(vm.modules[6][9], false);
  // Version 7 and version 10 checks
  const v7 = qrMatrix('https://example.com/' + 'a'.repeat(95));
  assert.equal(v7.version, 7);
  assert.equal(v7.size, 45);
  const v10 = qrMatrix('https://example.com/' + 'b'.repeat(180));
  assert.equal(v10.version, 10);
  assert.equal(v10.size, 57);

  const svg = qrSvg(invite, { quiet: 4, label: 'Join "Bali" <Trip>' });
  assert.equal(svg.includes('viewBox="0 0 49 49"'), true);
  assert.equal(svg.includes('fill="#FFFFFF"'), true);
  assert.equal(svg.includes('Join &quot;Bali&quot; &lt;Trip&gt;'), true);
  assert.throws(() => qrMatrix(''), RangeError);
  assert.throws(() => qrMatrix('a'.repeat(214)), RangeError);
});

test('v2.6.0 contracts across app.js, sync.js, media.js, sw.js, styles.css, and qr.js', () => {
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const syncSrc = readFileSync(new URL('../web/sync.js', import.meta.url), 'utf8');
  const mediaSrc = readFileSync(new URL('../web/media.js', import.meta.url), 'utf8');
  const swSrc = readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../web/styles.css', import.meta.url), 'utf8');

  for (const token of ['entry-grid', 'r-save-next', 'r-match-total', 'r-tax-inc', 'r-svc-preset', 'r-tax-preset', 'r-assign-rem', 'sync-pill', 'qr-sheet', 'qr-open', 'link-google', 'Share recap picture', 'inputmode="text"']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.equal(appSrc.includes("const APP_VERSION = '2.6.1';"), true);
  assert.equal(/\b(confirm|prompt|alert)\(/.test(appSrc), false, 'app.js must not call native browser dialogs');
  assert.equal(syncSrc.includes('export async function linkWithGoogle()'), true);
  assert.equal(syncSrc.includes('includeMetadataChanges: true'), true);
  assert.equal(syncSrc.includes('hasPendingWrites'), true);
  assert.equal(mediaSrc.includes('TOP CATEGORIES'), true);
  assert.equal(swSrc.includes("'split-pay-v27'"), true);
  assert.equal(swSrc.includes("'qr.js'"), true);
  assert.equal(cssSrc.includes('.qr-box {'), true);
  assert.equal(cssSrc.includes('.sync-pill {'), true);
});

test('quad helpers validate convexity, clamp corners, detect near-full frames, and rotate CW', () => {
  const full = fullReceiptQuad();
  assert.equal(isValidQuad(full), true);
  assert.equal(isNearFullQuad(full), true);
  assert.equal(isNearFullQuad([{ x: 0.02, y: 0.02 }, { x: 0.98, y: 0.02 }, { x: 0.98, y: 0.98 }, { x: 0.02, y: 0.98 }]), true);

  const trap = [{ x: 0.18, y: 0.12 }, { x: 0.78, y: 0.09 }, { x: 0.86, y: 0.85 }, { x: 0.14, y: 0.88 }];
  assert.equal(isValidQuad(trap), true);
  assert.equal(isNearFullQuad(trap), false);
  // Concave / crossed / tiny quads rejected
  assert.equal(isValidQuad([{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.2, y: 0.2 }, { x: 0.1, y: 0.9 }]), false);
  assert.equal(isValidQuad([{ x: 0.4, y: 0.4 }, { x: 0.5, y: 0.4 }, { x: 0.5, y: 0.5 }, { x: 0.4, y: 0.5 }]), false);

  // clampQuadCorner clamps bounds and rejects inversions
  const clamped = clampQuadCorner(trap, 0, -0.5, 0.2);
  assert.equal(clamped[0].x, 0);
  assert.equal(clamped[0].y, 0.2);
  assert.equal(clampQuadCorner(trap, 0, 0.95, 0.95), trap);

  // 4 CW rotations return to original quad
  let rot = trap;
  for (let i = 0; i < 4; i++) rot = rotateQuadCW(rot);
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(rot[i].x - trap[i].x) < 1e-9);
    assert.ok(Math.abs(rot[i].y - trap[i].y) < 1e-9);
  }
});

test('solveHomography maps rectangles and trapezoids accurately and rejects collinear points', () => {
  const apply = (H, p) => {
    const w = H[6] * p.x + H[7] * p.y + H[8];
    return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
  };
  const src = [{ x: 100, y: 80 }, { x: 420, y: 50 }, { x: 460, y: 520 }, { x: 80, y: 540 }];
  const dst = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 450 }, { x: 0, y: 450 }];
  const H = solveHomography(dst, src);
  assert.ok(Array.isArray(H) && H.length === 9);
  for (let i = 0; i < 4; i++) {
    const out = apply(H, dst[i]);
    assert.ok(Math.abs(out.x - src[i].x) < 1e-5);
    assert.ok(Math.abs(out.y - src[i].y) < 1e-5);
  }
  const bad = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 20 }, { x: 30, y: 30 }];
  assert.equal(solveHomography(bad, dst), null);
});

test('parseTsvWords and rebuildReceiptLines align tilted Indonesian receipt rows', () => {
  const hdr = 'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
  const tsv = [
    hdr,
    '4\t1\t1\t1\t1\t0\t10\t10\t400\t22\t-1\t',
    '5\t1\t1\t1\t1\t1\t20\t40\t44\t20\t95\tNasi',
    '5\t1\t1\t1\t1\t2\t72\t41\t70\t20\t94\tGoreng',
    '5\t1\t1\t1\t1\t3\t200\t42\t5\t14\t8\t|',
    '5\t1\t1\t1\t2\t1\t310\t46\t70\t20\t93\t60.000',
    '5\t1\t1\t1\t3\t1\t20\t90\t52\t20\t96\tAyam',
    '5\t1\t1\t1\t3\t2\t80\t91\t58\t20\t95\tBakar',
    '5\t1\t1\t1\t4\t1\t310\t95\t70\t20\t92\t80.000',
  ].join('\n');
  const words = parseTsvWords(tsv);
  assert.equal(words.length, 6); // skipped header, level 4, and low-conf '|' speck
  const text = rebuildReceiptLines(words);
  assert.equal(text, 'Nasi Goreng  60.000\nAyam Bakar  80.000');
  assert.equal(rebuildReceiptLines([]), '');
});

test('v2.6.1 OCR crop, deskew, and TSV contracts stay intact', () => {
  const appSrc = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const ocrSrc = readFileSync(new URL('../web/ocr.js', import.meta.url), 'utf8');
  const mediaSrc = readFileSync(new URL('../web/media.js', import.meta.url), 'utf8');
  const swSrc = readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../web/styles.css', import.meta.url), 'utf8');

  assert.equal(swSrc.includes("const OCR_CACHE = 'split-pay-ocr-tess7.0.0';"), true);
  assert.equal(ocrSrc.includes('{ text: true, tsv: true }'), true);
  assert.equal(ocrSrc.includes("recognizePsm('6')"), true);
  assert.equal(ocrSrc.includes('export function detectReceiptQuad('), true);
  assert.equal(ocrSrc.includes('export function renderCroppedReceipt('), true);
  assert.equal(mediaSrc.includes('instanceof HTMLCanvasElement'), true);
  for (const token of ['id="crop-sheet"', 'closedby="any"', 'data-act="crop-rotate"', 'data-act="crop-auto"', 'data-act="crop-full"', 'data-act="crop-scan"', 'openCropPreview(', 'closeCrop()']) {
    assert.equal(appSrc.includes(token), true, `Missing ${token} in app.js`);
  }
  assert.equal(cssSrc.includes('.crop-sheet:modal { overscroll-behavior: contain; }'), true);
  assert.equal(cssSrc.includes('.crop-sheet::backdrop { background: rgba(0, 0, 0, .72); overflow: hidden; overscroll-behavior: contain; }'), true);
  assert.equal(cssSrc.includes('touch-action: none; -webkit-user-select: none; user-select: none;'), true);
});

console.log(`\n${n} tests passed`);

