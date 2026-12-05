import React, { useEffect, useMemo, useState } from 'react';
import { Plus, X, Download, AlertTriangle } from 'lucide-react';
import type { BillOfLading, BlContainerLine, ShipERPDatabase, User } from '../types/erp';
import { IMDG_CLASSES, PORTS_LIST, VESSELS_LIST } from '../services/db';
import { MasterSelect } from './MasterForm';
import { DateInput } from './DateInput';
import { getCategory } from '../utils/masterData';
import { PACKAGE_KINDS } from '../utils/siFields';
import { isEgyptPort, validateAcid, validateExporterId, validateImporterTax } from '../utils/nafeza';
import {
  blLinesOf,
  blTotals,
  emptyBlLine,
  isFilledLine,
  legacyFromLines,
  linesFromBooking,
  normCtr,
  partyBlock,
  validateBlLines,
} from '../utils/blLines';

type Form = Partial<BillOfLading>;

interface BlFormProps {
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (db: ShipERPDatabase) => void;
  allowedBranches: ShipERPDatabase['branches'];
  /** B/L being edited, or null for a new manual draft. */
  editing: BillOfLading | null;
  onCancel: () => void;
  /** Called with the form values and container lines; the parent assigns the number and saves. */
  onSubmit: (values: Form) => void;
}

const MOVEMENTS = ['FCL/FCL CY/CY', 'FCL/FCL CY/DOOR', 'FCL/FCL DOOR/CY', 'FCL/FCL DOOR/DOOR', 'LCL/LCL CFS/CFS', 'FCL/LCL CY/CFS', 'LCL/FCL CFS/CY'];
const CLAUSES = [
  'CLEAN ON BOARD',
  'FREIGHT PREPAID',
  'FREIGHT COLLECT',
  '14 DAYS FREE TIME AT DESTINATION',
  'CARGO STOWED UNDER DECK',
  'SHIPPED ON DECK AT SHIPPER\'S RISK',
  'TEMPERATURE SET AT +__ °C AS PER SHIPPER\'S REQUEST',
];

const blank = (branchId: string): Form => ({
  branch_id: branchId,
  shipper: '',
  consignee: '',
  notify: '',
  also_notify: '',
  delivery_agent: '',
  bl_category: 'master',
  release_type: 'original',
  originals: '3',
  freight_terms: 'prepaid',
  payable_at: '',
  delivery_status: 'FCL/FCL CY/CY',
  pol: PORTS_LIST[0],
  pod: PORTS_LIST[3],
  vessel: VESSELS_LIST[0],
  voyage_no: '',
  place_receipt: '',
  place_delivery: '',
  final_dest: '',
  cargo: '',
  marks: '',
  hs_code: '',
  dg: 'no',
  booking_id: null,
  booking_no: '',
});

const n = (v: unknown) => {
  const x = parseFloat(String(v ?? '').replace(/,/g, ''));
  return isNaN(x) ? 0 : x;
};
const fmt = (x: number, dp = 0) => (x ? x.toLocaleString('en-US', { maximumFractionDigits: dp }) : '');
const portName = (p?: string) => (p || '').replace(/^[A-Z]{2}[A-Z0-9]{3}\s+/, '');


/* ---------------------------------------------------------------- layout bits (module level so inputs keep focus) */
const Label: React.FC<{ k?: string; children: React.ReactNode; req?: boolean; hint?: string }> = ({ k, children, req, hint }) => (
  <label htmlFor={k ? `blf-${k}` : undefined} className="flex items-baseline justify-between gap-2 text-[11px] font-semibold text-[var(--mut)] mb-1">
    <span>
      {children}
      {req && <span className="text-[var(--rd)]"> *</span>}
    </span>
    {hint && <span className="font-normal text-[10px]">{hint}</span>}
  </label>
);
const Section: React.FC<{ n: number; title: string; sub?: string; right?: React.ReactNode; children: React.ReactNode }> = ({ n: no, title, sub, right, children }) => (
  <section className="rounded-xl border border-[var(--ln)] p-4 space-y-3">
    <div className="flex items-start justify-between gap-3 flex-wrap">
      <div>
        <h4 className="m-0 text-[13px] font-bold text-[var(--ink)]">
          <span className="inline-flex items-center justify-center w-5 h-5 mr-1.5 rounded-full bg-[var(--ac)] text-[var(--onac)] text-[10px] align-middle">{no}</span>
          {title}
        </h4>
        {sub && <p className="m-0 mt-0.5 text-[11px] text-[var(--mut)]">{sub}</p>}
      </div>
      {right}
    </div>
    {children}
  </section>
);

const ErrMsg: React.FC<{ msg?: string }> = ({ msg }) => (msg ? <div className="text-[10px] text-[var(--rd)] mt-0.5">{msg}</div> : null);

export const BlForm: React.FC<BlFormProps> = ({ db, user, onSaveDb, allowedBranches, editing, onCancel, onSubmit }) => {
  const [f, setF] = useState<Form>(() => blank(allowedBranches[0]?.id || ''));
  const [lines, setLines] = useState<BlContainerLine[]>([emptyBlLine()]);
  const [showErrors, setShowErrors] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (editing) {
      setF({ ...blank(editing.branch_id || allowedBranches[0]?.id || ''), ...editing, release_type: editing.release_type || editing.bl_type || 'original' });
      const l = blLinesOf(editing);
      setLines(l.length ? l.map((x) => ({ ...x })) : [emptyBlLine(editing.container_type || '40HC')]);
    } else {
      setF(blank(allowedBranches[0]?.id || ''));
      setLines([emptyBlLine()]);
    }
    setShowErrors(false);
    setNote('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);

  const set = <K extends keyof BillOfLading>(k: K, v: BillOfLading[K]) => setF((p) => ({ ...p, [k]: v }));
  const master = { db, user, onSaveDb };

  const bookings = useMemo(
    () =>
      db.bookings.filter(
        (b) => b.status !== 'cancelled' && b.service !== 'charter' && allowedBranches.some((br) => br.id === b.branch_id),
      ),
    [db.bookings, allowedBranches],
  );

  /* -------------------------------------------------------- booking pull */
  const lookupParty = (category: 'customers' | 'agents', value: string, created?: Record<string, unknown>) => {
    if (created) return partyBlock(created);
    const cat = getCategory(category);
    const item = cat?.get(db).find((i) => cat.optionValue(i) === value || String(i.name || '') === value);
    return item ? partyBlock(item) : value;
  };

  const pullFromBooking = (bookingId: string, replaceLines = true) => {
    const b = db.bookings.find((x) => x.id === bookingId);
    if (!b) return;
    const si = (db.shipping_instructions || []).find((x) => x.booking_id === b.id && x.status !== 'draft') ||
      (db.shipping_instructions || []).find((x) => x.booking_id === b.id);
    const shipperName = si?.shipper_name || b.shipper_name || b.customer;
    setF((p) => ({
      ...p,
      booking_id: b.id,
      booking_no: b.no,
      branch_id: b.branch_id || p.branch_id,
      ref_id: b.ref_id || p.ref_id,
      ucr_id: b.ucr_id || p.ucr_id,
      shipper: p.shipper?.trim() ? p.shipper : lookupParty('customers', shipperName),
      consignee: p.consignee?.trim() ? p.consignee : lookupParty('customers', si?.consignee || b.consignee),
      notify: p.notify?.trim() ? p.notify : si?.notify_party || b.notify_party || '',
      pol: b.pol,
      pod: b.pod,
      vessel: b.vessel,
      voyage_no: b.voyage_no,
      place_receipt: b.place_origin || portName(b.pol),
      place_delivery: b.terminal_pod || portName(b.pod),
      final_dest: b.final_dest || p.final_dest,
      payable_at: b.payable_at || p.payable_at,
      freight_terms: b.freight_terms || p.freight_terms,
      delivery_status: b.cargo_mode === 'lcl' ? 'LCL/LCL CFS/CFS' : p.delivery_status,
      cargo: p.cargo?.trim() ? p.cargo : si?.cargo_desc || b.cargo_desc || b.commodity || '',
      hs_code: p.hs_code || si?.hs_code || b.hs_code || '',
      dg: b.imo_class ? 'yes' : p.dg,
      imo_class: b.imo_class || p.imo_class,
      on_board_date: p.on_board_date || b.vgm?.containers.find((c) => c.loaded_at)?.loaded_at?.slice(0, 10) || '',
    }));
    const fromBk = linesFromBooking(b, si);
    if (replaceLines && fromBk.length) {
      setLines(fromBk);
      setNote(`Pulled ${fromBk.length} container(s) from booking ${b.no}${si ? ` and SI ${si.no}` : ''}.`);
    } else if (replaceLines) {
      setNote(`Booking ${b.no} has no containers in its Containers & VGM list yet. Add them below or in Bookings.`);
    } else setNote(`Parties and routing pulled from booking ${b.no}.`);
  };

  /* -------------------------------------------------------- container lines */
  const setLine = (i: number, k: keyof BlContainerLine, v: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: k === 'container_no' ? normCtr(v) : v } : l)));
  const addLine = () =>
    setLines((ls) => {
      const last = ls[ls.length - 1];
      return [...ls, { ...emptyBlLine(last?.container_type || '40HC'), package_kind: last?.package_kind || '' }];
    });
  const removeLine = (i: number) => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [emptyBlLine(ls[0]?.container_type)]));

  const totals = blTotals(lines);
  const lineErrors = validateBlLines(lines);
  const hasLineWeights = totals.gross > 0 || totals.cbm > 0 || totals.packages > 0;

  /* -------------------------------------------------------- validation */
  const egyptPod = isEgyptPort(f.pod);
  const acidErr = f.acid_no ? validateAcid(f.acid_no) : null;
  const taxErr = f.importer_tax ? validateImporterTax(f.importer_tax) : null;
  const expErr = f.exporter_cc || f.exporter_vat ? validateExporterId(f.exporter_cc, '02', f.exporter_vat) : null;

  const gross = hasLineWeights ? totals.gross : n(f.gross_weight);
  const net = hasLineWeights ? totals.net : n(f.net_weight);

  const errors: Record<string, string> = {};
  if (!f.shipper?.trim()) errors.shipper = 'Shipper is required';
  if (!f.consignee?.trim()) errors.consignee = 'Consignee is required';
  if (!f.cargo?.trim()) errors.cargo = 'Description of goods is required';
  if (!f.voyage_no?.trim()) errors.voyage_no = 'Voyage no. is required';
  if (net > gross && gross > 0) errors.net_weight = 'Net weight cannot exceed gross weight';
  if (acidErr) errors.acid_no = acidErr;
  if (taxErr) errors.importer_tax = taxErr;
  if (f.bl_category === 'house' && !f.mbl_no?.trim()) errors.mbl_no = 'Master B/L no. is required for a house B/L';
  if (f.dg === 'yes' && !f.un_no?.trim()) errors.un_no = 'UN number is required for dangerous goods';
  if (f.dg === 'yes' && !f.imo_class?.trim()) errors.imo_class = 'IMDG class is required';
  Object.assign(errors, Object.fromEntries(Object.entries(lineErrors).map(([k, v]) => [`ctr.${k}`, v])));

  const warnings: string[] = [];
  if (egyptPod && !f.acid_no) warnings.push('Discharge port is in Egypt: a 19-digit Nafeza ACID is mandatory before loading.');
  if (egyptPod && !f.importer_tax) warnings.push('Importer tax number is missing for an Egyptian discharge.');
  if (expErr && (f.exporter_cc || f.exporter_vat)) warnings.push(expErr);
  if (!lines.some((l) => l.container_no) && f.delivery_status?.startsWith('FCL')) warnings.push('No container numbers yet: they can be added later from the booking.');

  const err = (k: string) => (showErrors ? errors[k] : '');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (Object.keys(errors).length) {
      setShowErrors(true);
      const first = Object.keys(errors)[0];
      document.getElementById(`blf-${first.replace(/\./g, '-')}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const used = lines.filter(isFilledLine);
    const legacy = legacyFromLines(used);
    onSubmit({
      ...f,
      ...legacy,
      containers: used,
      // Without line figures, keep the header weights typed by hand.
      gross_weight: hasLineWeights && totals.gross ? String(totals.gross) : f.gross_weight,
      net_weight: hasLineWeights && totals.net ? String(totals.net) : f.net_weight,
      cbm: hasLineWeights && totals.cbm ? String(totals.cbm) : f.cbm,
      packages: hasLineWeights && totals.packages ? legacy.packages : f.packages,
      originals: f.release_type === 'original' ? f.originals || '3' : '0',
    });
  };

  /* -------------------------------------------------------- UI helpers */
  const inp = (k: string, extra = '') =>
    `w-full px-2.5 py-1.5 rounded-lg border bg-[var(--sf)] text-[var(--ink)] text-xs focus:outline-none focus:border-[var(--ac)] ${
      err(k) ? 'border-[var(--rd)]' : 'border-[var(--ln)]'
    } ${extra}`;
  const partyBox = (props: {
    k: 'shipper' | 'consignee' | 'notify' | 'also_notify' | 'delivery_agent';
    label: string;
    req?: boolean;
    from?: 'customers' | 'agents';
    extra?: React.ReactNode;
    placeholder?: string;
  }) => (
    <div>
      <Label k={props.k} req={props.req}>
        {props.label}
      </Label>
      <textarea
        id={`blf-${props.k}`}
        rows={5}
        value={String(f[props.k] || '')}
        onChange={(e) => set(props.k, e.target.value.toUpperCase())}
        placeholder={props.placeholder || 'NAME\nADDRESS\nCITY, COUNTRY\nTAX ID / TEL / EMAIL'}
        className={inp(props.k, 'font-mono leading-snug resize-y min-h-[96px] uppercase')}
      />
      <ErrMsg msg={err(props.k)} />
      <div className="flex flex-wrap items-center gap-1.5 mt-1">
        {props.from && (
          <MasterSelect
            {...master}
            category={props.from}
            value=""
            emptyLabel={props.from === 'agents' ? 'Fill from agent…' : 'Fill from customer…'}
            onChange={(v, created) => v && set(props.k, lookupParty(props.from!, v, created as Record<string, unknown> | undefined))}
            className="px-2 py-1 rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] text-[11px] max-w-[190px]"
          />
        )}
        {props.extra}
      </div>
    </div>
  );

  const chip = 'px-2 py-1 rounded border border-[var(--ln)] text-[11px] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--ln)]/20 cursor-pointer';
  const cell = (i: number, k: string, extra = '') =>
    `w-full px-1.5 py-1 rounded border bg-[var(--sf)] text-[var(--ink)] text-xs ${lineErrors[`${i}.${k}`] ? 'border-[var(--rd)]' : 'border-[var(--ln)]'} ${extra}`;

  return (
    <form onSubmit={submit} className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4" noValidate>
      <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3 gap-3 flex-wrap">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] m-0">
            {editing ? `Edit Bill of Lading ${editing.no}` : 'Create Draft Bill of Lading'}
          </h3>
          <p className="m-0 mt-0.5 text-[11px] text-[var(--mut)]">
            Link a booking to pull parties, routing and its Containers &amp; VGM list, then complete the shipper's particulars.
          </p>
        </div>
        {editing && (
          <button type="button" onClick={onCancel} className="text-xs px-2.5 py-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]">
            Cancel edit
          </button>
        )}
      </div>

      {/* 1. Booking & B/L details */}
      <Section n={1} title="Booking and B/L details">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label k="branch_id">Branch</Label>
            <select id="blf-branch_id" value={f.branch_id || ''} onChange={(e) => set('branch_id', e.target.value)} className={inp('branch_id')}>
              {allowedBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} - {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <Label k="booking_id" hint="Pulls parties, routing and containers">
              Booking
            </Label>
            <div className="flex gap-1.5">
              <select
                id="blf-booking_id"
                value={f.booking_id || ''}
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) setF((p) => ({ ...p, booking_id: null, booking_no: '' }));
                  else pullFromBooking(id, !lines.some(isFilledLine));
                }}
                className={inp('booking_id')}
              >
                <option value="">No booking (manual B/L)</option>
                {bookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.no} · {b.customer} · {portName(b.pol)} → {portName(b.pod)}
                    {b.vgm?.containers?.length ? ` · ${b.vgm.containers.length} ctr` : ''}
                  </option>
                ))}
              </select>
              {f.booking_id && (
                <button type="button" onClick={() => pullFromBooking(f.booking_id!, true)} className={`${chip} whitespace-nowrap flex items-center gap-1`} title="Reload containers from the booking's Containers & VGM list">
                  <Download className="w-3 h-3" /> Pull containers
                </button>
              )}
            </div>
          </div>
          <div>
            <Label>B/L no.</Label>
            <input value={editing?.no || 'Assigned on save'} readOnly className={inp('', 'font-mono text-[var(--mut)]')} />
          </div>

          <div>
            <Label k="bl_category">B/L category</Label>
            <select id="blf-bl_category" value={f.bl_category || 'master'} onChange={(e) => set('bl_category', e.target.value as 'master' | 'house')} className={inp('bl_category')}>
              <option value="master">Master B/L (carrier)</option>
              <option value="house">House B/L (NVOCC / forwarder)</option>
            </select>
          </div>
          {f.bl_category === 'house' && (
            <div>
              <Label k="mbl_no" req>
                Master B/L no.
              </Label>
              <input id="blf-mbl_no" value={f.mbl_no || ''} onChange={(e) => set('mbl_no', e.target.value.toUpperCase())} className={inp('mbl_no', 'font-mono')} />
              <ErrMsg msg={err("mbl_no")} />
            </div>
          )}
          <div>
            <Label k="release_type">B/L type (release)</Label>
            <select
              id="blf-release_type"
              value={f.release_type || 'original'}
              onChange={(e) => {
                const v = e.target.value as BillOfLading['release_type'];
                setF((p) => ({ ...p, release_type: v, originals: v === 'original' ? p.originals && p.originals !== '0' ? p.originals : '3' : '0' }));
              }}
              className={inp('release_type')}
            >
              <option value="original">Original B/L (negotiable)</option>
              <option value="seaway_bill">Sea waybill (non-negotiable)</option>
              <option value="telex_release">Telex release (surrendered at origin)</option>
            </select>
          </div>
          <div>
            <Label k="originals">No. of originals</Label>
            <select
              id="blf-originals"
              value={f.release_type === 'original' ? f.originals || '3' : '0'}
              disabled={f.release_type !== 'original'}
              onChange={(e) => set('originals', e.target.value)}
              className={inp('originals')}
            >
              {['0', '1', '2', '3'].map((x) => (
                <option key={x} value={x}>
                  {['ZERO', 'ONE', 'TWO', 'THREE'][Number(x)]} ({x})
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label k="freight_terms">Freight terms</Label>
            <select id="blf-freight_terms" value={f.freight_terms || 'prepaid'} onChange={(e) => set('freight_terms', e.target.value as 'prepaid' | 'collect')} className={inp('freight_terms')}>
              <option value="prepaid">Prepaid</option>
              <option value="collect">Collect</option>
            </select>
          </div>
          <div>
            <Label k="payable_at" hint={f.payable_at ? '' : f.freight_terms === 'collect' ? 'Default: POD' : 'Default: POL'}>
              Freight payable at
            </Label>
            <input
              id="blf-payable_at"
              list="blf-places"
              value={f.payable_at || ''}
              onChange={(e) => set('payable_at', e.target.value)}
              placeholder={portName(f.freight_terms === 'collect' ? f.pod : f.pol)}
              className={inp('payable_at')}
            />
          </div>
          <div>
            <Label k="delivery_status">Service / movement</Label>
            <select id="blf-delivery_status" value={f.delivery_status || 'FCL/FCL CY/CY'} onChange={(e) => set('delivery_status', e.target.value)} className={inp('delivery_status')}>
              {MOVEMENTS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <Label k="export_refs">Export references</Label>
            <input id="blf-export_refs" value={f.export_refs || ''} onChange={(e) => set('export_refs', e.target.value)} className={inp('export_refs')} />
          </div>
          <div>
            <Label k="fwd_refs">Forwarding agent ref.</Label>
            <input id="blf-fwd_refs" value={f.fwd_refs || ''} onChange={(e) => set('fwd_refs', e.target.value)} className={inp('fwd_refs')} />
          </div>
        </div>
        {note && <div className="text-[11px] text-[var(--ok)]">{note}</div>}
      </Section>

      {/* 2. Parties */}
      <Section n={2} title="Parties" sub="Full name and address as they must appear on the B/L. Use one line per address line.">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {partyBox({ k: 'shipper', label: 'Shipper / exporter', req: true, from: 'customers' })}
          {partyBox({
            k: 'consignee',
            label: 'Consignee',
            req: true,
            from: 'customers',
            extra: (
              <button type="button" className={chip} onClick={() => set('consignee', 'TO ORDER')} title="Negotiable B/L made out to order">
                To order
              </button>
            ),
          })}
          {partyBox({
            k: 'notify',
            label: 'Notify party',
            from: 'customers',
            placeholder: 'Leave blank for SAME AS CONSIGNEE',
            extra: (
              <button type="button" className={chip} onClick={() => set('notify', 'SAME AS CONSIGNEE')}>
                Same as consignee
              </button>
            ),
          })}
          {partyBox({ k: 'also_notify', label: 'Also notify (second notify party)', from: 'customers', placeholder: 'Optional' })}
          {partyBox({ k: 'delivery_agent', label: 'Delivery agent at destination', from: 'agents', placeholder: 'Agent to contact for delivery / D.O.' })}
        </div>
      </Section>

      {/* 3. Routing */}
      <Section n={3} title="Routing and vessel">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label k="precarried">Pre-carriage by</Label>
            <input id="blf-precarried" value={f.precarried || ''} onChange={(e) => set('precarried', e.target.value)} placeholder="Truck / rail / feeder" className={inp('precarried')} />
          </div>
          <div>
            <Label k="place_receipt">Place of receipt</Label>
            <input id="blf-place_receipt" list="blf-places" value={f.place_receipt || ''} onChange={(e) => set('place_receipt', e.target.value)} placeholder={portName(f.pol)} className={inp('place_receipt')} />
          </div>
          <div>
            <Label k="pol">Port of loading</Label>
            <MasterSelect {...master} id="blf-pol" category="ports" value={f.pol || ''} onChange={(v) => set('pol', v)} className={inp('pol')} />
          </div>
          <div>
            <Label k="origin">Point and country of origin</Label>
            <input id="blf-origin" value={f.origin || ''} onChange={(e) => set('origin', e.target.value)} placeholder="e.g. EGYPT" className={inp('origin')} />
          </div>
          <div>
            <Label k="vessel">Ocean vessel</Label>
            <MasterSelect {...master} id="blf-vessel" category="vessels" value={f.vessel || ''} onChange={(v) => set('vessel', v)} className={inp('vessel')} />
          </div>
          <div>
            <Label k="voyage_no" req>
              Voyage no.
            </Label>
            <input id="blf-voyage_no" value={f.voyage_no || ''} onChange={(e) => set('voyage_no', e.target.value.toUpperCase())} className={inp('voyage_no', 'font-mono')} />
            <ErrMsg msg={err("voyage_no")} />
          </div>
          <div>
            <Label k="pod">Port of discharge</Label>
            <MasterSelect {...master} id="blf-pod" category="ports" value={f.pod || ''} onChange={(v) => set('pod', v)} className={inp('pod')} />
          </div>
          <div>
            <Label k="onward">Onward inland routing</Label>
            <input id="blf-onward" value={f.onward || ''} onChange={(e) => set('onward', e.target.value)} className={inp('onward')} />
          </div>
          <div>
            <Label k="place_delivery">Place of delivery</Label>
            <input id="blf-place_delivery" list="blf-places" value={f.place_delivery || ''} onChange={(e) => set('place_delivery', e.target.value)} placeholder={portName(f.pod)} className={inp('place_delivery')} />
          </div>
          <div>
            <Label k="final_dest" hint="Merchant's reference only">
              Final destination
            </Label>
            <input id="blf-final_dest" list="blf-places" value={f.final_dest || ''} onChange={(e) => set('final_dest', e.target.value)} className={inp('final_dest')} />
          </div>
        </div>
        <datalist id="blf-places">
          {PORTS_LIST.map((p) => (
            <option key={p} value={portName(p)} />
          ))}
        </datalist>
      </Section>

      {/* 4. Cargo */}
      <Section n={4} title="Cargo" sub="Particulars furnished by the shipper. Drag the corner of a box to enlarge it.">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div>
            <Label k="marks" hint="Printed on the packages">
              Marks and numbers
            </Label>
            <textarea
              id="blf-marks"
              rows={7}
              value={f.marks || ''}
              onChange={(e) => set('marks', e.target.value.toUpperCase())}
              placeholder="N/M"
              className={inp('marks', 'font-mono leading-snug resize-y min-h-[120px]')}
            />
          </div>
          <div className="lg:col-span-2">
            <Label k="cargo" req hint={`${(f.cargo || '').split('\n').length} line(s) · ${(f.cargo || '').length} characters`}>
              Description of goods
            </Label>
            <textarea
              id="blf-cargo"
              rows={7}
              value={f.cargo || ''}
              onChange={(e) => set('cargo', e.target.value)}
              placeholder={'e.g. 2,400 CARTONS FRESH VALENCIA ORANGES\nPACKED IN 15 KG CARTONS ON 20 PALLETS\nTEMPERATURE SET AT +4 °C, VENTILATION 25 CBM/H\nINVOICE NO. ... DATED ...'}
              className={inp('cargo', 'leading-relaxed resize-y min-h-[120px] max-h-[600px]')}
            />
            <ErrMsg msg={err("cargo")} />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label k="hs_code" hint="6 digits min.">
              HS code(s)
            </Label>
            <input id="blf-hs_code" value={f.hs_code || ''} onChange={(e) => set('hs_code', e.target.value)} placeholder="e.g. 080510" className={inp('hs_code', 'font-mono')} />
          </div>
          <div>
            <Label k="declared_value">Declared value (ad valorem)</Label>
            <input id="blf-declared_value" value={f.declared_value || ''} onChange={(e) => set('declared_value', e.target.value)} placeholder="NOT DECLARED" className={inp('declared_value')} />
          </div>
          <div>
            <Label k="dg">Dangerous goods (IMDG)</Label>
            <select id="blf-dg" value={f.dg || 'no'} onChange={(e) => set('dg', e.target.value as 'no' | 'yes')} className={inp('dg')}>
              <option value="no">No</option>
              <option value="yes">Yes, IMDG cargo</option>
            </select>
          </div>
        </div>
        {f.dg === 'yes' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3 rounded-lg border border-amber-500/40 bg-amber-500/5">
            <div>
              <Label k="un_no" req>
                UN number
              </Label>
              <input id="blf-un_no" value={f.un_no || ''} onChange={(e) => set('un_no', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1263" className={inp('un_no', 'font-mono')} />
              <ErrMsg msg={err("un_no")} />
            </div>
            <div className="lg:col-span-2">
              <Label k="psn">Proper shipping name</Label>
              <input id="blf-psn" value={f.psn || ''} onChange={(e) => set('psn', e.target.value.toUpperCase())} className={inp('psn')} />
            </div>
            <div>
              <Label k="imo_class" req>
                IMDG class
              </Label>
              <select id="blf-imo_class" value={f.imo_class || ''} onChange={(e) => set('imo_class', e.target.value)} className={inp('imo_class')}>
                <option value="">Select…</option>
                {f.imo_class && !IMDG_CLASSES.includes(f.imo_class) && <option value={f.imo_class}>{f.imo_class}</option>}
                {IMDG_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <ErrMsg msg={err("imo_class")} />
            </div>
            <div>
              <Label k="packing_group">Packing group</Label>
              <select id="blf-packing_group" value={f.packing_group || ''} onChange={(e) => set('packing_group', e.target.value)} className={inp('packing_group')}>
                <option value="">None</option>
                <option value="I">I (high danger)</option>
                <option value="II">II (medium)</option>
                <option value="III">III (low)</option>
              </select>
            </div>
            <div>
              <Label k="flash_point">Flash point (°C)</Label>
              <input id="blf-flash_point" value={f.flash_point || ''} onChange={(e) => set('flash_point', e.target.value)} className={inp('flash_point', 'font-mono')} />
            </div>
            <div>
              <Label k="marine_pollutant">Marine pollutant</Label>
              <select id="blf-marine_pollutant" value={f.marine_pollutant || 'no'} onChange={(e) => set('marine_pollutant', e.target.value as 'no' | 'yes')} className={inp('marine_pollutant')}>
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </div>
          </div>
        )}
      </Section>

      {/* 5. Containers */}
      <Section
        n={5}
        title="Containers"
        sub="One line per container. Container numbers are checked against ISO 6346. Totals feed the B/L's gross weight, net weight, CBM and packages."
        right={
          <div className="text-[11px] text-[var(--mut)] text-right">
            <b className="text-[var(--ink)]">{totals.count}</b> container(s) · <b className="text-[var(--ink)]">{totals.teu}</b> TEU
          </div>
        }
      >
        <div className="overflow-x-auto" id="blf-ctr">
          <table className="w-full text-xs border-collapse min-w-[1020px]">
            <thead>
              <tr className="text-[10px] uppercase text-[var(--mut)] border-b border-[var(--ln)]">
                <th className="py-1.5 px-1 text-left w-6">#</th>
                <th className="py-1.5 px-1 text-left">Container no.</th>
                <th className="py-1.5 px-1 text-left">Type</th>
                <th className="py-1.5 px-1 text-left">Seal no(s).</th>
                <th className="py-1.5 px-1 text-right">Packages</th>
                <th className="py-1.5 px-1 text-left">Kind</th>
                <th className="py-1.5 px-1 text-right">Gross kg</th>
                <th className="py-1.5 px-1 text-right">Net kg</th>
                <th className="py-1.5 px-1 text-right">CBM</th>
                <th className="py-1.5 px-1 text-right">Tare kg</th>
                <th className="py-1.5 px-1 text-right" title="Verified gross mass (SOLAS VI/2)">VGM kg</th>
                <th className="w-6" />
              </tr>
            </thead>
            <tbody>
              {lines.map((c, i) => {
                const le = (k: string) => (showErrors || (k === 'container_no' && c.container_no.length >= 11) ? lineErrors[`${i}.${k}`] : '');
                return (
                  <tr key={c.id} className="align-top">
                    <td className="py-1 px-1 pt-2 text-[var(--mut)] font-mono">{i + 1}</td>
                    <td className="py-1 px-1">
                      <input id={`blf-ctr-${i}-container_no`} value={c.container_no} maxLength={13} onChange={(e) => setLine(i, 'container_no', e.target.value)} placeholder="ABCU1234567" className={cell(i, 'container_no', 'font-mono min-w-[118px]')} />
                      {le('container_no') && <div className="text-[9px] text-[var(--rd)] leading-tight mt-0.5">{le('container_no')}</div>}
                    </td>
                    <td className="py-1 px-1">
                      <MasterSelect {...master} category="container_types" value={c.container_type} onChange={(v) => setLine(i, 'container_type', v)} emptyLabel="—" className={cell(i, 'container_type', 'min-w-[76px]')} />
                    </td>
                    <td className="py-1 px-1">
                      <input value={c.seal_no} onChange={(e) => setLine(i, 'seal_no', e.target.value.toUpperCase())} placeholder="Carrier / shipper / customs" className={cell(i, 'seal_no', 'font-mono min-w-[120px]')} />
                    </td>
                    <td className="py-1 px-1">
                      <input inputMode="numeric" value={c.packages} onChange={(e) => setLine(i, 'packages', e.target.value.replace(/[^\d]/g, ''))} className={cell(i, 'packages', 'font-mono text-right min-w-[64px]')} />
                    </td>
                    <td className="py-1 px-1">
                      <input list="blf-pkg-kinds" value={c.package_kind} onChange={(e) => setLine(i, 'package_kind', e.target.value.toUpperCase())} className={cell(i, 'package_kind', 'min-w-[84px]')} />
                    </td>
                    {(['gross_kg', 'net_kg', 'cbm', 'tare_kg', 'vgm_kg'] as const).map((k) => (
                      <td key={k} className="py-1 px-1">
                        <input inputMode="decimal" value={c[k] || ''} onChange={(e) => setLine(i, k, e.target.value.replace(/[^\d.]/g, ''))} className={cell(i, k, 'font-mono text-right min-w-[72px]')} />
                        {le(k) && <div className="text-[9px] text-[var(--rd)] leading-tight mt-0.5">{le(k)}</div>}
                      </td>
                    ))}
                    <td className="py-1 px-1">
                      <button type="button" onClick={() => removeLine(i)} className="p-1 mt-0.5 rounded border border-[var(--ln)] text-[var(--rd)] cursor-pointer" title="Remove container">
                        <X className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-[var(--ln)] font-semibold text-[var(--ink)]">
                <td colSpan={4} className="py-1.5 px-1 text-[var(--mut)]">
                  Totals
                </td>
                <td className="py-1.5 px-1 font-mono text-right">{fmt(totals.packages)}</td>
                <td className="py-1.5 px-1 text-[10px]">{totals.kind}</td>
                <td className="py-1.5 px-1 font-mono text-right">{fmt(totals.gross, 3)}</td>
                <td className="py-1.5 px-1 font-mono text-right">{fmt(totals.net, 3)}</td>
                <td className="py-1.5 px-1 font-mono text-right">{fmt(totals.cbm, 3)}</td>
                <td className="py-1.5 px-1 font-mono text-right">{fmt(totals.tare)}</td>
                <td className="py-1.5 px-1 font-mono text-right">{fmt(totals.vgm)}</td>
                <td />
              </tr>
            </tbody>
          </table>
          <datalist id="blf-pkg-kinds">
            {PACKAGE_KINDS.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={addLine} className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] text-xs font-semibold cursor-pointer hover:bg-[var(--ln)]/20">
            <Plus className="w-3.5 h-3.5" /> Add container
          </button>
          {f.booking_id && (
            <button type="button" onClick={() => pullFromBooking(f.booking_id!, true)} className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] text-xs font-semibold text-[var(--ac)] cursor-pointer hover:bg-[var(--ln)]/20">
              <Download className="w-3.5 h-3.5" /> Replace with booking's Containers &amp; VGM
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {(
            [
              ['packages', 'Total packages', hasLineWeights ? `${fmt(totals.packages)} ${totals.kind}`.trim() : String(f.packages ?? '')],
              ['gross_weight', 'Total gross weight (kg)', hasLineWeights ? String(totals.gross || '') : String(f.gross_weight ?? '')],
              ['net_weight', 'Total net weight (kg)', hasLineWeights ? String(totals.net || '') : String(f.net_weight ?? '')],
              ['cbm', 'Total measurement (CBM)', hasLineWeights ? String(totals.cbm || '') : String(f.cbm ?? '')],
            ] as const
          ).map(([k, label, val]) => (
            <div key={k}>
              <Label k={k} hint={hasLineWeights ? 'From container lines' : ''}>
                {label}
              </Label>
              <input
                id={`blf-${k}`}
                value={val}
                readOnly={hasLineWeights}
                onChange={(e) => set(k, e.target.value)}
                className={inp(k, `font-mono ${hasLineWeights ? 'bg-[var(--ln)]/15 text-[var(--mut)]' : ''}`)}
              />
              <ErrMsg msg={err(k)} />
            </div>
          ))}
        </div>
      </Section>

      {/* 6. Customs */}
      <Section n={6} title="Customs: Egypt (Nafeza ACID)" sub={egyptPod ? 'Discharge in Egypt: ACID, importer tax number and foreign exporter ID are mandatory (Nafeza / CargoX).' : 'Needed when the cargo is discharged in Egypt.'}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label k="acid_no" req={egyptPod} hint={`${(f.acid_no || '').length}/19`}>
              ACID no.
            </Label>
            <input id="blf-acid_no" inputMode="numeric" maxLength={19} value={f.acid_no || ''} onChange={(e) => set('acid_no', e.target.value.replace(/\D/g, ''))} placeholder="19-digit Nafeza ACID" className={inp('acid_no', 'font-mono')} />
            {(err('acid_no') || (f.acid_no && acidErr)) && <div className="text-[10px] text-[var(--rd)] mt-0.5">{acidErr}</div>}
          </div>
          <div>
            <Label k="importer_tax" req={egyptPod}>
              Importer tax no.
            </Label>
            <input id="blf-importer_tax" value={f.importer_tax || ''} onChange={(e) => set('importer_tax', e.target.value)} placeholder="9 digits" className={inp('importer_tax', 'font-mono')} />
            {f.importer_tax && taxErr && <div className="text-[10px] text-[var(--rd)] mt-0.5">{taxErr}</div>}
          </div>
          <div>
            <Label k="exporter_cc">Exporter country (ISO)</Label>
            <input id="blf-exporter_cc" maxLength={2} value={f.exporter_cc || ''} onChange={(e) => set('exporter_cc', e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} placeholder="e.g. ES" className={inp('exporter_cc', 'font-mono')} />
          </div>
          <div>
            <Label k="exporter_vat">Exporter registration / VAT no.</Label>
            <input id="blf-exporter_vat" value={f.exporter_vat || ''} onChange={(e) => set('exporter_vat', e.target.value.toUpperCase())} className={inp('exporter_vat', 'font-mono')} />
          </div>
        </div>
      </Section>

      {/* 7. Issue */}
      <Section n={7} title="Issue, on board and clauses">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label k="place_issue">Place of issue</Label>
            <input id="blf-place_issue" list="blf-places" value={f.place_issue || ''} onChange={(e) => set('place_issue', e.target.value)} placeholder={allowedBranches.find((b) => b.id === f.branch_id)?.city || portName(f.pol)} className={inp('place_issue')} />
          </div>
          <div>
            <Label k="issue_date" hint="dd/mm/yyyy">
              Date of issue
            </Label>
            <DateInput id="blf-issue_date" value={f.issue_date || ''} onChange={(e) => set('issue_date', e.target.value)} className={inp('issue_date')} />
          </div>
          <div>
            <Label k="on_board_date" hint="dd/mm/yyyy">
              Shipped on board date
            </Label>
            <DateInput id="blf-on_board_date" value={f.on_board_date || ''} onChange={(e) => set('on_board_date', e.target.value)} className={inp('on_board_date')} />
          </div>
          <div>
            <Label k="charges">Freight and charges</Label>
            <input id="blf-charges" value={f.charges || ''} onChange={(e) => set('charges', e.target.value)} placeholder="AS ARRANGED" className={inp('charges')} />
          </div>
        </div>
        <div>
          <Label k="clauses" hint="Printed under the description of goods">
            Clauses and remarks
          </Label>
          <textarea id="blf-clauses" rows={3} value={f.clauses || ''} onChange={(e) => set('clauses', e.target.value.toUpperCase())} className={inp('clauses', 'resize-y min-h-[64px]')} />
          <div className="flex flex-wrap gap-1.5 mt-1">
            {CLAUSES.map((c) => (
              <button key={c} type="button" className={chip} onClick={() => set('clauses', [f.clauses?.trim(), c].filter(Boolean).join('\n'))}>
                + {c}
              </button>
            ))}
          </div>
        </div>
      </Section>

      {(warnings.length > 0 || (showErrors && Object.keys(errors).length > 0)) && (
        <div className="space-y-1 text-[11px]">
          {showErrors && Object.keys(errors).length > 0 && (
            <div className="p-2 rounded-lg border border-[var(--rd)]/50 text-[var(--rd)]">
              Please fix {Object.keys(errors).length} field(s): {Array.from(new Set(Object.values(errors))).slice(0, 5).join(' · ')}
            </div>
          )}
          {warnings.map((w) => (
            <div key={w} className="flex items-center gap-1.5 text-amber-500">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {w}
            </div>
          ))}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ln)]">
        {editing && (
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-xl text-xs font-semibold border border-[var(--ln)] text-[var(--mut)]">
            Cancel
          </button>
        )}
        <button type="submit" className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer">
          {editing ? 'Save changes' : 'Create draft B/L'}
        </button>
      </div>
    </form>
  );
};
