import React, { useState } from 'react';
import { ShipERPDatabase, User, BillOfLading } from '../types/erp';
import { Printer, Copy, Check, ShieldAlert, FileSpreadsheet, Lock, Unlock, CheckCircle2, ChevronDown, ChevronRight, BarChart3 } from 'lucide-react';
import { ManifestDoc } from '../components/documents/AdditionalDocs';
import { logAudit, nowIso } from '../services/db';
import {
  eligibleBls,
  manifestBls,
  manifestMeta,
  manifestVoyageKeys,
  summariseManifest,
  containerNumbers,
} from '../utils/manifest';
import { ManifestLayoutDoc, layoutsFor } from '../components/documents/PrintLayoutDocs';
import { docBrand } from '../components/documents/docHeaders';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';

interface ManifestViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onPrintManifest: (voyageKey: string, isDg: boolean) => void;
  onNavigateToFee: (type: 'manifest', voyageKey: string) => void;
  onOpenReports?: () => void;
}

export const ManifestView: React.FC<ManifestViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onPrintManifest,
  onNavigateToFee,
  onOpenReports,
}) => {
  // Voyages whose shipment picker is collapsed (open by default while draft)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const canFinalise = user.role === 'admin' || user.role === 'ops';
  const canReopen = user.role === 'admin';

  // One manifest per vessel + voyage, built from issued / released B/Ls
  const groups: Record<string, BillOfLading[]> = {};
  manifestVoyageKeys(db).forEach((k) => {
    groups[k] = manifestBls(db, k);
  });

  const voyData = db.voy || {};

  const saveMeta = (voyageKey: string, patch: Record<string, any>, audit?: [string, string]) => {
    const newDb = { ...db, voy: { ...(db.voy || {}) } };
    newDb.voy[voyageKey] = { ...(newDb.voy[voyageKey] || {}), ...patch };
    if (audit) logAudit(newDb, audit[0], audit[1], user.email);
    onSaveDb(newDb);
  };

  const toggleBl = (voyageKey: string, blId: string) => {
    const selected = new Set(manifestBls(db, voyageKey).map((b) => b.id));
    if (selected.has(blId)) selected.delete(blId); else selected.add(blId);
    saveMeta(voyageKey, { bl_ids: [...selected] });
  };

  const setAll = (voyageKey: string, on: boolean) =>
    saveMeta(voyageKey, { bl_ids: on ? eligibleBls(db, voyageKey).map((b) => b.id) : [] });

  const finalise = (voyageKey: string) => {
    const bls = manifestBls(db, voyageKey);
    if (bls.length === 0) return;
    saveMeta(
      voyageKey,
      { status: 'final', bl_ids: bls.map((b) => b.id), finalised_at: nowIso(), finalised_by: user.email },
      ['manifest.finalised', `${voyageKey}: ${bls.length} B/L(s) ${bls.map((b) => b.no).join(', ')}`]
    );
    setCollapsed((c) => ({ ...c, [voyageKey]: true }));
  };

  const reopen = (voyageKey: string) =>
    saveMeta(
      voyageKey,
      { status: 'draft', finalised_at: undefined, finalised_by: undefined },
      ['manifest.reopened', `${voyageKey} reopened for amendment`]
    );

  const handleFieldChange = (voyageKey: string, field: string, val: string) => {
    const newDb = { ...db };
    newDb.voy = newDb.voy || {};
    newDb.voy[voyageKey] = newDb.voy[voyageKey] || {};
    newDb.voy[voyageKey][field] = val;
    onSaveDb(newDb);
  };

  const voyageKeys = Object.keys(groups);

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] text-xs text-[var(--mut)]">
        <strong>Customs Sea Manifest:</strong> Built from issued and released bills of lading, grouped by vessel and voyage.
        Tick the shipments that belong on each manifest, verify the ship particulars, then <strong>Mark as done</strong> to lock it.
        Finalised manifests feed <strong>Manifest reports</strong> for voyage analysis.
      </div>

      {voyageKeys.map((vk) => {
        const blsInVoyage = groups[vk];
        const vInfo = voyData[vk] || {};
        const dgCount = blsInVoyage.filter((b) => b.dg === 'yes').length;
        const meta = manifestMeta(db, vk);
        const locked = meta.status === 'final';
        const pool = locked ? blsInVoyage : eligibleBls(db, vk);
        const selectedIds = new Set(blsInVoyage.map((b) => b.id));
        const sum = summariseManifest(blsInVoyage, db.bookings);
        const isCollapsed = collapsed[vk] ?? locked;

        return (
          <div key={vk} className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ln)] pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[var(--ac)]" />
                <h3 className="text-base font-bold text-[var(--ink)] m-0">
                  Voyage: {vk} ({blsInVoyage.length} B/L{blsInVoyage.length === 1 ? '' : 's'})
                </h3>
                {locked ? (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 border border-emerald-500/40"
                    title={`Finalised by ${meta.finalised_by || '—'}`}
                  >
                    <Lock className="w-3 h-3" /> FINAL · {fmtDate(meta.finalised_at)}
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 border border-amber-500/40">
                    DRAFT
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => onPrintManifest(vk, false)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 transition-all shadow-sm cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Sea Cargo Manifest</span>
                </button>

                <button
                  onClick={() => onPrintManifest(vk, true)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all shadow-sm cursor-pointer ${
                    dgCount > 0
                      ? 'bg-red-500/15 text-red-500 border border-red-500/40 hover:bg-red-500/25'
                      : 'border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Dangerous Goods ({dgCount})</span>
                </button>

                <button
                  onClick={() => onNavigateToFee('manifest', vk)}
                  className="px-2.5 py-1.5 rounded-xl border border-[var(--ln)] text-xs text-[var(--mut)] hover:text-[var(--ink)]"
                >
                  Amend fee
                </button>

                {!locked && canFinalise && (
                  <button
                    onClick={() => finalise(vk)}
                    disabled={blsInVoyage.length === 0}
                    title="Lock the B/L list and ship particulars and send this manifest to Manifest reports"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs bg-emerald-600 text-white hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark as done</span>
                  </button>
                )}
                {locked && canReopen && (
                  <button
                    onClick={() => reopen(vk)}
                    title="Reopen for amendment (admin, logged in audit)"
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--ln)] text-xs text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Reopen</span>
                  </button>
                )}
                {locked && onOpenReports && (
                  <button
                    onClick={onOpenReports}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--ln)] text-xs text-[var(--ink)] hover:bg-[var(--ln)]/30 cursor-pointer"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>View in reports</span>
                  </button>
                )}
              </div>
            </div>

            {/* Cargo summary of the selected shipments */}
            <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-9 gap-2 text-center">
              {[
                ['B/Ls', sum.bls],
                ['Containers', sum.containers],
                ['TEU', sum.teu],
                ['Gross wt (t)', (sum.gross_kg / 1000).toFixed(2)],
                ['CBM', sum.cbm.toFixed(2)],
                ['Prepaid', sum.prepaid],
                ['Collect', sum.collect],
                ['DG', sum.dg],
                ['Reefer', sum.reefer],
              ].map(([label, val]) => (
                <div key={String(label)} className="px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)]">
                  <div className="text-[9px] uppercase tracking-wide text-[var(--mut)] font-semibold">{label}</div>
                  <div className="text-sm font-bold font-mono text-[var(--ink)]">{val}</div>
                </div>
              ))}
            </div>

            {/* Shipments (B/Ls) on this manifest */}
            <div className="rounded-xl border border-[var(--ln)]">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--bg)] rounded-t-xl">
                <button
                  onClick={() => setCollapsed((c) => ({ ...c, [vk]: !isCollapsed }))}
                  className="flex items-center gap-1 text-xs font-bold text-[var(--ink)] cursor-pointer"
                >
                  {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  Shipments on this manifest: {selectedIds.size} of {pool.length}
                </button>
                {!locked && !isCollapsed && (
                  <div className="flex gap-2 text-[11px]">
                    <button onClick={() => setAll(vk, true)} className="text-[var(--ac)] font-semibold cursor-pointer">Select all</button>
                    <button onClick={() => setAll(vk, false)} className="text-[var(--mut)] font-semibold cursor-pointer">Clear</button>
                  </div>
                )}
              </div>
              {!isCollapsed && (
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className="text-left text-[var(--mut)] border-b border-[var(--ln)]">
                        <th className="px-3 py-1.5 w-8"></th>
                        <th className="px-2 py-1.5">B/L no.</th>
                        <th className="px-2 py-1.5">Booking</th>
                        <th className="px-2 py-1.5">Shipper</th>
                        <th className="px-2 py-1.5">POL → POD</th>
                        <th className="px-2 py-1.5">Container(s)</th>
                        <th className="px-2 py-1.5">Type</th>
                        <th className="px-2 py-1.5 text-right">Gross kg</th>
                        <th className="px-2 py-1.5">Freight</th>
                        <th className="px-2 py-1.5">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pool.map((b) => {
                        const on = selectedIds.has(b.id);
                        return (
                          <tr
                            key={b.id}
                            onClick={() => !locked && toggleBl(vk, b.id)}
                            className={`border-b border-[var(--ln)] last:border-0 ${locked ? '' : 'cursor-pointer hover:bg-[var(--ln)]/20'} ${on ? '' : 'opacity-50'}`}
                          >
                            <td className="px-3 py-1.5">
                              <input type="checkbox" checked={on} disabled={locked} readOnly className="accent-[var(--ac)]" />
                            </td>
                            <td className="px-2 py-1.5 font-mono font-semibold text-[var(--ink)]">
                              {b.no}
                              {b.dg === 'yes' && <span className="ml-1 text-[9px] font-bold text-red-500">DG</span>}
                            </td>
                            <td className="px-2 py-1.5 font-mono">{b.booking_no || db.bookings.find((x) => x.id === b.booking_id)?.no || '—'}</td>
                            <td className="px-2 py-1.5 max-w-[180px] truncate">{(b.shipper || '').split('\n')[0]}</td>
                            <td className="px-2 py-1.5 font-mono">{b.pol.slice(0, 5)} → {b.pod.slice(0, 5)}</td>
                            <td className="px-2 py-1.5 font-mono">{containerNumbers(b).join(', ') || '—'}</td>
                            <td className="px-2 py-1.5 font-mono">{b.container_type || '—'}</td>
                            <td className="px-2 py-1.5 text-right font-mono">{b.gross_weight || '—'}</td>
                            <td className="px-2 py-1.5 capitalize">{b.freight_terms}</td>
                            <td className="px-2 py-1.5 capitalize">{b.status}</td>
                          </tr>
                        );
                      })}
                      {pool.length === 0 && (
                        <tr><td colSpan={10} className="px-3 py-3 text-center text-[var(--mut)]">No issued or released B/Ls for this voyage.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Voyage metadata inputs (locked once the manifest is final) */}
            <fieldset disabled={locked} className={locked ? 'opacity-70' : ''}>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Departure Date</label>
                <DateInput
                  value={vInfo.date_dep || ''}
                  onChange={(e) => handleFieldChange(vk, 'date_dep', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Arrival Date</label>
                <DateInput
                  value={vInfo.date_arr || ''}
                  onChange={(e) => handleFieldChange(vk, 'date_arr', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Arrival Time</label>
                <input
                  type="time"
                  value={vInfo.time_arr || ''}
                  onChange={(e) => handleFieldChange(vk, 'time_arr', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Master Name</label>
                <input
                  type="text"
                  placeholder="Capt. Name"
                  value={vInfo.master || ''}
                  onChange={(e) => handleFieldChange(vk, 'master', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Nationality</label>
                <input
                  type="text"
                  placeholder="e.g. Egypt"
                  value={vInfo.nationality || ''}
                  onChange={(e) => handleFieldChange(vk, 'nationality', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Net Tonnage</label>
                <input
                  type="text"
                  placeholder="e.g. 14,200 NT"
                  value={vInfo.net_ton || ''}
                  onChange={(e) => handleFieldChange(vk, 'net_ton', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Gross Tonnage</label>
                <input
                  type="text"
                  placeholder="e.g. 28,500 GT"
                  value={vInfo.gross_ton || ''}
                  onChange={(e) => handleFieldChange(vk, 'gross_ton', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">IMO No.</label>
                <input
                  type="text"
                  placeholder="e.g. 9714032"
                  value={vInfo.imo || ''}
                  onChange={(e) => handleFieldChange(vk, 'imo', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Call Sign</label>
                <input
                  type="text"
                  placeholder="e.g. 9HA5512"
                  value={vInfo.call_sign || ''}
                  onChange={(e) => handleFieldChange(vk, 'call_sign', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Manifest No.</label>
                <input
                  type="text"
                  placeholder="Customs manifest no."
                  value={vInfo.manifest_no || ''}
                  onChange={(e) => handleFieldChange(vk, 'manifest_no', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Rotation No.</label>
                <input
                  type="text"
                  placeholder="Port rotation no."
                  value={vInfo.rotation || ''}
                  onChange={(e) => handleFieldChange(vk, 'rotation', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                />
              </div>
            </div>

            </fieldset>

            {/* Embedded manifest document preview */}
            <div className="border border-[var(--ln)] rounded-xl overflow-hidden mt-3 max-h-[500px] overflow-y-auto">
              <ManifestLayoutDoc
                layout={layoutsFor(db).manifest}
                voyageKey={vk}
                bls={blsInVoyage}
                bookings={db.bookings}
                acids={db.acids}
                invoices={db.invoices}
                voyData={vInfo}
                brand={docBrand(db, 'manifest')}
                branch={db.branches.find((b) => b.id === blsInVoyage[0]?.branch_id)}
              />
            </div>
          </div>
        );
      })}

      {voyageKeys.length === 0 && (
        <div className="p-12 text-center rounded-2xl border border-[var(--ln)] bg-[var(--sf)] text-xs text-[var(--mut)] space-y-2">
          <FileSpreadsheet className="w-8 h-8 mx-auto text-[var(--mut)] opacity-60" />
          <p className="font-semibold text-sm text-[var(--ink)]">No issued bills of lading on manifest yet</p>
          <p>Once bills of lading reach the <strong>Issued</strong> or <strong>Released</strong> stage, they are automatically grouped here into official customs manifests.</p>
        </div>
      )}
    </div>
  );
};
