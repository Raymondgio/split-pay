// Tests for web/model.js (no Firebase). Run: node app/dev/model.test.mjs
import assert from 'node:assert/strict';
import { derive, sigs, overlay, pending, itemDoc, rowSig, groupSig, stable, inviteCode, newSlotId, groupPeople, photoList, photoCutoff, photoExpired } from '../web/model.js';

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
  assert.deepEqual(p.items.map((x) => x.key).sort(), ['e1', 'e2']);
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
  overlay(next, view, mirror, new Set(['e1']));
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

console.log(`\n${n} tests passed`);
