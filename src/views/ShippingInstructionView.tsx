import { docBrand } from '../components/documents/docHeaders';
import { resolveDesignStore } from '../components/documents/invoiceDesign';
import React, { useMemo, useRef, useState } from 'react';
import { ShipERPDatabase, User, ShippingInstructionDoc, SiContainerLine, Booking } from '../types/erp';
import { legacyFromLines, linesFromBooking } from '../utils/blLines';
import { MasterSelect } from '../components/MasterForm';
import { seq, getBranchCode, logAudit, uid, nowIso, PORTS_LIST, VESSELS_LIST, IMDG_CLASSES } from '../services/db';
import { downloadShippingDocx, parseShippingDocx } from '../utils/docxHelper';
import {
  CONTAINER_COLUMNS,
  CONTAINER_TYPES,
  PACKAGE_KINDS,
  REEFER_TYPES,
  SI_FIELDS,
  SI_SECTIONS,
  SiData,
  SiDocType,
  SiFieldDef,
  emptyContainer,
  isFieldRequired,
  normalizeImported,
  num,
  validateSi,
} from '../utils/siFields';
import { downloadSiPdf, parseSiPdf } from '../utils/siPdf';
import {
  AlertTriangle,

  CheckCircle2,
  Edit3,
  FileDown,
  FileText,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate, isDayPast } from '../utils/dates';

interface ShippingInstructionViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  /** Kept for compatibility; SIs are now created against an existing booking. */
  onUseForBooking?: (si: Partial<ShippingInstructionDoc>) => void;
}

const inputCls =
  'w-full mt-1 px-2.5 py-1.5 rounded-lg border bg-[var(--sf)] text-[var(--ink)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--ac)]/30';

const docLabel = (t?: string) => (t === 'shipping_declaration' ? 'Shipping Declaration' : 'Shipping Instruction');

const makeDefaults = (docType: SiDocType, branchId: string): SiData => ({
  doc_type: docType,
  branch_id: branchId,
  bl_type: 'original',
  bl_originals: '3',
  marine_pollutant: 'no',
  containers: [emptyContainer(uid())],
});

/** Booking-stage particulars copied onto the SI (read-only on the SI screen). */
export function bookingToSi(b: Booking): SiData {
  return {
    booking_id: b.id,
    booking_no: b.no,
    branch_id: b.branch_id,
    service: b.service,
    customer: b.customer,
    requestor: b.requestor,
    service_contract: b.service_contract,
    edi_ref: b.edi_ref,
    po_no: b.po_no,
    freight_terms: b.freight_terms,
    payable_at: b.payable_at,
    place_origin: b.place_origin,
    pol: b.pol,
    pod: b.pod,
    final_dest: b.final_dest,
    transshipment_port: [b.tr1, b.tr2].filter(Boolean).join(' / '),
    vessel: b.vessel,
    voyage_no: b.voyage_no,
    etd: b.etd_pol,
    cargo_mode: b.cargo_mode,
    container_type: b.container_type,
    qty: b.qty,
    gate_in: b.gate_in,
    gate_contact: b.gate_contact,
    first_receiving: b.first_receiving,
    cutoff_dry: b.cutoff_dry,
    si_cutoff: b.si_cutoff,
    vgm_cutoff: b.vgm_cutoff,
  };
}

const normCtr = (v?: string) => String(v || '').replace(/[\s-]/g, '').toUpperCase();

/** Containers, seals and weights already recorded on the booking (Containers & VGM). */
export function bookingContainers(b: Booking): SiContainerLine[] {
  return (b.vgm?.containers || [])
    .filter((c) => c.container_no)
    .map((c) => ({
      id: uid(),
      container_no: c.container_no,
      container_type: c.container_type,
      seal_no: c.seal_no || '',
      packages: '',
      package_kind: '',
      cargo_weight_kg: c.cargo_weight_kg || '',
      tare_weight_kg: c.tare_weight_kg || '',
      cbm: '',
    }));
}

/** Documentation defaults taken from the booking when the SI field is still empty. */
function bookingDefaults(b: Booking, f: SiData): SiData {
  const hasLines = (f.containers || []).some((c) => c.container_no || c.seal_no || c.cargo_weight_kg);
  const fromBooking = bookingContainers(b);
  return {
    shipper_name: f.shipper_name || b.shipper_name || b.customer,
    consignee: f.consignee || b.consignee,
    notify_party: f.notify_party || b.notify_party,
    cargo_desc: f.cargo_desc || b.commodity,
    imo_class: f.imo_class || b.imo_class,
    temperature: f.temperature || b.reefer_temp,
    containers: hasLines
      ? f.containers
      : fromBooking.length
      ? fromBooking
      : Array.from({ length: b.cargo_mode === 'fcl' ? Math.max(1, b.qty || 1) : 1 }, () =>
          emptyContainer(uid(), b.container_type || '40HC')
        ),
  };
}

const fmtDt = (v?: string) => fmtDate(v);

export function bookingSummaryRows(d: SiData): Array<[string, string]> {
  return [
    ['Customer', String(d.customer || '')],
    ['Vessel / Voyage', [d.vessel, d.voyage_no].filter(Boolean).join(' / ')],
    ['Service', d.service === 'charter' ? 'Charter' : 'Liner'],
    ['Place of receipt', String(d.place_origin || '')],
    ['Port of loading', String(d.pol || '')],
    ['Port of discharge', String(d.pod || '')],
    ['Place of delivery', String(d.final_dest || '')],
    ['Transhipment', String(d.transshipment_port || '')],
    ['Equipment', d.cargo_mode === 'lcl' ? `LCL ${d.cbm || ''} CBM` : `${d.qty || ''} x ${d.container_type || ''}`],
    ['Freight', [d.freight_terms === 'collect' ? 'Collect' : d.freight_terms ? 'Prepaid' : '', d.payable_at].filter(Boolean).join(', payable at ')],
    ['ETD', fmtDt(d.etd)],
    ['SI cut-off', fmtDt(d.si_cutoff)],
    ['VGM cut-off', fmtDt(d.vgm_cutoff)],
  ];
}

/** Most frequent container type in the list. */
function dominantType(lines: SiContainerLine[], fallback: string) {
  const counts: Record<string, number> = {};
  lines.forEach((c) => {
    if (c.container_type) counts[c.container_type] = (counts[c.container_type] || 0) + 1;
  });
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || fallback;
}

const filledLines = (d: SiData) =>
  (d.containers || []).filter((c) => c.container_no || c.seal_no || c.cargo_weight_kg || c.packages);

export const ShippingInstructionView: React.FC<ShippingInstructionViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
}) => {
  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));
  const defaultBranch =
    allowedBranches.find((b) => b.id === selectedBranch)?.id || allowedBranches[0]?.id || '';

  const canWrite = user.role === 'admin' || user.role === 'ops';
  const savedList = db.shipping_instructions || [];

  const [form, setForm] = useState<SiData>(() => makeDefaults('shipping_instruction', defaultBranch));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [importedKeys, setImportedKeys] = useState<Set<string>>(new Set());
  const [importInfo, setImportInfo] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'complete' | 'used'>('all');
  const fileRef = useRef<HTMLInputElement>(null);
  const formTopRef = useRef<HTMLDivElement>(null);

  const docType = (form.doc_type || 'shipping_instruction') as SiDocType;
  const allowedBranchIds = new Set(allowedBranches.map((b) => b.id));
  const bookingOptions = db.bookings.filter(
    (b) => b.status !== 'cancelled' && (!b.branch_id || allowedBranchIds.has(b.branch_id))
  );
  const otherSiForBooking = (bookingId?: string) =>
    bookingId ? savedList.find((x) => x.booking_id === bookingId && x.id !== editingId) : undefined;

  const selectBooking = (id: string) => {
    const b = bookingOptions.find((x) => x.id === id);
    setForm((f) => {
      if (!b) return { ...f, booking_id: undefined, booking_no: '' };
      // Parties, cargo and containers default from the booking but stay editable for the B/L
      return { ...f, ...bookingToSi(b), ...bookingDefaults(b, f) };
    });
  };
  const validation = useMemo(() => validateSi(form), [form]);
  const errorCount = Object.keys(validation.errors).length;
  const pct = validation.requiredTotal
    ? Math.round((validation.requiredFilled / validation.requiredTotal) * 100)
    : 100;

  const set = (key: string, value: unknown) => setForm((f) => ({ ...f, [key]: value }));

  const setContainer = (idx: number, key: keyof SiContainerLine, value: string) =>
    setForm((f) => {
      const list = [...(f.containers || [])];
      list[idx] = { ...list[idx], [key]: value };
      return { ...f, containers: list };
    });

  const addContainer = () =>
    setForm((f) => {
      const list = f.containers || [];
      const last = list[list.length - 1];
      return {
        ...f,
        containers: [
          ...list,
          { ...emptyContainer(uid(), last?.container_type || '40HC'), package_kind: last?.package_kind || '' },
        ],
      };
    });

  const removeContainer = (idx: number) =>
    setForm((f) => ({ ...f, containers: (f.containers || []).filter((_, i) => i !== idx) }));

  // VGM is entered once on the booking (Containers & VGM); the SI only shows it.
  const bookingVgm = useMemo(() => {
    const bk = db.bookings.find((b) => b.id === form.booking_id);
    return new Map((bk?.vgm?.containers || []).filter((c) => c.container_no).map((c) => [normCtr(c.container_no), c.vgm_weight_kg]));
  }, [db.bookings, form.booking_id]);

  const ctrTotals = useMemo(() => {
    const lines = filledLines(form);
    const cargo = lines.reduce((s, c) => s + (num(c.cargo_weight_kg) || 0), 0);
    return {
      count: lines.length,
      pkgs: lines.reduce((s, c) => s + (num(c.packages) || 0), 0),
      cargo,
      vgm: lines.reduce((s, c) => s + (num(bookingVgm.get(normCtr(c.container_no)) || '') || 0), 0),
      cbm: lines.reduce((s, c) => s + (num(c.cbm) || 0), 0),
    };
  }, [form, bookingVgm]);

  const applyTotals = () =>
    setForm((f) => ({
      ...f,
      packages: ctrTotals.pkgs ? String(ctrTotals.pkgs) : f.packages,
      gross_weight: ctrTotals.cargo ? String(ctrTotals.cargo) : f.gross_weight,
      cbm: (ctrTotals.cbm ? Number(ctrTotals.cbm.toFixed(3)) : f.cbm) as number,
    }));

  const resetForm = (nextType: SiDocType = docType) => {
    setForm(makeDefaults(nextType, defaultBranch));
    setEditingId(null);
    setShowErrors(false);
    setImportedKeys(new Set());
    setImportInfo(null);
    setImportError(null);
  };

  // ------------------------------------------------------------------ payload
  const buildPayload = (no: string, status: ShippingInstructionDoc['status']): ShippingInstructionDoc => {
    const existing = savedList.find((x) => x.id === editingId);
    const lines = filledLines(form);
    const fallbackType = String(form.container_type || '40HC');
    const trimmed: Record<string, unknown> = {};
    Object.entries(form).forEach(([k, v]) => {
      trimmed[k] = typeof v === 'string' ? v.trim() : v;
    });
    return {
      ...(trimmed as Partial<ShippingInstructionDoc>),
      id: editingId || uid(),
      no,
      doc_type: docType,
      service: form.service === 'charter' ? 'charter' : 'liner',
      branch_id: form.branch_id || defaultBranch,
      customer: String(form.customer || form.shipper_name || '').trim(),
      shipper_name: String(form.shipper_name || form.customer || '').trim(),
      consignee: String(form.consignee || '').trim(),
      freight_terms: form.freight_terms === 'collect' ? 'collect' : 'prepaid',
      pol: String(form.pol || ''),
      pod: String(form.pod || ''),
      vessel: String(form.vessel || ''),
      voyage_no: String(form.voyage_no || '').trim(),
      cargo_mode: form.cargo_mode === 'lcl' ? 'lcl' : 'fcl',
      container_type: String(form.container_type || dominantType(lines, fallbackType)),
      qty: Number(form.qty) || lines.length || 1,
      cbm: num(form.cbm) || 0,
      imo_haz: form.imo_class ? lines.length || 1 : 0,
      reefer: lines.filter((c) => REEFER_TYPES.includes(c.container_type)).length,
      soc: num(form.soc) || 0,
      containers: (form.containers || []).filter((c) => c.container_no || c.seal_no || c.cargo_weight_kg || c.packages),
      status,
      booking_id: form.booking_id || existing?.booking_id,
      created_at: existing?.created_at || nowIso(),
      created_by: existing?.created_by || user.email,
      updated_at: nowIso(),
    } as ShippingInstructionDoc;
  };

  const persist = (status: ShippingInstructionDoc['status']): ShippingInstructionDoc => {
    const existing = savedList.find((x) => x.id === editingId);
    const bCode = getBranchCode(db, form.branch_id || defaultBranch);
    const no = existing?.no || seq(db, docType === 'shipping_declaration' ? 'SD' : 'SI', bCode);
    const finalStatus = existing?.status === 'used' ? 'used' : status;
    const payload = buildPayload(no, finalStatus);
    const nextList = editingId
      ? savedList.map((x) => (x.id === editingId ? payload : x))
      : [payload, ...savedList];
    logAudit(db, 'si.saved', `${no} (${docType}, ${finalStatus})`, user.email);
    let bookings = db.bookings;
    let bls = db.bls;
    if (payload.booking_id && status === 'complete') {
      const pk = [payload.packages, payload.package_kind].filter(Boolean).join(' ');
      const lines = payload.containers || [];
      bookings = db.bookings.map((b) =>
        b.id === payload.booking_id
          ? {
              ...b,
              shipper_name: payload.shipper_name,
              consignee: payload.consignee,
              notify_party: payload.notify_party,
              cargo_desc: payload.cargo_desc,
              packages: pk,
              hs_code: payload.hs_code,
              gross_weight: payload.gross_weight,
              net_weight: payload.net_weight,
              imo_class: payload.imo_class || b.imo_class,
              si_doc: { name: no, doc_type: docType, uploaded_at: nowIso(), si_id: payload.id },
            }
          : b
      );
      const bkg = bookings.find((b) => b.id === payload.booking_id);
      bls = db.bls.map((l) => {
        if (l.booking_id !== payload.booking_id || l.status !== 'draft' || !bkg) return l;
        const equip = bkg.cargo_mode === 'fcl' ? `${bkg.qty} x ${bkg.container_type}` : `${bkg.cbm} CBM LCL`;
        const blType = ['original', 'telex_release', 'seaway_bill'].includes(String(payload.bl_type))
          ? (payload.bl_type as 'original' | 'telex_release' | 'seaway_bill')
          : l.bl_type;
        return {
          ...l,
          shipper: payload.shipper_name || l.shipper,
          consignee: payload.consignee || l.consignee,
          notify: payload.notify_party || l.notify,
          cargo: payload.cargo_desc ? `${equip} - ${payload.cargo_desc}` : l.cargo,
          packages: pk || l.packages,
          hs_code: payload.hs_code || l.hs_code,
          gross_weight: payload.gross_weight || l.gross_weight,
          net_weight: payload.net_weight || l.net_weight,
          container_no: lines.map((c) => c.container_no).filter(Boolean).join(', ') || l.container_no,
          seal_no: lines.map((c) => c.seal_no).filter(Boolean).join(', ') || l.seal_no,
          // Container lines on the draft B/L follow the SI (merged with the booking's VGM list).
          ...(lines.length ? legacyFromLines(linesFromBooking(bkg, payload)) : {}),
          bl_type: blType,
        };
      });
    }
    onSaveDb({ ...db, bookings, bls, shipping_instructions: nextList });
    setEditingId(payload.id);
    setForm((f) => ({ ...f, no }));
    return payload;
  };

  const scrollToFirstError = () => {
    const first = Object.keys(validation.errors)[0];
    if (!first) return;
    const id = first.startsWith('ctr.') ? `si-${first.replace(/\./g, '-')}` : first === 'containers' ? 'si-containers' : `si-f-${first}`;
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    (el as HTMLInputElement | null)?.focus?.();
  };

  const handleSaveDraft = () => {
    if (!form.booking_id && !String(form.shipper_name || '').trim()) {
      setShowErrors(true);
      setImportError('Select the booking or enter the shipper name to save a draft.');
      return;
    }
    setImportError(null);
    const p = persist('draft');
    onNotify?.(`${p.no} saved as draft (${errorCount} mandatory item(s) still missing).`);
  };

  const handleSaveComplete = (e?: React.FormEvent) => {
    e?.preventDefault();
    setShowErrors(true);
    if (errorCount > 0) {
      onNotify?.(`Cannot save: ${errorCount} mandatory / invalid field(s).`);
      setTimeout(scrollToFirstError, 50);
      return;
    }
    const p = persist('complete');
    setShowErrors(false);
    onNotify?.(`${p.no} saved and validated.`);
  };

  // ------------------------------------------------------------------ import
  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportInfo(null);
    setBusy(true);
    try {
      let fields: SiData;
      let kind: 'pdf' | 'docx';
      let extra = '';
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
        const parsed = await parseSiPdf(file);
        fields = parsed.fields;
        kind = 'pdf';
        if (parsed.containerCount) extra = ` + ${parsed.containerCount} container(s)`;
      } else if (/\.docx$/i.test(file.name)) {
        const parsed = await parseShippingDocx(file);
        if (!parsed.matchedKeys.length) throw new Error('No Shipping Instruction fields were recognised in this .docx file.');
        fields = {
          ...normalizeImported(parsed.fields as Record<string, string>),
          doc_type: parsed.docType,
        };
        kind = 'docx';
      } else {
        throw new Error('Unsupported file. Upload the customer PDF form (.pdf) or a .docx SI.');
      }

      const keys = Object.keys(fields).filter((k) => {
        const v = (fields as Record<string, unknown>)[k];
        return k !== 'doc_type' && k !== 'containers' && v !== '' && v != null && v !== false;
      });
      const bkNo = String(fields.booking_no || '').trim().toUpperCase().replace(/\s+/g, '');
      const linked = bkNo ? bookingOptions.find((b) => b.no.toUpperCase() === bkNo) : undefined;
      setForm((prev) => {
        const base = editingId ? prev : makeDefaults((fields.doc_type as SiDocType) || docType, defaultBranch);
        const merged: SiData = {
          ...base,
          ...fields,
          containers: fields.containers?.length ? fields.containers : base.containers,
          source_kind: kind,
          source_file: file.name,
        };
        if (linked) return { ...merged, ...bookingToSi(linked), ...bookingDefaults(linked, merged) };
        // Unknown booking number: keep what was typed so the user can see it, but unlink
        return bkNo ? { ...merged, booking_id: undefined } : merged;
      });
      if (bkNo && !linked) {
        setImportError(`Booking "${fields.booking_no}" from the customer file was not found. Select the correct booking below.`);
      }
      setImportedKeys(new Set(keys));
      setShowErrors(true);
      setImportInfo(
        `Imported ${keys.length} field(s)${extra} from "${file.name}" (${docLabel(fields.doc_type)}). Complete the fields highlighted in red, then save.`
      );
      onNotify?.(`Loaded ${keys.length} fields from ${file.name}`);
      setTimeout(() => formTopRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to read the file.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // ------------------------------------------------------------------ export
  const brandName = resolveDesignStore(db).company?.name || db.brand?.name || 'ShipERP Lines Ltd.';
  const pdfHeader = (t: SiDocType) => {
    const b = docBrand(db, t === 'shipping_declaration' ? 'sd' : 'si');
    return { logo: b.logo, showLogo: b.show_doc_logo, logoH: b.logo_h, lines: b.lines };
  };

  const runPdf = async (work: () => Promise<'saved' | 'declined'>, okMsg: string) => {
    try {
      const res = await work();
      onNotify?.(res === 'saved' ? okMsg : 'Download cancelled.');
    } catch (err) {
      console.error(err);
      setImportError(`Could not create the PDF: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleBlankPdf = (t: SiDocType) =>
    runPdf(
      () =>
        downloadSiPdf(
          { docType: t, companyName: brandName, header: pdfHeader(t) },
          t === 'shipping_declaration' ? 'Shipping_Declaration_Form.pdf' : 'Shipping_Instruction_Form.pdf'
        ),
      'Blank PDF form downloaded. Send it to the customer to fill in.'
    );

  const handleFilledPdf = (item?: ShippingInstructionDoc) => {
    const data = item || buildPayload(String(form.no || 'DRAFT'), 'draft');
    return runPdf(
      () =>
        downloadSiPdf(
          { docType: data.doc_type, companyName: brandName, header: pdfHeader(data.doc_type), data, bookingSummary: bookingSummaryRows(data) },
          `${data.doc_type === 'shipping_declaration' ? 'Shipping_Declaration' : 'Shipping_Instruction'}_${data.no || 'DRAFT'}.pdf`
        ),
      'PDF downloaded.'
    );
  };

  const handleLoad = (item: ShippingInstructionDoc) => {
    setEditingId(item.id);
    setForm({
      ...makeDefaults(item.doc_type, item.branch_id || defaultBranch),
      ...item,
      bl_type: item.bl_type || 'original',
      containers: item.containers?.length ? item.containers : [emptyContainer(uid(), item.container_type || '40HC')],
    });
    setImportedKeys(new Set());
    setImportInfo(null);
    setImportError(null);
    setShowErrors(item.status !== 'draft');
    setTimeout(() => formTopRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const handleDelete = (id: string) => {
    const item = savedList.find((x) => x.id === id);
    onSaveDb({ ...db, shipping_instructions: savedList.filter((x) => x.id !== id) });
    if (item) logAudit(db, 'si.deleted', item.no, user.email);
    if (editingId === id) resetForm();
    setConfirmDeleteId(null);
    onNotify?.('Shipping Instruction removed.');
  };

  // ------------------------------------------------------------------ rendering helpers
  const err = (key: string) => (showErrors ? validation.errors[key] : undefined);
  const masterProps = { db, user, onSaveDb, onNotify };

  const renderInput = (f: SiFieldDef) => {
    const key = String(f.key);
    const v = (form as Record<string, unknown>)[key];
    const value = v == null ? '' : String(v);
    const e = err(key);
    const cls = `${inputCls} ${e ? 'border-[var(--rd)]' : importedKeys.has(key) ? 'border-[var(--ok)]' : 'border-[var(--ln)]'}`;
    const id = `si-f-${key}`;
    const onChange = (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      set(key, ev.target.value);

    const listSelect = (list: string[]) => (
      <select id={id} value={value} onChange={onChange} className={cls}>
        <option value="">— Select —</option>
        {value && !list.includes(value) && <option value={value}>{value} (imported)</option>}
        {list.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>
    );

    switch (f.kind) {
      case 'textarea':
        return <textarea id={id} rows={2} value={value} onChange={onChange} className={cls} placeholder={f.placeholder} />;
      case 'select':
        return (
          <select id={id} value={value} onChange={onChange} className={cls}>
            <option value="">— Select —</option>
            {value && !(f.options || []).some((o) => o.value === value) && <option value={value}>{value} (imported)</option>}
            {(f.options || []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
      case 'port':
        return <MasterSelect {...masterProps} id={id} category="ports" value={value} onChange={(v) => set(key, v)} emptyLabel="— Select —" className={cls} />;
      case 'vessel':
        return <MasterSelect {...masterProps} id={id} category="vessels" value={value} onChange={(v) => set(key, v)} emptyLabel="— Select —" className={cls} />;
      case 'imo':
        return (
          <select id={id} value={value} onChange={onChange} className={cls}>
            <option value="">Non-hazardous</option>
            {value && !IMDG_CLASSES.includes(value) && <option value={value}>{value} (imported)</option>}
            {IMDG_CLASSES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        );
      case 'date':
        return <DateInput id={id} value={value} onChange={(e) => set(key, e.target.value)} className={cls} />;
      case 'datetime':
        return <DateInput id={id} value={value} onChange={(e) => set(key, e.target.value)} className={cls} />;
      case 'number':
        return (
          <input id={id} type="text" inputMode="decimal" value={value} onChange={onChange} className={`${cls} font-mono`} placeholder={f.placeholder} />
        );
      case 'checkbox':
        return null;
      default:
        return <input id={id} type="text" value={value} onChange={onChange} className={cls} placeholder={f.placeholder} />;
    }
  };

  const renderField = (f: SiFieldDef) => {
    const key = String(f.key);
    const required = isFieldRequired(f, form);
    const e = err(key);
    const span = f.span === 4 ? 'md:col-span-4 sm:col-span-2' : f.span === 2 ? 'sm:col-span-2' : '';
    if (f.kind === 'checkbox') {
      return (
        <label key={key} className={`flex items-start gap-2 text-xs ${span} ${e ? 'text-[var(--rd)]' : 'text-[var(--ink)]'}`}>
          <input
            id={`si-f-${key}`}
            type="checkbox"
            checked={!!(form as Record<string, unknown>)[key]}
            onChange={(ev) => set(key, ev.target.checked)}
            className="mt-0.5"
          />
          <span>
            {f.label}
            {required && <span className="text-[var(--rd)] font-bold"> *</span>}
            {e && <span className="block text-[10px] font-semibold">{e}</span>}
          </span>
        </label>
      );
    }
    return (
      <label key={key} className={`flex flex-col text-[11px] font-semibold text-[var(--mut)] ${span}`}>
        <span>
          {f.label.replace(' (DD/MM/YYYY)', '')}
          {required && <span className="text-[var(--rd)] font-bold"> *</span>}
        </span>
        <span className="block mt-auto">
          {renderInput(f)}
          <span className={`block mt-0.5 min-h-[14px] text-[10px] ${e ? 'text-[var(--rd)]' : 'text-[var(--ok)]'}`}>
            {e || (importedKeys.has(key) ? 'From customer file' : '')}
          </span>
        </span>
      </label>
    );
  };

  const renderContainers = () => {
    const lines = form.containers || [];
    const blockErr = err('containers');
    return (
      <div id="si-containers" className="space-y-2">
        {blockErr && <div className="text-[11px] text-[var(--rd)] font-semibold">{blockErr}</div>}
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[860px]">
            <thead>
              <tr className="text-[10px] uppercase text-[var(--mut)] border-b border-[var(--ln)]">
                <th className="py-1.5 px-1 text-left w-6">#</th>
                {CONTAINER_COLUMNS.map((c) => (
                  <th key={c.key} className="py-1.5 px-1 text-left">
                    {c.label}
                    {['container_no', 'container_type', 'seal_no', 'cargo_weight_kg'].includes(c.key) && (
                      <span className="text-[var(--rd)]"> *</span>
                    )}
                  </th>
                ))}
                <th className="py-1.5 px-1 text-right" title="From the booking's Containers & VGM">VGM KG (booking)</th>
                <th className="w-6" />
              </tr>
            </thead>
            <tbody>
              {lines.map((c, i) => {
                const vgm = num(bookingVgm.get(normCtr(c.container_no)) || '') || 0;
                return (
                  <tr key={c.id} className="align-top">
                    <td className="py-1 px-1 text-[var(--mut)] font-mono">{i + 1}</td>
                    {CONTAINER_COLUMNS.map((col) => {
                      const ek = `ctr.${i}.${col.key}`;
                      const e = err(ek);
                      const cls = `${inputCls} mt-0 ${e ? 'border-[var(--rd)]' : 'border-[var(--ln)]'} ${
                        ['container_no', 'seal_no', 'cargo_weight_kg', 'packages', 'cbm'].includes(col.key) ? 'font-mono' : ''
                      }`;
                      const id = `si-ctr-${i}-${col.key}`;
                      const val = String(c[col.key] ?? '');
                      return (
                        <td key={col.key} className="py-1 px-1">
                          {col.key === 'container_type' ? (
                            <MasterSelect
                              {...masterProps}
                              id={id}
                              category="container_types"
                              value={val}
                              onChange={(v) => setContainer(i, col.key, v)}
                              emptyLabel="—"
                              className={`${cls} min-w-[76px]`}
                            />
                          ) : col.key === 'package_kind' ? (
                            <>
                              <input id={id} list="si-pkg-kinds" value={val} onChange={(ev) => setContainer(i, col.key, ev.target.value.toUpperCase())} className={cls} />
                            </>
                          ) : col.key === 'container_no' ? (
                            <input
                              id={id}
                              list="si-ctr-register"
                              placeholder="Search register"
                              value={val}
                              onChange={(ev) => {
                                const v = ev.target.value.toUpperCase();
                                setContainer(i, col.key, v);
                                const hit = ((db.m?.containers as any[]) || []).find((x) => String(x.no).toUpperCase() === v);
                                if (hit?.type && !c.container_type) setContainer(i, 'container_type' as any, hit.type);
                              }}
                              className={cls}
                            />
                          ) : (
                            <input
                              id={id}
                              value={val}
                              onChange={(ev) =>
                                setContainer(
                                  i,
                                  col.key,
                                  col.key === 'container_no' || col.key === 'seal_no' ? ev.target.value.toUpperCase() : ev.target.value
                                )
                              }
                              placeholder={col.key === 'container_no' ? 'ABCU1234567' : ''}
                              className={cls}
                            />
                          )}
                          {e && <div className="text-[9px] text-[var(--rd)] leading-tight mt-0.5">{e}</div>}
                        </td>
                      );
                    })}
                    <td className="py-1 px-1 text-right font-mono pt-2.5">{vgm ? vgm.toLocaleString() : '—'}</td>
                    <td className="py-1 px-1">
                      <button
                        type="button"
                        onClick={() => removeContainer(i)}
                        className="p-1 mt-1 rounded border border-[var(--ln)] text-[var(--rd)] cursor-pointer"
                        title="Remove container"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-[var(--ln)] font-semibold text-[var(--ink)]">
                <td colSpan={4} className="py-1.5 px-1 text-[var(--mut)]">
                  Totals: {ctrTotals.count} container(s)
                </td>
                <td className="py-1.5 px-1 font-mono">{ctrTotals.pkgs || ''}</td>
                <td />
                <td className="py-1.5 px-1 font-mono">{ctrTotals.cargo ? ctrTotals.cargo.toLocaleString() : ''}</td>
                <td className="py-1.5 px-1 font-mono">{ctrTotals.cbm ? ctrTotals.cbm.toFixed(2) : ''}</td>
                <td className="py-1.5 px-1 font-mono text-right">{ctrTotals.vgm ? ctrTotals.vgm.toLocaleString() : ''}</td>
                <td />
              </tr>
            </tbody>
          </table>
          <datalist id="si-ctr-register">
            {((db.m?.containers as any[]) || []).map((x) => (
              <option key={x.id || x.no} value={String(x.no).toUpperCase()}>{x.type || ''}</option>
            ))}
          </datalist>
          <datalist id="si-pkg-kinds">
            {PACKAGE_KINDS.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={addContainer} className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] text-xs font-semibold cursor-pointer hover:bg-[var(--ln)]/20">
            <Plus className="w-3.5 h-3.5" /> Add container
          </button>
          {ctrTotals.count > 0 && (
            <button type="button" onClick={applyTotals} className="px-3 py-1.5 rounded-lg border border-[var(--ln)] text-xs font-semibold text-[var(--ac)] cursor-pointer hover:bg-[var(--ln)]/20">
              Copy totals to cargo particulars
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderBooking = (fields: SiFieldDef[]) => {
    const e = err('booking_no');
    const dup = otherSiForBooking(form.booking_id);
    const late = isDayPast(form.si_cutoff ? String(form.si_cutoff) : '');
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          <label className="flex flex-col text-[11px] font-semibold text-[var(--mut)] sm:col-span-2">
            <span>
              Booking No.<span className="text-[var(--rd)] font-bold"> *</span>
            </span>
            <select
              id="si-f-booking_no"
              value={String(form.booking_id || '')}
              onChange={(ev) => selectBooking(ev.target.value)}
              className={`${inputCls} ${e ? 'border-[var(--rd)]' : form.booking_id ? 'border-[var(--ok)]' : 'border-[var(--ln)]'}`}
            >
              <option value="">
                {form.booking_no && !form.booking_id ? `"${form.booking_no}" not found: select booking` : '— Select booking —'}
              </option>
              {bookingOptions.map((b) => {
                const si = otherSiForBooking(b.id);
                return (
                  <option key={b.id} value={b.id}>
                    {b.no} · {b.customer} · {b.vessel} / {b.voyage_no} · {b.pol.slice(0, 5)} → {b.pod.slice(0, 5)}
                    {b.status === 'requested' ? ' (pending approval)' : ''}
                    {si ? ` · has ${si.no}` : ''}
                  </option>
                );
              })}
            </select>
            <span className="block mt-0.5 min-h-[14px] text-[10px] text-[var(--rd)]">{e || ''}</span>
          </label>
          {fields.filter((f) => f.key !== 'booking_no').map(renderField)}
        </div>
        {form.booking_id ? (
          <div className="rounded-xl border border-[var(--ln)] bg-[var(--bg)] p-3 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--mut)]">
              From booking {form.booking_no} (edit these on the Booking screen)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-2 text-xs">
              {bookingSummaryRows(form).map(([k, v]) => (
                <div key={k}>
                  <div className="text-[10px] text-[var(--mut)]">{k}</div>
                  <div className="font-semibold text-[var(--ink)] truncate">{v || '—'}</div>
                </div>
              ))}
            </div>
            {dup && (
              <div className="text-[11px] text-[var(--ac2)] font-semibold">
                {dup.no} is already linked to this booking. Edit that one instead unless this is an amendment.
              </div>
            )}
            {late && (
              <div className="text-[11px] text-[var(--rd)] font-semibold">SI cut-off has passed for this booking.</div>
            )}
          </div>
        ) : (
          <div className="text-[11px] text-[var(--mut)]">
            Vessel, voyage, ports, equipment, freight terms and cut-offs are taken from the booking. Create the booking first on the Bookings screen.
          </div>
        )}
      </div>
    );
  };

  // ------------------------------------------------------------------ list
  const filteredList = savedList.filter((x) => {
    if (statusFilter !== 'all' && x.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [x.no, x.booking_no, x.customer, x.shipper_name, x.consignee, x.vessel, x.voyage_no, x.customs_decl_no, ...(x.containers || []).map((c) => c.container_no)]
      .filter(Boolean)
      .some((s) => String(s).toLowerCase().includes(q));
  });

  const statusBadge = (s: ShippingInstructionDoc['status']) => {
    const map: Record<string, string> = {
      draft: 'bg-amber-500/15 text-amber-600 border-amber-500/30',
      complete: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30',
      used: 'bg-sky-500/15 text-sky-600 border-sky-500/30',
    };
    const label: Record<string, string> = { draft: 'Draft', complete: 'Complete', used: 'Booked' };
    return <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${map[s] || ''}`}>{label[s] || s}</span>;
  };

  const stepCls = 'flex items-start gap-2 p-3 rounded-xl border border-[var(--ln)] bg-[var(--bg)] text-[11px]';

  return (
    <div className="space-y-6">
      {/* Header & workflow */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
              <FileText className="w-5 h-5 text-[var(--ac)]" />
              Export Shipping Instruction / Shipping Declaration
            </h3>
            <p className="text-xs text-[var(--mut)] mt-1 m-0">
              Send the blank form to the customer, upload the completed file, then complete the mandatory fields.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleBlankPdf('shipping_instruction')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/20 cursor-pointer"
            >
              <FileDown className="w-4 h-4" /> Blank SI form (PDF)
            </button>
            <button
              type="button"
              onClick={() => handleBlankPdf('shipping_declaration')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/20 cursor-pointer"
            >
              <FileDown className="w-4 h-4" /> Blank Declaration form (PDF)
            </button>
            {canWrite && (
              <>
                <input ref={fileRef} type="file" accept=".pdf,.docx,application/pdf" onChange={handleUpload} className="hidden" />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] shadow-sm cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" /> {busy ? 'Reading…' : 'Upload customer form (PDF)'}
                </button>
              </>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {[
            ['1', 'Create the booking, then send the blank PDF form to the customer'],
            ['2', 'Customer fills it electronically and returns it'],
            ['3', 'Upload the PDF: data is extracted and linked to the booking'],
            ['4', 'Complete mandatory fields and save: booking and draft B/L are updated'],
          ].map(([n, en]) => (
            <div key={n} className={stepCls}>
              <span className="w-5 h-5 shrink-0 rounded-full bg-[var(--ac)] text-[var(--onac)] flex items-center justify-center text-[10px] font-bold">{n}</span>
              <span>
                <span className="block font-semibold text-[var(--ink)]">{en}</span>
              </span>
            </div>
          ))}
        </div>
        {importInfo && (
          <div className="flex items-start gap-2 p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs text-[var(--ink)]">
            <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0" />
            <span className="flex-1">{importInfo}</span>
            <button type="button" onClick={() => setImportInfo(null)} className="cursor-pointer text-[var(--mut)]">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {importError && (
          <div className="flex items-start gap-2 p-3 rounded-xl border border-[var(--rd)]/40 bg-[var(--rd)]/10 text-xs text-[var(--ink)]">
            <AlertTriangle className="w-4 h-4 text-[var(--rd)] shrink-0" />
            <span className="flex-1">{importError}</span>
            <button type="button" onClick={() => setImportError(null)} className="cursor-pointer text-[var(--mut)]">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Form */}
      {canWrite && (
        <form onSubmit={handleSaveComplete} className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
          <div ref={formTopRef} className="sticky top-0 z-10 p-4 border-b border-[var(--ln)] bg-[var(--sf)] rounded-t-2xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex rounded-xl border border-[var(--ln)] overflow-hidden text-xs font-bold">
                  {(['shipping_instruction', 'shipping_declaration'] as SiDocType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => set('doc_type', t)}
                      className={`px-4 py-1.5 cursor-pointer ${docType === t ? 'bg-[var(--ac)] text-[var(--onac)]' : 'bg-[var(--bg)] text-[var(--mut)]'}`}
                    >
                      {t === 'shipping_instruction' ? 'Shipping Instruction (SI)' : 'Shipping Declaration'}
                    </button>
                  ))}
                </div>
                <select
                  value={String(form.branch_id || '')}
                  onChange={(e) => set('branch_id', e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] text-xs"
                  title="Operating branch"
                >
                  {allowedBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} - {b.name}
                    </option>
                  ))}
                </select>
                <span className="text-xs font-mono font-bold text-[var(--ac)]">
                  {editingId ? form.no : 'New'}
                  {form.source_file && <span className="ml-2 font-sans font-normal text-[var(--mut)]">from {form.source_file}</span>}
                </span>
              </div>
              <button
                type="button"
                onClick={() => resetForm()}
                className="text-xs px-3 py-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer"
              >
                {editingId ? 'Close / New' : 'Clear form'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[180px]">
                <div className="flex justify-between text-[10px] font-semibold text-[var(--mut)] mb-1">
                  <span>
                    Mandatory fields: {validation.requiredFilled}/{validation.requiredTotal}
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--ln)] overflow-hidden">
                  <div className={`h-full ${errorCount ? 'bg-[var(--ac2)]' : 'bg-[var(--ok)]'}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
              {showErrors && errorCount > 0 && (
                <button type="button" onClick={scrollToFirstError} className="flex items-center gap-1 text-[11px] font-semibold text-[var(--rd)] cursor-pointer">
                  <AlertTriangle className="w-3.5 h-3.5" /> {errorCount} issue(s): go to first
                </button>
              )}
              {!errorCount && (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--ok)]">
                  <CheckCircle2 className="w-3.5 h-3.5" /> All mandatory data valid
                </span>
              )}
            </div>
            {validation.warnings.length > 0 && (
              <ul className="m-0 pl-4 text-[11px] text-[var(--ac2)] list-disc">
                {validation.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="p-6 space-y-6">
            {SI_SECTIONS.map((sec, idx) => {
              const fields = SI_FIELDS.filter((f) => f.section === sec.id);
              return (
                <section key={sec.id} className={`space-y-3 ${idx ? 'pt-5 border-t border-[var(--ln)]' : ''}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ac)]">
                      {idx + 1}. {sec.title}
                    </div>
                  </div>
                  {sec.id === 'containers' ? (
                    renderContainers()
                  ) : sec.id === 'booking' ? (
                    renderBooking(fields)
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">{fields.map(renderField)}</div>
                  )}
                </section>
              );
            })}
          </div>

          <div className="flex flex-wrap justify-end gap-2 p-4 border-t border-[var(--ln)]">
            <button
              type="button"
              onClick={() => handleFilledPdf()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/20 cursor-pointer"
            >
              <FileDown className="w-4 h-4" /> Export PDF
            </button>
            <button
              type="button"
              onClick={handleSaveDraft}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border border-[var(--ln)] text-[var(--mut)] hover:bg-[var(--ln)]/20 cursor-pointer"
            >
              <Save className="w-4 h-4" /> Save draft
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border border-[var(--ac)] text-[var(--ac)] hover:bg-[var(--ac)]/10 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> Validate &amp; save
            </button>
          </div>
        </form>
      )}

      {/* Saved list */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">
            Saved Shipping Instructions &amp; Declarations ({savedList.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref, shipper, container, declaration…"
              className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] text-xs w-64"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] text-xs"
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="complete">Complete</option>
              <option value="used">Booked</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2 px-3">Ref No.</th>
                <th className="py-2 px-3">Type / Status</th>
                <th className="py-2 px-3">Shipper &rarr; Consignee</th>
                <th className="py-2 px-3">Route &amp; Vessel</th>
                <th className="py-2 px-3">Cargo &amp; Containers</th>
                <th className="py-2 px-3">Customs</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {filteredList.map((item) => {
                const v = validateSi(item);
                const p = v.requiredTotal ? Math.round((v.requiredFilled / v.requiredTotal) * 100) : 100;
                const ctrs = item.containers || [];
                return (
                  <tr key={item.id} className={`hover:bg-[var(--ln)]/15 ${editingId === item.id ? 'bg-[var(--ac)]/5' : ''}`}>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">
                      {item.no}
                      <div className="text-[10px] font-sans font-semibold text-[var(--ink)]">{item.booking_no || 'No booking'}</div>
                      {item.source_kind && item.source_kind !== 'manual' && (
                        <div className="text-[9px] font-sans font-semibold text-[var(--mut)] uppercase">via {item.source_kind}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 space-y-1">
                      <div className="text-[10px] font-bold uppercase text-[var(--mut)]">
                        {item.doc_type === 'shipping_declaration' ? 'Declaration' : 'SI'}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {statusBadge(item.status)}
                        <span className="text-[10px] text-[var(--mut)]">{p}%</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">{item.shipper_name || item.customer}</div>
                      <div className="text-[10px] text-[var(--mut)]">&rarr; {item.consignee}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div>
                        {(item.pol || '').slice(0, 5)} &rarr; {(item.pod || '').slice(0, 5)}
                      </div>
                      <div className="text-[10px] text-[var(--mut)]">
                        {item.vessel} / {item.voyage_no}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div>
                        {ctrs.length || item.qty} x {item.container_type} ({item.gross_weight || '—'} KG)
                      </div>
                      <div className="text-[10px] text-[var(--mut)] max-w-[220px] truncate">
                        {ctrs.length ? ctrs.map((c) => c.container_no).filter(Boolean).join(', ') : item.cargo_desc}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[10px]">
                      <div className="font-mono">{item.customs_decl_no || '—'}</div>
                      <div className="text-[var(--mut)]">HS {item.hs_code || '—'}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleFilledPdf(item)}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ln)] text-[11px] font-semibold hover:bg-[var(--ln)]/20 cursor-pointer"
                          title="Download as PDF"
                        >
                          <FileDown className="w-3.5 h-3.5" /> PDF
                        </button>
                        <button
                          onClick={() => downloadShippingDocx(item, brandName)}
                          className="px-2 py-1 rounded-lg border border-[var(--ln)] text-[11px] font-semibold hover:bg-[var(--ln)]/20 cursor-pointer"
                          title="Download as Word"
                        >
                          .docx
                        </button>
                        {canWrite && (
                          <>
                            <button
                              onClick={() => handleLoad(item)}
                              className="p-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer"
                              title="Edit / complete"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteId === item.id ? (
                              <>
                                <button
                                  onClick={() => handleDelete(item.id)}
                                  className="px-2 py-1 rounded-lg bg-[var(--rd)] text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="p-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer"
                                  title="Cancel"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="p-1 rounded-lg border border-[var(--ln)] text-red-400 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredList.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[var(--mut)] italic">
                    {savedList.length
                      ? 'No records match the filter.'
                      : 'No Shipping Instructions yet. Send the blank PDF form to your customer, then upload the returned file here.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
