import React, { useState } from 'react';
import { ShipERPDatabase, User, BillOfLading } from '../types/erp';
import {
  seq,
  getBranchCode,
  logAudit,
  uid,
  nowIso,
  PORTS_LIST,
  VESSELS_LIST,
  IMDG_CLASSES,
} from '../services/db';
import { Printer, Edit3, Trash2, Check, ArrowRight, Copy, AlertTriangle } from 'lucide-react';

interface BlsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onPrintBl: (bl: BillOfLading, mode?: 'copy' | 'normal', copyNo?: number) => void;
  onNavigateToFee: (type: 'bl', id: string) => void;
}

export const BlsView: React.FC<BlsViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onPrintBl,
  onNavigateToFee,
}) => {
  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const canWrite = user.role === 'admin' || user.role === 'ops';

  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteArmId, setDeleteArmId] = useState<string | null>(null);

  // Quick inputs per BL row
  const [clientConfirmBy, setClientConfirmBy] = useState<Record<string, string>>({});
  const [docKindSelect, setDocKindSelect] = useState<Record<string, 'draft' | 'proforma'>>({});
  const [issueTypeSelect, setIssueTypeSelect] = useState<Record<string, 'original' | 'telex_release' | 'seaway_bill'>>({});

  // Manual Draft BL form state
  const [shipper, setShipper] = useState('');
  const [consignee, setConsignee] = useState('');
  const [notify, setNotify] = useState('');
  const [pol, setPol] = useState(PORTS_LIST[0]);
  const [pod, setPod] = useState(PORTS_LIST[3]);
  const [vessel, setVessel] = useState(VESSELS_LIST[0]);
  const [voyageNo, setVoyageNo] = useState('001E');
  const [cargo, setCargo] = useState('');
  const [bookingNo, setBookingNo] = useState('');
  const [containerNo, setContainerNo] = useState('');
  const [containerType, setContainerType] = useState('40HC');
  const [sealNo, setSealNo] = useState('');
  const [tareWeight, setTareWeight] = useState('');
  const [packages, setPackages] = useState('1 CTNR');
  const [hsCode, setHsCode] = useState('');
  const [acidNo, setAcidNo] = useState('');
  const [importerTax, setImporterTax] = useState('');
  const [exporterVat, setExporterVat] = useState('');
  const [exporterCc, setExporterCc] = useState('');
  const [freightTerms, setFreightTerms] = useState<'prepaid' | 'collect'>('prepaid');
  const [grossWeight, setGrossWeight] = useState('');
  const [netWeight, setNetWeight] = useState('');
  const [cbm, setCbm] = useState('');
  const [refId, setRefId] = useState('');
  const [ucrId, setUcrId] = useState('');
  const [isDg, setIsDg] = useState<'no' | 'yes'>('no');
  const [psn, setPsn] = useState('');
  const [imoClass, setImoClass] = useState('');
  const [unNo, setUnNo] = useState('');
  const [packingGroup, setPackingGroup] = useState('');
  const [branchId, setBranchId] = useState(allowedBranches[0]?.id || '');

  const resetForm = () => {
    setEditingId(null);
    setShipper('');
    setConsignee('');
    setNotify('');
    setCargo('');
    setBookingNo('');
    setContainerNo('');
    setSealNo('');
    setTareWeight('');
    setPackages('1 CTNR');
    setHsCode('');
    setAcidNo('');
    setImporterTax('');
    setExporterVat('');
    setExporterCc('');
    setGrossWeight('');
    setNetWeight('');
    setCbm('');
    setIsDg('no');
    setPsn('');
    setImoClass('');
    setUnNo('');
    setPackingGroup('');
  };

  const handleEditClick = (b: BillOfLading) => {
    setEditingId(b.id);
    setShipper(b.shipper);
    setConsignee(b.consignee);
    setNotify(b.notify || '');
    setPol(b.pol);
    setPod(b.pod);
    setVessel(b.vessel);
    setVoyageNo(b.voyage_no);
    setCargo(b.cargo);
    setBookingNo(b.booking_no || '');
    setContainerNo(b.container_no || '');
    setContainerType(b.container_type || '40HC');
    setSealNo(b.seal_no || '');
    setTareWeight(String(b.tare_weight || ''));
    setPackages(String(b.packages || ''));
    setHsCode(b.hs_code || '');
    setAcidNo(b.acid_no || '');
    setImporterTax(b.importer_tax || '');
    setExporterVat(b.exporter_vat || '');
    setExporterCc(b.exporter_cc || '');
    setFreightTerms(b.freight_terms);
    setGrossWeight(String(b.gross_weight || ''));
    setNetWeight(String(b.net_weight || ''));
    setCbm(String(b.cbm || ''));
    setRefId(b.ref_id || '');
    setUcrId(b.ucr_id || '');
    setIsDg(b.dg || 'no');
    setPsn(b.psn || '');
    setImoClass(b.imo_class || '');
    setUnNo(b.un_no || '');
    setPackingGroup(b.packing_group || '');
    setBranchId(b.branch_id || allowedBranches[0]?.id || '');
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipper.trim() || !consignee.trim() || !cargo.trim()) {
      alert('Please fill in Shipper, Consignee, and Cargo description.');
      return;
    }

    if (parseFloat(netWeight) > parseFloat(grossWeight)) {
      alert('Net weight cannot exceed gross weight.');
      return;
    }

    const newDb = { ...db };
    const bCode = getBranchCode(newDb, branchId);

    if (editingId) {
      const idx = newDb.bls.findIndex((b) => b.id === editingId);
      if (idx !== -1) {
        newDb.bls[idx] = {
          ...newDb.bls[idx],
          shipper,
          consignee,
          notify,
          pol,
          pod,
          vessel,
          voyage_no: voyageNo,
          cargo,
          booking_no: bookingNo,
          container_no: containerNo,
          container_type: containerType,
          seal_no: sealNo,
          tare_weight: tareWeight,
          packages,
          hs_code: hsCode,
          acid_no: acidNo,
          importer_tax: importerTax,
          exporter_vat: exporterVat,
          exporter_cc: exporterCc,
          freight_terms: freightTerms,
          gross_weight: grossWeight,
          net_weight: netWeight,
          cbm,
          ref_id: refId,
          ucr_id: ucrId,
          dg: isDg,
          psn,
          imo_class: imoClass,
          un_no: unNo,
          packing_group: packingGroup,
          branch_id: branchId,
        };
        logAudit(newDb, 'bl.edited', newDb.bls[idx].no, user.email);
      }
    } else {
      const newNo = seq(newDb, 'BL', bCode);
      const newBl: BillOfLading = {
        id: uid(),
        no: newNo,
        booking_id: null,
        status: 'draft',
        bl_type: null,
        doc_kind: 'draft',
        shipper,
        consignee,
        notify,
        pol,
        pod,
        vessel,
        voyage_no: voyageNo,
        cargo,
        booking_no: bookingNo,
        container_no: containerNo,
        container_type: containerType,
        seal_no: sealNo,
        tare_weight: tareWeight,
        packages,
        hs_code: hsCode,
        acid_no: acidNo,
        importer_tax: importerTax,
        exporter_vat: exporterVat,
        exporter_cc: exporterCc,
        freight_terms: freightTerms,
        gross_weight: grossWeight,
        net_weight: netWeight,
        cbm,
        ref_id: refId,
        ucr_id: ucrId,
        dg: isDg,
        psn,
        imo_class: imoClass,
        un_no: unNo,
        packing_group: packingGroup,
        carrier_name: 'ShipERP Lines Ltd.',
        branch_id: branchId,
        created_at: nowIso(),
        created_by: user.email,
      };
      newDb.bls.unshift(newBl);
      logAudit(newDb, 'bl.created', newNo, user.email);
    }

    onSaveDb(newDb);
    resetForm();
  };

  const handleClientConfirm = (bl: BillOfLading) => {
    const confirmer = (clientConfirmBy[bl.id] || bl.consignee || '').trim();
    if (!confirmer) {
      alert('Please enter who at the client confirmed the draft BL.');
      return;
    }
    const kind = docKindSelect[bl.id] || bl.doc_kind || 'draft';
    const newDb = { ...db };
    const target = newDb.bls.find((b) => b.id === bl.id);
    if (!target) return;

    target.status = 'approved';
    target.doc_kind = kind;
    target.confirmed_by = confirmer;
    target.confirmed_on = nowIso().slice(0, 10);
    logAudit(newDb, 'bl.client_confirmed', target.no, user.email);
    onSaveDb(newDb);
  };

  const handleIssueBl = (bl: BillOfLading) => {
    const issueType = issueTypeSelect[bl.id] || 'original';
    const newDb = { ...db };
    const target = newDb.bls.find((b) => b.id === bl.id);
    if (!target) return;

    target.status = 'issued';
    target.bl_type = issueType;
    logAudit(newDb, 'bl.issued', `${target.no} (${issueType})`, user.email);
    onSaveDb(newDb);
  };

  const handleReleaseCargo = (bl: BillOfLading) => {
    // Check if freight invoice is paid
    const inv = db.invoices.find((i) => i.booking_id === bl.booking_id);
    if (inv && inv.status !== 'paid') {
      alert(`Cargo release is blocked: Freight Invoice ${inv.no} is UNPAID ($${inv.amount}).\nPlease settle payment in Invoices first.`);
      return;
    }

    const newDb = { ...db };
    const target = newDb.bls.find((b) => b.id === bl.id);
    if (!target) return;

    target.status = 'released';
    logAudit(newDb, 'bl.released', target.no, user.email);
    onSaveDb(newDb);
  };

  const handleIssueCopy = (bl: BillOfLading) => {
    const newDb = { ...db };
    const target = newDb.bls.find((b) => b.id === bl.id);
    if (!target) return;

    target.copies = target.copies || [];
    const copyNo = target.copies.length + 1;
    target.copies.push({
      no: copyNo,
      at: nowIso(),
      by: user.email,
    });

    logAudit(newDb, 'bl.copy_issued', `${target.no} Copy #${copyNo}`, user.email);
    onSaveDb(newDb);
    onPrintBl(target, 'copy', copyNo);
  };

  const handleDeleteBl = (blId: string) => {
    if (deleteArmId !== blId) {
      setDeleteArmId(blId);
      setTimeout(() => setDeleteArmId(null), 3000);
      return;
    }

    const newDb = { ...db };
    const bl = newDb.bls.find((b) => b.id === blId);
    newDb.bls = newDb.bls.filter((b) => b.id !== blId);
    logAudit(newDb, 'bl.deleted', bl?.no || blId, user.email);
    setDeleteArmId(null);
    onSaveDb(newDb);
  };

  const filteredBls = db.bls.filter((b) => {
    if (selectedBranch === 'all') {
      return allowedBranches.some((br) => br.id === b.branch_id);
    }
    return b.branch_id === selectedBranch;
  });

  return (
    <div className="space-y-6">
      {/* Creation / Edit Form */}
      {canWrite && (
        <form
          onSubmit={handleFormSubmit}
          className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              {editingId ? 'Edit Bill of Lading' : 'Create Draft Bill of Lading (Manual)'}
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
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Branch</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                {allowedBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.code} - {b.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Shipper *</label>
              <input
                type="text"
                value={shipper}
                onChange={(e) => setShipper(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Consignee *</label>
              <input
                type="text"
                value={consignee}
                onChange={(e) => setConsignee(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Notify Party</label>
              <input
                type="text"
                value={notify}
                onChange={(e) => setNotify(e.target.value)}
                placeholder="Same as consignee if blank"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">POL</label>
              <select
                value={pol}
                onChange={(e) => setPol(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                {PORTS_LIST.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">POD</label>
              <select
                value={pod}
                onChange={(e) => setPod(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                {PORTS_LIST.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Vessel</label>
              <select
                value={vessel}
                onChange={(e) => setVessel(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                {VESSELS_LIST.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Voyage No.</label>
              <input
                type="text"
                value={voyageNo}
                onChange={(e) => setVoyageNo(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Cargo Description *</label>
              <input
                type="text"
                value={cargo}
                onChange={(e) => setCargo(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Container No.</label>
              <input
                type="text"
                value={containerNo}
                onChange={(e) => setContainerNo(e.target.value.toUpperCase())}
                placeholder="e.g. MEDU7829104"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Seal No.</label>
              <input
                type="text"
                value={sealNo}
                onChange={(e) => setSealNo(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Gross Weight (KG) *</label>
              <input
                type="number"
                step="0.001"
                min={0}
                value={grossWeight}
                onChange={(e) => setGrossWeight(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Net Weight (KG) *</label>
              <input
                type="number"
                step="0.001"
                min={0}
                value={netWeight}
                onChange={(e) => setNetWeight(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Volume (CBM) *</label>
              <input
                type="number"
                step="0.001"
                min={0}
                value={cbm}
                onChange={(e) => setCbm(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Egyptian ACID No.</label>
              <input
                type="text"
                value={acidNo}
                onChange={(e) => setAcidNo(e.target.value)}
                placeholder="19-digit Nafeza ACID"
                maxLength={19}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ln)]">
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer"
            >
              {editingId ? 'Save Changes' : 'Create Draft B/L'}
            </button>
          </div>
        </form>
      )}

      {/* BL Table */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              Bills of Lading Registry ({filteredBls.length})
            </h3>
            <p className="text-xs text-[var(--mut)] mt-0.5">
              Strict 3-step maritime chain of custody: <strong>Draft / Proforma &rarr; Approved &rarr; Issued &rarr; Released</strong>.
              Release is blocked until freight invoice is paid.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">B/L Number</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Shipper / Consignee</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Cargo & Particulars</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Issuance Type</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Lifecycle Stage</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-center">Freight Paid?</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-right">Workflow & Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {filteredBls.map((bl) => {
                const linkedInv = db.invoices.find((i) => i.booking_id === bl.booking_id);
                const isPaid = !linkedInv || linkedInv.status === 'paid';

                return (
                  <tr key={bl.id} className="hover:bg-[var(--ln)]/15 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-[var(--ink)] align-top">
                      <div>{bl.no}</div>
                      {bl.booking_no && (
                        <div className="text-[10px] font-normal text-[var(--mut)]">
                          Bkg: {bl.booking_no}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top">
                      <div className="font-semibold text-[var(--ink)]">{bl.shipper}</div>
                      <div className="text-[10px] text-[var(--mut)]">&rarr; {bl.consignee}</div>
                      <div className="text-[10px] text-[var(--mut)]">
                        {bl.pol.slice(0, 5)} &rarr; {bl.pod.slice(0, 5)}
                      </div>
                    </td>

                    <td className="py-3 px-3 align-top">
                      <div className="font-semibold text-[var(--ink)]">{bl.cargo}</div>
                      <div className="text-[10px] text-[var(--mut)]">
                        GW: {bl.gross_weight || '-'} kg &bull; NW: {bl.net_weight || '-'} kg &bull; {bl.cbm || '-'} CBM
                      </div>
                      {bl.container_no && (
                        <div className="text-[10px] font-mono text-[var(--mut)]">
                          {bl.container_no} {bl.seal_no ? `(Seal: ${bl.seal_no})` : ''}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top">
                      <span className="font-semibold uppercase text-[11px] text-[var(--ink)]">
                        {bl.bl_type ? bl.bl_type.replace('_', ' ') : 'Not yet issued'}
                      </span>
                      {bl.copies && bl.copies.length > 0 && (
                        <div className="text-[10px] text-[var(--mut)]">
                          {bl.copies.length} non-negotiable copy(ies)
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top">
                      <div className="space-y-1">
                        {/* Step 1 badge */}
                        <div
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            bl.status !== 'draft'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-amber-500/15 text-amber-500'
                          }`}
                        >
                          <span>1 {bl.doc_kind === 'proforma' ? 'Proforma' : 'Draft'}</span>
                          {bl.status !== 'draft' ? (
                            <span>(Confirmed)</span>
                          ) : (
                            <span>(Awaiting client)</span>
                          )}
                        </div>

                        {/* Step 2 badge */}
                        <div
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            bl.status === 'issued' || bl.status === 'released'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-zinc-500/15 text-zinc-400'
                          }`}
                        >
                          <span>2 Issue ({bl.bl_type?.replace('_', ' ') || 'Pending'})</span>
                        </div>

                        {/* Step 3 badge */}
                        <div
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            bl.status === 'released'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-zinc-500/15 text-zinc-400'
                          }`}
                        >
                          <span>3 Release Cargo</span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 align-top text-center">
                      {linkedInv ? (
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            isPaid
                              ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                          }`}
                        >
                          {linkedInv.status}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[var(--mut)]">No Invoice</span>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top text-right">
                      <div className="flex flex-col items-end gap-1.5">
                        {/* Step 1: Draft -> Approve */}
                        {canWrite && bl.status === 'draft' && (
                          <div className="flex items-center gap-1 flex-wrap justify-end">
                            <select
                              value={docKindSelect[bl.id] || bl.doc_kind || 'draft'}
                              onChange={(e) =>
                                setDocKindSelect({ ...docKindSelect, [bl.id]: e.target.value as any })
                              }
                              className="px-2 py-1 text-[11px] rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                            >
                              <option value="draft">Draft BL</option>
                              <option value="proforma">Proforma BL</option>
                            </select>

                            <input
                              type="text"
                              placeholder="Client confirmed by"
                              value={clientConfirmBy[bl.id] ?? bl.consignee}
                              onChange={(e) =>
                                setClientConfirmBy({ ...clientConfirmBy, [bl.id]: e.target.value })
                              }
                              className="w-32 px-2 py-1 text-[11px] rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                            />

                            <button
                              onClick={() => handleClientConfirm(bl)}
                              className="flex items-center gap-1 px-2 py-1 rounded bg-[var(--ac)] text-[var(--onac)] font-bold text-[11px] shadow-sm hover:brightness-105"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Client confirmed</span>
                            </button>
                          </div>
                        )}

                        {/* Step 2: Approved -> Issue */}
                        {canWrite && bl.status === 'approved' && (
                          <div className="flex items-center gap-1 flex-wrap justify-end">
                            <select
                              value={issueTypeSelect[bl.id] || 'original'}
                              onChange={(e) =>
                                setIssueTypeSelect({ ...issueTypeSelect, [bl.id]: e.target.value as any })
                              }
                              className="px-2 py-1 text-[11px] rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
                            >
                              <option value="original">Original (3/3)</option>
                              <option value="telex_release">Telex Release</option>
                              <option value="seaway_bill">Sea Waybill</option>
                            </select>

                            <button
                              onClick={() => handleIssueBl(bl)}
                              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--ac)] text-[var(--onac)] font-bold text-[11px] shadow-sm hover:brightness-105"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                              <span>Issue B/L</span>
                            </button>
                          </div>
                        )}

                        {/* Step 3: Issued -> Release Cargo */}
                        {canWrite && bl.status === 'issued' && (
                          <div className="flex items-center gap-1">
                            {isPaid ? (
                              <button
                                onClick={() => handleReleaseCargo(bl)}
                                className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold text-[11px] shadow hover:bg-emerald-500"
                              >
                                {bl.bl_type === 'original'
                                  ? 'Surrender and Release'
                                  : bl.bl_type === 'telex_release'
                                  ? 'Execute Telex Release'
                                  : 'Release Cargo'}
                              </button>
                            ) : (
                              <span className="flex items-center gap-1 px-2 py-1 rounded bg-amber-500/20 text-amber-500 border border-amber-500/40 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                <span>Hold: Freight Unpaid</span>
                              </span>
                            )}
                          </div>
                        )}

                        {/* Document Print & Copy buttons */}
                        <div className="flex items-center gap-1 pt-1">
                          <button
                            onClick={() => onPrintBl(bl)}
                            className="flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] font-semibold text-[var(--ink)]"
                          >
                            <Printer className="w-3 h-3" />
                            <span>
                              {bl.status === 'draft' || bl.status === 'approved'
                                ? `Print ${bl.doc_kind === 'proforma' ? 'Proforma' : 'Draft'}`
                                : 'Print B/L'}
                            </span>
                          </button>

                          {(bl.status === 'issued' || bl.status === 'released') && canWrite && (
                            <button
                              onClick={() => handleIssueCopy(bl)}
                              className="flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] font-semibold text-[var(--ink)]"
                              title="Issue non-negotiable copy"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy ({bl.copies?.length || 0})</span>
                            </button>
                          )}

                          {bl.copies && bl.copies.length > 0 && (
                            <button
                              onClick={() => onPrintBl(bl, 'copy', bl.copies?.length)}
                              className="px-2 py-0.5 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] text-[var(--mut)]"
                              title="Reprint last copy"
                            >
                              Reprint Copy
                            </button>
                          )}

                          {canWrite && bl.status !== 'released' && (
                            <button
                              onClick={() => onNavigateToFee('bl', bl.id)}
                              className="px-2 py-0.5 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] text-[var(--mut)]"
                            >
                              Amend fee
                            </button>
                          )}

                          {canWrite && (
                            <>
                              <button
                                onClick={() => handleEditClick(bl)}
                                className="p-1 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[var(--mut)] hover:text-[var(--ink)]"
                                title="Edit BL"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                onClick={() => handleDeleteBl(bl.id)}
                                className={`p-1 rounded border text-[10px] font-bold ${
                                  deleteArmId === bl.id
                                    ? 'bg-red-500 text-white border-red-500 px-1.5'
                                    : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'
                                }`}
                                title="Delete BL"
                              >
                                {deleteArmId === bl.id ? 'Confirm?' : <Trash2 className="w-3 h-3" />}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredBls.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-xs text-[var(--mut)] italic">
                    Bills of lading are generated automatically when bookings are confirmed, or can be created manually using the form above.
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
