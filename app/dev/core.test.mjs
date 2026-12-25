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
test('OCR text to receipt, then split', () => {
  const text = '2 Es Teh 24.000\nNasi Goreng 45.000\nService 5% 3.450\nPB1 10% 7.245\nTOTAL 79.695\nTUNAI 100.000';
  const r = core.parseReceiptText(text, 0);
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.receipt.items.map((i) => [i.name, i.qty, i.amount]), [['Es Teh', 2, 24000], ['Nasi Goreng', 1, 45000]]);
  assert.equal(core.receiptCheck(r.data.receipt).data.diff, 0);
  const rec = r.data.receipt;
  rec.items[0].who = ['a', 'b']; rec.items[1].who = ['a'];
  const s = core.receiptSplit(rec);
  assert.equal(s.data.reduce((t, x) => t + x.amount, 0), 79695);
});
// Real phone photo of a coffee-shop receipt (dotted zeros, shadow). This is what Tesseract returned, with the
// phone number, customer, cashier and server names masked. Misreads are kept on purpose.
const wheels = [
  'TBL C19', 'CUSTOMER 08XXXXXXXXXX', '', '1 Onion Rings                        13,060', '1 La Carbonara                     59,060',
  '1 50z Magic White Smith Blend           33,009', '1 Iced Americano Black Smith Blend       32,000', "1 Aldy's Potato                       39,006",
  '1 70z Cappuccino White Smith Blend       33,000', '1 Cheesy Mushrcoms                    29,000 H', '', 'Subtota !                      244,000',
  'Service charge                        PENA YA', 'PB1                                 25,02', '', 'Total                     281,820',
  'Bandung, Jawa Barat, 40161', 'Kritik dan saran',
].join('\n');
test('real receipt photo: phone, postcode and dirt ignored, digits repaired with the subtotal', () => {
  const r = core.parseReceiptText(wheels, 0);
  assert.equal(r.ok, true);
  const d = r.data;
  assert.equal(d.receipt.items.length, 7);
  assert.equal(d.printed_subtotal, 244000);
  assert.equal(d.receipt.total, 281820);
  assert.equal(d.corrected, 4);
  assert.equal(d.derived, true);
  assert.deepEqual([d.receipt.service, d.receipt.tax], [12200, 25620]);
  // Five of seven prices are right; the Onion Rings 19,000 stays 13,000 (a 3 that could be a 9 in two items): the app flags it.
  assert.deepEqual(d.receipt.items.map((i) => i.amount), [13000, 59000, 33000, 32000, 39000, 33000, 29000]);
});
test('Korean BBQ bill: dot separators, 3-line name, Rp 0 item, 7 items', () => {
  const text = ['MR. PARK LIVING PLAZA', 'Pax : 6', 'Banchan ID', '1x    @0                0', 'Promo Combo Samgyeopsal +', 'Dwaeji Galbi + Sundubu', 'Jjigae + Gyeran Jjim',
    '1x    @450.000       450.000', 'Rice', '4x    @15.000         60.000', 'Jap chae', '1x    @165.000       165.000', '7 items', 'Subtotal :    675.000',
    'Service Charge :', 'PB1 10% :', 'Grand Total :    794.475'].join('\n');
  const d = core.parseReceiptText(text, 0).data;
  assert.deepEqual(d.receipt.items.map((i) => [i.qty, i.amount]), [[1, 0], [1, 450000], [4, 60000], [1, 165000]]);
  assert.equal(d.receipt.items[1].name, 'Promo Combo Samgyeopsal + Dwaeji Galbi + Sundubu Jjigae + Gyeran Jjim');
  assert.equal(d.total_qty, 7);
  assert.deepEqual([d.receipt.service, d.receipt.tax, d.receipt.total, d.derived], [47250, 72225, 794475, true]); // 7% service, 10% PB1 on subtotal + service
  assert.equal(core.receiptCheck(d.receipt).data.diff, 0);
});
test('rejects negative/overflow balances, unbalanced converted, bad receipt, and handles Unicode/DP OCR inputs', () => {
  const half = 4611686018427387904; // 2^62, exact in float64
  assert.equal(core.balances({ expenses: [{ currency: 'IDR', payers: [{ id: 'a', amount: -50 }, { id: 'b', amount: 50 }], shares: [] }] }).ok, false);
  assert.equal(core.balances({ expenses: [{ currency: 'IDR', payers: [{ id: 'a', amount: half }, { id: 'b', amount: half }], shares: [{ id: 'a', amount: half }, { id: 'b', amount: half }] }] }).ok, false);
  assert.equal(core.balancesConverted({
    expenses: [{ currency: 'SGD', payers: [{ id: 'a', amount: 100 }], shares: [{ id: 'b', amount: 200 }] }],
    fx: { target: 'IDR', rates: { IDR: 1000000, SGD: 12000000000 }, decimals: { IDR: 0, SGD: 2 } },
  }).ok, false);
  assert.equal(core.balancesConverted({
    expenses: [{ currency: 'SGD', payers: [{ id: 'a', amount: 1e15 }], shares: [{ id: 'b', amount: 1e15 }] }],
    fx: { target: 'IDR', rates: { IDR: 1000000, SGD: 1e15 }, decimals: { IDR: 0, SGD: 2 } },
  }).ok, false);
  assert.equal(core.receiptCheck({ ...bill, rounding: -9223372036854775808 }).ok, false);
  const bigWho = Array.from({ length: 51 }, (_, i) => `p${i}`);
  assert.equal(core.receiptCheck({ ...bill, items: [{ id: 'i1', amount: 100, who: bigWho }] }).ok, false);
  const ocr = core.parseReceiptText('İx\n1.333.333\n1.333.333\n1.333.333\nSubtotal 1.000', 0);
  assert.equal(ocr.ok, true);
  assert.equal(ocr.data.corrected, 0);
});
console.log(`${n} tests passed`);
