/**
 * Selectable print layouts (A / B / C) for the Booking Confirmation,
 * Bill of Lading and Cargo Manifest. Each builder returns an HTML string in
 * which every record value is escaped with esc()/escBr(). Styles live in
 * printLayouts.css. Sheets are A4 at 96 dpi (794 x 1123 px; landscape 1123 x 794).
 */
import type {
  AcidRecord,
  BillOfLading,
  Booking,
  Branch,
  CompanyBrand,
  Invoice,
} from '../../types/erp';
import {
  esc,
  escBr,
  fmtContainer,
  fmtDate,
  fmtNum,
  inWords,
  num,
  portLabel,
  resolveContainers,
  splitDate,
  splitPort,
  teuOf,
  type LayoutKey,
  type PrintContainer,
} from '../../utils/printData.ts';

type Brand = Partial<CompanyBrand> | undefined;

/* ------------------------------------------------------------------ */
/* Shared bits                                                          */
/* ------------------------------------------------------------------ */

const MARK = (bg = '#0e3a5b', fg = '#fff') =>
  `<svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="8" fill="${bg}"/><path d="M7 21h22l-3.5 6.5h-15z" fill="${fg}"/><rect x="11" y="12" width="6" height="7" fill="${fg}"/><rect x="18" y="9" width="6" height="10" fill="${fg}" opacity=".75"/><path d="M5 30c3 0 3-1.6 6.5-1.6S15 30 18 30s3.2-1.6 6.5-1.6S28 30 31 30" stroke="${fg}" stroke-width="1.6" fill="none"/></svg>`;

const brandName = (b: Brand) => b?.name || 'ShipERP Lines';

const logoImg = (b: Brand, onDark = false) => {
  if (b?.logo && b.show_doc_logo !== false) {
    const h = Math.min(Math.max(b.logo_h || 40, 20), 70);
    return `<img src="${esc(b.logo)}" alt="" style="max-height:${h}px;max-width:180px;object-fit:contain${onDark ? ';background:#fff;padding:3px;border-radius:4px' : ''}">`;
  }
  return onDark ? MARK('#fff', '#0e3a5b') : MARK();
};

const brandLines = (b: Brand) =>
  [
    [b?.address].filter(Boolean).join(''),
    [b?.tax_no ? `Tax ID ${b.tax_no}` : '', b?.phone, b?.email].filter(Boolean).join(' · '),
  ]
    .filter(Boolean)
    .map(esc)
    .join('<br>');

/** Full letterhead block. */
const BRAND = (b: Brand, onDark = false) => `<div class="logo">${logoImg(b, onDark)}<div><div class="nm"${onDark ? ' style="color:#fff"' : ''}>${esc(brandName(b))}</div><div class="sb"${onDark ? ' style="color:#b9cde0"' : ''}>${brandLines(b)}</div></div></div>`;
/** Small logo + name only. */
const MINI = (b: Brand, city?: string) => `<div class="logo">${logoImg(b)}<div><div class="nm">${esc(brandName(b))}</div><div class="sb">${esc(city || '')}</div></div></div>`;

const dash = (v: unknown) => (v === undefined || v === null || String(v).trim() === '' ? '-' : esc(v));
const kg = (v: unknown) => (num(v) ? fmtNum(num(v)) : '');
/** First line of a party block; keeps the bank on "TO THE ORDER OF" consignees. */
const firstLine = (v?: string) => {
  const l = (v || '').split(/\r?\n/);
  return /order( of)?\s*:?$/i.test(l[0] || '') && l[1] ? `${l[0]} ${l[1]}` : l[0] || '';
};

const page = (cls: string, body: string, land = false) =>
  `<div class="sheet ${land ? 'land ' : ''}${cls}">${body}</div>`;

/* ------------------------------------------------------------------ */
/* BOOKING CONFIRMATION                                                 */
/* ------------------------------------------------------------------ */

export interface BookingPrintInput {
  booking: Booking;
  bl?: BillOfLading;
  brand?: Brand;
  branch?: Branch;
}

const bookingVm = ({ booking: b, bl, brand, branch }: BookingPrintInput) => {
  const pol = splitPort(b.pol);
  const city = branch?.city || pol.name || 'Alexandria';
  const cut: Array<{ label: string; at?: string; where: string; hot: boolean; na?: boolean }> = [
    { label: 'First receiving', at: b.first_receiving, where: b.gate_in || pol.name, hot: false },
  ];
  if (b.imo_haz || b.haz_cutoff) cut.push({ label: 'Haz / DG cut-off', at: b.haz_cutoff, where: 'IMDG declaration approved', hot: true });
  cut.push({ label: 'SI cut-off', at: b.si_cutoff, where: 'Shipping instructions to documentation desk', hot: true });
  cut.push({ label: 'VGM cut-off', at: b.vgm_cutoff, where: 'SOLAS VGM submission', hot: true });
  if (b.reefer || b.cutoff_reefer) cut.push({ label: 'Reefer gate-in cut-off', at: b.cutoff_reefer, where: b.gate_in || pol.name, hot: true });
  cut.push({ label: 'Dry gate-in cut-off', at: b.cutoff_dry, where: b.gate_in || pol.name, hot: true });
  const er = b.empty_release;
  const cts = resolveContainers({ container_type: b.container_type }, b);
  const equipment = b.service === 'charter'
    ? `${b.charter_type === 'time' ? 'Time' : 'Voyage'} charter${b.days ? `, ${b.days} days` : ''}`
    : b.cargo_mode === 'fcl'
      ? `${b.qty} x ${b.container_type || 'container'}`
      : `${b.cbm} CBM LCL`;
  return {
    b,
    bl,
    brand,
    city,
    issuedBy: branch?.name || brandName(brand),
    date: fmtDate(b.created_at?.slice(0, 10)),
    shipper: b.shipper_name || b.customer,
    terms: b.freight_terms === 'collect' ? 'Collect' : 'Prepaid',
    payable: b.payable_at || pol.name,
    por: b.place_origin || pol.name,
    pol: portLabel(b.pol),
    pod: portLabel(b.pod),
    del: b.final_dest || splitPort(b.pod).name,
    polT: b.gate_in || '',
    podT: b.terminal_pod || '',
    equipment,
    commodity: b.cargo_desc || b.commodity || '',
    gw: b.gross_weight || b.est_weight_kg || '',
    special: [b.imo_haz ? `${b.imo_haz} DG${b.imo_class ? ` (class ${b.imo_class})` : ''}` : '', b.reefer ? `${b.reefer} reefer${b.reefer_temp ? ` at ${b.reefer_temp}` : ''}` : '', b.soc ? `${b.soc} SOC` : '']
      .filter(Boolean)
      .join(', ') || 'None',
    cut,
    er,
    cts,
    status: b.status === 'confirmed' ? 'CONFIRMED' : b.status === 'cancelled' ? 'CANCELLED' : 'REQUESTED',
  };
};
type BVm = ReturnType<typeof bookingVm>;

const statusColor = (s: string) => (s === 'CONFIRMED' ? '#1fa35b' : s === 'CANCELLED' ? '#c8102e' : '#c98a00');

const bookA = (v: BVm) => {
  const { b } = v;
  return page('ba', `
<div class="top">${BRAND(v.brand)}<div class="ttl"><h4>BOOKING CONFIRMATION</h4><div>Booking no. <b class="mono" style="font-size:13px">${esc(b.no)}</b></div><div>Issued ${esc(v.date)} · Status: <b>${v.status}</b> · Page 1 of 1</div></div></div>
<div class="sh">1 · Customer &amp; terms</div>
<div class="g" style="grid-template-columns:2fr 1fr 1fr">
 <div><small>Booking party / shipper</small><b>${escBr(v.shipper)}</b>${b.shipper_name && b.shipper_name !== b.customer ? `<br>Booked by ${esc(b.customer)}` : ''}</div><div><small>Requested by</small>${dash(b.requestor)}</div><div><small>Booking date</small>${esc(v.date)}</div>
 <div><small>Consignee</small>${escBr(b.consignee)}</div><div><small>Service contract</small><span class="mono">${dash(b.service_contract)}</span></div><div><small>Customer ref / PO</small>${dash(b.customer_ref)}<br>${esc(b.po_no || '')}</div>
 <div><small>Freight terms / payable at</small><b>${v.terms.toUpperCase()}</b> · ${esc(v.payable)}</div><div><small>EDI ref</small><span class="mono">${dash(b.edi_ref)}</span></div><div><small>Haulage</small>${dash(b.haulage_pol)}</div>
</div>
<div class="sh">2 · Vessel &amp; route</div>
<div class="g" style="grid-template-columns:repeat(4,1fr)">
 <div><small>Place of receipt</small>${esc(v.por)}</div><div><small>Port of loading</small><b>${esc(v.pol)}</b>${v.polT ? `<br>${esc(v.polT)}` : ''}</div><div><small>Port of discharge</small><b>${esc(v.pod)}</b>${v.podT ? `<br>${esc(v.podT)}` : ''}</div><div><small>Place of delivery</small>${esc(v.del)}</div>
 <div><small>Vessel / voyage</small><b>${esc(b.vessel)} / ${esc(b.voyage_no)}</b></div><div><small>ETA / ETD POL</small>${dash(fmtDate(b.eta_pol))}<br>${esc(fmtDate(b.etd_pol))}</div><div><small>ETA POD</small>${dash(fmtDate(b.eta_pod))}</div><div><small>Transhipment</small>${dash([b.tr1, b.cv1, b.tr2].filter(Boolean).join(' / '))}</div>
</div>
<div class="sh">3 · Equipment &amp; cargo</div>
<div class="g" style="grid-template-columns:1.3fr 2fr .9fr 1fr">
 <div><small>Equipment</small><b>${esc(v.equipment)}</b></div><div><small>Commodity</small>${dash(v.commodity)}${b.hs_code ? `<br>HS ${esc(b.hs_code)}` : ''}</div><div><small>Est. gross weight</small>${v.gw ? esc(kg(v.gw) || v.gw) + ' KGS' : '-'}</div><div><small>DG / reefer / SOC</small>${esc(v.special)}</div>
</div>
<div class="sh">4 · Terminal gate-in &amp; cut-offs (local time)</div>
<table><thead><tr><th>Milestone</th><th>Date / time</th><th>Where / what</th></tr></thead><tbody>
${v.cut.map((c) => `<tr><td>${esc(c.label)}</td><td class="${c.hot && c.at ? 'red' : ''}">${dash(fmtDate(c.at))}</td><td>${esc(c.where)}</td></tr>`).join('')}
</tbody></table>
<div class="sh">5 · Empty pick-up &amp; container details</div>
<div class="g" style="grid-template-columns:2fr 1fr 1fr 1fr;margin-bottom:0">
 <div><small>Empty pick-up depot</small><b>${dash(v.er?.depot)}</b>${b.gate_contact ? `<br>${esc(b.gate_contact)}` : ''}</div><div><small>Release no.</small><b class="mono">${dash(v.er?.release_no)}</b></div><div><small>Valid until</small>${dash(fmtDate(v.er?.valid_until))}</div><div><small>Trucker</small>${dash(v.er?.trucker)}</div>
</div>
${v.cts.length ? `<table><thead><tr><th>#</th><th>Container no.</th><th>Type</th><th>Seal</th><th class="r">Cargo kg</th><th class="r">Tare kg</th><th class="r">VGM kg</th></tr></thead><tbody>
${v.cts.map((c, i) => `<tr><td>${i + 1}</td><td class="mono">${esc(fmtContainer(c.no))}</td><td>${esc(c.type)}</td><td class="mono">${dash(c.seal)}</td><td class="r">${esc(kg(c.cargoKg))}</td><td class="r">${esc(kg(c.tareKg))}</td><td class="r"><b>${esc(kg(c.vgmKg))}</b></td></tr>`).join('')}
</tbody></table>` : `<div style="border:1px solid #000;border-top:0;padding:5px 6px;font-size:9.5px">Container numbers will be advised on release.</div>`}
${b.notes ? `<div class="g" style="grid-template-columns:1fr;margin-top:8px"><div><small>Remarks</small>${escBr(b.notes)}</div></div>` : ''}
<div class="fine"><b>Important.</b> Containers not gated in by the cut-off will be rolled to the next sailing at the merchant's cost. Shipping instructions received after the SI cut-off may incur a late documentation fee. Under SOLAS Ch. VI Reg. 2 no container will be loaded without a verified gross mass (VGM) signed by the shipper. Dangerous goods require an approved IMDG declaration before gate-in. Carriage is subject to the terms of the ${esc(brandName(v.brand))} bill of lading, available on request.</div>
<div class="sig"><span>${b.requestor ? `Booking contact: ${esc(b.requestor)}` : ''}</span><span>Issued by ${esc(v.issuedBy)}, ${esc(v.city)}, as agent for the carrier</span></div>`);
};

const bookB = (v: BVm) => {
  const { b } = v;
  const tiles = v.cut.map((c) => {
    const d = splitDate(c.at);
    return `<div class="ms ${c.hot && d ? 'hot' : ''}"><small>${esc(c.label)}</small><b>${d ? esc(d.day) : '-'}</b><span>${d ? esc(d.time || d.date) : 'Not set'}</span></div>`;
  }).join('');
  return page('bb', `
<div class="hd">${BRAND(v.brand, true)}
<div class="no"><small>Booking number</small><b>${esc(b.no)}</b><br><span class="st" style="background:${statusColor(v.status)}">${v.status}</span></div></div>
<div class="bd">
<div class="cols"><div><h5>Booked by</h5><div style="font-size:12px;font-weight:700">${escBr(v.shipper)}</div><div style="font-size:10px;color:#444">${[b.requestor ? 'Attn. ' + b.requestor : '', b.customer_ref ? 'Ref ' + b.customer_ref : '', b.po_no || ''].filter(Boolean).map(esc).join(' · ')}</div></div>
<div><h5>Consignee</h5><div style="font-size:10.5px">${escBr(b.consignee)}</div></div></div>
<h5>Your route</h5>
<div class="route">
 <div class="nd"><i></i><small>Receipt</small><b>${esc(v.por)}</b><span>${esc(b.haulage_pol || '')}</span></div>
 <div class="nd main"><i></i><small>Load</small><b>${esc(v.pol)}</b><span>${b.etd_pol ? 'ETD ' + esc(fmtDate(b.etd_pol)) : ''}</span></div>
 <div class="nd main"><i></i><small>Discharge</small><b>${esc(v.pod)}</b><span>${b.eta_pod ? 'ETA ' + esc(fmtDate(b.eta_pod)) : ''}</span></div>
 <div class="nd"><i></i><small>Delivery</small><b>${esc(v.del)}</b><span></span></div>
</div>
<div class="vs"><span>Vessel <b>${esc(b.vessel)}</b></span><span>Voyage <b>${esc(b.voyage_no)}</b></span>${b.eta_pol ? `<span>ETA POL <b>${esc(fmtDate(b.eta_pol))}</b></span>` : ''}${v.polT ? `<span>Terminal <b>${esc(v.polT)}</b></span>` : ''}</div>
<h5>Deadlines (local time)</h5>
<div class="tl" style="grid-template-columns:repeat(${v.cut.length},1fr)">${tiles}</div>
<div class="cols" style="margin-top:14px">
 <div class="card hl"><h5 style="margin-top:0">Pick up your empties</h5><dl class="kv"><dt>Depot</dt><dd>${dash(v.er?.depot)}</dd><dt>Release no.</dt><dd class="mono">${dash(v.er?.release_no)}</dd><dt>Valid until</dt><dd>${dash(fmtDate(v.er?.valid_until))}</dd><dt>Contact</dt><dd style="font-weight:500">${dash(b.gate_contact)}</dd><dt>Trucker</dt><dd>${dash(v.er?.trucker)}</dd></dl></div>
 <div class="card"><h5 style="margin-top:0">Equipment &amp; cargo</h5><dl class="kv"><dt>Equipment</dt><dd>${esc(v.equipment)}</dd><dt>Commodity</dt><dd>${dash(v.commodity)}</dd><dt>HS code</dt><dd>${dash(b.hs_code)}</dd><dt>Est. weight</dt><dd>${v.gw ? esc(kg(v.gw) || v.gw) + ' kg' : '-'}</dd><dt>DG / reefer / SOC</dt><dd>${esc(v.special)}</dd></dl></div>
</div>
${v.cts.length ? `<h5>Containers</h5>
<table><thead><tr><th>Container</th><th>Type</th><th>Seal</th><th class="r">VGM kg</th><th>Status</th></tr></thead><tbody>
${v.cts.map((c, i) => { const st = b.vgm?.containers[i]?.stage; return `<tr><td class="mono"><b>${esc(fmtContainer(c.no))}</b></td><td>${esc(c.type)}</td><td class="mono">${dash(c.seal)}</td><td class="r">${esc(kg(c.vgmKg))}</td><td>${esc(st ? st.replace('_', ' ') : 'released')}</td></tr>`; }).join('')}
</tbody></table>` : ''}
<div class="cols" style="margin-top:12px"><div class="card"><dl class="kv"><dt>Freight</dt><dd>${v.terms}, payable at ${esc(v.payable)}</dd><dt>Service contract</dt><dd class="mono">${dash(b.service_contract)}</dd><dt>EDI ref</dt><dd class="mono">${dash(b.edi_ref)}</dd></dl></div>
<div class="card" style="font-size:9.5px;color:#333">Send your shipping instructions and VGM before the deadlines above. Late cargo is rolled to the next sailing at the merchant's cost. No container is loaded without a SOLAS VGM.${b.notes ? `<br><br><b>Remarks:</b> ${escBr(b.notes)}` : ''}</div></div>
<div class="foot"><span>${esc(v.issuedBy)}, ${esc(v.city)}, as agent for the carrier</span><span>Carriage subject to ${esc(brandName(v.brand))} B/L terms · Page 1 of 1</span></div>
</div>`);
};

const bookC = (v: BVm) => {
  const { b } = v;
  return page('bc', `
<div class="lh">${BRAND(v.brand)}<div class="addr">Booking desk, ${esc(v.city)}<br>${esc(v.issuedBy)}</div></div>
<div class="meta"><div><span>To</span><br><b>${escBr(v.shipper)}</b>${b.requestor ? `<br>Attn. ${esc(b.requestor)}` : ''}</div><div style="text-align:right"><span>Date</span> ${esc(v.date)}${b.customer_ref ? `<br><span>Your ref</span> ${esc(b.customer_ref)}` : ''}<br><span>Our ref</span> <b class="mono">${esc(b.no)}</b><br><span>Status</span> <b>${v.status}</b></div></div>
<h4>Booking confirmation ${esc(b.no)}</h4>
<p class="sub">We confirm space on the sailing below, subject to the deadlines in this letter.</p>
<table class="kv">
<tr><td>Vessel / voyage</td><td><b>${esc(b.vessel)} / ${esc(b.voyage_no)}</b></td><td>ETA POL</td><td>${dash(fmtDate(b.eta_pol))}</td></tr>
<tr><td>Port of loading</td><td><b>${esc(v.pol)}</b>${v.polT ? ', ' + esc(v.polT) : ''}</td><td>ETD</td><td>${dash(fmtDate(b.etd_pol))}</td></tr>
<tr><td>Port of discharge</td><td><b>${esc(v.pod)}</b></td><td>ETA</td><td>${dash(fmtDate(b.eta_pod))}</td></tr>
<tr><td>Receipt / delivery</td><td>${esc(v.por)} / ${esc(v.del)}</td><td>Haulage</td><td>${dash(b.haulage_pol)}</td></tr>
<tr><td>Equipment</td><td><b>${esc(v.equipment)}</b></td><td>Est. weight</td><td>${v.gw ? esc(kg(v.gw) || v.gw) + ' kg' : '-'}</td></tr>
<tr><td>Commodity</td><td>${dash(v.commodity)}${b.hs_code ? ', HS ' + esc(b.hs_code) : ''}</td><td>DG / reefer</td><td>${esc(v.special)}</td></tr>
<tr><td>Consignee</td><td>${esc(firstLine(b.consignee))}</td><td>Freight</td><td>${v.terms}, ${esc(v.payable)}</td></tr>
<tr><td>Service contract</td><td class="mono">${dash(b.service_contract)}</td><td>PO</td><td>${dash(b.po_no)}</td></tr>
</table>
<div class="sh">Deadlines (local time)</div>
<table class="t"><thead><tr><th>Milestone</th><th>Date</th><th>Time</th></tr></thead><tbody>
${v.cut.map((c) => { const d = splitDate(c.at); return `<tr><td>${esc(c.label)}</td><td>${d ? esc(d.date) : '-'}</td><td><b>${d ? esc(d.time) : ''}</b></td></tr>`; }).join('')}
</tbody></table>
<div class="box"><div><small>Collect empties from</small><b>${dash(v.er?.depot)}</b>${b.gate_contact ? `<br><small>${esc(b.gate_contact)}</small>` : ''}</div><div><small>Release no.</small><b class="mono">${dash(v.er?.release_no)}</b>${v.er?.valid_until ? `<br><small>valid until ${esc(fmtDate(v.er.valid_until))}</small>` : ''}</div><div><small>Containers</small>${v.cts.length ? v.cts.map((c) => esc(fmtContainer(c.no))).join('<br>') : 'To be advised'}</div></div>
${b.notes ? `<p class="tiny"><b>Remarks:</b> ${escBr(b.notes)}</p>` : ''}
<p class="tiny">Containers that miss the gate-in cut-off will be rolled to the next sailing. No container is loaded without a verified gross mass under SOLAS Ch. VI Reg. 2. Carriage is subject to the ${esc(brandName(v.brand))} bill of lading terms.</p>
<div class="sg"><div>Kind regards,<br><br><b>${esc(b.requestor ? 'Booking desk' : v.issuedBy)}</b><br>${esc(v.issuedBy)}<br>as agent for the carrier</div><div style="font-size:9px;color:#666">Page 1 of 1</div></div>`);
};

export const renderBookingHtml = (layout: LayoutKey, input: BookingPrintInput): string => {
  const v = bookingVm(input);
  return layout === 'B' ? bookB(v) : layout === 'C' ? bookC(v) : bookA(v);
};

/* ------------------------------------------------------------------ */
/* BILL OF LADING                                                       */
/* ------------------------------------------------------------------ */

export interface BlPrintInput {
  bl: BillOfLading;
  booking?: Booking;
  brand?: Brand;
  branch?: Branch;
  ucrNo?: string;
  mode?: 'copy' | 'normal';
  copyNumber?: number | string;
  acids?: AcidRecord[];
}

const blVm = ({ bl, booking, brand, branch, ucrNo, mode, copyNumber, acids = [] }: BlPrintInput) => {
  const isDraft = mode !== 'copy' && (bl.status === 'draft' || bl.status === 'approved');
  const isWaybill = bl.bl_type === 'seaway_bill';
  let watermark = 'ORIGINAL';
  if (mode === 'copy') watermark = `COPY${copyNumber ? ' ' + copyNumber : ''}`;
  else if (isDraft) watermark = bl.doc_kind === 'proforma' ? 'PROFORMA' : 'DRAFT';
  else if (bl.bl_type === 'telex_release') watermark = 'TELEX RELEASE';
  else if (isWaybill) watermark = 'SEA WAYBILL';
  const stamp = mode === 'copy' ? `COPY${copyNumber ? ' No. ' + copyNumber : ''} · NON-NEGOTIABLE` : watermark;
  const title = isWaybill ? 'SEA WAYBILL' : 'BILL OF LADING';
  const sub = isWaybill ? 'Non-negotiable' : bl.bl_type === 'telex_release' ? 'Telex release' : 'Negotiable';
  const acidRec = acids.find((a) => a.bl_id === bl.id);
  const cts = resolveContainers(bl, booking);
  const gw = num(bl.gross_weight);
  const nw = num(bl.net_weight);
  const totalVgm = cts.reduce((s, c) => s + num(c.vgmKg), 0);
  const totalTare = cts.reduce((s, c) => s + num(c.tareKg), 0);
  const originals = isWaybill ? 'ZERO (0)' : bl.originals || (bl.bl_type === 'original' ? 'THREE (3)' : 'ZERO (0)');
  const issueCity = branch?.city || splitPort(bl.pol).name || 'Alexandria';
  return {
    bl,
    brand,
    isDraft,
    isWaybill,
    watermark,
    stamp,
    title,
    sub,
    noLabel: isWaybill ? 'Waybill no.' : 'B/L no.',
    ucr: ucrNo || '',
    acid: bl.acid_no || acidRec?.acid || '',
    importerTax: bl.importer_tax || acidRec?.importer_tax || '',
    exporterVat: bl.exporter_vat || acidRec?.exporter_vat || '',
    exporterCc: bl.exporter_cc || acidRec?.exporter_cc || '',
    bookingNo: bl.booking_no || booking?.no || '',
    sc: booking?.service_contract || '',
    por: bl.place_receipt || booking?.place_origin || splitPort(bl.pol).name,
    pol: splitPort(bl.pol).name,
    pod: splitPort(bl.pod).name,
    del: bl.place_delivery || booking?.final_dest || splitPort(bl.pod).name,
    movement: bl.delivery_status || 'FCL/FCL CY/CY',
    terms: bl.freight_terms === 'collect' ? 'COLLECT' : 'PREPAID',
    payable: bl.payable_at || booking?.payable_at || (bl.freight_terms === 'collect' ? splitPort(bl.pod).name : splitPort(bl.pol).name),
    originals,
    issue: `${issueCity}, ${fmtDate(bl.created_at?.slice(0, 10))}`,
    onboard: fmtDate(bl.on_board_date),
    issuer: branch?.name || brandName(brand),
    cts,
    pkgs: String(bl.packages ?? '').trim(),
    gw: gw ? fmtNum(gw, gw % 1 ? 3 : 0) : '',
    nw: nw ? fmtNum(nw, nw % 1 ? 3 : 0) : '',
    cbm: num(bl.cbm) ? fmtNum(num(bl.cbm), 3) : '',
    vgm: totalVgm ? fmtNum(totalVgm) : '',
    tare: totalTare ? fmtNum(totalTare) : '',
    nCt: cts.length,
    dgLine: bl.dg === 'yes' ? `DANGEROUS GOODS: ${[bl.un_no ? 'UN ' + bl.un_no : '', bl.psn, bl.imo_class ? 'CLASS ' + bl.imo_class : '', bl.packing_group ? 'PG ' + bl.packing_group : '', bl.flash_point ? 'FP ' + bl.flash_point : '', bl.marine_pollutant === 'yes' ? 'MARINE POLLUTANT' : ''].filter(Boolean).join(', ')}` : '',
    charges: bl.charges || 'AS ARRANGED',
    prepaid: bl.prepaid || (bl.freight_terms === 'prepaid' ? 'AS ARRANGED' : ''),
    collect: bl.collect || (bl.freight_terms === 'collect' ? 'AS ARRANGED' : ''),
    draftNote: isDraft
      ? `${bl.doc_kind === 'proforma' ? 'PROFORMA' : 'DRAFT'} for client confirmation. Not valid for release of cargo.${bl.confirmed_by ? ` Confirmed by ${bl.confirmed_by} on ${bl.confirmed_on}.` : ''}`
      : '',
  };
};
type LVm = ReturnType<typeof blVm>;

/** Description text shared by every B/L layout. */
const blDescription = (v: LVm) => {
  const { bl } = v;
  const lines = [
    "SHIPPER'S LOAD, STOW, COUNT AND SEAL",
    v.nCt ? `${v.nCt} CONTAINER${v.nCt > 1 ? 'S' : ''} SAID TO CONTAIN:` : '',
    bl.cargo,
    bl.hs_code ? `HS CODE ${bl.hs_code}` : '',
    v.nw ? `NET WEIGHT ${v.nw} KGS` : '',
    `FREIGHT ${v.terms}`,
  ].filter(Boolean);
  let html = lines.map(esc).join('<br>');
  if (v.dgLine) html += `<br><b class="dgl">${esc(v.dgLine)}</b>`;
  if (v.acid) {
    html += `<div class="acid">ACID NO. <b>${esc(v.acid)}</b>${v.importerTax ? `<br>IMPORTER TAX NO. ${esc(v.importerTax)}` : ''}${v.exporterVat ? `<br>EXPORTER ID ${esc(v.exporterVat)}` : ''}${v.exporterCc ? `<br>EXPORTER COUNTRY ${esc(v.exporterCc)}` : ''}</div>`;
  }
  if (v.vgm) html += `<br>TOTAL VGM ${esc(v.vgm)} KGS`;
  return html;
};

const draftLine = (v: LVm) => (v.draftNote ? `<div class="draft">${esc(v.draftNote)}</div>` : '');

const RECEIVED = (brand: Brand) =>
  `<b>RECEIVED</b> by the Carrier from the Shipper in apparent good order and condition unless otherwise noted herein the total number of containers or other packages or units indicated above, for carriage subject to all the terms and conditions hereof (including the terms on the reverse) of the ${esc(brandName(brand))} bill of lading. One original Bill of Lading, duly endorsed, must be surrendered in exchange for the goods. In witness whereof the number of original Bills of Lading stated herein have been signed, one of which being accomplished the others to stand void.`;

/** Continuation page listing every container (used when the face cannot hold them all). */
const riderPage = (v: LVm, cls: string, from = 0) => {
  const rows = v.cts.slice(from);
  return page(`${cls} rider`, `
<div class="rhd">${MINI(v.brand)}<div style="text-align:right"><b style="font-size:14px">ATTACHED LIST</b><br>${esc(v.noLabel)} <b class="mono">${esc(v.bl.no)}</b> · ${esc(v.bl.vessel)} / ${esc(v.bl.voyage_no)}<br>${esc(v.pol)} → ${esc(v.pod)}</div></div>
<table class="rt"><thead><tr><th>#</th><th>Container</th><th>Type</th><th>Seal</th><th class="r">Cargo kg</th><th class="r">Tare kg</th><th class="r">VGM kg</th></tr></thead><tbody>
${rows.map((c, i) => `<tr><td>${from + i + 1}</td><td class="mono"><b>${esc(fmtContainer(c.no))}</b></td><td>${esc(c.type)}</td><td class="mono">${dash(c.seal)}</td><td class="r">${esc(kg(c.cargoKg))}</td><td class="r">${esc(kg(c.tareKg))}</td><td class="r">${esc(kg(c.vgmKg))}</td></tr>`).join('')}
<tr class="tt"><td colspan="4">TOTAL ${v.nCt} CONTAINER${v.nCt === 1 ? '' : 'S'} · ${dash(v.pkgs)}</td><td class="r">${esc(v.gw)}</td><td class="r">${esc(v.tare)}</td><td class="r">${esc(v.vgm)}</td></tr>
</tbody></table>
<p style="font-size:8px;margin-top:8px">This attached list forms part of ${esc(v.noLabel)} ${esc(v.bl.no)}. Particulars furnished by the shipper.</p>`);
};

const blA = (v: LVm) => {
  const { bl } = v;
  const FACE_MAX = 4;
  const onFace = v.cts.slice(0, FACE_MAX);
  const ctText = onFace.map((c) => `${esc(fmtContainer(c.no))}${c.type ? ' / ' + esc(c.type) : ''}<br>SEAL ${dash(c.seal)}`).join('<br><br>');
  const more = v.nCt > FACE_MAX ? `<br><br>+ ${v.nCt - FACE_MAX} MORE, SEE ATTACHED LIST` : '';
  const face = page('la', `<div class="wm">${esc(v.watermark)}</div>
<div class="f">
 <div class="row" style="grid-template-columns:1fr 1fr">
  <div class="b" style="min-height:82px"><span class="n"><i>1</i>Shipper</span><div class="data">${escBr(bl.shipper)}</div></div>
  <div class="b hdr"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">${MINI(v.brand, v.issuer)}<div style="text-align:right"><span class="n"><i>5</i>${esc(v.noLabel)}</span><b class="data" style="font-size:13px">${esc(bl.no)}</b></div></div>
   <div class="ttl">${esc(v.title)}<small>for Combined Transport or Port to Port Shipment · ${esc(v.sub)}</small></div></div>
 </div>
 <div class="row" style="grid-template-columns:1fr 1fr">
  <div class="b" style="min-height:70px"><span class="n"><i>2</i>Consignee${v.isWaybill ? '' : ' (or order)'}</span><div class="data">${escBr(bl.consignee)}</div></div>
  <div class="b" style="display:grid;grid-template-columns:1fr 1fr;padding:0"><div class="b" style="border-left:0;border-bottom:1px solid #000"><span class="n"><i>6</i>Booking ref.</span><div class="data">${dash(v.bookingNo)}</div></div><div class="b" style="border-bottom:1px solid #000"><span class="n"><i>7</i>Export references</span><div class="data">${dash(bl.export_refs)}</div></div>
   <div class="b" style="border-left:0"><span class="n"><i>8</i>UCR / fwd. agent ref.</span><div class="data">${dash([v.ucr, bl.fwd_refs].filter(Boolean).join(' / '))}</div></div><div class="b"><span class="n"><i>9</i>Point &amp; country of origin</span><div class="data">${dash(bl.origin)}</div></div></div>
 </div>
 <div class="row" style="grid-template-columns:1fr 1fr">
  <div class="b" style="min-height:64px"><span class="n"><i>3</i>Notify party (no responsibility for failure to notify)</span><div class="data">${escBr(bl.notify || 'SAME AS CONSIGNEE')}</div></div>
  <div class="b"><span class="n"><i>10</i>Also notify / delivery agent</span><div class="data">${escBr(bl.also_notify || '')}</div></div>
 </div>
 <div class="row" style="grid-template-columns:1fr 1fr 1fr 1fr">
  <div class="b"><span class="n"><i>4</i>Pre-carriage by</span><div class="data">${dash(bl.precarried)}</div></div>
  <div class="b"><span class="n"><i>11</i>Place of receipt</span><div class="data">${esc(v.por)}</div></div>
  <div class="b"><span class="n"><i>12</i>Ocean vessel / voyage</span><div class="data">${esc(bl.vessel)} / ${esc(bl.voyage_no)}</div></div>
  <div class="b"><span class="n"><i>13</i>Port of loading</span><div class="data">${esc(v.pol)}</div></div>
 </div>
 <div class="row" style="grid-template-columns:1fr 1fr 1fr 1fr">
  <div class="b"><span class="n"><i>14</i>Port of discharge</span><div class="data">${esc(v.pod)}</div></div>
  <div class="b"><span class="n"><i>15</i>Place of delivery</span><div class="data">${esc(v.del)}</div></div>
  <div class="b"><span class="n"><i>16</i>Type of movement</span><div class="data">${esc(v.movement)}</div></div>
  <div class="b"><span class="n"><i>17</i>Freight payable at</span><div class="data">${esc(v.payable)}</div></div>
 </div>
 <div class="pf">Particulars furnished by the shipper · carrier not responsible</div>
 <div class="row cg" style="border-top:1px solid #000">
  <div class="th"><span class="n">Marks &amp; nos. / container &amp; seal nos.</span></div><div class="th"><span class="n">No. &amp; kind of packages</span></div><div class="th"><span class="n">Description of goods</span></div><div class="th r"><span class="n">Gross weight kg</span></div><div class="th r"><span class="n">Measurement m³</span></div>
  <div class="data">${bl.marks ? escBr(bl.marks) + '<br><br>' : ''}${ctText}${more}</div>
  <div class="data">${v.nCt ? `${v.nCt} X CONTAINER${v.nCt > 1 ? 'S' : ''}<br>` : ''}${escBr(v.pkgs)}</div>
  <div class="data">${blDescription(v)}</div>
  <div class="data r">${esc(v.gw)}</div><div class="data r">${esc(v.cbm)}</div>
 </div>
 <div class="row" style="grid-template-columns:2fr 1fr"><div class="b"><span class="n"><i>18</i>Total no. of containers / packages received by the carrier (in words)</span><div class="data">${v.nCt ? `${inWords(v.nCt)} (${v.nCt}) CONTAINER${v.nCt > 1 ? 'S' : ''} ONLY` : esc(v.pkgs || '-')}</div></div><div class="b"><span class="n"><i>19</i>Declared value (ad valorem)</span><div class="data">${esc(bl.declared_value || 'NOT DECLARED')}</div></div></div>
 <div class="row" style="grid-template-columns:1fr"><table class="fr"><thead><tr><th>Freight &amp; charges</th><th>Rate of exchange</th><th>Prepaid</th><th>Collect</th></tr></thead><tbody>
 <tr><td>${escBr(v.charges)}</td><td>${dash(bl.rate_exchange)}</td><td>${escBr(v.prepaid)}</td><td>${escBr(v.collect)}</td></tr>${bl.total ? `<tr><td><b>Total</b></td><td></td><td colspan="2"><b>${esc(bl.total)}</b></td></tr>` : ''}</tbody></table></div>
 <div class="row" style="grid-template-columns:1.1fr 1fr 1.3fr">
  <div class="b"><span class="n"><i>20</i>Shipped on board</span><div class="data">${v.onboard ? `${esc(v.onboard)}<br>${esc(bl.vessel)} / ${esc(bl.voyage_no)}<br>AT ${esc(v.pol.toUpperCase())}` : '-'}</div><div style="border-bottom:1px solid #000;height:18px"></div><span class="n">By the carrier</span></div>
  <div class="b"><span class="n"><i>21</i>No. of original ${v.isWaybill ? 'waybills' : 'B/L'}</span><div class="data">${esc(v.originals)}</div><span class="n" style="margin-top:6px"><i>22</i>Place &amp; date of issue</span><div class="data">${esc(v.issue.toUpperCase())}</div></div>
  <div class="ct b">${RECEIVED(v.brand)}<div style="height:30px;border-bottom:1px solid #000;margin-top:6px"></div><span class="n" style="margin-top:2px">Signed for ${esc(v.issuer)}, as agent for the carrier</span></div>
 </div>
</div>
${draftLine(v)}
<div style="display:flex;justify-content:space-between;font-size:7.5px;margin-top:4px"><span>TERMS AND CONDITIONS CONTINUED ON REVERSE · Carrier's liability per Hague-Visby Rules</span><span>${v.stamp !== v.watermark ? esc(v.stamp) + ' · ' : ''}Page 1 of ${v.nCt > FACE_MAX ? 2 : 1}</span></div>`);
  return face + (v.nCt > FACE_MAX ? riderPage(v, 'la') : '');
};

const blB = (v: LVm) => {
  const { bl } = v;
  return page('lb', `
<div class="top">${BRAND(v.brand)}<div class="tt"><h4>${v.isWaybill ? 'Sea Waybill' : 'Bill of Lading'}</h4><div style="font-size:9px;color:#555">Port to port or combined transport · ${esc(v.sub.toLowerCase())}</div><span class="orig">${esc(v.stamp)}</span></div></div>
<div class="bar"><div><small>${esc(v.noLabel)}</small><span class="big mono">${esc(bl.no)}</span></div><div><small>Booking</small><b class="mono" style="font-size:10.5px">${dash(v.bookingNo)}</b></div><div><small>Shipped on board</small><b>${dash(v.onboard)}</b></div><div><small>Originals</small><b>${esc(v.originals)}</b></div></div>
<div class="pt">
 <div><small>Shipper</small><div class="v">${escBr(bl.shipper)}</div></div>
 <div><small>Consignee</small><div class="v">${escBr(bl.consignee)}</div></div>
 <div><small>Notify party</small><div class="v">${escBr(bl.notify || 'SAME AS CONSIGNEE')}</div></div>
 <div><small>Also notify / references</small><div class="v">${escBr(bl.also_notify || '')}${[bl.export_refs ? 'Export ref ' + bl.export_refs : '', v.ucr ? 'UCR ' + v.ucr : '', bl.fwd_refs ? 'Fwd ref ' + bl.fwd_refs : ''].filter(Boolean).map((s) => '<br>' + esc(s)).join('')}</div></div>
</div>
<div class="rt">
 <div><small>Place of receipt</small><b>${esc(v.por)}</b></div><div><small>Port of loading</small><b>${esc(v.pol)}</b></div><div><small>Vessel / voyage</small><b>${esc(bl.vessel)} ${esc(bl.voyage_no)}</b></div><div><small>Port of discharge</small><b>${esc(v.pod)}</b></div><div><small>Place of delivery</small><b>${esc(v.del)}</b></div><div><small>Movement</small><b>${esc(v.movement)}</b></div>
</div>
<span class="lab">Containers · shipper's load, stow, count and seal</span>
<table><thead><tr><th>Container</th><th>Type</th><th>Seal</th><th class="r">Cargo kg</th><th class="r">Tare kg</th><th class="r">VGM kg</th></tr></thead><tbody>
${v.cts.map((c) => `<tr><td class="mono"><b>${esc(fmtContainer(c.no))}</b></td><td>${esc(c.type)}</td><td class="mono">${dash(c.seal)}</td><td class="r">${esc(kg(c.cargoKg))}</td><td class="r">${esc(kg(c.tareKg))}</td><td class="r">${esc(kg(c.vgmKg))}</td></tr>`).join('') || '<tr><td colspan="6">-</td></tr>'}
<tr><td colspan="3"><b>${v.nCt} container${v.nCt === 1 ? '' : 's'}</b></td><td class="r"><b>${esc(v.gw)}</b></td><td class="r"><b>${esc(v.tare)}</b></td><td class="r"><b>${esc(v.vgm)}</b></td></tr></tbody></table>
<div class="desc"><div>${bl.marks ? `<small>Marks and numbers</small><div class="v mono" style="font-size:9.5px;margin-bottom:8px">${escBr(bl.marks)}</div>` : ''}<small>Description of goods</small><div class="v">${blDescription(v)}</div></div>
<div class="tot"><small>Particulars declared by shipper</small><div><span>Packages</span><b>${dash(v.pkgs)}</b></div><div><span>Gross weight</span><b>${v.gw ? esc(v.gw) + ' kg' : '-'}</b></div>${v.nw ? `<div><span>Net weight</span><b>${esc(v.nw)} kg</b></div>` : ''}<div><span>Measurement</span><b>${v.cbm ? esc(v.cbm) + ' m³' : '-'}</b></div><div><span>Declared value</span><b>${esc(bl.declared_value || 'Not declared')}</b></div></div></div>
<span class="lab">Freight and charges · freight ${v.terms.toLowerCase()}, payable at ${esc(v.payable)}</span>
<table><thead><tr><th>Charges</th><th>Rate of exchange</th><th class="r">Prepaid</th><th class="r">Collect</th></tr></thead><tbody>
<tr><td>${escBr(v.charges)}</td><td>${dash(bl.rate_exchange)}</td><td class="r">${escBr(v.prepaid)}</td><td class="r">${escBr(v.collect)}</td></tr>${bl.total ? `<tr><td colspan="2"><b>Total</b></td><td class="r" colspan="2"><b>${esc(bl.total)}</b></td></tr>` : ''}</tbody></table>
<div class="ft">
 <div><small>Shipped on board</small><b>${dash(v.onboard)}</b><br>${esc(bl.vessel)} / ${esc(bl.voyage_no)} at ${esc(v.pol)}</div>
 <div><small>Place and date of issue</small><b>${esc(v.issue)}</b></div>
 <div><small>Number of originals</small><b>${esc(v.originals)}</b></div>
 <div><small>Signed for the carrier</small><div class="sgl"></div>${esc(v.issuer)}, as agent for the carrier</div>
</div>
${draftLine(v)}
<div class="terms">${RECEIVED(v.brand)} Weight, measure, marks, numbers, quality, contents and value were declared by the shipper and are unknown to the carrier. Liability is governed by the Hague-Visby Rules. See terms and conditions on reverse.</div>`);
};

const blC = (v: LVm) => {
  const { bl } = v;
  const FACE_MAX = 8;
  const rows = v.cts.slice(0, FACE_MAX);
  const face = page('lc', `
<div class="hd">${MINI(v.brand, v.issuer)}<h4>${esc(v.title)}<small>${esc(v.sub)} · ${esc(v.stamp)}</small></h4><div class="no">${esc(v.noLabel)}<b class="mono">${esc(bl.no)}</b>${v.bookingNo ? 'Booking ' + esc(v.bookingNo) : ''}</div></div>
<div class="g">
 <div class="s3" style="min-height:58px"><small>Shipper</small><div class="v">${escBr(bl.shipper)}</div></div><div class="s3"><small>Consignee</small><div class="v">${escBr(bl.consignee)}</div></div>
 <div class="s3" style="min-height:52px"><small>Notify party</small><div class="v">${escBr(bl.notify || 'SAME AS CONSIGNEE')}</div></div><div class="s3"><small>Also notify</small><div class="v">${escBr(bl.also_notify || '')}</div></div>
 <div><small>Place of receipt</small><div class="v">${esc(v.por)}</div></div><div><small>Port of loading</small><div class="v">${esc(v.pol)}</div></div><div class="s2"><small>Vessel / voyage</small><div class="v">${esc(bl.vessel)} / ${esc(bl.voyage_no)}</div></div><div><small>Port of discharge</small><div class="v">${esc(v.pod)}</div></div><div><small>Place of delivery</small><div class="v">${esc(v.del)}</div></div>
 <div><small>Movement</small><div class="v">${esc(v.movement)}</div></div><div><small>Freight</small><div class="v">${esc(v.terms)}</div></div><div><small>Payable at</small><div class="v">${esc(v.payable)}</div></div><div><small>Originals</small><div class="v">${esc(v.originals)}</div></div><div><small>Export ref.</small><div class="v">${dash(bl.export_refs)}</div></div><div><small>UCR</small><div class="v">${dash(v.ucr)}</div></div>
</div>
<table style="margin-top:8px"><thead><tr><th>#</th><th>Container</th><th>Type</th><th>Seal</th><th class="r">Cargo kg</th><th class="r">Tare kg</th><th class="r">VGM kg</th></tr></thead><tbody>
${rows.map((c, i) => `<tr><td>${i + 1}</td><td class="mono"><b>${esc(fmtContainer(c.no))}</b></td><td>${esc(c.type)}</td><td class="mono">${dash(c.seal)}</td><td class="r">${esc(kg(c.cargoKg))}</td><td class="r">${esc(kg(c.tareKg))}</td><td class="r">${esc(kg(c.vgmKg))}</td></tr>`).join('')}
${v.nCt > FACE_MAX ? `<tr><td colspan="7">+ ${v.nCt - FACE_MAX} more containers on the attached list</td></tr>` : ''}
<tr class="t"><td colspan="4">TOTAL ${v.nCt} CONTAINER${v.nCt === 1 ? '' : 'S'} · ${dash(v.pkgs)}</td><td class="r">${esc(v.gw)}</td><td class="r">${esc(v.tare)}</td><td class="r">${esc(v.vgm)}</td></tr></tbody></table>
<div class="two">
 <div class="g" style="grid-template-columns:1fr 2fr"><div style="min-height:120px"><small>Marks &amp; numbers</small><div class="v mono" style="font-size:9px">${escBr(bl.marks || 'N/M')}</div></div><div><small>Description of goods</small><div class="v">${blDescription(v)}</div></div></div>
 <div><table><thead><tr><th>Freight &amp; charges</th><th class="r">Prepaid</th><th class="r">Collect</th></tr></thead><tbody>
 <tr><td>${escBr(v.charges)}</td><td class="r">${escBr(v.prepaid)}</td><td class="r">${escBr(v.collect)}</td></tr>${bl.total ? `<tr><td><b>Total</b></td><td class="r" colspan="2"><b>${esc(bl.total)}</b></td></tr>` : ''}</tbody></table>
 <div class="g" style="grid-template-columns:1fr 1fr;margin-top:6px"><div><small>Gross weight</small><div class="v">${v.gw ? esc(v.gw) + ' KGS' : '-'}</div></div><div><small>Measurement</small><div class="v">${v.cbm ? esc(v.cbm) + ' CBM' : '-'}</div></div><div><small>Net weight</small><div class="v">${v.nw ? esc(v.nw) + ' KGS' : '-'}</div></div><div><small>Declared value</small><div class="v">${esc(bl.declared_value || 'NOT DECLARED')}</div></div></div></div>
</div>
<div class="g" style="margin-top:8px">
 <div class="s2"><small>Shipped on board</small><div class="v">${v.onboard ? `${esc(v.onboard)} · ${esc(bl.vessel)} / ${esc(bl.voyage_no)}, ${esc(v.pol)}` : '-'}</div></div><div class="s2"><small>Place &amp; date of issue</small><div class="v">${esc(v.issue)}</div></div><div class="s2" style="min-height:52px"><small>Signed for the carrier</small><div style="height:24px"></div><div style="font-size:8px">${esc(v.issuer)}, as agent for the carrier</div></div>
 <div class="s6 terms">${RECEIVED(v.brand)} Particulars furnished by the shipper; weight, measure, quantity, condition, contents and value unknown to the carrier. Hague-Visby Rules apply.</div>
</div>
${draftLine(v)}`);
  return face + (v.nCt > FACE_MAX ? riderPage(v, 'lc', FACE_MAX) : '');
};

export const renderBlHtml = (layout: LayoutKey, input: BlPrintInput): { html: string; watermark: string } => {
  const v = blVm(input);
  const html = layout === 'B' ? blB(v) : layout === 'C' ? blC(v) : blA(v);
  return { html, watermark: v.watermark };
};

/* ------------------------------------------------------------------ */
/* CARGO MANIFEST                                                       */
/* ------------------------------------------------------------------ */

export interface ManifestPrintInput {
  voyageKey: string;
  bls: BillOfLading[];
  bookings?: Booking[];
  acids?: AcidRecord[];
  invoices?: Invoice[];
  voyData?: Record<string, any>;
  brand?: Brand;
  branch?: Branch;
}

const manifestVm = ({ voyageKey, bls, bookings = [], acids = [], invoices = [], voyData = {}, brand, branch }: ManifestPrintInput) => {
  const [vessel, voyNo] = voyageKey.split(' / ');
  const rows = bls.map((bl) => {
    const booking = bookings.find((b) => b.id === bl.booking_id);
    const acidRec = acids.find((a) => a.bl_id === bl.id);
    const cts: PrintContainer[] = resolveContainers(bl, booking);
    const invs = invoices.filter((i) => bl.booking_id && i.booking_id === bl.booking_id && !i.fee_type);
    const freight: Record<string, number> = {};
    invs.forEach((i) => { freight[i.currency || 'USD'] = (freight[i.currency || 'USD'] || 0) + num(i.amount); });
    return {
      bl,
      cts,
      acid: bl.acid_no || acidRec?.acid || '',
      importerTax: bl.importer_tax || acidRec?.importer_tax || '',
      exporterId: [bl.exporter_cc || acidRec?.exporter_cc, bl.exporter_vat || acidRec?.exporter_vat].filter(Boolean).join(' · '),
      pol: splitPort(bl.pol).code || splitPort(bl.pol).name,
      pod: splitPort(bl.pod).code || splitPort(bl.pod).name,
      gw: num(bl.gross_weight),
      cbm: num(bl.cbm),
      pk: String(bl.packages ?? ''),
      freight,
      collect: bl.freight_terms === 'collect',
    };
  });
  const allCts = rows.flatMap((r) => r.cts);
  const sumCur = (pick: (r: (typeof rows)[number]) => boolean) => {
    const t: Record<string, number> = {};
    rows.filter(pick).forEach((r) => Object.entries(r.freight).forEach(([c, a]) => { t[c] = (t[c] || 0) + a; }));
    return t;
  };
  const pols = Array.from(new Set(bls.map((b) => splitPort(b.pol).name).filter(Boolean)));
  const pods = Array.from(new Set(bls.map((b) => splitPort(b.pod).name).filter(Boolean)));
  return {
    brand,
    vessel: vessel || bls[0]?.vessel || '',
    voy: voyNo || bls[0]?.voyage_no || '',
    vd: voyData,
    agent: branch?.name || brandName(brand),
    pols: pols.join(', '),
    pods: pods.join(', '),
    rows,
    nCt: allCts.length,
    teu: allCts.reduce((s, c) => s + teuOf(c.type), 0),
    gw: rows.reduce((s, r) => s + r.gw, 0),
    cbm: rows.reduce((s, r) => s + r.cbm, 0),
    pp: sumCur((r) => !r.collect),
    cc: sumCur((r) => r.collect),
    all: sumCur(() => true),
    collectCount: rows.filter((r) => r.collect).length,
    allCts,
  };
};
type MVm = ReturnType<typeof manifestVm>;

const money = (t: Record<string, number>) => {
  const e = Object.entries(t).filter(([, a]) => a);
  return e.length ? e.map(([c, a]) => `${esc(c)} ${fmtNum(a, 2)}`).join('<br>') : '-';
};

const ah = (en: string, ar: string) => `${en}<span class="ar">${ar}</span>`;

const manA = (v: MVm) => page('ma', `
<div class="hd">${BRAND(v.brand)}<h4>CARGO MANIFEST<span class="ar">قائمة الشحن (المانيفست)</span></h4><div class="rt">${v.vd.manifest_no ? `Manifest no. <b class="mono">${esc(v.vd.manifest_no)}</b><br>` : ''}${v.vd.rotation ? `Rotation no. <b>${esc(v.vd.rotation)}</b><br>` : ''}Page 1</div></div>
<div class="vg">
 <div><small>${ah('Vessel', 'اسم السفينة')}</small><b>${esc(v.vessel)}</b></div><div><small>${ah('IMO no.', 'رقم IMO')}</small>${dash(v.vd.imo)}</div><div><small>${ah('Call sign', 'النداء')}</small>${dash(v.vd.call_sign)}</div><div><small>${ah('Flag', 'العلم')}</small>${dash(v.vd.nationality)}</div>
 <div><small>${ah('Voyage', 'الرحلة')}</small><b>${esc(v.voy)}</b></div><div><small>${ah('GRT / NRT', 'الحمولة')}</small>${dash([v.vd.gross_ton, v.vd.net_ton].filter(Boolean).join(' / '))}</div><div><small>${ah('Master', 'الربان')}</small>${dash(v.vd.master)}</div><div><small>${ah('Sailed / arrival', 'الإبحار / الوصول')}</small>${dash([fmtDate(v.vd.date_dep), fmtDate(v.vd.date_arr)].filter(Boolean).join(' / '))}</div>
 <div style="grid-column:span 2"><small>${ah('Port(s) of loading', 'ميناء الشحن')}</small>${dash(v.pols)}</div><div style="grid-column:span 2"><small>${ah('Port(s) of discharge', 'ميناء التفريغ')}</small><b>${dash(v.pods)}</b></div><div style="grid-column:span 4"><small>${ah('Shipping agent', 'التوكيل الملاحي')}</small>${esc(v.agent)}</div>
</div>
<table><thead><tr>
<th style="width:22px">${ah('#', 'م')}</th><th style="width:100px">${ah('B/L no.', 'رقم البوليصة')}</th><th style="width:122px">${ah('ACID no.', 'رقم ACID')}</th><th>${ah('Shipper / exporter ID', 'الشاحن / المصدر')}</th><th>${ah('Consignee / importer tax ID', 'المرسل إليه / الرقم الضريبي')}</th><th>${ah('Notify', 'الإخطار')}</th><th style="width:126px">${ah('Containers / seals', 'الحاويات / الأختام')}</th><th style="width:70px">${ah('Packages', 'الطرود')}</th><th>${ah('Description / HS / marks', 'الوصف / البند الجمركي')}</th><th class="r" style="width:60px">${ah('Gross kg', 'الوزن')}</th><th class="r" style="width:50px">${ah('m³', 'الحجم')}</th></tr></thead><tbody>
${v.rows.map((r, i) => `<tr><td>${i + 1}</td><td class="mono"><b>${esc(r.bl.no)}</b><br>${esc(r.pol)} → ${esc(r.pod)}<br>Freight ${r.collect ? 'collect' : 'prepaid'}</td><td class="mono"><b>${dash(r.acid)}</b></td><td>${escBr(r.bl.shipper)}${r.exporterId ? `<br><b>${esc(r.exporterId)}</b>` : ''}</td><td>${escBr(r.bl.consignee)}${r.importerTax ? `<br>Tax ID <b>${esc(r.importerTax)}</b>` : ''}</td><td>${escBr(r.bl.notify || 'SAME AS CONSIGNEE')}</td>
<td class="mono">${r.cts.map((c) => `${esc(fmtContainer(c.no))} ${esc(c.type)}<br>S: ${dash(c.seal)}`).join('<br>') || '-'}</td><td>${dash(r.pk)}</td><td>${escBr(r.bl.cargo)}${r.bl.hs_code ? `<br>HS ${esc(r.bl.hs_code)}` : ''}${r.bl.marks ? `<br><span style="color:#444">Marks: ${escBr(r.bl.marks)}</span>` : ''}${r.bl.dg === 'yes' ? `<br><span class="dg">DG</span> ${esc([r.bl.un_no ? 'UN' + r.bl.un_no : '', r.bl.imo_class ? 'CL ' + r.bl.imo_class : '', r.bl.packing_group ? 'PG ' + r.bl.packing_group : ''].filter(Boolean).join(', '))}` : ''}</td><td class="r">${r.gw ? fmtNum(r.gw) : '-'}</td><td class="r">${r.cbm ? fmtNum(r.cbm, 3) : '-'}</td></tr>`).join('')}
<tr style="font-weight:700"><td colspan="6">${ah(`Totals: ${v.rows.length} bills of lading · ${v.nCt} containers · ${v.teu} TEU`, 'الإجمالي')}</td><td>${v.nCt} CTRS</td><td></td><td></td><td class="r">${fmtNum(v.gw)}</td><td class="r">${fmtNum(v.cbm, 3)}</td></tr>
</tbody></table>
<div class="sg"><div>Master / for the master<br><span class="ar">توقيع الربان</span></div><div>Shipping agent, signature &amp; stamp<br><span class="ar">توقيع وختم التوكيل</span></div><div>Customs receipt (Nafeza ref.)<br><span class="ar">استلام الجمارك</span></div></div>`, true);

const manB = (v: MVm) => page('mb', `
<div class="top">${BRAND(v.brand)}<h4>Freight Manifest<small>All bills of lading for the voyage, with freight invoiced</small></h4></div>
<div class="strip"><div><small>Vessel</small><b>${esc(v.vessel)}</b></div><div><small>Voyage</small><b>${esc(v.voy)}</b></div><div><small>Flag</small><b>${dash(v.vd.nationality)}</b></div><div><small>Loaded at</small><b>${dash(v.pols)}</b></div><div><small>Discharge</small><b>${dash(v.pods)}</b></div><div><small>Sailed</small><b>${dash(fmtDate(v.vd.date_dep))}</b></div><div><small>Arrival</small><b>${dash(fmtDate(v.vd.date_arr))}</b></div></div>
<table><thead><tr><th>B/L / route</th><th>Shipper</th><th>Consignee</th><th>Containers</th><th>Packages / goods</th><th class="r">Gross kg</th><th class="r">m³</th><th>Terms</th><th class="r">Prepaid</th><th class="r">Collect</th></tr></thead><tbody>
${v.rows.map((r) => `<tr><td class="mono"><b>${esc(r.bl.no)}</b><br>${esc(r.pol)} → ${esc(r.pod)}</td><td>${esc(firstLine(r.bl.shipper))}</td><td>${esc(firstLine(r.bl.consignee))}</td><td class="mono">${r.cts.map((c) => esc(fmtContainer(c.no)) + ' ' + esc(c.type)).join('<br>') || '-'}</td><td>${dash(r.pk)}<br>${esc(firstLine(r.bl.cargo))}</td><td class="r">${r.gw ? fmtNum(r.gw) : '-'}</td><td class="r">${r.cbm ? fmtNum(r.cbm, 3) : '-'}</td><td>${r.collect ? 'Collect' : 'Prepaid'}</td><td class="r pp">${r.collect ? '' : money(r.freight)}</td><td class="r cc">${r.collect ? money(r.freight) : ''}</td></tr>`).join('')}
<tr class="sub"><td colspan="5">Voyage total · ${v.rows.length} B/Ls · ${v.nCt} containers · ${v.teu} TEU</td><td class="r">${fmtNum(v.gw)}</td><td class="r">${fmtNum(v.cbm, 3)}</td><td></td><td class="r pp">${money(v.pp)}</td><td class="r cc">${money(v.cc)}</td></tr></tbody></table>
<div class="sum"><div>Freight prepaid<b class="pp">${money(v.pp)}</b></div><div>Freight to collect<b class="cc">${money(v.cc)}</b></div><div>Total freight, voyage<b>${money(v.all)}</b></div><div>Collect B/Ls to release only after payment<b>${v.collectCount} of ${v.rows.length}</b></div></div>
<p style="font-size:8.5px;color:#555;margin-top:12px">Freight is the sum of freight invoices raised against each booking (fee invoices excluded). A dash means no freight invoice yet. Prepared by ${esc(v.agent)}.</p>`, true);

const manC = (v: MVm) => {
  let i = 0;
  const byType: Record<string, { n: number; teu: number; vgm: number }> = {};
  const rows = v.rows.flatMap((r) => r.cts.map((c) => {
    i++;
    const t = c.type || '-';
    byType[t] = byType[t] || { n: 0, teu: 0, vgm: 0 };
    byType[t].n++; byType[t].teu += teuOf(c.type); byType[t].vgm += num(c.vgmKg);
    const reefer = /R/.test((c.type || '').toUpperCase().slice(2)) || /RF|RH/.test((c.type || '').toUpperCase());
    const flags = `${r.bl.dg === 'yes' ? `<span class="fl dg">DG</span>${esc([r.bl.imo_class, r.bl.un_no ? 'UN' + r.bl.un_no : ''].filter(Boolean).join(' · '))} ` : ''}${reefer ? '<span class="fl rf">RF</span>' : ''}`;
    return `<tr><td>${i}</td><td class="mono"><b>${esc(fmtContainer(c.no))}</b></td><td>${esc(c.type)}</td><td>F</td><td class="mono">${dash(c.seal)}</td><td class="mono">${esc(r.bl.no)}</td><td>${esc(r.pol)}</td><td>${esc(r.pod)}</td><td class="r">${esc(kg(c.cargoKg))}</td><td class="r">${esc(kg(c.tareKg))}</td><td class="r"><b>${esc(kg(c.vgmKg))}</b></td><td>${flags}</td></tr>`;
  })).join('');
  const dgBls = v.rows.filter((r) => r.bl.dg === 'yes');
  return page('mc', `
<div class="hd"><div style="display:flex;gap:16px;align-items:flex-end">${logoImg(v.brand)}<h4>CONTAINER LIST</h4></div><div class="mono" style="font-size:11px">${esc(v.vessel)} / ${esc(v.voy)}</div></div>
<div class="kv"><div><span>Vessel</span> <b>${esc(v.vessel)} / ${esc(v.voy)}</b></div><div><span>Flag</span> ${dash(v.vd.nationality)}</div><div><span>POL</span> ${dash(v.pols)}</div><div><span>POD</span> <b>${dash(v.pods)}</b></div><div><span>Sailed</span> ${dash(fmtDate(v.vd.date_dep))}</div><div><span>Arrival</span> ${dash(fmtDate(v.vd.date_arr))}</div><div><span>Agent</span> ${esc(v.agent)}</div></div>
<table><thead><tr><th>#</th><th>Container</th><th>Type</th><th>F/E</th><th>Seal</th><th>B/L</th><th>POL</th><th>POD</th><th class="r">Cargo kg</th><th class="r">Tare kg</th><th class="r">VGM kg</th><th>Flags</th></tr></thead><tbody>${rows || '<tr><td colspan="12">No containers recorded on these B/Ls.</td></tr>'}</tbody></table>
<div class="sm">
 <table><thead><tr><th>Summary by type</th><th class="r">Units</th><th class="r">TEU</th><th class="r">VGM kg</th></tr></thead><tbody>
 ${Object.entries(byType).map(([t, s]) => `<tr><td>${esc(t)}</td><td class="r">${s.n}</td><td class="r">${s.teu}</td><td class="r">${s.vgm ? fmtNum(s.vgm) : '-'}</td></tr>`).join('')}
 <tr style="font-weight:700"><td>Total</td><td class="r">${v.nCt}</td><td class="r">${v.teu}</td><td class="r">${fmtNum(Object.values(byType).reduce((s, x) => s + x.vgm, 0))}</td></tr></tbody></table>
 <div style="font-size:9.5px"><b>Special cargo</b><br>${dgBls.length ? dgBls.map((r) => `DG: ${esc(r.bl.no)} ${esc([r.bl.imo_class ? 'class ' + r.bl.imo_class : '', r.bl.un_no ? 'UN' + r.bl.un_no : '', r.bl.packing_group ? 'PG ' + r.bl.packing_group : ''].filter(Boolean).join(', '))}`).join('<br>') : 'No dangerous goods'}<br><br><span style="color:#555">For terminal and stowage planning. Weights per shipper's VGM.</span></div>
</div>`, true);
};

export const renderManifestHtml = (layout: LayoutKey, input: ManifestPrintInput): string => {
  const v = manifestVm(input);
  return layout === 'B' ? manB(v) : layout === 'C' ? manC(v) : manA(v);
};

/* ------------------------------------------------------------------ */
/* Appearance settings metadata                                         */
/* ------------------------------------------------------------------ */

export const LAYOUT_OPTIONS: Record<'booking' | 'bl' | 'manifest', Array<{ key: LayoutKey; name: string; desc: string }>> = {
  booking: [
    { key: 'A', name: 'Classic boxed', desc: 'Ruled boxes in five numbered sections, cut-offs in a table. Best for agents and brokers.' },
    { key: 'B', name: 'Modern advice', desc: 'Colour header, route line and large deadline tiles, highlighted empty pick-up card. Best for email.' },
    { key: 'C', name: 'Business letter', desc: 'Short letter on letterhead with a summary table and one deadline table.' },
  ],
  bl: [
    { key: 'A', name: 'Classic boxed (BIMCO / FIATA style)', desc: 'Numbered boxes, typewriter data, ORIGINAL watermark. Best for negotiable originals and L/C.' },
    { key: 'B', name: 'Modern carrier', desc: 'Clean layout with container table (seal, tare, VGM) and freight block. Best for waybills and drafts.' },
    { key: 'C', name: 'Compact data sheet', desc: 'Dense one-page grid, up to 8 containers on the face, rider page beyond.' },
  ],
  manifest: [
    { key: 'A', name: 'Customs manifest (Egypt)', desc: 'English and Arabic headings, ACID, exporter ID and importer tax ID per B/L.' },
    { key: 'B', name: 'Freight manifest', desc: 'B/L rows with invoiced freight split prepaid / collect and voyage totals.' },
    { key: 'C', name: 'Container list', desc: 'One row per container with seal, tare, VGM and DG / reefer flags, TEU summary.' },
  ],
};
