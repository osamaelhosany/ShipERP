import test from 'node:test';
import assert from 'node:assert/strict';
import { esc, fmtContainer, fmtDate, inWords, resolveContainers, resolveLayouts, splitPort, teuOf } from './printData.ts';
import { renderBlHtml, renderBookingHtml, renderManifestHtml } from '../components/documents/printLayouts.ts';
import type { BillOfLading, Booking } from '../types/erp';

const booking = {
  id: 'bk1', no: 'SEL-ALY-0148', created_at: '2026-12-04T10:00:00Z', service: 'liner', status: 'confirmed',
  customer: 'NILE COTTON <EXPORTS>', consignee: 'HISPANO TEXTIL', freight_terms: 'prepaid',
  pol: 'EGALY Alexandria', pod: 'ESVLC Valencia', vessel: 'AEGEAN BRIDGE', voyage_no: 'AB648W',
  cargo_mode: 'fcl', container_type: '40HC', qty: 3, cbm: 0, days: 0,
  cutoff_dry: '2026-12-13T18:00', si_cutoff: '2026-12-12T12:00', vgm_cutoff: '2026-12-13T12:00',
  empty_release: { depot: 'El Mex Depot', release_no: 'ER-1' },
  vgm: { method: 'method_2', authorized_person: 'x', containers: [
    { id: 'a', container_no: 'SELU4821900', container_type: '45G1', seal_no: 'S1', cargo_weight_kg: '20610', tare_weight_kg: '3880', vgm_weight_kg: '24490' },
    { id: 'b', container_no: 'SELU4823775', container_type: '45G1', seal_no: 'S2', cargo_weight_kg: '20655', tare_weight_kg: '3900', vgm_weight_kg: '24555' },
  ] },
} as unknown as Booking;

const bl = {
  id: 'bl1', no: 'SELALY26012148', booking_id: 'bk1', status: 'issued', bl_type: 'original', created_at: '2026-12-15T09:00:00Z',
  shipper: 'NILE COTTON', consignee: 'TO ORDER', pol: 'EGALY Alexandria', pod: 'ESVLC Valencia', vessel: 'AEGEAN BRIDGE',
  voyage_no: 'AB648W', cargo: 'COTTON YARN <script>alert(1)</script>', freight_terms: 'prepaid', container_no: 'OLDU1234567', gross_weight: '41265',
} as unknown as BillOfLading;

test('resolveLayouts falls back to A and rejects junk', () => {
  assert.deepEqual(resolveLayouts(undefined), { booking: 'A', bl: 'A', manifest: 'A', receipt: 'A', payment: 'A' });
  assert.deepEqual(resolveLayouts({ booking: 'B', bl: 'Z' as never, payment: 'C' }), { booking: 'B', bl: 'A', manifest: 'A', receipt: 'A', payment: 'C' });
});

test('formatting helpers', () => {
  assert.equal(esc('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  assert.equal(fmtContainer('selu4821900'), 'SELU 482190 0');
  assert.equal(fmtContainer('TBA'), 'TBA');
  assert.equal(fmtDate('2026-12-13T18:00'), '13/12/2026');
  assert.equal(fmtDate('2026-01-05'), '05/01/2026');
  assert.deepEqual(splitPort('EGALY Alexandria'), { code: 'EGALY', name: 'Alexandria' });
  assert.equal(teuOf('22G1'), 1);
  assert.equal(teuOf('45R1'), 2);
  assert.equal(teuOf('40HC'), 2);
  assert.equal(inWords(3), 'THREE');
  assert.equal(inWords(42), 'FORTY-TWO');
});

test('containers come from the booking container list first', () => {
  const cts = resolveContainers(bl, booking);
  assert.equal(cts.length, 2);
  assert.equal(cts[1].seal, 'S2');
  assert.equal(cts[0].vgmKg, '24490');
});

test('containers fall back to comma-separated B/L fields', () => {
  const cts = resolveContainers({ container_no: 'AAAU1111111, BBBU2222222', seal_no: 'X1, X2', container_type: '22G1' });
  assert.deepEqual(cts.map((c) => [c.no, c.seal, c.type]), [['AAAU1111111', 'X1', '22G1'], ['BBBU2222222', 'X2', '22G1']]);
});

for (const layout of ['A', 'B', 'C'] as const) {
  test(`B/L layout ${layout} prints every container and escapes data`, () => {
    const { html } = renderBlHtml(layout, { bl, booking });
    assert.ok(html.includes('SELU 482190 0') && html.includes('SELU 482377 5'));
    assert.ok(!html.includes('OLDU'));
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;'));
  });
  test(`booking layout ${layout} shows cut-offs and depot`, () => {
    const html = renderBookingHtml(layout, { booking });
    assert.ok(html.includes('SEL-ALY-0148'));
    assert.ok(html.includes('El Mex Depot'));
    assert.ok(html.includes('NILE COTTON &lt;EXPORTS&gt;'));
  });
  test(`manifest layout ${layout} totals containers and TEU`, () => {
    const html = renderManifestHtml(layout, { voyageKey: 'AEGEAN BRIDGE / AB648W', bls: [bl], bookings: [booking] });
    assert.ok(html.includes('SELU 482190 0'));
    if (layout !== 'C') assert.ok(html.includes('2 containers · 4 TEU'));
  });
}

test('B/L A adds an attached list beyond four containers', () => {
  const many = { ...booking, vgm: { ...booking.vgm!, containers: Array.from({ length: 6 }, (_, i) => ({ ...booking.vgm!.containers[0], id: String(i), container_no: `SELU482190${i}` })) } } as Booking;
  const { html } = renderBlHtml('A', { bl, booking: many });
  assert.ok(html.includes('ATTACHED LIST'));
  assert.ok(html.includes('SIX (6) CONTAINERS'));
});
