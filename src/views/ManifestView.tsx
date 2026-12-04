import React, { useState } from 'react';
import { ShipERPDatabase, User, BillOfLading } from '../types/erp';
import { Printer, Copy, Check, ShieldAlert, FileSpreadsheet } from 'lucide-react';
import { ManifestLayoutDoc, layoutsFor } from '../components/documents/PrintLayoutDocs';

interface ManifestViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onPrintManifest: (voyageKey: string, isDg: boolean) => void;
  onNavigateToFee: (type: 'manifest', voyageKey: string) => void;
}

export const ManifestView: React.FC<ManifestViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onPrintManifest,
  onNavigateToFee,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Group BLs that are issued or released by vessel + voyage
  const activeBls = db.bls.filter(
    (b) => b.status === 'issued' || b.status === 'released'
  );

  const groups: Record<string, BillOfLading[]> = {};
  activeBls.forEach((b) => {
    const k = `${b.vessel} / ${b.voyage_no}`;
    if (!groups[k]) groups[k] = [];
    groups[k].push(b);
  });

  const voyData = db.voy || {};

  const handleFieldChange = (voyageKey: string, field: string, val: string) => {
    const newDb = { ...db };
    newDb.voy = newDb.voy || {};
    newDb.voy[voyageKey] = newDb.voy[voyageKey] || {};
    newDb.voy[voyageKey][field] = val;
    onSaveDb(newDb);
  };

  const handleCopyJson = (voyageKey: string, blsInVoyage: BillOfLading[]) => {
    const doc = {
      schema_version: 1,
      voyage: voyageKey,
      generated_at: new Date().toISOString(),
      lines: blsInVoyage.map((b) => ({
        bl_no: b.no,
        bl_type: b.bl_type,
        shipper: b.shipper,
        consignee: b.consignee,
        pol: b.pol.slice(0, 5),
        pod: b.pod.slice(0, 5),
        cargo: b.cargo,
        container_no: b.container_no,
        seal_no: b.seal_no,
        gross_weight_kg: b.gross_weight || null,
        net_weight_kg: b.net_weight || null,
        cbm: b.cbm || null,
        acid_no: b.acid_no || null,
        dg: b.dg === 'yes',
      })),
    };

    navigator.clipboard.writeText(JSON.stringify(doc, null, 2));
    setCopiedKey(voyageKey);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const voyageKeys = Object.keys(groups);

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] text-xs text-[var(--mut)]">
        <strong>Customs Sea Manifest:</strong> Automatically populated from issued and released bills of lading,
        grouped by ocean carrier vessel and voyage number. Verify ship particulars before generating official customs manifests.
      </div>

      {voyageKeys.map((vk) => {
        const blsInVoyage = groups[vk];
        const vInfo = voyData[vk] || {};
        const dgCount = blsInVoyage.filter((b) => b.dg === 'yes').length;

        return (
          <div key={vk} className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ln)] pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[var(--ac)]" />
                <h3 className="text-base font-bold text-[var(--ink)] m-0">
                  Voyage: {vk} ({blsInVoyage.length} B/L{blsInVoyage.length > 1 ? 's' : ''})
                </h3>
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
                  onClick={() => handleCopyJson(vk, blsInVoyage)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ln)] text-xs font-semibold text-[var(--ink)] hover:bg-[var(--ln)]/30 transition-colors"
                >
                  {copiedKey === vk ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span className="text-emerald-500 font-bold">JSON Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Manifest JSON</span>
                    </>
                  )}
                </button>

                <button
                  onClick={() => onNavigateToFee('manifest', vk)}
                  className="px-2.5 py-1.5 rounded-xl border border-[var(--ln)] text-xs text-[var(--mut)] hover:text-[var(--ink)]"
                >
                  Amend fee
                </button>
              </div>
            </div>

            {/* Voyage metadata inputs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Departure Date</label>
                <input
                  type="date"
                  value={vInfo.date_dep || ''}
                  onChange={(e) => handleFieldChange(vk, 'date_dep', e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[var(--mut)] mb-1">Arrival Date</label>
                <input
                  type="date"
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
                brand={db.brand}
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
