import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentVm, receiptVm } from './vouchers.ts';
import { renderVoucherHtml } from '../components/documents/voucherLayouts.ts';
import type { ShipERPDatabase } from '../types/erp';

const db = {
  branches: [{ id: 'br1', code: 'ALY', name: 'Alexandria' }],
  m: {
    customers: [{ id: 'c1', name: 'NILE COTTON', legal: 'Nile Cotton Exports S.A.E.', tax_no: '100-200-300', address: '5 Port Said St', city: 'Alexandria' }],
    vendors: [{ id: 'v1', name: 'EL MEX DEPOT', tax_no: '555-111', bank_details: 'CIB Alexandria\nIBAN EG38 0019 0005 0000 0000 2631 8000 2' }],
  },
  acct: [{ id: 'bank1', code: '1210', name: 'CIB USD current', currency: 'USD' }, { id: 'cash1', code: '1110', name: 'Main cash box', currency: 'EGP' }],
  journals: [{ id: 'j1', no: 'RV-2026-0002' }],
  cheques: [{ id: 'ch1', cheque_no: '004512', bank_name: 'NBE', due_date: '2026-12-30' }],
  invoices: [
    { id: 'i1', no: 'INV-0101', customer: 'NILE COTTON', currency: 'USD', amount: '1000.00', created_at: '2026-12-01T10:00:00Z', ref_id: 'REF-9' },
    { id: 'i2', no: 'INV-0102', customer: 'NILE COTTON', currency: 'USD', amount: '500.00', created_at: '2026-12-02T10:00:00Z' },
  ],
  arnotes: [{ id: 'cn1', no: 'CN-001', kind: 'credit', status: 'posted', invoice_id: 'i1', amount: '100.00', created_at: '2026-12-03T00:00:00Z' }],
  receipts: [
    { id: 'r1', no: 'RCV-001', date: '2026-12-04', party_kind: 'client', party_id: 'NILE COTTON', party_name: 'NILE COTTON', acct: 'bank1', currency: 'USD', amount: '300.00', rate: '1', method: 'transfer', allocations: [{ doc_id: 'i1', doc_kind: 'invoice', amount: '300.00' }], status: 'posted', created_at: '2026-12-04T00:00:00Z' },
    { id: 'r2', no: 'RCV-002', date: '2026-12-10', party_kind: 'client', party_id: 'NILE COTTON', party_name: 'NILE COTTON', acct: 'bank1', currency: 'USD', amount: '1000.00', rate: '1', method: 'cheque', cheque_id: 'ch1', journal_id: 'j1', branch_id: 'br1', notes: 'Swift <ref> 77', allocations: [{ doc_id: 'i1', doc_kind: 'invoice', amount: '600.00' }, { doc_id: 'i2', doc_kind: 'invoice', amount: '200.00' }], status: 'posted', created_at: '2026-12-10T00:00:00Z', created_by: 'cashier@ship.test' },
  ],
  bills: [{ id: 'b1', no: 'VB-0007', vendor: 'EL MEX DEPOT', vendor_id: 'v1', bill_date: '2026-12-05', currency: 'EGP', amount: '12000.00' }],
  billpays: [
    { id: 'p1', no: 'PAY-001', date: '2026-12-06', vendor_id: 'v1', vendor_name: 'EL MEX DEPOT', acct: 'cash1', currency: 'EGP', amount: '5000.00', rate: '1', method: 'cash', allocations: [{ doc_id: 'b1', doc_kind: 'bill', amount: '5000.00' }], status: 'posted' },
    { id: 'p2', no: 'PAY-002', date: '2026-12-12', vendor_id: 'v1', vendor_name: 'EL MEX DEPOT', acct: 'cash1', currency: 'EGP', amount: '7000.00', rate: '1', method: 'transfer', allocations: [{ doc_id: 'b1', doc_kind: 'bill', amount: '7000.00' }], status: 'void', void_reason: 'Wrong vendor' },
  ],
} as unknown as ShipERPDatabase;

test('receiptVm: earlier receipts and credit notes count as settled before; balance after this voucher', () => {
  const v = receiptVm(db, db.receipts![1]);
  assert.equal(v.title, 'RECEIPT VOUCHER');
  assert.equal(v.party.name, 'Nile Cotton Exports S.A.E.');
  assert.equal(v.party.taxNo, '100-200-300');
  assert.equal(v.date, '10/12/2026');
  const [l1, l2] = v.lines;
  assert.deepEqual([l1.no, l1.total, l1.prior, l1.paid, l1.balance], ['INV-0101', 100000, 40000, 60000, 0]);
  assert.deepEqual([l2.no, l2.prior, l2.paid, l2.balance], ['INV-0102', 0, 20000, 30000]);
  assert.equal(v.onAccount, 20000); // 1000 received, 800 applied
  assert.equal(v.method, 'Cheque');
  assert.deepEqual(v.cheque, { no: '004512', bank: 'NBE', due: '30/12/2026' });
  assert.equal(v.journal, 'RV-2026-0002');
  assert.equal(v.branch, 'Alexandria');
  assert.match(v.words, /^USD ONE THOUSAND ONLY$/);
});

test('receiptVm: the first receipt only sees credit notes issued before it', () => {
  const v = receiptVm(db, db.receipts![0]);
  assert.equal(v.lines[0].prior, 10000);
  assert.equal(v.lines[0].balance, 60000);
  assert.equal(v.onAccount, 0);
});

test('paymentVm: vendor, bill balance, bank details and void state', () => {
  const ok = paymentVm(db, db.billpays![0]);
  assert.equal(ok.title, 'PAYMENT VOUCHER');
  assert.equal(ok.account, '1110 Main cash box');
  assert.match(ok.party.bank, /IBAN/);
  assert.deepEqual([ok.lines[0].no, ok.lines[0].prior, ok.lines[0].balance], ['VB-0007', 0, 700000]);
  const voided = paymentVm(db, db.billpays![1]);
  assert.equal(voided.void, true);
  assert.equal(voided.voidReason, 'Wrong vendor');
  // a void voucher before it does not count as settled
  assert.equal(voided.lines[0].prior, 500000);
});

test('renderVoucherHtml: all layouts escape record values and mark void vouchers', () => {
  const vm = receiptVm(db, db.receipts![1]);
  for (const k of ['A', 'B', 'C'] as const) {
    const html = renderVoucherHtml(k, { vm, brand: { name: 'Line <X>', lines: ['Tax ID 1'] } });
    assert.ok(!html.includes('<ref>'), `layout ${k} leaks raw notes`);
    assert.ok(html.includes('Line &lt;X&gt;'));
    assert.ok(html.includes('RCV-002'));
    assert.ok(html.includes('valid once the cheque is collected'));
  }
  assert.equal((renderVoucherHtml('C', { vm }).match(/class="half"/g) || []).length, 2);
  const pv = renderVoucherHtml('B', { vm: paymentVm(db, db.billpays![1]) });
  assert.ok(pv.includes('class="vwm">VOID'));
  assert.ok(pv.includes('Wrong vendor'));
});
