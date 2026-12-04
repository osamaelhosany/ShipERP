import React, { useMemo, useRef, useState } from 'react';
import { ShipERPDatabase, User, ShippingInstructionDoc, SiContainerLine } from '../types/erp';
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
  ArrowRight,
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

interface ShippingInstructionViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onUseForBooking: (si: Partial<ShippingInstructionDoc>) => void;
}

const inputCls =
  'w-full mt-1 px-2.5 py-1.5 rounded-lg border bg-[var(--sf)] text-[var(--ink)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--ac)]/30';

const docLabel = (t?: string) => (t === 'shipping_declaration' ? 'Shipping Declaration' : 'Shipping Instruction');

const makeDefaults = (docType: SiDocType, branchId: string): SiData => ({
  doc_type: docType,
  service: 'liner',
  branch_id: branchId,
  cargo_mode: 'fcl',
  freight_terms: 'prepaid',
  pol: PORTS_LIST[0],
  pod: '',
  vessel: '',
  bl_type: 'original',
  bl_originals: '3',
  haulage_pol: 'Merchant Haulage',
  vgm_method: 'method_2',
  marine_pollutant: 'no',
  containers: [emptyContainer(uid())],
});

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
  onUseForBooking,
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

  const ctrTotals = useMemo(() => {
    const lines = filledLines(form);
    const cargo = lines.reduce((s, c) => s + (num(c.cargo_weight_kg) || 0), 0);
    const tare = lines.reduce((s, c) => s + (num(c.tare_weight_kg) || 0), 0);
    return {
      count: lines.length,
      pkgs: lines.reduce((s, c) => s + (num(c.packages) || 0), 0),
      cargo,
      vgm: cargo + tare,
      cbm: lines.reduce((s, c) => s + (num(c.cbm) || 0), 0),
    };
  }, [form]);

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
      container_type: dominantType(lines, fallbackType),
      qty: lines.length || Number(form.qty) || 1,
      cbm: num(form.cbm) || 0,
      imo_haz: form.imo_class ? lines.length || 1 : 0,
      reefer: lines.filter((c) => REEFER_TYPES.includes(c.container_type)).length,
      soc: num(form.soc) || 0,
      containers: (form.containers || []).filter((c) => c.container_no || c.seal_no || c.cargo_weight_kg || c.packages),
      status,
      booking_id: existing?.booking_id,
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
    onSaveDb({ ...db, shipping_instructions: nextList });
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
    if (!String(form.customer || form.shipper_name || '').trim()) {
      setShowErrors(true);
      setImportError('Enter at least the Client or Shipper name to save a draft. / أدخل اسم العميل أو الشاحن لحفظ مسودة.');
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
      onNotify?.(`Cannot save: ${errorCount} mandatory / invalid field(s). / يوجد ${errorCount} حقل إجباري أو غير صحيح`);
      setTimeout(scrollToFirstError, 50);
      return;
    }
    const p = persist('complete');
    setShowErrors(false);
    onNotify?.(`${p.no} saved and validated.`);
  };

  const handleToBooking = () => {
    setShowErrors(true);
    if (errorCount > 0) {
      onNotify?.('Complete all mandatory fields before creating a booking.');
      setTimeout(scrollToFirstError, 50);
      return;
    }
    const p = persist('complete');
    onUseForBooking(bookingPayload(p));
  };

  const bookingPayload = (item: ShippingInstructionDoc): Partial<ShippingInstructionDoc> => ({
    ...item,
    packages: [item.packages, item.package_kind].filter(Boolean).join(' '),
    notify_party: item.notify_party,
  });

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
      setForm((prev) => {
        const base = editingId ? prev : makeDefaults((fields.doc_type as SiDocType) || docType, defaultBranch);
        return {
          ...base,
          ...fields,
          containers: fields.containers?.length ? fields.containers : base.containers,
          customer: fields.customer || base.customer || fields.shipper_name,
          source_kind: kind,
          source_file: file.name,
        };
      });
      setImportedKeys(new Set(keys));
      setShowErrors(true);
      setImportInfo(
        `Imported ${keys.length} field(s)${extra} from "${file.name}" (${docLabel(fields.doc_type)}). Complete the fields highlighted in red, then save. / تم استخراج البيانات، برجاء استكمال الحقول الإجبارية.`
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
  const brandName = db.brand?.name || 'ShipERP Lines Ltd.';

  const handleBlankPdf = async (t: SiDocType) => {
    await downloadSiPdf(
      { docType: t, companyName: brandName },
      t === 'shipping_declaration' ? 'Shipping_Declaration_Form.pdf' : 'Shipping_Instruction_Form.pdf'
    );
    onNotify?.('Blank PDF form downloaded. Send it to the customer to fill in.');
  };

  const handleFilledPdf = async (item?: ShippingInstructionDoc) => {
    const data = item || buildPayload(String(form.no || 'DRAFT'), 'draft');
    await downloadSiPdf(
      { docType: data.doc_type, companyName: brandName, data, includeLineFields: true },
      `${data.doc_type === 'shipping_declaration' ? 'Shipping_Declaration' : 'Shipping_Instruction'}_${data.no || 'DRAFT'}.pdf`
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
        return listSelect(PORTS_LIST);
      case 'vessel':
        return listSelect(VESSELS_LIST);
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
        return <input id={id} type="date" value={value} onChange={onChange} className={cls} />;
      case 'datetime':
        return <input id={id} type="datetime-local" value={value} onChange={onChange} className={cls} />;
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
            {f.label} <span className="text-[var(--mut)]">({f.labelAr})</span>
            {required && <span className="text-[var(--rd)] font-bold"> *</span>}
            {e && <span className="block text-[10px] font-semibold">{e}</span>}
          </span>
        </label>
      );
    }
    return (
      <label key={key} className={`flex flex-col text-[11px] font-semibold text-[var(--mut)] ${span}`}>
        <span>
          {f.label.replace(' (YYYY-MM-DD)', '')}
          {required && <span className="text-[var(--rd)] font-bold"> *</span>}
        </span>
        <span className="font-normal text-[10px] opacity-80" dir="rtl">
          {f.labelAr}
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
                <th className="py-1.5 px-1 text-right">VGM KG</th>
                <th className="w-6" />
              </tr>
            </thead>
            <tbody>
              {lines.map((c, i) => {
                const vgm = (num(c.cargo_weight_kg) || 0) + (num(c.tare_weight_kg) || 0);
                return (
                  <tr key={c.id} className="align-top">
                    <td className="py-1 px-1 text-[var(--mut)] font-mono">{i + 1}</td>
                    {CONTAINER_COLUMNS.map((col) => {
                      const ek = `ctr.${i}.${col.key}`;
                      const e = err(ek);
                      const cls = `${inputCls} mt-0 ${e ? 'border-[var(--rd)]' : 'border-[var(--ln)]'} ${
                        ['container_no', 'seal_no', 'cargo_weight_kg', 'tare_weight_kg', 'packages', 'cbm'].includes(col.key) ? 'font-mono' : ''
                      }`;
                      const id = `si-ctr-${i}-${col.key}`;
                      const val = String(c[col.key] ?? '');
                      return (
                        <td key={col.key} className="py-1 px-1">
                          {col.key === 'container_type' ? (
                            <select id={id} value={val} onChange={(ev) => setContainer(i, col.key, ev.target.value)} className={`${cls} min-w-[76px]`}>
                              <option value="">—</option>
                              {val && !CONTAINER_TYPES.includes(val) && <option value={val}>{val}</option>}
                              {CONTAINER_TYPES.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          ) : col.key === 'package_kind' ? (
                            <>
                              <input id={id} list="si-pkg-kinds" value={val} onChange={(ev) => setContainer(i, col.key, ev.target.value.toUpperCase())} className={cls} />
                            </>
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
                <td />
                <td className="py-1.5 px-1 font-mono">{ctrTotals.cbm ? ctrTotals.cbm.toFixed(2) : ''}</td>
                <td className="py-1.5 px-1 font-mono text-right">{ctrTotals.vgm ? ctrTotals.vgm.toLocaleString() : ''}</td>
                <td />
              </tr>
            </tbody>
          </table>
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

  // ------------------------------------------------------------------ list
  const filteredList = savedList.filter((x) => {
    if (statusFilter !== 'all' && x.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [x.no, x.customer, x.shipper_name, x.consignee, x.vessel, x.voyage_no, x.customs_decl_no, ...(x.containers || []).map((c) => c.container_no)]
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
            <p className="text-xs text-[var(--mut)] mt-1 m-0" dir="rtl">
              تعليمات الشحن / إقرار الشحن للصادر: أرسل النموذج الفارغ للعميل، ثم ارفع الملف المستلم واستكمل البيانات الإجبارية.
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
            ['1', 'Send blank PDF form to the customer', 'إرسال النموذج الفارغ للعميل'],
            ['2', 'Customer fills it electronically and returns it', 'العميل يملأ النموذج ويعيده'],
            ['3', 'Upload the PDF: data is extracted automatically', 'رفع الملف واستخراج البيانات تلقائياً'],
            ['4', 'Complete the mandatory fields, validate & save', 'استكمال الحقول الإجبارية والحفظ'],
          ].map(([n, en, ar]) => (
            <div key={n} className={stepCls}>
              <span className="w-5 h-5 shrink-0 rounded-full bg-[var(--ac)] text-[var(--onac)] flex items-center justify-center text-[10px] font-bold">{n}</span>
              <span>
                <span className="block font-semibold text-[var(--ink)]">{en}</span>
                <span className="block text-[var(--mut)]" dir="rtl">
                  {ar}
                </span>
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
                    <div className="text-[11px] font-semibold text-[var(--mut)]" dir="rtl">
                      {sec.titleAr}
                    </div>
                  </div>
                  {sec.id === 'containers' ? (
                    renderContainers()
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
            <button
              type="button"
              onClick={handleToBooking}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] shadow-md cursor-pointer"
            >
              <span>Save &amp; create booking</span>
              <ArrowRight className="w-4 h-4" />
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
                        <button
                          onClick={() => onUseForBooking(bookingPayload(item))}
                          disabled={item.status === 'draft'}
                          title={item.status === 'draft' ? 'Complete the mandatory fields first' : 'Create booking from this SI'}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--ac)] text-[var(--onac)] text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Plus className="w-3.5 h-3.5" /> To Booking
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
