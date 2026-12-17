import React, { useMemo, useState } from 'react';
import { hasPermission } from '../utils/roles';
import { ShipERPDatabase, User, AcidRecord, BillOfLading } from '../types/erp';
import { logAudit, uid, nowIso } from '../services/db';
import {
  NAFEZA_RULES,
  EXEMPTION_REASONS,
  CARGOX_DOCS,
  CargoxState,
  DO_STEPS,
  MANIFEST_STATUSES,
  MANIFEST_METHODS,
  ManifestFilingStatus,
  isEgyptPort,
  validateAcid,
  validateImporterTax,
  validateExporterId,
  exporterNumber,
  acidChecks,
  acidValidity,
  lastCheck,
  loadingGate,
  GateStatus,
  voyageEta,
  manifestDeadline,
  formatHours,
  egyptVoyages,
  releaseBlockers,
} from '../utils/nafeza';
import {
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Check,
  Clock,
  ChevronDown,
  ChevronRight,
  FileText,
  Trash2,
  Edit3,
  Info,
  Ship,
  Truck,
  FilePen,
  LayoutGrid,
  ListChecks,
  Anchor,
  X,
  Printer,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate, fmtDateOr } from '../utils/dates';

interface AcidViewProps {
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onShowDetailsSheet?: (acid: AcidRecord) => void;
}

export const ACID_STATUSES = [
  { key: 'requested', label: 'ACID requested' },
  { key: 'issued', label: 'ACID issued' },
  { key: 'verified', label: 'Verified on Nafeza' },
  { key: 'on_bl', label: 'Shown on BL' },
  { key: 'manifest_submitted', label: 'Manifest submitted' },
  { key: 'accepted', label: 'Accepted by customs' },
  { key: 'correction', label: 'Correction needed' },
  { key: 'cleared', label: 'Cleared' },
];

const STATUS_ORDER: AcidRecord['status'][] = ['requested', 'issued', 'verified', 'on_bl', 'manifest_submitted', 'accepted', 'cleared'];
const statusRank = (s: AcidRecord['status']) => STATUS_ORDER.indexOf(s);

type Section = 'overview' | 'register' | 'loading' | 'manifest' | 'release' | 'amend';

const SECTIONS: Array<{ key: Section; label: string; icon: React.ReactNode }> = [
  { key: 'overview', label: 'Services & alerts', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
  { key: 'register', label: 'ACID register', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { key: 'loading', label: 'Loading gate', icon: <Anchor className="w-3.5 h-3.5" /> },
  { key: 'manifest', label: 'E-manifest filing', icon: <Ship className="w-3.5 h-3.5" /> },
  { key: 'release', label: 'D/O & release', icon: <Truck className="w-3.5 h-3.5" /> },
  { key: 'amend', label: 'Amendments', icon: <FilePen className="w-3.5 h-3.5" /> },
];

const SERVICES: Array<{ name: string; nafeza: string; erp: string; section: Section }> = [
  {
    name: 'ACID verification',
    nafeza: 'VerifyACIDs web service and public validation page. Lines check ACID, importer tax no. and exporter ID before booking and before loading, and keep each request / response id.',
    erp: 'Verification log per B/L with result, request id and response id; the latest result drives the loading gate.',
    section: 'register',
  },
  {
    name: 'ACI data on booking, SI and B/L',
    nafeza: 'Three mandatory elements for any cargo to an Egyptian sea port: 19-digit ACID, 9-digit importer tax no., exporter country + ID type (01 registry / 02 VAT) + number.',
    erp: 'ACID register with format checks, synced to the B/L so it prints on the B/L and the customs manifest.',
    section: 'register',
  },
  {
    name: 'No ACID, no loading',
    nafeza: 'Cargo with a missing or invalid ACID must not be loaded at origin. Unmanifested ACI cargo is refused entry and returned at the exporter\'s cost, with a fine.',
    erp: 'Loading gate lists every Egypt-bound B/L as Clear, Blocked, Missing or Exempt with the reasons.',
    section: 'loading',
  },
  {
    name: 'ACID validity',
    nafeza: 'An ACID is cancelled automatically if unused for three months after issue.',
    erp: 'Expiry date and days left on each record; expired, unused ACIDs block loading.',
    section: 'register',
  },
  {
    name: 'CargoX document exchange',
    nafeza: 'Exporter uploads invoice, packing list, certificate of origin and B/L copy (all bearing the ACID) on CargoX; they reach the importer and ECA through Nafeza.',
    erp: 'CargoX document checklist per B/L (missing, uploaded, shared) so the agent can chase the shipper before arrival.',
    section: 'register',
  },
  {
    name: 'Electronic cargo manifest',
    nafeza: 'Agent files the manifest on Nafeza at least 48h before berthing by EDIFACT CUSCAR D95B, ECA XML or direct entry. Nafeza matches the ACI elements to the importer\'s request.',
    erp: 'Per-voyage filing tracker: readiness of every B/L, 48h deadline countdown, method, Nafeza reference, accepted / rejected, history.',
    section: 'manifest',
  },
  {
    name: 'Manifest amendments',
    nafeza: 'Corrections to manifest lines are filed on Nafeza and approved by customs. Carriers do not accept changes to consignee or ACID references after loading, or a change of Egyptian destination.',
    erp: 'Amendment requests per B/L with old / new value, reason and status; risky changes are flagged.',
    section: 'amend',
  },
  {
    name: 'Delivery order and customs release',
    nafeza: 'After arrival the importer\'s broker clears the customs declaration on Nafeza; the line issues the D/O once charges are paid and the original B/L is surrendered.',
    erp: 'Release cycle per import B/L: arrival notice, charges, OBL, D/O, customs release and gate-out, with blockers from unpaid invoices.',
    section: 'release',
  },
  {
    name: 'Exemptions',
    nafeza: 'Personal effects, diplomatic bodies, Ministry of Defence, Ministry of Interior and other sovereign bodies are exempt from ACI.',
    erp: 'Mark a B/L exempt with the reason and approval reference instead of an ACID.',
    section: 'register',
  },
];

const SETUP_ITEMS = [
  { key: 'registered', label: 'Line / agency registered on Nafeza as shipping agent' },
  { key: 'etokens', label: 'e-Tokens issued to manifest filing staff' },
  { key: 'edi_tests', label: 'CUSCAR or XML test files accepted (5 samples per sea port)' },
  { key: 'verify_proc', label: 'Booking desk verifies ACID before booking confirmation' },
  { key: 'si_cutoff', label: 'SI cut-off for ACI data communicated to origin agents' },
];

const AMEND_FIELDS = ['Consignee', 'Notify party', 'ACID', 'Importer tax no.', 'Exporter ID', 'Cargo description / HS', 'Packages / weight', 'Containers / seals', 'Port of discharge'];
const RISKY_FIELDS = ['Consignee', 'ACID', 'Importer tax no.', 'Exporter ID', 'Port of discharge'];

const inputBase = 'px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]';
const inputCls = `w-full ${inputBase}`;
const labelCls = 'block text-[11px] font-semibold text-[var(--mut)] mb-1';
const cardCls = 'p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm';
const btnCls = 'px-3 py-1.5 rounded-xl border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-xs font-semibold text-[var(--ink)]';
const primaryBtn = 'px-3 py-1.5 rounded-xl bg-[var(--ac)] text-[var(--onac)] font-bold text-xs shadow-sm hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed';

const GATE_CHIP: Record<GateStatus, { label: string; cls: string }> = {
  clear: { label: 'Clear to load', cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' },
  blocked: { label: 'Blocked', cls: 'bg-red-500/15 text-red-500 border-red-500/30' },
  missing: { label: 'ACID missing', cls: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  exempt: { label: 'Exempt', cls: 'bg-sky-500/15 text-sky-500 border-sky-500/30' },
};

const Chip: React.FC<{ cls: string; children: React.ReactNode }> = ({ cls, children }) => (
  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${cls}`}>{children}</span>
);

const Kpi: React.FC<{ label: string; value: number | string; tone?: 'ok' | 'warn' | 'bad'; onClick?: () => void }> = ({ label, value, tone, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="text-left p-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] hover:bg-[var(--ln)]/10 shadow-sm"
  >
    <div className="text-[10px] uppercase font-bold text-[var(--mut)] tracking-wide">{label}</div>
    <div
      className={`text-2xl font-bold mt-1 ${
        tone === 'bad' ? 'text-red-500' : tone === 'warn' ? 'text-amber-500' : tone === 'ok' ? 'text-emerald-500' : 'text-[var(--ink)]'
      }`}
    >
      {value}
    </div>
  </button>
);

const today = () => nowIso().slice(0, 10);
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

export const AcidView: React.FC<AcidViewProps> = ({ db, user, onSaveDb }) => {
  const canWrite = user.role === 'admin' || user.role === 'ops';
  const acids = db.acids || [];
  const bls = db.bls;
  const invoices = db.invoices || [];
  const nowMs = Date.now();

  const [section, setSection] = useState<Section>('overview');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteArmId, setDeleteArmId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Register form
  const egyptBls = bls.filter((b) => isEgyptPort(b.pod));
  const [blId, setBlId] = useState(egyptBls[0]?.id || bls[0]?.id || '');
  const [acid, setAcid] = useState('');
  const [importerTax, setImporterTax] = useState('');
  const [exporterVat, setExporterVat] = useState('');
  const [exporterCc, setExporterCc] = useState('');
  const [exporterType, setExporterType] = useState<'01' | '02'>('02');
  const [exporterName, setExporterName] = useState('');
  const [issuedOn, setIssuedOn] = useState(today());
  const [eta, setEta] = useState('');
  const [status, setStatus] = useState<AcidRecord['status']>('issued');
  const [notes, setNotes] = useState('');
  const [exempt, setExempt] = useState<AcidRecord['exempt'] | ''>('');
  const [exemptRef, setExemptRef] = useState('');

  // Verification mini-form (per record)
  const [checkForm, setCheckForm] = useState<Record<string, { result: 'valid' | 'invalid' | 'mismatch'; request_id: string; response_id: string; note: string }>>({});

  // Amendment form
  const [amBl, setAmBl] = useState('');
  const [amField, setAmField] = useState(AMEND_FIELDS[0]);
  const [amFrom, setAmFrom] = useState('');
  const [amTo, setAmTo] = useState('');
  const [amReason, setAmReason] = useState('');

  const recFor = (b: BillOfLading) => acids.find((a) => a.bl_id === b.id);
  const blFor = (r: AcidRecord) => bls.find((b) => b.id === r.bl_id);

  const commit = (fn: (d: ShipERPDatabase) => void) => {
    const newDb = { ...db, acids: [...(db.acids || [])] };
    fn(newDb);
    onSaveDb(newDb);
  };

  const withRec = (recId: string, fn: (r: AcidRecord, d: ShipERPDatabase) => void) =>
    commit((d) => {
      const i = (d.acids || []).findIndex((a) => a.id === recId);
      if (i === -1) return;
      const r = { ...d.acids![i] };
      fn(r, d);
      d.acids![i] = r;
    });

  const pushHist = (r: AcidRecord, s: string) => {
    r.hist = [...(r.hist || []), { at: nowIso(), user: user.email, s }];
  };

  // ---------- derived data ----------
  const gates = useMemo(
    () => egyptBls.map((b) => ({ bl: b, rec: recFor(b), gate: loadingGate(recFor(b), b, nowMs) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db]
  );
  const voyages = useMemo(() => egyptVoyages(bls, db.voy || {}), [bls, db.voy]);
  const etaForVoyage = (v: { info: any; bls: BillOfLading[] }) => {
    const fromManifest = voyageEta(v.info);
    if (fromManifest) return fromManifest;
    const bk = v.bls.map((b) => db.bookings.find((x) => x.id === b.booking_id)).find((x) => x?.eta_pod);
    if (bk?.eta_pod) return bk.eta_pod.length <= 10 ? `${bk.eta_pod}T00:00` : bk.eta_pod;
    const rec = v.bls.map((b) => recFor(b)).find((r) => r?.eta);
    return rec?.eta;
  };

  const missing = gates.filter((g) => g.gate.status === 'missing');
  const blocked = gates.filter((g) => g.gate.status === 'blocked');
  const clear = gates.filter((g) => g.gate.status === 'clear' || g.gate.status === 'exempt');
  const expiring = acids.filter((r) => {
    const v = acidValidity(r, nowMs);
    return v && !['on_bl', 'manifest_submitted', 'accepted', 'cleared'].includes(r.status) && v.daysLeft <= 14;
  });
  const manifestAlerts = voyages
    .map((v) => ({ v, dl: manifestDeadline(etaForVoyage(v), nowMs), st: (v.info.nafeza?.status || 'not_started') as ManifestFilingStatus }))
    .filter((x) => x.dl && !['submitted', 'accepted', 'amended'].includes(x.st) && x.dl.level !== 'ok');
  const rejected = voyages.filter((v) => v.info.nafeza?.status === 'rejected');
  const openAmend = acids.flatMap((r) => (r.amendments || []).filter((a) => a.status === 'requested' || a.status === 'filed'));
  const awaitingRelease = acids.filter((r) => {
    const b = blFor(r);
    return b && isEgyptPort(b.pod) && ['manifest_submitted', 'accepted'].includes(r.status) && !r.release?.gate_out_on;
  });

  // ---------- register actions ----------
  const resetForm = () => {
    setEditingId(null);
    setAcid('');
    setImporterTax('');
    setExporterVat('');
    setExporterCc('');
    setExporterType('02');
    setExporterName('');
    setIssuedOn(today());
    setEta('');
    setStatus('issued');
    setNotes('');
    setExempt('');
    setExemptRef('');
  };

  const startNewFor = (b: BillOfLading) => {
    resetForm();
    setBlId(b.id);
    setAcid(b.acid_no || '');
    setImporterTax(b.importer_tax || '');
    setExporterVat(b.exporter_vat || '');
    setExporterCc(b.exporter_cc || '');
    setSection('register');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditClick = (rec: AcidRecord) => {
    setEditingId(rec.id);
    setBlId(rec.bl_id);
    setAcid(rec.acid);
    setImporterTax(rec.importer_tax || '');
    setExporterVat(rec.exporter_vat || '');
    setExporterCc(rec.exporter_cc || '');
    setExporterType(rec.exporter_id_type || '02');
    setExporterName(rec.exporter_name || '');
    setIssuedOn(rec.issued_on || '');
    setEta(rec.eta || '');
    setStatus(rec.status);
    setNotes(rec.notes || '');
    setExempt(rec.exempt || '');
    setExemptRef(rec.exempt_ref || '');
    setSection('register');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAcid = acid.trim();
    if (!exempt) {
      const err = validateAcid(cleanAcid);
      if (err) {
        alert(`${err}. Egyptian Customs issues a 19-digit ACID per shipment on Nafeza.`);
        return;
      }
      if (acids.some((a) => a.acid === cleanAcid && a.id !== editingId)) {
        alert('This 19-digit ACID is already recorded on another B/L.');
        return;
      }
    } else if (!exemptRef.trim()) {
      alert('Enter the customs approval / exemption reference for an exempt shipment.');
      return;
    }
    if (!editingId && acids.some((a) => a.bl_id === blId)) {
      alert('This B/L already has an ACID record. Edit the existing record instead.');
      return;
    }

    commit((d) => {
      const selectedBl = d.bls.find((b) => b.id === blId);
      const fields: Partial<AcidRecord> = {
        bl_id: blId,
        acid: exempt ? '' : cleanAcid,
        importer_tax: importerTax.trim(),
        exporter_vat: exporterVat.trim(),
        exporter_cc: exporterCc.trim().toUpperCase(),
        exporter_id_type: exporterType,
        exporter_name: exporterName,
        issued_on: issuedOn,
        eta,
        status,
        notes,
        exempt: exempt || undefined,
        exempt_ref: exempt ? exemptRef.trim() : undefined,
        ref_id: selectedBl?.ref_id,
      };
      if (editingId) {
        const idx = d.acids!.findIndex((a) => a.id === editingId);
        if (idx === -1) return;
        const prev = d.acids![idx];
        const next: AcidRecord = { ...prev, ...fields } as AcidRecord;
        if (prev.status !== status) pushHist(next, status);
        d.acids![idx] = next;
        logAudit(d, 'acid.edited', cleanAcid || `exempt:${exempt}`, user.email);
      } else {
        const rec: AcidRecord = {
          ...(fields as AcidRecord),
          id: uid(),
          hist: [{ at: nowIso(), user: user.email, s: status }],
          branch_id: selectedBl?.branch_id,
          created_at: nowIso(),
          created_by: user.email,
        };
        d.acids!.unshift(rec);
        logAudit(d, 'acid.created', cleanAcid || `exempt:${exempt}`, user.email);
      }
      // Keep the B/L in sync on create and edit, so the B/L and manifest print the same ACI data.
      if (selectedBl) {
        selectedBl.acid_no = exempt ? '' : cleanAcid;
        selectedBl.importer_tax = importerTax.trim();
        selectedBl.exporter_vat = exporterVat.trim();
        selectedBl.exporter_cc = exporterCc.trim().toUpperCase();
      }
    });
    resetForm();
  };

  const handleNextStatus = (rec: AcidRecord) =>
    withRec(rec.id, (r, d) => {
      const i = statusRank(r.status);
      const next = STATUS_ORDER[Math.min(i < 0 ? 2 : i + 1, STATUS_ORDER.length - 1)];
      r.status = next;
      pushHist(r, next);
      logAudit(d, 'acid.status_updated', `${r.acid} -> ${next}`, user.email);
    });

  const handleMarkCorrection = (rec: AcidRecord) =>
    withRec(rec.id, (r, d) => {
      r.status = 'correction';
      pushHist(r, 'correction');
      logAudit(d, 'acid.correction_needed', r.acid, user.email);
    });

  const handleRecordCheck = (rec: AcidRecord) => {
    const f = checkForm[rec.id] || { result: 'valid', request_id: '', response_id: '', note: '' };
    withRec(rec.id, (r, d) => {
      r.checks = [...(r.checks || []), { at: nowIso(), user: user.email, result: f.result, request_id: f.request_id.trim(), response_id: f.response_id.trim(), note: f.note.trim() }];
      if (f.result === 'valid') {
        r.verified_on = today();
        if (['requested', 'issued', 'correction'].includes(r.status)) {
          r.status = 'verified';
          pushHist(r, 'verified');
        }
      } else {
        r.status = 'correction';
        pushHist(r, 'correction');
      }
      logAudit(d, 'acid.nafeza_check', `${r.acid} ${f.result}`, user.email);
    });
    setCheckForm((p) => ({ ...p, [rec.id]: { result: 'valid', request_id: '', response_id: '', note: '' } }));
  };

  const cycleCargox = (rec: AcidRecord, key: string) =>
    withRec(rec.id, (r) => {
      const cur: CargoxState = (r.cargox || {})[key] || 'missing';
      const next: CargoxState = cur === 'missing' ? 'uploaded' : cur === 'uploaded' ? 'shared' : 'missing';
      r.cargox = { ...(r.cargox || {}), [key]: next };
    });

  const handleDelete = (recId: string) => {
    if (deleteArmId !== recId) {
      setDeleteArmId(recId);
      setTimeout(() => setDeleteArmId(null), 3000);
      return;
    }
    commit((d) => {
      d.acids = (d.acids || []).filter((a) => a.id !== recId);
      logAudit(d, 'acid.deleted', recId, user.email);
    });
    setDeleteArmId(null);
  };

  const printSheet = (rec: AcidRecord) => {
    const b = blFor(rec);
    const checks = acidChecks(rec, b, nowMs);
    const w = window.open('', '_blank', 'width=820,height=900');
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><title>ACID ${esc(rec.acid || 'exempt')}</title>
<style>body{font:12px Arial,sans-serif;margin:24px;color:#111}h1{font-size:16px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:10px}td,th{border:1px solid #999;padding:5px;text-align:left;vertical-align:top}th{background:#eee;width:34%}.ok{color:#067a3a}.bad{color:#b00}.mut{color:#666;font-size:11px}</style></head><body>
<h1>Nafeza ACI details sheet</h1><div class="mut">${esc(db.brand?.name || 'ShipERP')} · printed ${esc(fmtDate(nowIso()))} by ${esc(user.email)}</div>
<table>
<tr><th>B/L no.</th><td>${esc(b?.no)}</td></tr>
<tr><th>Vessel / voyage</th><td>${esc(b?.vessel)} / ${esc(b?.voyage_no)}</td></tr>
<tr><th>POL → POD</th><td>${esc(b?.pol)} → ${esc(b?.pod)}</td></tr>
<tr><th>Shipper / consignee</th><td>${esc(b?.shipper)}<br>${esc(b?.consignee)}</td></tr>
<tr><th>ACID</th><td><b>${rec.exempt ? `EXEMPT (${esc(EXEMPTION_REASONS[rec.exempt])}, ref ${esc(rec.exempt_ref)})` : esc(rec.acid)}</b></td></tr>
<tr><th>Importer tax no.</th><td>${esc(rec.importer_tax)}</td></tr>
<tr><th>Exporter</th><td>${esc(rec.exporter_name)} · ${esc(exporterNumber(rec.exporter_cc, rec.exporter_id_type, rec.exporter_vat))}</td></tr>
<tr><th>Status</th><td>${esc(ACID_STATUSES.find((s) => s.key === rec.status)?.label || rec.status)}</td></tr>
<tr><th>Manifest ref</th><td>${esc(rec.manifest_ref)} ${esc(fmtDate(rec.manifest_on))}</td></tr>
</table>
<table><tr><th colspan="2">ACI checklist</th></tr>${checks
      .map((c) => `<tr><td class="${c.ok ? 'ok' : 'bad'}">${c.ok ? '✔' : '✘'} ${esc(c.label)}</td><td>${esc(c.detail)}</td></tr>`)
      .join('')}</table>
<table><tr><th colspan="4">Nafeza verification log</th></tr>${(rec.checks || [])
      .map((c) => `<tr><td>${esc(fmtDate(c.at))}</td><td>${esc(c.result)}</td><td>req ${esc(c.request_id)} / resp ${esc(c.response_id)}</td><td>${esc(c.user)}</td></tr>`)
      .join('') || '<tr><td colspan="4">None recorded</td></tr>'}</table>
<p class="mut">Tracked in ShipERP; not transmitted to Nafeza. Verify on nafeza.gov.eg.</p>
<script>window.print()</script></body></html>`);
    w.document.close();
  };

  // ---------- manifest filing ----------
  const saveVoy = (key: string, fn: (nf: any, d: ShipERPDatabase) => void) =>
    commit((d) => {
      d.voy = { ...(d.voy || {}) };
      const info = { ...(d.voy[key] || {}) };
      const nf = { ...(info.nafeza || { status: 'not_started', hist: [] }) };
      fn(nf, d);
      info.nafeza = nf;
      d.voy[key] = info;
    });

  const setFiling = (v: { key: string; bls: BillOfLading[] }, st: ManifestFilingStatus, extra: Record<string, any> = {}) => {
    saveVoy(v.key, (nf, d) => {
      Object.assign(nf, extra);
      nf.status = st;
      if (st === 'submitted' && !nf.submitted_at) nf.submitted_at = nowIso();
      if (st === 'accepted') nf.accepted_at = nowIso();
      nf.hist = [...(nf.hist || []), { at: nowIso(), user: user.email, s: st, note: extra.note || '' }];
      // Push the filing outcome onto each B/L's ACID record.
      v.bls.forEach((b) => {
        const i = (d.acids || []).findIndex((a) => a.bl_id === b.id);
        if (i === -1) return;
        const r = { ...d.acids![i] };
        if (st === 'submitted' && statusRank(r.status) < statusRank('manifest_submitted')) {
          r.status = 'manifest_submitted';
          r.manifest_ref = nf.ref || r.manifest_ref;
          r.manifest_on = today();
          pushHist(r, 'manifest_submitted');
        }
        if (st === 'accepted' && statusRank(r.status) < statusRank('accepted')) {
          r.status = 'accepted';
          r.manifest_ref = nf.ref || r.manifest_ref;
          pushHist(r, 'accepted');
        }
        d.acids![i] = r;
      });
      logAudit(d, 'nafeza.manifest_' + st, `${v.key}${nf.ref ? ` ${nf.ref}` : ''}`, user.email);
    });
  };

  // ---------- release ----------
  const setReleaseStep = (rec: AcidRecord, key: string, val: string) =>
    withRec(rec.id, (r, d) => {
      r.release = { ...(r.release || {}), [key]: val };
      if (key === 'gate_out_on' && val && r.status !== 'cleared') {
        r.status = 'cleared';
        pushHist(r, 'cleared');
      }
      logAudit(d, 'nafeza.release_' + key, `${blFor(r)?.no || r.acid} ${val}`, user.email);
    });

  // ---------- amendments ----------
  const addAmendment = (e: React.FormEvent) => {
    e.preventDefault();
    const b = bls.find((x) => x.id === amBl);
    const rec = b && recFor(b);
    if (!rec) {
      alert('Register an ACID record for this B/L first.');
      return;
    }
    withRec(rec.id, (r, d) => {
      r.amendments = [
        ...(r.amendments || []),
        { id: uid(), at: nowIso(), user: user.email, field: amField, from: amFrom.trim(), to: amTo.trim(), reason: amReason.trim(), status: 'requested' },
      ];
      logAudit(d, 'nafeza.amendment_requested', `${b!.no} ${amField}`, user.email);
    });
    setAmFrom('');
    setAmTo('');
    setAmReason('');
  };

  const setAmendStatus = (rec: AcidRecord, id: string, st: 'filed' | 'approved' | 'rejected') =>
    withRec(rec.id, (r, d) => {
      r.amendments = (r.amendments || []).map((a) => (a.id === id ? { ...a, status: st } : a));
      logAudit(d, 'nafeza.amendment_' + st, `${blFor(r)?.no} ${id}`, user.email);
    });

  const filteredAcids = acids.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    const b = blFor(r);
    return [r.acid, r.importer_tax, r.exporter_name, b?.no, b?.consignee, b?.shipper, b?.vessel].some((x) => (x || '').toLowerCase().includes(q));
  });

  // ================= RENDER =================
  return (
    <div className="space-y-5">
      {/* Banner */}
      <div className={`${cardCls} flex flex-wrap items-center justify-between gap-4`}>
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[var(--ac)]" />
            <h3 className="text-base font-bold text-[var(--ink)] m-0">NAFEZA ACID: Egypt Advance Cargo Information</h3>
          </div>
          <p className="text-xs text-[var(--mut)] mt-1 max-w-3xl">
            Every shipment to an Egyptian sea port needs a 19-digit ACID, the importer's 9-digit tax number and the exporter's ID on the booking, B/L and
            manifest. Lines must not load cargo with an invalid ACID and must file the e-manifest on Nafeza at least{' '}
            <strong>{NAFEZA_RULES.manifestHoursBeforeBerthing}h before berthing</strong>.
          </p>
          <p className="text-[11px] text-[var(--mut)] mt-1 flex items-center gap-1">
            <Info className="w-3.5 h-3.5" /> ShipERP is not connected to the Nafeza API. Statuses here are tracked workflows: record what Nafeza and CargoX show.
          </p>
        </div>
        <a
          href="https://www.nafeza.gov.eg/en"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 shadow-sm"
        >
          <span>Open nafeza.gov.eg</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap gap-1.5 text-xs">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSection(s.key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold ${
              section === s.key ? 'bg-[var(--ac)] text-[var(--onac)] border-[var(--ac)]' : 'border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/30'
            }`}
          >
            {s.icon}
            {s.label}
          </button>
        ))}
      </div>

      {/* ============ OVERVIEW ============ */}
      {section === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Kpi label="Egypt-bound B/Ls" value={egyptBls.length} onClick={() => setSection('loading')} />
            <Kpi label="ACID missing" value={missing.length} tone={missing.length ? 'warn' : 'ok'} onClick={() => setSection('loading')} />
            <Kpi label="Loading blocked" value={blocked.length} tone={blocked.length ? 'bad' : 'ok'} onClick={() => setSection('loading')} />
            <Kpi label="Clear / exempt" value={clear.length} tone="ok" onClick={() => setSection('loading')} />
            <Kpi label="Manifests due / late" value={manifestAlerts.length} tone={manifestAlerts.length ? 'bad' : 'ok'} onClick={() => setSection('manifest')} />
            <Kpi label="Awaiting release" value={awaitingRelease.length} onClick={() => setSection('release')} />
          </div>

          {/* Alerts */}
          <div className={cardCls}>
            <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-3 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" /> Compliance alerts
            </h4>
            <ul className="space-y-1.5 text-xs text-[var(--ink)] m-0 p-0 list-none">
              {manifestAlerts.map(({ v, dl }) => (
                <li key={v.key} className={dl!.level === 'overdue' ? 'text-red-500' : 'text-amber-500'}>
                  ● E-manifest {v.key}: {dl!.level === 'overdue' ? `overdue by ${formatHours(dl!.hoursLeft)}` : `due in ${formatHours(dl!.hoursLeft)}`} ({v.bls.length} B/L)
                </li>
              ))}
              {rejected.map((v) => (
                <li key={v.key} className="text-red-500">● Manifest {v.key} rejected by ECA: fix and resubmit</li>
              ))}
              {blocked.map((g) => (
                <li key={g.bl.id} className="text-red-500">
                  ● {g.bl.no}: loading blocked. {g.gate.reasons.join('; ')}
                </li>
              ))}
              {missing.map((g) => (
                <li key={g.bl.id} className="text-amber-500">
                  ● {g.bl.no} ({g.bl.pod}) has no ACID. Do not load until the importer's ACID is received and verified.
                </li>
              ))}
              {expiring.map((r) => {
                const v = acidValidity(r, nowMs)!;
                return (
                  <li key={r.id} className={v.expired ? 'text-red-500' : 'text-amber-500'}>
                    ● ACID {r.acid} ({blFor(r)?.no}) {v.expired ? 'expired' : `expires in ${v.daysLeft} day(s)`} on {fmtDate(v.expiresOn)}
                  </li>
                );
              })}
              {openAmend.length > 0 && <li className="text-amber-500">● {openAmend.length} manifest amendment(s) waiting for customs approval</li>}
              {!manifestAlerts.length && !rejected.length && !blocked.length && !missing.length && !expiring.length && !openAmend.length && (
                <li className="text-emerald-500 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> No open Nafeza issues.
                </li>
              )}
            </ul>
          </div>

          {/* Services analysis */}
          <div className={cardCls}>
            <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-1">Nafeza services for shipping lines and agents</h4>
            <p className="text-[11px] text-[var(--mut)] mt-0 mb-3">What Nafeza / ECA requires of the carrier side, and where each one is handled in this tab.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left text-[10px] uppercase text-[var(--mut)]">
                    <th className="p-2 border-b border-[var(--ln)]">Service</th>
                    <th className="p-2 border-b border-[var(--ln)]">Nafeza / ECA requirement</th>
                    <th className="p-2 border-b border-[var(--ln)]">In ShipERP</th>
                    <th className="p-2 border-b border-[var(--ln)]"></th>
                  </tr>
                </thead>
                <tbody>
                  {SERVICES.map((s) => (
                    <tr key={s.name} className="align-top">
                      <td className="p-2 border-b border-[var(--ln)]/60 font-bold text-[var(--ink)] whitespace-nowrap">{s.name}</td>
                      <td className="p-2 border-b border-[var(--ln)]/60 text-[var(--mut)]">{s.nafeza}</td>
                      <td className="p-2 border-b border-[var(--ln)]/60 text-[var(--ink)]">{s.erp}</td>
                      <td className="p-2 border-b border-[var(--ln)]/60">
                        <button type="button" className={btnCls} onClick={() => setSection(s.section)}>
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-[var(--mut)] mt-3 mb-0">
              Not covered here: air-cargo ACI (mandatory from 1 Jan 2026, airlines only), the importer's ACI request itself, and the broker's customs
              declaration, which are filed by other parties. Live Nafeza / CargoX integration needs ECA credentials and e-Tokens.
            </p>
          </div>

          {/* Deadlines & penalties */}
          <div className="grid md:grid-cols-2 gap-4">
            <div className={cardCls}>
              <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-2 flex items-center gap-2">
                <Clock className="w-4 h-4" /> Deadlines
              </h4>
              <ul className="text-xs text-[var(--ink)] space-y-1 m-0 pl-4">
                <li>Importer files ACI request: ≥ {NAFEZA_RULES.acidRequestHoursBeforeLoading}h before loading; ECA decides within 48h.</li>
                <li>Carrier verifies ACID / tax / exporter: before booking confirmation and ≥ {NAFEZA_RULES.carrierCheckHoursBeforeLoading}h before loading.</li>
                <li>E-manifest on Nafeza: ≥ {NAFEZA_RULES.manifestHoursBeforeBerthing}h before berthing at the Egyptian port.</li>
                <li>ACID validity: {NAFEZA_RULES.acidValidityDays} days from issue if unused.</li>
              </ul>
            </div>
            <div className={cardCls}>
              <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-2 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-500" /> Consequences
              </h4>
              <ul className="text-xs text-[var(--ink)] space-y-1 m-0 pl-4">
                <li>No valid ACID: cargo refused entry and returned to origin at the exporter's expense, plus a customs fine.</li>
                <li>Invalid ACI elements on the manifest: manifest line rejected until corrected.</li>
                <li>Late manifest: arrival and discharge delayed; penalties under the Customs Law 207/2020.</li>
                <li>Carriers roll cargo whose ACI data is missing or fails validation at the SI cut-off.</li>
              </ul>
            </div>
          </div>

          {/* Onboarding */}
          <div className={cardCls}>
            <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-2 flex items-center gap-2">
              <ListChecks className="w-4 h-4" /> Agency Nafeza readiness
            </h4>
            <div className="grid sm:grid-cols-2 gap-1.5 text-xs">
              {SETUP_ITEMS.map((it) => {
                const on = !!db.nafeza?.setup?.[it.key];
                return (
                  <label
                    key={it.key}
                    className="flex items-center gap-2 text-[var(--ink)] cursor-pointer"
                    title={on && db.nafeza?.setup_by?.[it.key] ? `Ticked by ${db.nafeza.setup_by[it.key].by} on ${fmtDate(db.nafeza.setup_by[it.key].on)}` : undefined}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!canWrite}
                      onChange={() =>
                        commit((d) => {
                          d.nafeza = {
                            ...(d.nafeza || {}),
                            setup: { ...(d.nafeza?.setup || {}), [it.key]: !on },
                            setup_by: { ...(d.nafeza?.setup_by || {}), [it.key]: { by: user.name || user.email, on: today() } },
                          };
                          logAudit(d, 'nafeza.setup', `${it.key}=${!on}`, user.email);
                        })
                      }
                    />
                    {it.label}
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--mut)] mt-2 mb-0">
              {SETUP_ITEMS.filter((it) => db.nafeza?.setup?.[it.key]).length} of {SETUP_ITEMS.length} done. Saved for the whole company.
            </p>
          </div>
        </div>
      )}

      {/* ============ REGISTER ============ */}
      {section === 'register' && (
        <div className="space-y-5">
          {canWrite && (
            <form onSubmit={handleSubmit} className={`${cardCls} space-y-4`}>
              <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3">
                <h3 className="text-base font-bold text-[var(--ink)] m-0">{editingId ? 'Edit ACID record' : 'Register ACID for a B/L'}</h3>
                {editingId && (
                  <button type="button" onClick={resetForm} className={btnCls}>
                    Cancel edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className={labelCls}>Bill of lading *</label>
                  <select value={blId} onChange={(e) => setBlId(e.target.value)} className={`${inputCls} font-semibold`}>
                    {[...egyptBls, ...bls.filter((b) => !isEgyptPort(b.pod))].map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.no} ({b.pod}){isEgyptPort(b.pod) ? '' : ' · not Egypt'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>ACI exemption</label>
                  <select value={exempt} onChange={(e) => setExempt(e.target.value as any)} className={inputCls}>
                    <option value="">Not exempt (ACID required)</option>
                    {Object.entries(EXEMPTION_REASONS).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                {exempt ? (
                  <div className="md:col-span-2">
                    <label className={labelCls}>Exemption approval reference *</label>
                    <input value={exemptRef} onChange={(e) => setExemptRef(e.target.value)} className={`${inputCls} font-mono`} placeholder="Customs approval / letter no." />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className={labelCls}>ACID (19 digits) *</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={19}
                        value={acid}
                        onChange={(e) => setAcid(e.target.value.replace(/\D/g, ''))}
                        placeholder="e.g. 4005202612345678901"
                        className={`${inputCls} font-mono font-bold tracking-wider`}
                      />
                      <div className="text-[10px] mt-0.5 text-[var(--mut)]">{acid.length}/19</div>
                    </div>
                    <div>
                      <label className={labelCls}>ACID issued on</label>
                      <DateInput value={issuedOn} onChange={(e) => setIssuedOn(e.target.value)} className={inputCls} />
                    </div>
                  </>
                )}
                <div>
                  <label className={labelCls}>Importer tax no. (9 digits)</label>
                  <input value={importerTax} onChange={(e) => setImporterTax(e.target.value)} placeholder="e.g. 492817291" className={`${inputCls} font-mono`} />
                  {importerTax && validateImporterTax(importerTax) && <div className="text-[10px] text-amber-500 mt-0.5">{validateImporterTax(importerTax)}</div>}
                </div>
                <div>
                  <label className={labelCls}>Exporter country (ISO 2)</label>
                  <input maxLength={2} value={exporterCc} onChange={(e) => setExporterCc(e.target.value.toUpperCase())} placeholder="IT" className={`${inputCls} font-mono uppercase`} />
                </div>
                <div>
                  <label className={labelCls}>Exporter ID type</label>
                  <select value={exporterType} onChange={(e) => setExporterType(e.target.value as any)} className={inputCls}>
                    <option value="02">02 · VAT number</option>
                    <option value="01">01 · Company registry</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Exporter ID number</label>
                  <input value={exporterVat} onChange={(e) => setExporterVat(e.target.value)} placeholder="e.g. 01928374812" className={`${inputCls} font-mono`} />
                  {exporterCc && exporterVat && (
                    <div className="text-[10px] text-[var(--mut)] mt-0.5 font-mono">
                      {validateExporterId(exporterCc, exporterType, exporterVat) || exporterNumber(exporterCc, exporterType, exporterVat)}
                    </div>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Exporter legal name</label>
                  <input value={exporterName} onChange={(e) => setExporterName(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>ETA / berthing at Egyptian port</label>
                  <DateInput value={eta} onChange={(e) => setEta(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Status</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value as any)} className={`${inputCls} font-semibold`}>
                    {ACID_STATUSES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className={labelCls}>Notes</label>
                  <input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
                </div>
              </div>
              <div className="flex justify-between items-center gap-2 pt-2 border-t border-[var(--ln)]">
                <span className="text-[11px] text-[var(--mut)]">Saving also writes the ACID, importer tax and exporter ID onto the B/L.</span>
                <button type="submit" className={primaryBtn}>
                  {editingId ? 'Save changes' : 'Register ACID'}
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex gap-2 flex-wrap">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ACID, B/L, consignee, vessel" className={`${inputBase} w-64`} />
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputBase} w-48`}>
                <option value="all">All statuses</option>
                {ACID_STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => setExpandedIds(Object.fromEntries(acids.map((a) => [a.id, true])))} className={btnCls}>
                Expand all
              </button>
              <button type="button" onClick={() => setExpandedIds({})} className={btnCls}>
                Collapse all
              </button>
            </div>
            <div className="text-[var(--mut)]">
              {filteredAcids.length} of {acids.length} record(s)
            </div>
          </div>

          <div className="space-y-3">
            {filteredAcids.map((rec) => {
              const linkedBl = blFor(rec);
              const gate = loadingGate(rec, linkedBl, nowMs);
              const checks = acidChecks(rec, linkedBl, nowMs);
              const validity = acidValidity(rec, nowMs);
              const lc = lastCheck(rec);
              const isExpanded = !!expandedIds[rec.id];
              const cf = checkForm[rec.id] || { result: 'valid' as const, request_id: '', response_id: '', note: '' };
              return (
                <div key={rec.id} className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] overflow-hidden shadow-sm">
                  <div
                    onClick={() => setExpandedIds((p) => ({ ...p, [rec.id]: !p[rec.id] }))}
                    className="p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-[var(--ln)]/10"
                  >
                    <div className="flex items-center gap-3">
                      {isExpanded ? <ChevronDown className="w-4 h-4 text-[var(--mut)]" /> : <ChevronRight className="w-4 h-4 text-[var(--mut)]" />}
                      <div>
                        <span className="font-mono font-bold text-sm text-[var(--ink)] tracking-wider">{rec.exempt ? 'EXEMPT' : rec.acid}</span>
                        <span className="text-xs text-[var(--mut)] ml-2">
                          B/L <strong>{linkedBl?.no || 'unlinked'}</strong> · {linkedBl?.vessel} {linkedBl?.voyage_no} · {linkedBl?.pod}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Chip
                        cls={
                          rec.status === 'cleared' || rec.status === 'accepted'
                            ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                            : rec.status === 'correction'
                              ? 'bg-red-500/15 text-red-500 border-red-500/30'
                              : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                        }
                      >
                        {ACID_STATUSES.find((s) => s.key === rec.status)?.label || rec.status}
                      </Chip>
                      <Chip cls={GATE_CHIP[gate.status].cls}>{GATE_CHIP[gate.status].label}</Chip>
                      {validity && !['on_bl', 'manifest_submitted', 'accepted', 'cleared'].includes(rec.status) && validity.daysLeft <= 14 && (
                        <Chip cls="bg-red-500/10 text-red-500 border-red-500/30">{validity.expired ? 'ACID expired' : `Expires in ${validity.daysLeft}d`}</Chip>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="p-5 pt-3 border-t border-[var(--ln)] space-y-4 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                        {[
                          ['Importer tax no.', rec.importer_tax || '-'],
                          ['Exporter', `${rec.exporter_name || ''} ${exporterNumber(rec.exporter_cc, rec.exporter_id_type, rec.exporter_vat)}`],
                          ['Consignee', linkedBl?.consignee || '-'],
                          ['Route', `${linkedBl?.pol || ''} → ${linkedBl?.pod || ''}`],
                          ['Issued / expires', `${fmtDateOr(rec.issued_on)}${validity ? ` → ${fmtDate(validity.expiresOn)}` : ''}`],
                          ['ETA (berthing)', fmtDateOr(rec.eta)],
                          ['Manifest ref', `${rec.manifest_ref || '-'} ${fmtDate(rec.manifest_on)}`],
                          ['Cargo', `${linkedBl?.cargo || ''} (${linkedBl?.gross_weight || '-'} kg)`],
                        ].map(([k, v]) => (
                          <div key={k} className="p-2.5 rounded-xl border border-[var(--ln)]/50 bg-[var(--bg)]/40">
                            <div className="text-[10px] uppercase font-bold text-[var(--mut)]">{k}</div>
                            <div className="font-medium text-[var(--ink)] mt-0.5 break-words">{v}</div>
                          </div>
                        ))}
                      </div>

                      <div className="grid md:grid-cols-2 gap-4">
                        {/* Checklist */}
                        <div>
                          <h4 className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider mb-2">ACI checklist</h4>
                          <ul className="space-y-1 m-0 p-0 list-none">
                            {checks.map((c) => (
                              <li key={c.key} className="flex items-start gap-2">
                                {c.ok ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                                ) : (
                                  <X className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${c.blocking ? 'text-red-500' : 'text-amber-500'}`} />
                                )}
                                <span>
                                  <span className="font-semibold text-[var(--ink)]">{c.label}</span>
                                  {c.detail && <span className="text-[var(--mut)]"> · {c.detail}</span>}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* CargoX */}
                        {!rec.exempt && (
                          <div>
                            <h4 className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider mb-2">CargoX documents (click to change)</h4>
                            <div className="space-y-1">
                              {CARGOX_DOCS.map((d) => {
                                const st: CargoxState = (rec.cargox || {})[d.key] || 'missing';
                                return (
                                  <button
                                    key={d.key}
                                    type="button"
                                    disabled={!canWrite}
                                    onClick={() => cycleCargox(rec, d.key)}
                                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/20 text-left"
                                  >
                                    <span className="text-[var(--ink)]">
                                      {d.label}
                                      {!d.required && <span className="text-[var(--mut)]"> (if applicable)</span>}
                                    </span>
                                    <Chip
                                      cls={
                                        st === 'shared'
                                          ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                                          : st === 'uploaded'
                                            ? 'bg-sky-500/15 text-sky-500 border-sky-500/30'
                                            : 'bg-[var(--ln)]/30 text-[var(--mut)] border-[var(--ln)]'
                                      }
                                    >
                                      {st === 'shared' ? 'Shared to Nafeza' : st === 'uploaded' ? 'Uploaded' : 'Missing'}
                                    </Chip>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Verification log */}
                      {!rec.exempt && (
                        <div>
                          <h4 className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider mb-2">Nafeza verification log</h4>
                          {(rec.checks || []).length === 0 && <div className="text-[var(--mut)] italic mb-2">No verification recorded yet.</div>}
                          <div className="space-y-1 mb-2">
                            {(rec.checks || []).map((c, i) => (
                              <div key={i} className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--mut)]">
                                <Clock className="w-3 h-3" />
                                <span>{fmtDate(c.at)}</span>
                                <span className={`font-bold ${c.result === 'valid' ? 'text-emerald-500' : 'text-red-500'}`}>{c.result.toUpperCase()}</span>
                                {c.request_id && <span className="font-mono">req {c.request_id}</span>}
                                {c.response_id && <span className="font-mono">resp {c.response_id}</span>}
                                {c.note && <span>· {c.note}</span>}
                                <span>· {c.user}</span>
                              </div>
                            ))}
                          </div>
                          {canWrite && (
                            <div className="flex flex-wrap items-end gap-2">
                              <select
                                value={cf.result}
                                onChange={(e) => setCheckForm((p) => ({ ...p, [rec.id]: { ...cf, result: e.target.value as any } }))}
                                className={`${inputBase} w-36`}
                              >
                                <option value="valid">Valid</option>
                                <option value="invalid">Invalid ACID</option>
                                <option value="mismatch">Tax / exporter mismatch</option>
                              </select>
                              <input
                                value={cf.request_id}
                                onChange={(e) => setCheckForm((p) => ({ ...p, [rec.id]: { ...cf, request_id: e.target.value } }))}
                                placeholder="Request ID"
                                className={`${inputBase} w-36 font-mono`}
                              />
                              <input
                                value={cf.response_id}
                                onChange={(e) => setCheckForm((p) => ({ ...p, [rec.id]: { ...cf, response_id: e.target.value } }))}
                                placeholder="Response ID"
                                className={`${inputBase} w-36 font-mono`}
                              />
                              <input
                                value={cf.note}
                                onChange={(e) => setCheckForm((p) => ({ ...p, [rec.id]: { ...cf, note: e.target.value } }))}
                                placeholder="Note"
                                className={`${inputBase} w-48`}
                              />
                              <button type="button" onClick={() => handleRecordCheck(rec)} className={primaryBtn}>
                                Record check
                              </button>
                            </div>
                          )}
                          {lc && <div className="text-[10px] text-[var(--mut)] mt-1">Keep the request / response ids: ECA compares them with its own log if a discrepancy appears after arrival.</div>}
                        </div>
                      )}

                      {rec.notes && (
                        <div className="p-2.5 rounded-xl border border-[var(--ln)]/50 bg-[var(--bg)]/30">
                          <strong>Notes:</strong> {rec.notes}
                        </div>
                      )}

                      <div>
                        <h4 className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider mb-2">History</h4>
                        <div className="space-y-1">
                          {(rec.hist || []).map((h, i) => (
                            <div key={i} className="flex items-center gap-2 text-[11px] text-[var(--mut)]">
                              <Clock className="w-3 h-3" />
                              <span>{fmtDate(h.at)}</span>
                              <span className="font-semibold text-[var(--ink)]">{ACID_STATUSES.find((s) => s.key === h.s)?.label || h.s}</span>
                              <span>· {h.user}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--ln)]">
                        {canWrite && (
                          <>
                            <button type="button" onClick={() => handleNextStatus(rec)} className={primaryBtn}>
                              Advance to next step
                            </button>
                            <button type="button" onClick={() => handleMarkCorrection(rec)} className="px-3 py-1.5 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs font-semibold">
                              Correction needed
                            </button>
                          </>
                        )}
                        <button type="button" onClick={() => printSheet(rec)} className={`${btnCls} flex items-center gap-1`}>
                          <FileText className="w-3.5 h-3.5" /> Print details sheet
                        </button>
                        {canWrite && (
                          <>
                            <button type="button" onClick={() => handleEditClick(rec)} className="p-1.5 rounded-xl border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[var(--mut)]" title="Edit">
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(rec.id)}
                              className={`p-1.5 rounded-xl border text-xs font-bold ${deleteArmId === rec.id ? 'bg-red-500 text-white border-red-500 px-2' : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'}`}
                              title="Delete"
                            >
                              {deleteArmId === rec.id ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {filteredAcids.length === 0 && (
              <div className="p-8 text-center rounded-2xl border border-[var(--ln)] bg-[var(--sf)] text-xs text-[var(--mut)] italic">No ACID records match.</div>
            )}
          </div>
        </div>
      )}

      {/* ============ LOADING GATE ============ */}
      {section === 'loading' && (
        <div className={cardCls}>
          <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-1">Loading gate: Egypt-bound B/Ls</h4>
          <p className="text-[11px] text-[var(--mut)] mt-0 mb-3">
            A B/L is clear to load only with a valid 19-digit ACID, a 9-digit importer tax no., a complete exporter ID, a "valid" Nafeza check and an
            unexpired ACID. Exempt cargo needs its approval reference.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left text-[10px] uppercase text-[var(--mut)]">
                  {['B/L', 'Vessel / voyage', 'Shipper → consignee', 'ACID', 'Gate', 'Why', ''].map((h) => (
                    <th key={h} className="p-2 border-b border-[var(--ln)]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {gates.map(({ bl, rec, gate }) => (
                  <tr key={bl.id} className="align-top">
                    <td className="p-2 border-b border-[var(--ln)]/60 font-mono font-bold">{bl.no}</td>
                    <td className="p-2 border-b border-[var(--ln)]/60">
                      {bl.vessel} / {bl.voyage_no}
                      <div className="text-[var(--mut)]">
                        {bl.pol} → {bl.pod}
                      </div>
                    </td>
                    <td className="p-2 border-b border-[var(--ln)]/60">
                      {bl.shipper}
                      <div className="text-[var(--mut)]">{bl.consignee}</div>
                    </td>
                    <td className="p-2 border-b border-[var(--ln)]/60 font-mono">{rec?.exempt ? 'exempt' : rec?.acid || bl.acid_no || '-'}</td>
                    <td className="p-2 border-b border-[var(--ln)]/60">
                      <Chip cls={GATE_CHIP[gate.status].cls}>{GATE_CHIP[gate.status].label}</Chip>
                    </td>
                    <td className="p-2 border-b border-[var(--ln)]/60 text-[var(--mut)]">{gate.reasons.join('; ') || '-'}</td>
                    <td className="p-2 border-b border-[var(--ln)]/60 whitespace-nowrap">
                      {canWrite && !rec && (
                        <button type="button" className={btnCls} onClick={() => startNewFor(bl)}>
                          Register ACID
                        </button>
                      )}
                      {rec && (
                        <button
                          type="button"
                          className={btnCls}
                          onClick={() => {
                            setExpandedIds({ [rec.id]: true });
                            setQuery(bl.no);
                            setStatusFilter('all');
                            setSection('register');
                          }}
                        >
                          Open
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {gates.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[var(--mut)] italic">
                      No B/Ls with an Egyptian port of discharge.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============ MANIFEST ============ */}
      {section === 'manifest' && (
        <div className="space-y-4">
          <div className="text-xs text-[var(--mut)] flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              One filing per Egypt-bound vessel / voyage. ETA comes from the ship particulars in Sea Cargo Manifest (arrival date), else from
              the booking. Accepted methods: EDIFACT CUSCAR D95B (ACID in RFF+AFM after the consignee NAD), ECA XML (ACID, ImporterTaxNumber,
              ExporterNumber tags) or direct entry. Filing is done on Nafeza; record the outcome here.
            </span>
          </div>
          {voyages.map((v) => {
            const nf = v.info.nafeza || {};
            const st: ManifestFilingStatus = nf.status || 'not_started';
            const eta = etaForVoyage(v);
            const dl = manifestDeadline(eta, nowMs);
            const lines = v.bls.map((b) => ({ b, rec: recFor(b), gate: loadingGate(recFor(b), b, nowMs) }));
            const ready = lines.filter((l) => l.gate.status === 'clear' || l.gate.status === 'exempt').length;
            const done = ['submitted', 'accepted', 'amended'].includes(st);
            return (
              <div key={v.key} className={`${cardCls} space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-[var(--ink)] flex items-center gap-2">
                      <Ship className="w-4 h-4" /> {v.key}
                    </div>
                    <div className="text-[11px] text-[var(--mut)]">
                      ETA {fmtDateOr(eta, 'not set')} · manifest no. {v.info.manifest_no || '-'}
                      {v.info.status === 'final' ? ' · manifest marked done' : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    <Chip
                      cls={
                        st === 'accepted'
                          ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                          : st === 'rejected'
                            ? 'bg-red-500/15 text-red-500 border-red-500/30'
                            : st === 'submitted' || st === 'amended'
                              ? 'bg-sky-500/15 text-sky-500 border-sky-500/30'
                              : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                      }
                    >
                      {MANIFEST_STATUSES.find((s) => s.key === st)?.label}
                    </Chip>
                    {dl && !done && (
                      <Chip
                        cls={
                          dl.level === 'overdue' || dl.level === 'urgent'
                            ? 'bg-red-500/10 text-red-500 border-red-500/30'
                            : dl.level === 'soon'
                              ? 'bg-amber-500/10 text-amber-500 border-amber-500/30'
                              : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                        }
                      >
                        {dl.hoursLeft < 0 ? `Overdue by ${formatHours(dl.hoursLeft)}` : `Due in ${formatHours(dl.hoursLeft)}`}
                      </Chip>
                    )}
                    <Chip cls="bg-[var(--ln)]/30 text-[var(--ink)] border-[var(--ln)]">
                      ACI ready {ready}/{lines.length}
                    </Chip>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <tbody>
                      {lines.map(({ b, rec, gate }) => (
                        <tr key={b.id}>
                          <td className="p-1.5 border-b border-[var(--ln)]/50 font-mono font-bold">{b.no}</td>
                          <td className="p-1.5 border-b border-[var(--ln)]/50 font-mono">{rec?.exempt ? 'exempt' : rec?.acid || '-'}</td>
                          <td className="p-1.5 border-b border-[var(--ln)]/50 font-mono">{rec?.importer_tax || '-'}</td>
                          <td className="p-1.5 border-b border-[var(--ln)]/50 font-mono">{rec ? exporterNumber(rec.exporter_cc, rec.exporter_id_type, rec.exporter_vat) : '-'}</td>
                          <td className="p-1.5 border-b border-[var(--ln)]/50">
                            <Chip cls={GATE_CHIP[gate.status].cls}>{GATE_CHIP[gate.status].label}</Chip>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {canWrite && (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs items-end">
                    <div>
                      <label className={labelCls}>Filing method</label>
                      <select value={nf.method || 'cuscar'} onChange={(e) => saveVoy(v.key, (n) => (n.method = e.target.value))} className={inputCls}>
                        {MANIFEST_METHODS.map((m) => (
                          <option key={m.key} value={m.key}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Nafeza manifest reference</label>
                      <input
                        defaultValue={nf.ref || ''}
                        onBlur={(e) => e.target.value !== (nf.ref || '') && saveVoy(v.key, (n) => (n.ref = e.target.value.trim()))}
                        className={`${inputCls} font-mono`}
                        placeholder="e.g. ALX-2026-001234"
                      />
                    </div>
                    <div className="sm:col-span-2 flex flex-wrap gap-2">
                      <button type="button" className={btnCls} onClick={() => setFiling(v, 'ready')} disabled={st !== 'not_started' && st !== 'rejected'}>
                        Mark ready
                      </button>
                      <button
                        type="button"
                        className={primaryBtn}
                        onClick={() => {
                          if (ready < lines.length && !confirm(`${lines.length - ready} B/L(s) are not ACI-ready. Nafeza will reject those lines. Record as submitted anyway?`)) return;
                          setFiling(v, 'submitted');
                        }}
                        disabled={done && st !== 'amended'}
                      >
                        Submitted on Nafeza
                      </button>
                      <button type="button" className={btnCls} onClick={() => setFiling(v, 'accepted')} disabled={!['submitted', 'amended'].includes(st)}>
                        Accepted
                      </button>
                      <button
                        type="button"
                        className="px-3 py-1.5 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs font-semibold disabled:opacity-40"
                        disabled={!['submitted', 'amended'].includes(st)}
                        onClick={() => {
                          const note = prompt('Rejection reason from Nafeza:') || '';
                          setFiling(v, 'rejected', { note });
                        }}
                      >
                        Rejected
                      </button>
                      <button type="button" className={btnCls} onClick={() => setFiling(v, 'amended')} disabled={st !== 'accepted'}>
                        Amendment filed
                      </button>
                    </div>
                  </div>
                )}

                {(nf.hist || []).length > 0 && (
                  <div className="space-y-1">
                    {(nf.hist || []).map((h: any, i: number) => (
                      <div key={i} className="flex items-center gap-2 text-[11px] text-[var(--mut)]">
                        <Clock className="w-3 h-3" />
                        <span>{fmtDate(String(h.at))}</span>
                        <span className="font-semibold text-[var(--ink)]">{MANIFEST_STATUSES.find((s) => s.key === h.s)?.label || h.s}</span>
                        {h.note && <span>· {h.note}</span>}
                        <span>· {h.user}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {voyages.length === 0 && (
            <div className="p-8 text-center rounded-2xl border border-[var(--ln)] bg-[var(--sf)] text-xs text-[var(--mut)] italic">No Egypt-bound voyages.</div>
          )}
        </div>
      )}

      {/* ============ RELEASE ============ */}
      {section === 'release' && (
        <div className={cardCls}>
          <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-1">Delivery order and customs release (Egyptian imports)</h4>
          <p className="text-[11px] text-[var(--mut)] mt-0 mb-3">
            The consignee's broker clears the customs declaration on Nafeza against the accepted manifest line; the line issues the D/O once charges
            are paid and the original B/L is surrendered (or a telex / seaway release applies). Click a step to stamp today, click again to clear it.
          </p>
          <div className="space-y-3">
            {egyptBls.map((b) => {
              const rec = recFor(b);
              if (!rec) {
                return (
                  <div key={b.id} className="p-3 rounded-xl border border-[var(--ln)] text-xs flex justify-between items-center">
                    <span>
                      <span className="font-mono font-bold">{b.no}</span> <span className="text-[var(--mut)]">· register an ACID first</span>
                    </span>
                    {canWrite && (
                      <button type="button" className={btnCls} onClick={() => startNewFor(b)}>
                        Register ACID
                      </button>
                    )}
                  </div>
                );
              }
              const rel = rec.release || {};
              const blockers = releaseBlockers(b, rec, invoices);
              const doBlocked = blockers.length > 0 && !rel.do_on;
              return (
                <div key={b.id} className="p-3 rounded-xl border border-[var(--ln)] text-xs space-y-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>
                      <span className="font-mono font-bold">{b.no}</span>
                      <span className="text-[var(--mut)]">
                        {' '}
                        · {b.consignee} · {b.bl_type ? b.bl_type.replace('_', ' ') : 'not issued'} · {b.freight_terms}
                      </span>
                    </span>
                    {rel.gate_out_on ? (
                      <Chip cls="bg-emerald-500/15 text-emerald-500 border-emerald-500/30">Delivered {fmtDate(rel.gate_out_on)}</Chip>
                    ) : blockers.length ? (
                      <Chip cls="bg-amber-500/15 text-amber-500 border-amber-500/30">{blockers.length} blocker(s)</Chip>
                    ) : (
                      <Chip cls="bg-sky-500/15 text-sky-500 border-sky-500/30">Ready for D/O</Chip>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DO_STEPS.map((s) => {
                      const val = (rel as any)[s.key] as string | undefined;
                      const noDoKey = s.key === 'do_on' && !hasPermission(user.role, 'acid.issue_do');
                      const disabled = !canWrite || noDoKey || (s.key === 'do_on' && doBlocked);
                      return (
                        <button
                          key={s.key}
                          type="button"
                          disabled={disabled}
                          title={noDoKey ? 'Issuing a D/O needs the Issue D/O permission' : s.key === 'do_on' && doBlocked ? blockers.join('; ') : ''}
                          onClick={() => setReleaseStep(rec, s.key, val ? '' : today())}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold disabled:opacity-40 ${
                            val ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' : 'border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/30'
                          }`}
                        >
                          {val ? <Check className="w-3 h-3 inline mr-1" /> : null}
                          {s.label}
                          {val ? ` · ${val}` : ''}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    <input
                      defaultValue={rel.do_no || ''}
                      placeholder="D/O no."
                      disabled={!canWrite}
                      onBlur={(e) => e.target.value !== (rel.do_no || '') && setReleaseStep(rec, 'do_no', e.target.value.trim())}
                      className={`${inputBase} w-40 font-mono`}
                    />
                    <input
                      defaultValue={rel.release_no || ''}
                      placeholder="Customs release / declaration no."
                      disabled={!canWrite}
                      onBlur={(e) => e.target.value !== (rel.release_no || '') && setReleaseStep(rec, 'release_no', e.target.value.trim())}
                      className={`${inputBase} w-64 font-mono`}
                    />
                    <input
                      type="number"
                      min={1}
                      defaultValue={rel.do_free_days ?? ''}
                      placeholder="Free days"
                      disabled={!canWrite}
                      onBlur={(e) => {
                        const n = parseInt(e.target.value, 10);
                        if (n > 0 && n !== rel.do_free_days) setReleaseStep(rec, 'do_free_days', n as any);
                      }}
                      className={`${inputBase} w-24 font-mono`}
                    />
                    {blockers.length > 0 && !rel.gate_out_on && <span className="text-amber-500">{blockers.join(' · ')}</span>}
                  </div>
                  {rel.do_on && (() => {
                    const validUntil = rel.do_free_days ? addDaysIso(rel.do_on, rel.do_free_days - 1) : '';
                    const expired = !!validUntil && validUntil < today() && !rel.gate_out_on;
                    const cnos = (b.containers || []).map((c) => c.container_no).filter(Boolean);
                    const gated = cnos.filter((c) => (db.cmoves || []).some((m) => m.cno === c && m.event === 'gate_out' && m.date >= rel.do_on!.slice(0, 10))).length;
                    return (
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--mut)]">
                        {validUntil && (
                          <span className={expired ? 'font-semibold text-[var(--rd)]' : ''}>
                            {expired ? `D/O expired on ${fmtDate(validUntil)}: free time is over` : `D/O valid until ${fmtDate(validUntil)} (${rel.do_free_days} free days)`}
                          </span>
                        )}
                        {cnos.length > 0 && <span>Containers gated out (move log): {gated} / {cnos.length}</span>}
                        <button type="button" className={btnCls} onClick={() => printDeliveryOrder(db, b, rec, validUntil)}>
                          <Printer className="w-3.5 h-3.5" /> Print D/O
                        </button>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
            {egyptBls.length === 0 && <div className="text-xs text-[var(--mut)] italic">No B/Ls with an Egyptian port of discharge.</div>}
          </div>
        </div>
      )}

      {/* ============ AMENDMENTS ============ */}
      {section === 'amend' && (
        <div className="space-y-4">
          {canWrite && (
            <form onSubmit={addAmendment} className={`${cardCls} space-y-3`}>
              <h4 className="text-sm font-bold text-[var(--ink)] m-0">Request a manifest / ACI amendment</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2 text-xs">
                <div>
                  <label className={labelCls}>B/L *</label>
                  <select value={amBl} onChange={(e) => setAmBl(e.target.value)} className={inputCls} required>
                    <option value="">Select</option>
                    {egyptBls.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.no}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Field</label>
                  <select value={amField} onChange={(e) => setAmField(e.target.value)} className={inputCls}>
                    {AMEND_FIELDS.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>From</label>
                  <input value={amFrom} onChange={(e) => setAmFrom(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>To *</label>
                  <input value={amTo} onChange={(e) => setAmTo(e.target.value)} className={inputCls} required />
                </div>
                <div>
                  <label className={labelCls}>Reason</label>
                  <input value={amReason} onChange={(e) => setAmReason(e.target.value)} className={inputCls} />
                </div>
              </div>
              {(() => {
                const b = bls.find((x) => x.id === amBl);
                const loaded = b && (b.status === 'issued' || b.status === 'released' || !!b.on_board_date);
                if (loaded && RISKY_FIELDS.includes(amField)) {
                  return (
                    <div className="text-[11px] text-red-500 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Cargo is already loaded. Carriers and ECA generally refuse changes to consignee, ACI references or an
                      Egyptian destination after loading; expect rejection or a customs fine.
                    </div>
                  );
                }
                return null;
              })()}
              <div className="flex justify-between items-center">
                <span className="text-[11px] text-[var(--mut)]">Charge the amendment fee from Amend &amp; Cancel Fees where your tariff applies.</span>
                <button type="submit" className={primaryBtn}>
                  Add request
                </button>
              </div>
            </form>
          )}

          <div className={cardCls}>
            <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-3">Amendment log</h4>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left text-[10px] uppercase text-[var(--mut)]">
                  {['Date', 'B/L', 'Field', 'From → to', 'Reason', 'Status', ''].map((h) => (
                    <th key={h} className="p-2 border-b border-[var(--ln)]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {acids
                  .flatMap((r) => (r.amendments || []).map((a) => ({ r, a })))
                  .sort((x, y) => y.a.at.localeCompare(x.a.at))
                  .map(({ r, a }) => (
                    <tr key={a.id} className="align-top">
                      <td className="p-2 border-b border-[var(--ln)]/60 whitespace-nowrap">{fmtDate(a.at)}</td>
                      <td className="p-2 border-b border-[var(--ln)]/60 font-mono">{blFor(r)?.no}</td>
                      <td className="p-2 border-b border-[var(--ln)]/60">{a.field}</td>
                      <td className="p-2 border-b border-[var(--ln)]/60">
                        {a.from || '-'} → <strong>{a.to}</strong>
                      </td>
                      <td className="p-2 border-b border-[var(--ln)]/60 text-[var(--mut)]">{a.reason || '-'}</td>
                      <td className="p-2 border-b border-[var(--ln)]/60">
                        <Chip
                          cls={
                            a.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                              : a.status === 'rejected'
                                ? 'bg-red-500/15 text-red-500 border-red-500/30'
                                : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                          }
                        >
                          {a.status}
                        </Chip>
                      </td>
                      <td className="p-2 border-b border-[var(--ln)]/60 whitespace-nowrap space-x-1">
                        {canWrite && a.status === 'requested' && (
                          <button type="button" className={btnCls} onClick={() => setAmendStatus(r, a.id, 'filed')}>
                            Filed on Nafeza
                          </button>
                        )}
                        {canWrite && (a.status === 'requested' || a.status === 'filed') && (
                          <>
                            <button type="button" className={btnCls} onClick={() => setAmendStatus(r, a.id, 'approved')}>
                              Approved
                            </button>
                            <button type="button" className={btnCls} onClick={() => setAmendStatus(r, a.id, 'rejected')}>
                              Rejected
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                {acids.every((r) => !(r.amendments || []).length) && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[var(--mut)] italic">
                      No amendments recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

function addDaysIso(d: string, n: number): string {
  const t = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}


/** Delivery order on its own printable page. */
function printDeliveryOrder(db: ShipERPDatabase, b: BillOfLading, rec: AcidRecord, validUntil: string) {
  const rel = rec.release || {};
  const brand: any = db.brand || {};
  const rows = (b.containers || [])
    .map((c) => `<tr><td>${esc(c.container_no)}</td><td>${esc(c.container_type)}</td><td>${esc(c.seal_no)}</td><td>${esc(c.packages)} ${esc(c.package_kind)}</td><td style="text-align:right">${esc(c.gross_kg)}</td></tr>`)
    .join('');
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><title>D/O ${esc(rel.do_no || b.no)}</title>
<style>body{font-family:Arial,sans-serif;font-size:12px;margin:24px;color:#000}h1{font-size:20px;text-align:center;letter-spacing:2px}
table{width:100%;border-collapse:collapse;margin-top:8px}td,th{border:1px solid #000;padding:5px;text-align:left}th{background:#eee}.k{width:30%;font-weight:bold}</style></head><body>
<div style="font-weight:bold;font-size:14px">${esc(brand.name || 'ShipERP')}</div>
<h1>DELIVERY ORDER</h1>
<table>
<tr><td class="k">D/O no.</td><td>${esc(rel.do_no || '-')}</td></tr>
<tr><td class="k">Issued on</td><td>${esc(fmtDate(rel.do_on))}</td></tr>
${validUntil ? `<tr><td class="k">Valid until</td><td>${esc(fmtDate(validUntil))} (${esc(rel.do_free_days)} free days)</td></tr>` : ''}
<tr><td class="k">B/L no.</td><td>${esc(b.no)}</td></tr>
<tr><td class="k">ACID</td><td>${esc(rec.acid)}</td></tr>
<tr><td class="k">Vessel / voyage</td><td>${esc(b.vessel)} / ${esc(b.voyage_no)}</td></tr>
<tr><td class="k">Port of discharge</td><td>${esc(b.pod)}</td></tr>
<tr><td class="k">Consignee</td><td>${esc(b.consignee)}</td></tr>
<tr><td class="k">Cargo</td><td>${esc(b.cargo)}</td></tr>
</table>
<table><tr><th>Container</th><th>Type</th><th>Seal</th><th>Packages</th><th style="text-align:right">Gross kg</th></tr>${rows || '<tr><td colspan="5">-</td></tr>'}</table>
<p style="margin-top:24px">Please deliver the above cargo to the consignee or their authorised customs broker against customs release.</p>
<p style="margin-top:48px">Authorised signature and stamp: ____________________</p>
<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}
