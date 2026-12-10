// Runs the built core.wasm (what the phone uses) through the JS loader.
// Run: node app/dev/core.test.mjs
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const wasmUrl = new URL('../web/core.wasm', import.meta.url);
globalThis.fetch = async () => ({ arrayBuffer: async () => readFile(wasmUrl) });
const core = await import('../web/core.js');
await core.loadCore();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok -', name); };

const bill = {
  items: [
    { id: 'nasi', amount: 45000, who: ['ray'] },
    { id: 'ayam', amount: 58000, who: ['juju'] },
    { id: 'mie', amount: 52000, who: ['nico'] },
    { id: 'teh', amount: 36000, who: ['ray', 'juju', 'nico'] },
    { id: 'kerupuk', amount: 8000, who: ['ray', 'juju', 'nico'] },
  ],
  service: 9950, tax: 20895, total: 229845,
};

test('receipt check adds up', () => {
  assert.deepEqual(core.receiptCheck(bill), { ok: true, data: { subtotal: 199000, expected_total: 229845, diff: 0, unassigned: [] } });
});
test('receipt split sums to the total', () => {
  const r = core.receiptSplit(bill);
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, [{ id: 'ray', amount: 68916 }, { id: 'juju', amount: 83930 }, { id: 'nico', amount: 76999 }]);
});
test('receipt split refuses a wrong total', () => {
  assert.deepEqual(core.receiptSplit({ ...bill, total: 229000 }), { ok: false, error: 'diff:-845' });
});
test('bad JSON shape is an error, not a crash', () => {
  assert.equal(core.receiptSplit({ items: 'x' }).ok, false);
});
test('parse Rupiah', () => {
  assert.deepEqual(core.parseAmount('Rp 1.250.000', 0), { ok: true, data: 1250000 });
});
test('old ops still work', () => {
  assert.equal(core.split({ amount: 100, method: 'equal', parts: [{ id: 'a' }, { id: 'b' }] }).ok, true);
});
console.log(`${n} tests passed`);
