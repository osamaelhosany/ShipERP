import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCost,
  classifyRevenueLine,
  computeRefProfit,
  getRefLinks,
  linkBookingToRef,
  toCsv,
} from './refProfit.ts';
import type { ShipERPDatabase } from '../types/erp';

const db = (): ShipERPDatabase =>
  ({
    schema_version: 1,
    seq: {},
    branches: [],
    users: [],
    rates: [{ code: 'USD', rate: '50' }],
    rate_history: [{ code: 'USD', date: '2026-01-01', rate: '48' }],
    refs: [
      { id: 'r1', no: 'REF-HQ-1', name: 'Citrus', customer: 'Acme', type: 'liner', status: 'open', created_at: '2026-01-05T00:00:00Z' },
      { id: 'r2', no: 'REF-HQ-2', name: 'Other', customer: 'Beta', type: 'liner', status: 'open', created_at: '2026-01-05T00:00:00Z' },
    ],
    bookings: [
      { id: 'b1', no: 'BKG1', ref_id: 'r1', customer: 'Acme', vessel: 'MV Nile', voyage_no: '001E', pol: 'EGALY', pod: 'ITGOA', etd_pol: '2026-02-01', cargo_mode: 'fcl', qty: 2, container_type: '40HC',
        vgm: { containers: [{ id: 'c', container_no: 'MSCU1234565' }] } },
      { id: 'b2', no: 'BKG2', ref_id: 'r2', customer: 'Beta', vessel: 'MV Nile', voyage_no: '001E', pol: 'EGALY', pod: 'ITGOA' },
    ],
    bls: [{ id: 'l1', no: 'BL1', booking_id: 'b1', container_no: 'MSCU1234565, TGHU7654321', vessel: 'MV Nile', voyage_no: '001E' }],
    invoices: [
      // booking-linked, no ref_id, 1000 USD freight + 100 USD BAF + 20% VAT on THC
      { id: 'i1', no: 'INV1', booking_id: 'b1', customer: 'Acme', currency: 'USD', rate: '50', amount: '1200', subtotal: '1150', status: 'unpaid', created_at: '2026-02-02T00:00:00Z',
        lines: [{ desc: 'Ocean Freight BKG1', qty: 2, unit: '500' }, { desc: 'BAF', qty: 1, unit: '100' }, { desc: 'THC', qty: 1, unit: '50', tx: true }] },
      // ref-level, stored by ref number, EGP
      { id: 'i2', no: 'INV2', booking_id: null, ref_id: 'REF-HQ-1', customer: 'Acme', currency: 'EGP', amount: '1000', status: 'paid', created_at: '2026-02-03T00:00:00Z' },
      // other ref
      { id: 'i3', no: 'INV3', booking_id: 'b2', customer: 'Beta', currency: 'EGP', amount: '999', status: 'paid', created_at: '2026-02-03T00:00:00Z' },
    ],
    bills: [
      { id: 'v1', no: 'BILL1', vendor: 'Port', bill_date: '2026-02-04', ref_id: 'r1', currency: 'EGP', subtotal: '3000', tax: '420', amount: '3420', status: 'unpaid',
        lines: [{ desc: 'Crane', category: 'Stevedoring & Crane Handling', qty: 1, unit: '2000' }, { desc: 'Truck', category: 'Trucking & Inland Haulage', qty: 1, unit: '1000' }] },
    ],
    costs: [{ id: 'k1', booking_id: 'b1', category: 'Agency', vendor: 'X', description: 'agency fee', amount: '10', currency: 'USD', date: '2026-02-05' }],
    cmoves: [{ id: 'm1', cno: 'TCLU1111111', event: 'gate_in', date: '2026-01-30', booking_id: 'b1' }],
    m: {},
    audit: [],
  }) as unknown as ShipERPDatabase;

test('links bookings, B/Ls, containers and voyages to a reference', () => {
  const d = db();
  const l = getRefLinks(d, d.refs![0]);
  assert.deepEqual(l.bookings.map((b) => b.no), ['BKG1']);
  assert.deepEqual(l.bls.map((b) => b.no), ['BL1']);
  assert.deepEqual([...l.containers].sort(), ['MSCU1234565', 'TCLU1111111', 'TGHU7654321']);
  assert.equal(l.voyages.length, 1);
  assert.deepEqual(l.invoices.map((i) => i.no).sort(), ['INV1', 'INV2']);
});

test('profit is net of VAT, uses document rates, splits per shipment', () => {
  const d = db();
  const p = computeRefProfit(d, d.refs![0]);
  // INV1: 1150 USD @50 = 57,500 EGP; INV2: 1000 EGP
  assert.equal(p.revenue, 5850000);
  assert.equal(p.rev.freight, 5000000);
  assert.equal(p.rev.surcharge, 500000);
  assert.equal(p.rev.local, 250000);
  assert.equal(p.rev.other, 100000);
  // bill 3000 EGP net of VAT + cost 10 USD at rate on 2026-02-05 (history 48) = 480
  assert.equal(p.cost, 300000 + 48000);
  assert.equal(p.costs['Port & terminal'], 200000);
  assert.equal(p.costs['Haulage & inland'], 100000);
  assert.equal(p.gross, 5850000 - 348000);
  const sh = p.shipments[0];
  assert.equal(sh.revenue, 5750000);
  assert.equal(sh.cost, 48000);
  assert.equal(p.unallocated.revenue, 100000);
  assert.equal(p.unallocated.cost, 300000);
});

test('manual commissions are deducted (fixed, % freight, % profit, per shipment)', () => {
  const d = db();
  d.refs![0].commissions = [
    { id: 'c1', payee: 'Agent A', basis: 'pct_freight', value: '5' },
    { id: 'c2', payee: 'Sales', basis: 'fixed', value: '20', currency: 'USD' },
    { id: 'c3', payee: 'Broker', basis: 'pct_profit', value: '10', booking_id: 'b1' },
  ];
  const p = computeRefProfit(d, d.refs![0], { overheadPct: 0, taxPct: 0 });
  assert.equal(p.commissions[0].amount, 250000); // 5% of 50,000 EGP freight
  assert.equal(p.commissions[1].amount, 96000); // 20 USD @ 48 on ref date 2026-02-01
  assert.equal(p.commissions[2].amount, Math.round((5750000 - 48000) * 0.1));
  assert.equal(p.commission, 250000 + 96000 + 570200);
  assert.equal(p.net, p.gross - p.commission);
  assert.equal(p.shipments[0].commission, 570200);
});

test('linking a booking moves its documents but leaves ones under a third reference', () => {
  const d = db();
  d.bls.push({ id: 'l2', no: 'BL2', booking_id: 'b2', ref_id: 'r2' } as any);
  d.costs!.push({ id: 'k2', booking_id: 'b2', ref_id: 'REF-OTHER', category: 'x', vendor: 'v', description: '', amount: '1', currency: 'EGP', date: '2026-01-01', created_at: '' });
  const r = linkBookingToRef(d, 'b2', 'r1');
  assert.equal(r.db.bookings.find((b) => b.id === 'b2')!.ref_id, 'r1');
  assert.equal(r.db.bls.find((b) => b.id === 'l2')!.ref_id, 'r1');
  assert.equal(r.db.invoices.find((i) => i.id === 'i3')!.ref_id, 'r1');
  assert.equal(r.db.costs!.find((c) => c.id === 'k2')!.ref_id, 'REF-OTHER');
  assert.equal(computeRefProfit(r.db, r.db.refs![0]).shipments.length, 2);
});

test('classification helpers and CSV escaping', () => {
  const d = db();
  assert.equal(classifyRevenueLine(d, { desc: 'Ocean Freight' }), 'freight');
  assert.equal(classifyRevenueLine(d, { desc: 'BAF' }), 'surcharge');
  assert.equal(classifyRevenueLine(d, { desc: 'Documentation fee' }), 'local');
  assert.equal(classifyCost('Bunkers & Fuel'), 'Bunkers & fuel');
  assert.equal(classifyCost('Port Dues & Pilotage'), 'Port & terminal');
  assert.equal(toCsv([['a,b', 'c"d', 1]]), '"a,b","c""d",1');
});

test('invoice lines are scaled to the billed net total (legacy unit x qty freight)', () => {
  const d = db();
  d.invoices = [
    { id: 'x', no: 'X', booking_id: 'b1', customer: 'Acme', currency: 'EGP', amount: '1900', status: 'unpaid', created_at: '2026-02-02T00:00:00Z',
      lines: [{ desc: 'Ocean Freight', qty: 2, unit: '1900' }] } as any,
  ];
  const p = computeRefProfit(d, d.refs![0]);
  assert.equal(p.rev.freight, 190000);
});
