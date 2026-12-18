/**
 * Selectable print layouts (A / B / C) for the receipt voucher (client / agent money against
 * invoices) and the payment voucher (money paid to a vendor against bills). Same rules as
 * printLayouts.ts: HTML strings, every record value escaped, styles in printLayouts.css,
 * A4 at 96 dpi (794 x 1123 px). Data comes from utils/vouchers.ts.
 */
import { esc, escBr, fmtNum, type LayoutKey } from '../../utils/printData.ts';
import type { VoucherLine, VoucherVm } from '../../utils/vouchers.ts';
import { BRAND, MINI, page, type Brand } from './printLayouts.ts';

export interface VoucherPrintInput {
  vm: VoucherVm;
  brand?: Brand;
}

const money = (minor: number) => fmtNum(minor / 100, 2);
const cur = (v: VoucherVm, minor: number) => `${esc(v.currency)} ${money(minor)}`;
const isReceipt = (v: VoucherVm) => v.kind === 'receipt';
const partyLabel = (v: VoucherVm) => (isReceipt(v) ? 'Received from' : 'Paid to');
const acctLabel = (v: VoucherVm) => (isReceipt(v) ? 'Deposited to' : 'Paid from');
const docsTitle = (v: VoucherVm) => (isReceipt(v) ? 'Invoices and debit notes settled' : 'Vendor bills settled');
const copyLabels = (v: VoucherVm) => (isReceipt(v) ? ['ORIGINAL · CUSTOMER COPY', 'COPY · ACCOUNTS'] : ['ORIGINAL · VENDOR COPY', 'COPY · ACCOUNTS']);

/** One line under the amount that explains what the voucher is for. */
const purpose = (v: VoucherVm) => {
  if (!v.lines.length) return isReceipt(v) ? 'Payment on account, not yet applied to an invoice.' : 'Advance to the vendor, not yet applied to a bill.';
  const nos = v.lines.map((l) => l.no).join(', ');
  return isReceipt(v) ? `Being payment of ${nos}.` : `Being settlement of ${nos}.`;
};

const chequeNote = (v: VoucherVm) =>
  v.cheque && isReceipt(v) ? 'Received by cheque: this receipt is valid once the cheque is collected.' : '';

const partyBlock = (v: VoucherVm) => {
  const p = v.party;
  const extra = [p.taxNo ? `Tax ID ${p.taxNo}` : '', p.phone, p.email].filter(Boolean).join(' · ');
  return `<b>${esc(p.name)}</b> <span class="mut">(${esc(p.role)})</span>${p.address ? `<br>${esc(p.address)}` : ''}${extra ? `<br>${esc(extra)}` : ''}`;
};

const chequeText = (v: VoucherVm) => (v.cheque ? `No. ${esc(v.cheque.no)} · ${esc(v.cheque.bank)}${v.cheque.due ? ` · due ${esc(v.cheque.due)}` : ''}` : '');

const voidMark = (v: VoucherVm) => (v.void ? `<div class="vwm">VOID</div>` : '');
const voidLine = (v: VoucherVm) => (v.void ? `<div class="vvoid">VOID${v.voidReason ? `: ${esc(v.voidReason)}` : ''}</div>` : '');

/** Settlement rows; `full` adds the document date, reference and previously settled columns. */
const linesTable = (v: VoucherVm, full: boolean, max = Infinity) => {
  const rows = v.lines.slice(0, max);
  const more = v.lines.length - rows.length;
  const one = v.lines.length > 0 && v.lines.every((l) => l.currency === v.lines[0].currency);
  const cols = full ? 8 : 5;
  const row = (l: VoucherLine) =>
    full
      ? `<tr><td class="mono">${esc(l.no)}</td><td>${esc(l.type)}</td><td class="nw">${esc(l.date)}</td><td class="mono">${esc(l.ref) || '-'}</td><td class="r mono nw">${esc(l.currency)} ${money(l.total)}</td><td class="r mono">${money(l.prior)}</td><td class="r mono b">${money(l.paid)}</td><td class="r mono">${money(l.balance)}</td></tr>`
      : `<tr><td class="mono">${esc(l.no)}</td><td class="nw">${esc(l.date)}</td><td class="r mono nw">${esc(l.currency)} ${money(l.total)}</td><td class="r mono b">${money(l.paid)}</td><td class="r mono">${money(l.balance)}</td></tr>`;
  const head = full
    ? '<tr><th>Document</th><th>Type</th><th>Date</th><th>Reference</th><th class="r">Amount</th><th class="r">Settled before</th><th class="r">This voucher</th><th class="r">Balance</th></tr>'
    : '<tr><th>Document</th><th>Date</th><th class="r">Amount</th><th class="r">This voucher</th><th class="r">Balance</th></tr>';
  const body = v.lines.length
    ? rows.map(row).join('') + (more > 0 ? `<tr><td colspan="${cols}" class="mut">and ${more} more document${more > 1 ? 's' : ''}; the full list is on the A4 voucher.</td></tr>` : '')
    : `<tr><td colspan="${cols}" class="mut">${esc(purpose(v))}</td></tr>`;
  const paid = v.lines.reduce((s, l) => s + l.paid, 0);
  const foot = one
    ? `<tr class="tt"><td colspan="${full ? 6 : 3}" class="r">Total applied (${esc(v.lines[0].currency)})</td><td class="r mono">${money(paid)}</td><td></td></tr>` +
      (v.onAccount ? `<tr class="tt"><td colspan="${full ? 6 : 3}" class="r">${isReceipt(v) ? 'On account (advance)' : 'Advance to vendor'}</td><td class="r mono">${money(v.onAccount)}</td><td></td></tr>` : '')
    : '';
  return `<table class="vt"><thead>${head}</thead><tbody>${body}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table>`;
};

const signatures = (v: VoucherVm, labels = v.signatures) =>
  `<div class="vsg" style="grid-template-columns:repeat(${labels.length},1fr)">${labels.map((l, i) => `<div><div class="ln">${i === 0 && v.preparedBy ? `<span>${esc(v.preparedBy)}</span>` : ''}</div>${esc(l)}</div>`).join('')}</div>`;

const ledgerLine = (v: VoucherVm) =>
  [v.journal ? `Posted to the general ledger as ${esc(v.journal)}` : '', v.branch ? `Branch: ${esc(v.branch)}` : '', v.rate ? `Exchange rate ${esc(v.rate)}` : ''].filter(Boolean).join(' · ');

/* ------------------------------------------------------------------ A: classic boxed */

const vouA = (v: VoucherVm, brand: Brand) =>
  page('va', `${voidMark(v)}
<div class="top">${BRAND(brand)}<div class="ttl"><h4>${esc(v.title)}</h4><div>No. <b class="mono" style="font-size:13px">${esc(v.no)}</b></div><div>Date ${esc(v.date)}</div></div></div>
<div class="g" style="grid-template-columns:2fr 1fr">
 <div><small>${partyLabel(v)}</small>${partyBlock(v)}</div>
 <div><small>Voucher no. / date</small><b class="mono">${esc(v.no)}</b><br>${esc(v.date)}${v.branch ? `<br>${esc(v.branch)}` : ''}</div>
</div>
<div class="g" style="grid-template-columns:1fr 2fr">
 <div><small>Amount</small><b class="amt mono">${cur(v, v.amount)}</b></div>
 <div><small>Amount in words</small><b>${esc(v.words)}</b></div>
</div>
<div class="g" style="grid-template-columns:1fr 1.4fr 1.4fr">
 <div><small>Payment method</small><b>${esc(v.method)}</b></div>
 <div><small>${acctLabel(v)}</small>${esc(v.account) || '-'}</div>
 <div><small>${v.cheque ? 'Cheque' : 'Exchange rate'}</small>${v.cheque ? chequeText(v) : esc(v.rate || '1.000000')}</div>
</div>
<div class="sh">${docsTitle(v)}</div>
${linesTable(v, true)}
${v.lines.length ? `<p class="pp">${esc(purpose(v))}</p>` : ''}
${v.notes ? `<p class="pp"><b>Notes / bank reference:</b> ${escBr(v.notes)}</p>` : ''}
${chequeNote(v) ? `<p class="pp b">${esc(chequeNote(v))}</p>` : ''}
${!isReceipt(v) && v.party.bank ? `<div class="g" style="grid-template-columns:1fr;margin-top:8px"><div><small>Vendor bank details</small>${escBr(v.party.bank)}</div></div>` : ''}
${voidLine(v)}
${signatures(v)}
<div class="ft">${ledgerLine(v)}</div>`);

/* ------------------------------------------------------------------ B: modern */

const vouB = (v: VoucherVm, brand: Brand) =>
  page('vb', `${voidMark(v)}
<div class="hd">${BRAND(brand, true)}<div class="no"><small>${esc(v.title)}</small><b class="mono">${esc(v.no)}</b><div>${esc(v.date)}</div><span class="st" style="background:${v.void ? '#c8102e' : '#1fa35b'}">${v.void ? 'VOID' : isReceipt(v) ? 'RECEIVED' : 'PAID'}</span></div></div>
<div class="bd">
 <div class="hero"><div><small>${isReceipt(v) ? 'Amount received' : 'Amount paid'}</small><b class="mono">${cur(v, v.amount)}</b><span>${esc(v.words)}</span></div>
  <dl class="kv"><dt>Method</dt><dd>${esc(v.method)}</dd><dt>${acctLabel(v)}</dt><dd>${esc(v.account) || '-'}</dd>${v.cheque ? `<dt>Cheque</dt><dd>${chequeText(v)}</dd>` : ''}${v.rate ? `<dt>Exchange rate</dt><dd class="mono">${esc(v.rate)}</dd>` : ''}</dl></div>
 <div class="cols">
  <div class="card"><h5>${partyLabel(v)}</h5>${partyBlock(v)}</div>
  <div class="card"><h5>${isReceipt(v) ? 'For' : 'Purpose'}</h5>${esc(purpose(v))}${v.notes ? `<br><span class="mut">${escBr(v.notes)}</span>` : ''}${chequeNote(v) ? `<br><b>${esc(chequeNote(v))}</b>` : ''}</div>
 </div>
 ${!isReceipt(v) && v.party.bank ? `<div class="card" style="margin-top:12px"><h5>Vendor bank details</h5>${escBr(v.party.bank)}</div>` : ''}
 <h5>${docsTitle(v)}</h5>
 ${linesTable(v, true)}
 ${voidLine(v)}
 ${signatures(v)}
 <div class="foot"><span>${ledgerLine(v) || '&nbsp;'}</span><span>Computer generated voucher · ${esc(v.no)}</span></div>
</div>`);

/* ------------------------------------------------------------------ C: two copies on one A4 */

const half = (v: VoucherVm, brand: Brand, copy: string) => `<div class="half">
<div class="top">${MINI(brand)}<div class="ttl"><h4>${esc(v.title)}</h4><div class="cp">${esc(copy)}</div></div></div>
<div class="row"><div><small>No.</small><b class="mono">${esc(v.no)}</b></div><div><small>Date</small><b>${esc(v.date)}</b></div><div><small>Method</small><b>${esc(v.method)}</b></div><div class="amt"><small>Amount</small><b class="mono">${cur(v, v.amount)}</b></div></div>
<div class="kv"><span>${partyLabel(v)}</span><b>${esc(v.party.name)}</b> <span class="mut">(${esc(v.party.role)})${v.party.taxNo ? ` · Tax ID ${esc(v.party.taxNo)}` : ''}</span></div>
<div class="kv"><span>The sum of</span><b>${esc(v.words)}</b></div>
<div class="kv"><span>${acctLabel(v)}</span>${esc(v.account) || '-'}${v.cheque ? ` · Cheque ${chequeText(v)}` : ''}</div>
${linesTable(v, false, 4)}
${v.notes ? `<div class="kv"><span>Notes</span>${esc(v.notes)}</div>` : ''}
${v.void ? voidLine(v) : chequeNote(v) ? `<div class="kv b">${esc(chequeNote(v))}</div>` : ''}
${signatures(v, v.signatures.slice(0, 1).concat(v.signatures.slice(-1)))}
</div>`;

const vouC = (v: VoucherVm, brand: Brand) => {
  const [a, b] = copyLabels(v);
  return page('vc', `${voidMark(v)}${half(v, brand, a)}<div class="cut"><span>✂ cut here</span></div>${half(v, brand, b)}`);
};

export const renderVoucherHtml = (layout: LayoutKey, { vm, brand }: VoucherPrintInput): string =>
  layout === 'B' ? vouB(vm, brand) : layout === 'C' ? vouC(vm, brand) : vouA(vm, brand);

/* ------------------------------------------------------------------ Appearance settings metadata */

export const VOUCHER_LAYOUT_OPTIONS: Array<{ key: LayoutKey; name: string; desc: string }> = [
  { key: 'A', name: 'Classic voucher', desc: 'Ruled boxes, amount in words, settled documents with balance after payment and three signatures.' },
  { key: 'B', name: 'Modern', desc: 'Colour header with status, large amount panel, party and purpose cards. Best for email as PDF.' },
  { key: 'C', name: 'Two copies per page', desc: 'Half-page voucher printed twice on one A4 (original + accounts copy) with a cut line.' },
];
