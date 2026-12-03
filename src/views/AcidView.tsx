import React, { useState } from 'react';
import { ShipERPDatabase, User, AcidRecord } from '../types/erp';
import {
  calculateAcidDeadline,
} from '../utils/calculations';
import { logAudit, uid, nowIso } from '../services/db';
import { ShieldCheck, AlertTriangle, ExternalLink, Check, Clock, ChevronDown, ChevronRight, FileText, Trash2, Edit3 } from 'lucide-react';

interface AcidViewProps {
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onShowDetailsSheet: (acid: AcidRecord) => void;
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

export const AcidView: React.FC<AcidViewProps> = ({
  db,
  user,
  onSaveDb,
  onShowDetailsSheet,
}) => {
  const canWrite = user.role === 'admin' || user.role === 'ops';
  const acids = db.acids || [];
  const bls = db.bls;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteArmId, setDeleteArmId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Form fields
  const [blId, setBlId] = useState(bls[0]?.id || '');
  const [acid, setAcid] = useState('');
  const [importerTax, setImporterTax] = useState('');
  const [exporterVat, setExporterVat] = useState('');
  const [exporterCc, setExporterCc] = useState('IT');
  const [exporterName, setExporterName] = useState('');
  const [requestedOn, setRequestedOn] = useState('');
  const [issuedOn, setIssuedOn] = useState(nowIso().slice(0, 10));
  const [vtype, setVtype] = useState<'short' | 'other'>('other');
  const [eta, setEta] = useState('');
  const [status, setStatus] = useState<AcidRecord['status']>('issued');
  const [manifestRef, setManifestRef] = useState('');
  const [manifestOn, setManifestOn] = useState('');
  const [notes, setNotes] = useState('');

  // Missing ACID check: BLs destined to Egypt (POD starting with EG) without ACID record
  const missingEgyptBls = bls.filter(
    (b) => /^EG/.test(b.pod || '') && !acids.some((a) => a.bl_id === b.id)
  );

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    acids.forEach((a) => (all[a.id] = true));
    setExpandedIds(all);
  };

  const collapseAll = () => {
    setExpandedIds({});
  };

  const resetForm = () => {
    setEditingId(null);
    setAcid('');
    setImporterTax('');
    setExporterVat('');
    setExporterCc('IT');
    setExporterName('');
    setNotes('');
    setManifestRef('');
    setManifestOn('');
  };

  const handleEditClick = (rec: AcidRecord) => {
    setEditingId(rec.id);
    setBlId(rec.bl_id);
    setAcid(rec.acid);
    setImporterTax(rec.importer_tax || '');
    setExporterVat(rec.exporter_vat || '');
    setExporterCc(rec.exporter_cc || 'IT');
    setExporterName(rec.exporter_name || '');
    setRequestedOn(rec.requested_on || '');
    setIssuedOn(rec.issued_on || '');
    setVtype(rec.vtype || 'other');
    setEta(rec.eta || '');
    setStatus(rec.status);
    setManifestRef(rec.manifest_ref || '');
    setManifestOn(rec.manifest_on || '');
    setNotes(rec.notes || '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAcid = acid.trim();
    if (!/^\d{19}$/.test(cleanAcid)) {
      alert('The ACID number must be exactly 19 numeric digits according to the Egyptian Customs Authority.');
      return;
    }

    const newDb = { ...db };
    newDb.acids = newDb.acids || [];

    const selectedBl = newDb.bls.find((b) => b.id === blId);

    if (editingId) {
      const idx = newDb.acids.findIndex((a) => a.id === editingId);
      if (idx !== -1) {
        const prev = newDb.acids[idx];
        const statusChanged = prev.status !== status;
        newDb.acids[idx] = {
          ...prev,
          bl_id: blId,
          acid: cleanAcid,
          importer_tax: importerTax,
          exporter_vat: exporterVat,
          exporter_cc: exporterCc.toUpperCase(),
          exporter_name: exporterName,
          requested_on: requestedOn,
          issued_on: issuedOn,
          vtype,
          eta,
          status,
          manifest_ref: manifestRef,
          manifest_on: manifestOn,
          notes,
          ref_id: selectedBl?.ref_id,
          hist: statusChanged
            ? [...(prev.hist || []), { at: nowIso(), user: user.email, s: status }]
            : prev.hist,
        };
        logAudit(newDb, 'acid.edited', cleanAcid, user.email);
      }
    } else {
      if (newDb.acids.some((a) => a.acid === cleanAcid)) {
        alert('This 19-digit ACID is already recorded.');
        return;
      }

      const newRecord: AcidRecord = {
        id: uid(),
        bl_id: blId,
        acid: cleanAcid,
        importer_tax: importerTax,
        exporter_vat: exporterVat,
        exporter_cc: exporterCc.toUpperCase(),
        exporter_name: exporterName,
        requested_on: requestedOn,
        issued_on: issuedOn,
        vtype,
        eta,
        status,
        manifest_ref: manifestRef,
        manifest_on: manifestOn,
        notes,
        ref_id: selectedBl?.ref_id,
        hist: [{ at: nowIso(), user: user.email, s: status }],
        branch_id: selectedBl?.branch_id,
        created_at: nowIso(),
        created_by: user.email,
      };

      newDb.acids.unshift(newRecord);

      // Update linked BL with Egyptian customs fields
      if (selectedBl) {
        selectedBl.acid_no = cleanAcid;
        selectedBl.importer_tax = importerTax;
        selectedBl.exporter_vat = exporterVat;
        selectedBl.exporter_cc = exporterCc.toUpperCase();
      }

      logAudit(newDb, 'acid.created', cleanAcid, user.email);
    }

    onSaveDb(newDb);
    resetForm();
  };

  const handleNextStatus = (rec: AcidRecord) => {
    const statusOrder: AcidRecord['status'][] = [
      'requested',
      'issued',
      'verified',
      'on_bl',
      'manifest_submitted',
      'accepted',
      'cleared',
    ];
    const currentIndex = statusOrder.indexOf(rec.status);
    const nextStatus = statusOrder[Math.min(currentIndex + 1, statusOrder.length - 1)];

    const newDb = { ...db };
    const target = newDb.acids?.find((a) => a.id === rec.id);
    if (!target) return;

    target.status = nextStatus;
    target.hist = target.hist || [];
    target.hist.push({ at: nowIso(), user: user.email, s: nextStatus });
    logAudit(newDb, 'acid.status_updated', `${target.acid} -> ${nextStatus}`, user.email);
    onSaveDb(newDb);
  };

  const handleMarkVerifiedToday = (rec: AcidRecord) => {
    const newDb = { ...db };
    const target = newDb.acids?.find((a) => a.id === rec.id);
    if (!target) return;

    target.verified_on = nowIso().slice(0, 10);
    if (['requested', 'issued'].includes(target.status)) {
      target.status = 'verified';
    }
    target.hist = target.hist || [];
    target.hist.push({ at: nowIso(), user: user.email, s: 'verified' });
    logAudit(newDb, 'acid.verified_nafeza', target.acid, user.email);
    onSaveDb(newDb);
  };

  const handleMarkCorrection = (rec: AcidRecord) => {
    const newDb = { ...db };
    const target = newDb.acids?.find((a) => a.id === rec.id);
    if (!target) return;

    target.status = 'correction';
    target.hist = target.hist || [];
    target.hist.push({ at: nowIso(), user: user.email, s: 'correction' });
    logAudit(newDb, 'acid.correction_needed', target.acid, user.email);
    onSaveDb(newDb);
  };

  const handleDelete = (recId: string) => {
    if (deleteArmId !== recId) {
      setDeleteArmId(recId);
      setTimeout(() => setDeleteArmId(null), 3000);
      return;
    }

    const newDb = { ...db };
    newDb.acids = (newDb.acids || []).filter((a) => a.id !== recId);
    logAudit(newDb, 'acid.deleted', recId, user.email);
    setDeleteArmId(null);
    onSaveDb(newDb);
  };

  return (
    <div className="space-y-6">
      {/* Nafeza Portal Banner */}
      <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[var(--ac)]" />
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              Nafeza Advanced Cargo Information (ACI) System — Egypt
            </h3>
          </div>
          <p className="text-xs text-[var(--mut)] mt-1 max-w-2xl">
            Egyptian Customs requires an active 19-digit ACID on all bills of lading and manifests prior to departure.
            Short-sea voyages require submission <strong>48 hours</strong> prior to ETA; deep-sea voyages require <strong>72 hours</strong>.
          </p>
        </div>

        <a
          href="https://www.nafeza.gov.eg/en"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 transition-all shadow-sm"
        >
          <span>Open nafeza.gov.eg</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Missing ACID Warning */}
      {missingEgyptBls.length > 0 && (
        <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-500 text-xs space-y-1">
          <div className="flex items-center gap-2 font-bold text-sm">
            <AlertTriangle className="w-4 h-4" />
            <span>Missing ACID Warning: {missingEgyptBls.length} B/L(s) Destined to Egyptian Ports</span>
          </div>
          <p className="text-[var(--ink)]">
            The following bills of lading have an Egyptian port of discharge but no linked ACID record:{' '}
            <strong>{missingEgyptBls.map((b) => b.no).join(', ')}</strong>.
            Cargo will not clear Egyptian customs without filing on Nafeza.
          </p>
        </div>
      )}

      {/* Creation / Edit Form */}
      {canWrite && (
        <form
          onSubmit={handleSubmit}
          className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              {editingId ? 'Edit Egyptian ACID Record' : 'Register New Nafeza ACID Record'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs px-2.5 py-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Linked Bill of Lading *
              </label>
              <select
                value={blId}
                onChange={(e) => setBlId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
              >
                {bls.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.no} ({b.shipper} &rarr; {b.pod.slice(0, 5)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                ACID (Exactly 19 Digits) *
              </label>
              <input
                type="text"
                pattern="\d{19}"
                maxLength={19}
                value={acid}
                onChange={(e) => setAcid(e.target.value.replace(/\D/g, ''))}
                placeholder="e.g. 2026100492817291048"
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono font-bold tracking-wider"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Egyptian Importer Tax No.
              </label>
              <input
                type="text"
                value={importerTax}
                onChange={(e) => setImporterTax(e.target.value)}
                placeholder="e.g. EG492817291"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Foreign Exporter VAT / Reg No.
              </label>
              <input
                type="text"
                value={exporterVat}
                onChange={(e) => setExporterVat(e.target.value)}
                placeholder="e.g. IT019283748"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Exporter Country Code (2 Letters)
              </label>
              <input
                type="text"
                maxLength={2}
                value={exporterCc}
                onChange={(e) => setExporterCc(e.target.value.toUpperCase())}
                placeholder="e.g. IT"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono uppercase"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Foreign Exporter Legal Name
              </label>
              <input
                type="text"
                value={exporterName}
                onChange={(e) => setExporterName(e.target.value)}
                placeholder="Exporter Co."
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Voyage Type (Deadline Lead)
              </label>
              <select
                value={vtype}
                onChange={(e) => setVtype(e.target.value as any)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                <option value="other">Standard Deep Sea (72h prior to ETA)</option>
                <option value="short">Short Sea Shipping (48h prior to ETA)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                ETA at Egyptian Port
              </label>
              <input
                type="datetime-local"
                value={eta}
                onChange={(e) => setEta(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Current ACID Lifecycle Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
              >
                {ACID_STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Manifest Submission Reference
              </label>
              <input
                type="text"
                value={manifestRef}
                onChange={(e) => setManifestRef(e.target.value)}
                placeholder="Customs submission ref"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Customs & Filing Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any special approvals or amendments"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ln)]">
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer"
            >
              {editingId ? 'Save ACID Changes' : 'Register ACID in System'}
            </button>
          </div>
        </form>
      )}

      {/* Control bar */}
      <div className="flex items-center justify-between gap-3 text-xs">
        <div className="flex gap-2">
          <button
            onClick={expandAll}
            className="px-3 py-1.5 rounded-xl border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/30 font-semibold"
          >
            Expand All Details
          </button>
          <button
            onClick={collapseAll}
            className="px-3 py-1.5 rounded-xl border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--ln)]/30"
          >
            Collapse All
          </button>
        </div>
        <div className="text-[var(--mut)]">
          {acids.length} ACID record(s) tracked
        </div>
      </div>

      {/* ACID Records List */}
      <div className="space-y-3">
        {acids.map((rec) => {
          const linkedBl = bls.find((b) => b.id === rec.bl_id);
          const deadline = calculateAcidDeadline(rec.eta, rec.vtype || 'other', rec.status);
          const isExpanded = expandedIds[rec.id];

          return (
            <div
              key={rec.id}
              className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] overflow-hidden shadow-sm transition-all"
            >
              {/* Summary Header */}
              <div
                onClick={() => toggleExpand(rec.id)}
                className="p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-[var(--ln)]/10"
              >
                <div className="flex items-center gap-3">
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-[var(--mut)]" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[var(--mut)]" />
                  )}
                  <div>
                    <span className="font-mono font-bold text-sm text-[var(--ink)] tracking-wider">
                      {rec.acid}
                    </span>
                    <span className="text-xs text-[var(--mut)] ml-2">
                      (B/L: <strong>{linkedBl?.no || 'Unlinked'}</strong>)
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* Status chip */}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      rec.status === 'cleared' || rec.status === 'accepted'
                        ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                        : rec.status === 'correction'
                        ? 'bg-red-500/15 text-red-500 border border-red-500/30'
                        : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                    }`}
                  >
                    {ACID_STATUSES.find((s) => s.key === rec.status)?.label || rec.status}
                  </span>

                  {/* Deadline badge */}
                  {deadline && (
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${deadline.badgeClass}`}>
                      {deadline.text}
                    </span>
                  )}
                </div>
              </div>

              {/* Expanded details */}
              {isExpanded && (
                <div className="p-5 pt-0 border-t border-[var(--ln)] space-y-4 text-xs mt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-3">
                    <div className="p-2.5 rounded-xl border border-[var(--ln)]/50 bg-[var(--bg)]/40">
                      <div className="text-[10px] uppercase font-bold text-[var(--mut)]">Egyptian Importer Tax No.</div>
                      <div className="font-mono font-bold text-[var(--ink)] mt-0.5">{rec.importer_tax || '-'}</div>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--ln)]/50 bg-[var(--bg)]/40">
                      <div className="text-[10px] uppercase font-bold text-[var(--mut)]">Foreign Exporter VAT / Country</div>
                      <div className="font-mono font-bold text-[var(--ink)] mt-0.5">
                        {rec.exporter_vat || '-'} ({rec.exporter_cc || 'IT'})
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--ln)]/50 bg-[var(--bg)]/40">
                      <div className="text-[10px] uppercase font-bold text-[var(--mut)]">ETA at Egyptian Discharge Port</div>
                      <div className="font-medium text-[var(--ink)] mt-0.5">
                        {rec.eta ? rec.eta.replace('T', ' ') : '-'} ({rec.vtype === 'short' ? '48h lead' : '72h lead'})
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--ln)]/50 bg-[var(--bg)]/40">
                      <div className="text-[10px] uppercase font-bold text-[var(--mut)]">Route & Vessel</div>
                      <div className="font-medium text-[var(--ink)] mt-0.5">
                        {linkedBl?.pol} &rarr; {linkedBl?.pod} ({linkedBl?.vessel} / {linkedBl?.voyage_no})
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--ln)]/50 bg-[var(--bg)]/40">
                      <div className="text-[10px] uppercase font-bold text-[var(--mut)]">Customs Manifest Ref & Date</div>
                      <div className="font-mono text-[var(--ink)] mt-0.5">
                        {rec.manifest_ref || '-'} {rec.manifest_on ? `(${rec.manifest_on})` : ''}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--ln)]/50 bg-[var(--bg)]/40">
                      <div className="text-[10px] uppercase font-bold text-[var(--mut)]">Cargo & Weights</div>
                      <div className="text-[var(--ink)] mt-0.5">
                        {linkedBl?.cargo} ({linkedBl?.gross_weight} kg, {linkedBl?.cbm} CBM)
                      </div>
                    </div>
                  </div>

                  {rec.notes && (
                    <div className="p-2.5 rounded-xl border border-[var(--ln)]/50 bg-[var(--bg)]/30 text-xs">
                      <strong>Notes:</strong> {rec.notes}
                    </div>
                  )}

                  {/* Audit History Timeline */}
                  <div>
                    <h4 className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider mb-2">
                      Filing History & Customs Updates
                    </h4>
                    <div className="space-y-1.5">
                      {(rec.hist || []).map((h, i) => (
                        <div key={i} className="flex items-center gap-2 text-[11px] text-[var(--mut)]">
                          <Clock className="w-3 h-3" />
                          <span>{h.at.slice(0, 16).replace('T', ' ')}</span>
                          <span>&bull;</span>
                          <span className="font-semibold text-[var(--ink)]">
                            {ACID_STATUSES.find((s) => s.key === h.s)?.label || h.s}
                          </span>
                          <span>&bull;</span>
                          <span>{h.user}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Actions bar */}
                  {canWrite && (
                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--ln)]">
                      <button
                        onClick={() => handleNextStatus(rec)}
                        className="px-3 py-1.5 rounded-xl bg-[var(--ac)] text-[var(--onac)] font-bold text-xs shadow-sm hover:brightness-105"
                      >
                        Advance to Next Step
                      </button>

                      <button
                        onClick={() => handleMarkVerifiedToday(rec)}
                        className="px-3 py-1.5 rounded-xl border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-xs font-semibold text-[var(--ink)]"
                      >
                        Verified on Nafeza Today
                      </button>

                      <button
                        onClick={() => handleMarkCorrection(rec)}
                        className="px-3 py-1.5 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs font-semibold"
                      >
                        Correction Needed
                      </button>

                      <button
                        onClick={() => onShowDetailsSheet(rec)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-xs font-semibold text-[var(--ink)]"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Print Details Sheet</span>
                      </button>

                      <button
                        onClick={() => handleEditClick(rec)}
                        className="p-1.5 rounded-xl border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[var(--mut)] hover:text-[var(--ink)]"
                        title="Edit Record"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => handleDelete(rec.id)}
                        className={`p-1.5 rounded-xl border text-xs font-bold ${
                          deleteArmId === rec.id
                            ? 'bg-red-500 text-white border-red-500 px-2'
                            : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'
                        }`}
                        title="Delete Record"
                      >
                        {deleteArmId === rec.id ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {acids.length === 0 && (
          <div className="p-8 text-center rounded-2xl border border-[var(--ln)] bg-[var(--sf)] text-xs text-[var(--mut)] italic">
            No ACID records registered. Use the form above to add an ACID for bills of lading destined to Egyptian ports.
          </div>
        )}
      </div>
    </div>
  );
};
