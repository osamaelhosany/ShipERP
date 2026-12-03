import React, { useState } from 'react';
import { ShipERPDatabase, User, ShippingInstructionDoc } from '../types/erp';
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
import { downloadShippingDocx } from '../utils/docxHelper';
import {
  FileDown,
  FileText,
  ArrowRight,
  Save,
  Trash2,
  Edit3,
  Plus,
} from 'lucide-react';

interface ShippingInstructionViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onUseForBooking: (si: Partial<ShippingInstructionDoc>) => void;
}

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

  const [editingId, setEditingId] = useState<string | null>(null);
  const [docType, setDocType] = useState<'shipping_instruction' | 'shipping_declaration'>(
    'shipping_instruction'
  );
  const [service, setService] = useState<'liner' | 'charter'>('liner');
  const [branchId, setBranchId] = useState(allowedBranches[0]?.id || '');
  const [customer, setCustomer] = useState('Mediterranean Agro Exports');
  const [shipperName, setShipperName] = useState('Mediterranean Agro Exports S.A.E.');
  const [consignee, setConsignee] = useState('Genoa Fruit & Produce Imports S.p.A.');
  const [notifyParty, setNotifyParty] = useState('');
  const [requestor, setRequestor] = useState('');
  const [serviceContract, setServiceContract] = useState('');
  const [ediRef, setEdiRef] = useState('');
  const [customerRef, setCustomerRef] = useState('');
  const [poNo, setPoNo] = useState('');
  const [freightTerms, setFreightTerms] = useState<'prepaid' | 'collect'>('prepaid');
  const [payableAt, setPayableAt] = useState('Alexandria');
  const [placeOrigin, setPlaceOrigin] = useState('Alexandria');
  const [haulagePol, setHaulagePol] = useState('Merchant Haulage');
  const [gateIn, setGateIn] = useState('Alexandria Container Terminal Yard 3');
  const [gateContact, setGateContact] = useState('+20 3 487 2200');
  const [pol, setPol] = useState(PORTS_LIST[0]);
  const [pod, setPod] = useState(PORTS_LIST[3]);
  const [finalDest, setFinalDest] = useState('Genoa');
  const [vessel, setVessel] = useState(VESSELS_LIST[0]);
  const [voyageNo, setVoyageNo] = useState('042E');
  const [cargoMode, setCargoMode] = useState<'fcl' | 'lcl'>('fcl');
  const [containerType, setContainerType] = useState('40HC');
  const [qty, setQty] = useState(1);
  const [cbm, setCbm] = useState(28);
  const [cargoDesc, setCargoDesc] = useState('Fresh Agricultural Produce');
  const [packages, setPackages] = useState('1200 CARTONS');
  const [hsCode, setHsCode] = useState('080510');
  const [grossWeight, setGrossWeight] = useState('24500');
  const [netWeight, setNetWeight] = useState('22800');
  const [marks, setMarks] = useState('MED-AGRO / GENOA');
  const [imoHaz, setImoHaz] = useState(0);
  const [imoClass, setImoClass] = useState('');
  const [unNo, setUnNo] = useState('');
  const [packingGroup, setPackingGroup] = useState('');
  const [flashPoint, setFlashPoint] = useState('');
  const [reefer, setReefer] = useState(0);
  const [soc, setSoc] = useState(0);
  const [firstReceiving, setFirstReceiving] = useState('');
  const [cutoffDry, setCutoffDry] = useState('');
  const [siCutoff, setSiCutoff] = useState('');
  const [vgmCutoff, setVgmCutoff] = useState('');
  const [notes, setNotes] = useState('');

  const canWrite = user.role === 'admin' || user.role === 'ops';
  const savedList = db.shipping_instructions || [];

  const buildPayload = (assignedNo: string): ShippingInstructionDoc => ({
    id: editingId || uid(),
    no: assignedNo,
    doc_type: docType,
    service,
    branch_id: branchId,
    customer: customer.trim(),
    shipper_name: shipperName.trim() || customer.trim(),
    consignee: consignee.trim(),
    notify_party: notifyParty.trim(),
    requestor: requestor.trim(),
    service_contract: serviceContract.trim(),
    edi_ref: ediRef.trim(),
    customer_ref: customerRef.trim(),
    po_no: poNo.trim(),
    freight_terms: freightTerms,
    payable_at: payableAt.trim(),
    place_origin: placeOrigin.trim(),
    haulage_pol: haulagePol.trim(),
    gate_in: gateIn.trim(),
    gate_contact: gateContact.trim(),
    pol,
    pod,
    final_dest: finalDest.trim(),
    vessel,
    voyage_no: voyageNo.trim(),
    cargo_mode: cargoMode,
    container_type: containerType,
    qty: Number(qty) || 1,
    cbm: Number(cbm) || 1,
    cargo_desc: cargoDesc.trim(),
    packages: packages.trim(),
    hs_code: hsCode.trim(),
    gross_weight: grossWeight.trim(),
    net_weight: netWeight.trim(),
    marks: marks.trim(),
    imo_haz: Number(imoHaz) || 0,
    imo_class: imoClass,
    un_no: unNo.trim(),
    packing_group: packingGroup.trim(),
    flash_point: flashPoint.trim(),
    reefer: Number(reefer) || 0,
    soc: Number(soc) || 0,
    first_receiving: firstReceiving,
    cutoff_dry: cutoffDry,
    si_cutoff: siCutoff,
    vgm_cutoff: vgmCutoff,
    notes: notes.trim(),
    status: 'draft',
    created_at: nowIso(),
    created_by: user.email,
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer.trim() || !consignee.trim()) {
      alert('Please fill in Client/Customer and Consignee.');
      return;
    }

    const bCode = getBranchCode(db, branchId);
    const existing = savedList.find((x) => x.id === editingId);
    const assignedNo =
      existing?.no ||
      seq(db, docType === 'shipping_declaration' ? 'SD' : 'SI', bCode);

    const payload = buildPayload(assignedNo);
    const nextList = editingId
      ? savedList.map((x) => (x.id === editingId ? payload : x))
      : [payload, ...savedList];

    logAudit(db, 'si.saved', `${assignedNo} (${docType})`, user.email);
    onSaveDb({ ...db, shipping_instructions: nextList });
    if (onNotify) onNotify(`${assignedNo} saved!`);
    setEditingId(null);
  };

  const handleDownloadDocx = async (item?: ShippingInstructionDoc) => {
    const data = item || buildPayload('DRAFT');
    await downloadShippingDocx(data, db.brand?.name || 'ShipERP Lines Ltd.');
    if (onNotify) onNotify('Downloaded .docx form!');
  };

  const handleDownloadBlankTemplate = async () => {
    await downloadShippingDocx(
      { doc_type: docType, service: 'liner', cargo_mode: 'fcl', freight_terms: 'prepaid' },
      db.brand?.name || 'ShipERP Lines Ltd.',
      `${docType === 'shipping_declaration' ? 'Blank_Shipping_Declaration' : 'Blank_Shipping_Instruction'}.docx`
    );
    if (onNotify) onNotify('Blank .docx template downloaded!');
  };

  const handleLoadIntoForm = (item: ShippingInstructionDoc) => {
    setEditingId(item.id);
    setDocType(item.doc_type);
    setService(item.service);
    setBranchId(item.branch_id || allowedBranches[0]?.id || '');
    setCustomer(item.customer);
    setShipperName(item.shipper_name || '');
    setConsignee(item.consignee);
    setNotifyParty(item.notify_party || '');
    setRequestor(item.requestor || '');
    setServiceContract(item.service_contract || '');
    setEdiRef(item.edi_ref || '');
    setCustomerRef(item.customer_ref || '');
    setPoNo(item.po_no || '');
    setFreightTerms(item.freight_terms);
    setPayableAt(item.payable_at || '');
    setPlaceOrigin(item.place_origin || '');
    setHaulagePol(item.haulage_pol || '');
    setGateIn(item.gate_in || '');
    setGateContact(item.gate_contact || '');
    setPol(item.pol);
    setPod(item.pod);
    setFinalDest(item.final_dest || '');
    setVessel(item.vessel);
    setVoyageNo(item.voyage_no);
    setCargoMode(item.cargo_mode);
    setContainerType(item.container_type || '40HC');
    setQty(item.qty);
    setCbm(item.cbm);
    setCargoDesc(item.cargo_desc || '');
    setPackages(item.packages || '');
    setHsCode(item.hs_code || '');
    setGrossWeight(item.gross_weight || '');
    setNetWeight(item.net_weight || '');
    setMarks(item.marks || '');
    setImoHaz(item.imo_haz || 0);
    setImoClass(item.imo_class || '');
    setUnNo(item.un_no || '');
    setPackingGroup(item.packing_group || '');
    setFlashPoint(item.flash_point || '');
    setReefer(item.reefer || 0);
    setSoc(item.soc || 0);
    setFirstReceiving(item.first_receiving || '');
    setCutoffDry(item.cutoff_dry || '');
    setSiCutoff(item.si_cutoff || '');
    setVgmCutoff(item.vgm_cutoff || '');
    setNotes(item.notes || '');
  };

  const handleDelete = (id: string) => {
    onSaveDb({
      ...db,
      shipping_instructions: savedList.filter((x) => x.id !== id),
    });
    if (onNotify) onNotify('Shipping Instruction removed.');
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <FileText className="w-5 h-5 text-[var(--ac)]" />
            Pre-Booking Shipping Instruction / Shipping Declaration (.docx)
          </h3>
          <p className="text-xs text-[var(--mut)] mt-1 m-0">
            Prepare or export a Shipping Instruction or Shipping Declaration as a Microsoft Word (.docx) file before creating a booking, then upload it directly in Bookings to auto-fill all data.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadBlankTemplate}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/20 cursor-pointer"
          >
            <FileDown className="w-4 h-4" /> Blank .docx Template
          </button>
          <button
            type="button"
            onClick={() => handleDownloadDocx()}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] shadow-sm cursor-pointer"
          >
            <FileDown className="w-4 h-4" /> Export Filled Form as .docx
          </button>
        </div>
      </div>

      {/* Form */}
      {canWrite && (
        <form
          onSubmit={handleSave}
          className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ln)] pb-3">
            <div className="flex rounded-xl border border-[var(--ln)] overflow-hidden text-xs font-bold">
              <button
                type="button"
                onClick={() => setDocType('shipping_instruction')}
                className={`px-4 py-1.5 cursor-pointer ${
                  docType === 'shipping_instruction'
                    ? 'bg-[var(--ac)] text-[var(--onac)]'
                    : 'bg-[var(--bg)] text-[var(--mut)]'
                }`}
              >
                Shipping Instruction (SI)
              </button>
              <button
                type="button"
                onClick={() => setDocType('shipping_declaration')}
                className={`px-4 py-1.5 cursor-pointer ${
                  docType === 'shipping_declaration'
                    ? 'bg-[var(--ac)] text-[var(--onac)]'
                    : 'bg-[var(--bg)] text-[var(--mut)]'
                }`}
              >
                Shipping Declaration
              </button>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="text-xs px-3 py-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {/* Section 1: Parties & References */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ac)]">
              1. Parties &amp; Commercial References
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <label className="block font-semibold text-[var(--mut)]">
                Service Type
                <select
                  value={service}
                  onChange={(e) => setService(e.target.value as 'liner' | 'charter')}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                >
                  <option value="liner">Liner (Containerized)</option>
                  <option value="charter">Charter Party</option>
                </select>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Operating Branch
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                >
                  {allowedBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} - {b.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Client / Merchant *
                <input
                  type="text"
                  list="si-customers-list"
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  required
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
                />
                <datalist id="si-customers-list">
                  {(db.m.customers || []).map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Shipper Name
                <input
                  type="text"
                  value={shipperName}
                  onChange={(e) => setShipperName(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Consignee *
                <input
                  type="text"
                  value={consignee}
                  onChange={(e) => setConsignee(e.target.value)}
                  required
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Notify Party
                <input
                  type="text"
                  value={notifyParty}
                  onChange={(e) => setNotifyParty(e.target.value)}
                  placeholder="Same as consignee"
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Requestor / Contact Person
                <input
                  type="text"
                  value={requestor}
                  onChange={(e) => setRequestor(e.target.value)}
                  placeholder="Name & phone/email"
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Service Contract / PO No.
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <input
                    type="text"
                    value={serviceContract}
                    onChange={(e) => setServiceContract(e.target.value)}
                    placeholder="SC No."
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                  <input
                    type="text"
                    value={poNo}
                    onChange={(e) => setPoNo(e.target.value)}
                    placeholder="PO No."
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                </div>
              </label>
            </div>
          </div>

          {/* Section 2: Route & Vessel */}
          <div className="space-y-2 pt-3 border-t border-[var(--ln)]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ac)]">
              2. Routing, Vessel &amp; Freight Terms
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <label className="block font-semibold text-[var(--mut)]">
                Port of Loading (POL)
                <select
                  value={pol}
                  onChange={(e) => setPol(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                >
                  {PORTS_LIST.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Port of Discharge (POD)
                <select
                  value={pod}
                  onChange={(e) => setPod(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                >
                  {PORTS_LIST.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Vessel
                <select
                  value={vessel}
                  onChange={(e) => setVessel(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                >
                  {VESSELS_LIST.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Voyage No.
                <input
                  type="text"
                  value={voyageNo}
                  onChange={(e) => setVoyageNo(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                />
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Place of Origin
                <input
                  type="text"
                  value={placeOrigin}
                  onChange={(e) => setPlaceOrigin(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Final Destination
                <input
                  type="text"
                  value={finalDest}
                  onChange={(e) => setFinalDest(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Freight Terms
                <select
                  value={freightTerms}
                  onChange={(e) => setFreightTerms(e.target.value as 'prepaid' | 'collect')}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                >
                  <option value="prepaid">Prepaid</option>
                  <option value="collect">Collect</option>
                </select>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Payable At
                <input
                  type="text"
                  value={payableAt}
                  onChange={(e) => setPayableAt(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>
            </div>
          </div>

          {/* Section 3: Cargo & Dangerous Goods */}
          <div className="space-y-2 pt-3 border-t border-[var(--ln)]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ac)]">
              3. Cargo Particulars, Equipment &amp; Dangerous Goods
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <label className="block font-semibold text-[var(--mut)]">
                Cargo Mode
                <select
                  value={cargoMode}
                  onChange={(e) => setCargoMode(e.target.value as 'fcl' | 'lcl')}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                >
                  <option value="fcl">FCL</option>
                  <option value="lcl">LCL</option>
                </select>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Container Type &amp; Qty
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <select
                    value={containerType}
                    onChange={(e) => setContainerType(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  >
                    <option value="20GP">20GP</option>
                    <option value="40GP">40GP</option>
                    <option value="40HC">40HC</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={qty}
                    onChange={(e) => setQty(parseInt(e.target.value, 10) || 1)}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                </div>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Cargo Description
                <input
                  type="text"
                  value={cargoDesc}
                  onChange={(e) => setCargoDesc(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                HS Code &amp; Packages
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <input
                    type="text"
                    value={hsCode}
                    onChange={(e) => setHsCode(e.target.value)}
                    placeholder="HS Code"
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                  <input
                    type="text"
                    value={packages}
                    onChange={(e) => setPackages(e.target.value)}
                    placeholder="Packages"
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Gross Weight (KG) / Net (KG)
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <input
                    type="text"
                    value={grossWeight}
                    onChange={(e) => setGrossWeight(e.target.value)}
                    placeholder="Gross KG"
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                  <input
                    type="text"
                    value={netWeight}
                    onChange={(e) => setNetWeight(e.target.value)}
                    placeholder="Net KG"
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                </div>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                Volume (CBM) &amp; Marks
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <input
                    type="number"
                    step="0.1"
                    value={cbm}
                    onChange={(e) => setCbm(parseFloat(e.target.value) || 1)}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                  <input
                    type="text"
                    value={marks}
                    onChange={(e) => setMarks(e.target.value)}
                    placeholder="Marks"
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                IMO / Haz Count &amp; Class
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <input
                    type="number"
                    min={0}
                    value={imoHaz}
                    onChange={(e) => setImoHaz(parseInt(e.target.value, 10) || 0)}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                  <select
                    value={imoClass}
                    onChange={(e) => setImoClass(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  >
                    <option value="">Non-Haz</option>
                    {IMDG_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </label>

              <label className="block font-semibold text-[var(--mut)]">
                UN No. / PG (if Declaration)
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <input
                    type="text"
                    value={unNo}
                    onChange={(e) => setUnNo(e.target.value)}
                    placeholder="UN No."
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                  <input
                    type="text"
                    value={packingGroup}
                    onChange={(e) => setPackingGroup(e.target.value)}
                    placeholder="PG (I/II/III)"
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>
              </label>
            </div>
          </div>

          {/* Section 4: Cut-offs & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs pt-3 border-t border-[var(--ln)]">
            <label className="block font-semibold text-[var(--mut)]">
              Gate-In Terminal
              <input
                type="text"
                value={gateIn}
                onChange={(e) => setGateIn(e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </label>
            <label className="block font-semibold text-[var(--mut)]">
              Dry Cut-Off
              <input
                type="datetime-local"
                value={cutoffDry}
                onChange={(e) => setCutoffDry(e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </label>
            <label className="block font-semibold text-[var(--mut)]">
              VGM (SOLAS) Cut-Off
              <input
                type="datetime-local"
                value={vgmCutoff}
                onChange={(e) => setVgmCutoff(e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </label>
            <label className="block font-semibold text-[var(--mut)]">
              Declaration / Special Notes
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Handling or customs remarks"
                className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </label>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[var(--ln)]">
            <button
              type="button"
              onClick={() => handleDownloadDocx()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/20 cursor-pointer"
            >
              <FileDown className="w-4 h-4" /> Download .docx
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border border-[var(--ac)] text-[var(--ac)] hover:bg-[var(--ac)]/10 cursor-pointer"
            >
              <Save className="w-4 h-4" /> {editingId ? 'Save Changes' : 'Save SI / Declaration'}
            </button>
            <button
              type="button"
              onClick={() => onUseForBooking(buildPayload('SI-DIRECT'))}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] shadow-md cursor-pointer"
            >
              <span>Create Booking from Form</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* Saved SI / Declarations Table */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
        <h3 className="text-base font-bold text-[var(--ink)] m-0">
          Saved Shipping Instructions &amp; Declarations ({savedList.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2 px-3">Ref No.</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Client &amp; Consignee</th>
                <th className="py-2 px-3">Route &amp; Vessel</th>
                <th className="py-2 px-3">Cargo</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {savedList.map((item) => (
                <tr key={item.id} className="hover:bg-[var(--ln)]/15">
                  <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{item.no}</td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded-full bg-[var(--bg)] border border-[var(--ln)] text-[10px] font-bold uppercase">
                      {item.doc_type === 'shipping_declaration' ? 'Declaration' : 'SI'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold">{item.customer}</div>
                    <div className="text-[10px] text-[var(--mut)]">&rarr; {item.consignee}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{item.pol.slice(0, 5)} &rarr; {item.pod.slice(0, 5)}</div>
                    <div className="text-[10px] text-[var(--mut)]">{item.vessel} / {item.voyage_no}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{item.qty} x {item.container_type} ({item.gross_weight || '—'} KG)</div>
                    <div className="text-[10px] text-[var(--mut)]">{item.cargo_desc}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleDownloadDocx(item)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ln)] text-[11px] font-semibold hover:bg-[var(--ln)]/20 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" /> .docx
                      </button>
                      <button
                        onClick={() => onUseForBooking(item)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--ac)] text-[var(--onac)] text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> To Booking
                      </button>
                      {canWrite && (
                        <>
                          <button
                            onClick={() => handleLoadIntoForm(item)}
                            className="p-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer"
                            title="Edit"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(item.id)}
                            className="p-1 rounded-lg border border-[var(--ln)] text-red-400 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {savedList.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[var(--mut)] italic">
                    No saved Shipping Instructions or Declarations yet. Fill the form above and download as .docx or send directly to Bookings.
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
