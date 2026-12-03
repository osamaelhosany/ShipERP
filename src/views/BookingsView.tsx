import React, { useState } from 'react';
import { ShipERPDatabase, User, Booking, BillOfLading, Invoice } from '../types/erp';
import {
  seq,
  getBranchCode,
  createNewReference,
  createNewUcr,
  logAudit,
  uid,
  nowIso,
  PORTS_LIST,
  VESSELS_LIST,
  IMDG_CLASSES,
} from '../services/db';
import {
  calculateLinerFreight,
  calculateCharterFreight,
  toMinor,
} from '../utils/calculations';
import { ViewKey } from '../components/Sidebar';
import { Printer, Edit3, CheckCircle2, XCircle, Percent, AlertCircle } from 'lucide-react';

interface BookingsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onPrintBooking: (booking: Booking) => void;
  onNavigateToFee: (type: 'booking' | 'cancel', id: string) => void;
}

export const BookingsView: React.FC<BookingsViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onPrintBooking,
  onNavigateToFee,
}) => {
  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmWarnId, setConfirmWarnId] = useState<string | null>(null);

  // Form states
  const [service, setService] = useState<'liner' | 'charter'>('liner');
  const [branchId, setBranchId] = useState<string>(allowedBranches[0]?.id || '');
  const [customer, setCustomer] = useState('Mediterranean Agro Exports');
  const [consignee, setConsignee] = useState('Genoa Fruit & Produce Imports S.p.A.');
  const [shipperName, setShipperName] = useState('');
  const [requestor, setRequestor] = useState('');
  const [serviceContract, setServiceContract] = useState('');
  const [ediRef, setEdiRef] = useState('');
  const [freightTerms, setFreightTerms] = useState<'prepaid' | 'collect'>('prepaid');
  const [payableAt, setPayableAt] = useState('');
  const [pol, setPol] = useState(PORTS_LIST[0]);
  const [pod, setPod] = useState(PORTS_LIST[3]); // Genoa
  const [vessel, setVessel] = useState(VESSELS_LIST[0]);
  const [voyageNo, setVoyageNo] = useState('042E');
  const [cargoMode, setCargoMode] = useState<'fcl' | 'lcl'>('fcl');
  const [containerType, setContainerType] = useState('40HC');
  const [qty, setQty] = useState(1);
  const [cbm, setCbm] = useState(5);
  const [charterType, setCharterType] = useState<'voyage' | 'time'>('voyage');
  const [dailyRate, setDailyRate] = useState('12000.00');
  const [days, setDays] = useState(10);
  const [refId, setRefId] = useState('');
  const [ucrId, setUcrId] = useState('');
  const [agentId, setAgentId] = useState('');
  const [gateIn, setGateIn] = useState('Alexandria Container Terminal Yard 3');
  const [gateContact, setGateContact] = useState('+20 3 487 2200');
  const [imoHaz, setImoHaz] = useState(0);
  const [imoClass, setImoClass] = useState('');
  const [reefer, setReefer] = useState(0);
  const [soc, setSoc] = useState(0);
  const [firstReceiving, setFirstReceiving] = useState('');
  const [cutoffDry, setCutoffDry] = useState('');
  const [cutoffReefer, setCutoffReefer] = useState('');
  const [siCutoff, setSiCutoff] = useState('');
  const [hazCutoff, setHazCutoff] = useState('');
  const [vgmCutoff, setVgmCutoff] = useState('');

  const canWrite = user.role === 'admin' || user.role === 'ops';

  const resetForm = () => {
    setEditingId(null);
    setCustomer('');
    setConsignee('');
    setShipperName('');
    setRequestor('');
    setServiceContract('');
    setEdiRef('');
    setPayableAt('');
    setQty(1);
    setCbm(5);
    setDays(10);
    setDailyRate('12000.00');
    setRefId('');
    setUcrId('');
    setAgentId('');
    setImoHaz(0);
    setImoClass('');
    setReefer(0);
    setSoc(0);
  };

  const handleEditClick = (b: Booking) => {
    setEditingId(b.id);
    setService(b.service);
    setBranchId(b.branch_id || allowedBranches[0]?.id || '');
    setCustomer(b.customer);
    setConsignee(b.consignee);
    setShipperName(b.shipper_name || '');
    setRequestor(b.requestor || '');
    setServiceContract(b.service_contract || '');
    setEdiRef(b.edi_ref || '');
    setFreightTerms(b.freight_terms);
    setPayableAt(b.payable_at || '');
    setPol(b.pol);
    setPod(b.pod);
    setVessel(b.vessel);
    setVoyageNo(b.voyage_no);
    setCargoMode(b.cargo_mode);
    setContainerType(b.container_type || '20GP');
    setQty(b.qty);
    setCbm(b.cbm);
    setCharterType(b.charter_type || 'voyage');
    setDailyRate(b.daily_rate || '12000.00');
    setDays(b.days);
    setRefId(b.ref_id || '');
    setUcrId(b.ucr_id || '');
    setAgentId(b.agent_id || '');
    setGateIn(b.gate_in || '');
    setGateContact(b.gate_contact || '');
    setImoHaz(b.imo_haz || 0);
    setImoClass(b.imo_class || '');
    setReefer(b.reefer || 0);
    setSoc(b.soc || 0);
    setFirstReceiving(b.first_receiving || '');
    setCutoffDry(b.cutoff_dry || '');
    setCutoffReefer(b.cutoff_reefer || '');
    setSiCutoff(b.si_cutoff || '');
    setHazCutoff(b.haz_cutoff || '');
    setVgmCutoff(b.vgm_cutoff || '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer.trim() || !consignee.trim()) {
      alert('Please fill in Customer and Consignee.');
      return;
    }

    const newDb = { ...db };
    const bCode = getBranchCode(newDb, branchId);

    if (editingId) {
      // Update existing booking
      const idx = newDb.bookings.findIndex((b) => b.id === editingId);
      if (idx !== -1) {
        const prev = newDb.bookings[idx];
        const updated: Booking = {
          ...prev,
          service,
          branch_id: branchId,
          customer,
          consignee,
          shipper_name: shipperName || customer,
          requestor,
          service_contract: serviceContract,
          edi_ref: ediRef,
          freight_terms: freightTerms,
          payable_at: payableAt,
          pol,
          pod,
          vessel,
          voyage_no: voyageNo,
          cargo_mode: cargoMode,
          container_type: containerType,
          qty: Number(qty) || 1,
          cbm: Number(cbm) || 1,
          charter_type: charterType,
          daily_rate: dailyRate,
          days: Number(days) || 1,
          ref_id: refId || prev.ref_id,
          ucr_id: ucrId || prev.ucr_id,
          agent_id: agentId,
          gate_in: gateIn,
          gate_contact: gateContact,
          imo_haz: Number(imoHaz) || 0,
          imo_class: imoClass,
          reefer: Number(reefer) || 0,
          soc: Number(soc) || 0,
          first_receiving: firstReceiving,
          cutoff_dry: cutoffDry,
          cutoff_reefer: cutoffReefer,
          si_cutoff: siCutoff,
          haz_cutoff: hazCutoff,
          vgm_cutoff: vgmCutoff,
        };

        newDb.bookings[idx] = updated;

        // Cascade updates to draft BLs and unpaid freight invoices
        newDb.bls = newDb.bls.map((l) => {
          if (l.booking_id === updated.id) {
            return {
              ...l,
              pol: updated.pol,
              pod: updated.pod,
              vessel: updated.vessel,
              voyage_no: updated.voyage_no,
              consignee: updated.consignee,
              shipper: updated.shipper_name || updated.customer,
              cargo:
                updated.cargo_mode === 'fcl'
                  ? `${updated.qty} x ${updated.container_type}`
                  : `${updated.cbm} CBM LCL`,
            };
          }
          return l;
        });

        newDb.invoices = newDb.invoices.map((inv) => {
          if (inv.booking_id === updated.id && inv.status === 'unpaid' && !inv.fee_type) {
            const newFreight =
              updated.service === 'liner'
                ? calculateLinerFreight(updated.cargo_mode, updated.container_type, updated.qty, updated.cbm)
                : calculateCharterFreight(updated.daily_rate, updated.days);
            return {
              ...inv,
              customer: updated.customer,
              amount: newFreight,
              lines: [
                {
                  desc: `Freight ${updated.no} (${updated.pol} to ${updated.pod})`,
                  qty: updated.qty,
                  unit: newFreight,
                  tx: false,
                },
              ],
            };
          }
          return inv;
        });

        logAudit(newDb, 'booking.edited', updated.no, user.email);
      }
    } else {
      // Create new booking
      const newNo = seq(newDb, 'BKG', bCode);
      const bkgId = uid();

      let assignedRefId = refId;
      if (!assignedRefId) {
        assignedRefId = createNewReference(
          newDb,
          `${customer} - ${newNo}`,
          customer,
          service,
          branchId,
          user.email
        ).id;
      }

      const newBooking: Booking = {
        id: bkgId,
        no: newNo,
        service,
        status: 'requested',
        branch_id: branchId,
        customer,
        consignee,
        shipper_name: shipperName || customer,
        requestor,
        service_contract: serviceContract,
        edi_ref: ediRef,
        freight_terms: freightTerms,
        payable_at: payableAt,
        pol,
        pod,
        vessel,
        voyage_no: voyageNo,
        cargo_mode: cargoMode,
        container_type: containerType,
        qty: Number(qty) || 1,
        cbm: Number(cbm) || 1,
        charter_type: charterType,
        daily_rate: dailyRate,
        days: Number(days) || 1,
        ref_id: assignedRefId,
        agent_id: agentId,
        gate_in: gateIn,
        gate_contact: gateContact,
        imo_haz: Number(imoHaz) || 0,
        imo_class: imoClass,
        reefer: Number(reefer) || 0,
        soc: Number(soc) || 0,
        first_receiving: firstReceiving,
        cutoff_dry: cutoffDry,
        cutoff_reefer: cutoffReefer,
        si_cutoff: siCutoff,
        haz_cutoff: hazCutoff,
        vgm_cutoff: vgmCutoff,
        created_at: nowIso(),
        created_by: user.email,
      };

      newBooking.ucr_id = createNewUcr(newDb, newBooking, user.email).id;
      newDb.bookings.unshift(newBooking);
      logAudit(newDb, 'booking.created', newNo, user.email);
    }

    onSaveDb(newDb);
    resetForm();
  };

  const handleConfirmBooking = (b: Booking) => {
    // Check credit risk
    const customerRecord = db.m.customers?.find((c) => c.name === b.customer);
    const agentRecord = b.agent_id ? db.m.agents?.find((a) => a.id === b.agent_id) : null;
    const targetEntity = agentRecord || customerRecord;

    let hasRisk = false;
    let riskMessage = '';
    if (targetEntity) {
      const openInvs = db.invoices.filter((i) =>
        agentRecord ? i.agent_id === agentRecord.id : i.customer === targetEntity.name && i.status === 'unpaid'
      );
      const outstanding = openInvs.reduce((s, i) => s + toMinor(i.amount), 0);
      const limit = targetEntity.credit_limit ? toMinor(targetEntity.credit_limit) : 0;
      if (limit > 0 && outstanding > limit) {
        hasRisk = true;
        riskMessage = `${targetEntity.name} is over credit limit ($${(outstanding / 100).toFixed(2)} / $${(limit / 100).toFixed(2)}).`;
      }
    }

    if (hasRisk && confirmWarnId !== b.id) {
      setConfirmWarnId(b.id);
      alert(`${riskMessage}\n\nClick "Confirm Anyway" to proceed.`);
      return;
    }

    setConfirmWarnId(null);
    const newDb = { ...db };
    const bkg = newDb.bookings.find((x) => x.id === b.id);
    if (!bkg) return;

    bkg.status = 'confirmed';
    const bCode = getBranchCode(newDb, bkg.branch_id);

    // Calculate freight
    const freightAmount =
      bkg.service === 'liner'
        ? calculateLinerFreight(bkg.cargo_mode, bkg.container_type, bkg.qty, bkg.cbm)
        : calculateCharterFreight(bkg.daily_rate, bkg.days);

    // Automatically generate invoice
    const invNo = seq(newDb, 'INV', bCode);
    const invoice: Invoice = {
      id: uid(),
      no: invNo,
      branch_id: bkg.branch_id,
      booking_id: bkg.id,
      ref_id: bkg.ref_id,
      ucr_id: bkg.ucr_id || '',
      agent_id: bkg.agent_id || '',
      customer: bkg.customer,
      currency: 'USD',
      amount: freightAmount,
      status: 'unpaid',
      rate: '48.50',
      taxable: false,
      tax_rate: 0,
      created_at: nowIso(),
      created_by: user.email,
      lines: [
        {
          desc: `Ocean Freight ${bkg.no} (${bkg.pol} to ${bkg.pod})`,
          qty: bkg.qty || 1,
          unit: freightAmount,
          tx: false,
        },
      ],
    };
    newDb.invoices.push(invoice);

    // If liner service, automatically generate draft Bill of Lading
    if (bkg.service === 'liner') {
      const blNo = seq(newDb, 'BL', bCode);
      const bl: BillOfLading = {
        id: uid(),
        no: blNo,
        branch_id: bkg.branch_id,
        booking_id: bkg.id,
        status: 'draft',
        bl_type: null,
        doc_kind: 'draft',
        shipper: bkg.customer,
        consignee: bkg.consignee,
        notify: bkg.consignee,
        ref_id: bkg.ref_id,
        ucr_id: bkg.ucr_id || '',
        booking_no: bkg.no,
        place_receipt: bkg.place_origin || bkg.pol.replace(/^[A-Z]{5}\s+/, ''),
        place_delivery: bkg.final_dest || bkg.pod.replace(/^[A-Z]{5}\s+/, ''),
        payable_at: bkg.payable_at || '',
        freight_terms: bkg.freight_terms || 'prepaid',
        dg: bkg.imo_haz && bkg.imo_haz > 0 ? 'yes' : 'no',
        imo_class: bkg.imo_class || '',
        pol: bkg.pol,
        pod: bkg.pod,
        vessel: bkg.vessel,
        voyage_no: bkg.voyage_no,
        cargo:
          bkg.cargo_mode === 'fcl'
            ? `${bkg.qty} x ${bkg.container_type}`
            : `${bkg.cbm} CBM LCL`,
        carrier_name: 'ShipERP Lines Ltd.',
        created_at: nowIso(),
        created_by: user.email,
      };
      newDb.bls.push(bl);
    }

    logAudit(newDb, 'booking.confirmed', bkg.no, user.email);
    onSaveDb(newDb);
  };

  const handleCancelBooking = (b: Booking) => {
    if (!confirm(`Cancel booking ${b.no}?`)) return;
    const newDb = { ...db };
    const bkg = newDb.bookings.find((x) => x.id === b.id);
    if (!bkg) return;
    bkg.status = 'cancelled';
    bkg.cancelled_on = nowIso().slice(0, 10);
    logAudit(newDb, 'booking.cancelled', bkg.no, user.email);
    onSaveDb(newDb);
  };

  const filteredBookings = db.bookings.filter((b) => {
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
          onSubmit={handleSubmit}
          className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              {editingId ? 'Edit Booking Particulars' : 'Create New Booking Request'}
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
                Service Type
              </label>
              <select
                value={service}
                onChange={(e) => setService(e.target.value as any)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                <option value="liner">Liner (Containerized)</option>
                <option value="charter">Charter Party</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Operating Branch
              </label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                {allowedBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} - {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Client / Merchant (Customer) *
              </label>
              <input
                type="text"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="Client legal name"
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Consignee *
              </label>
              <input
                type="text"
                value={consignee}
                onChange={(e) => setConsignee(e.target.value)}
                placeholder="Consignee name & address"
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Port of Loading (POL)
              </label>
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
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Port of Discharge (POD)
              </label>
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
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Vessel
              </label>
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
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Voyage No.
              </label>
              <input
                type="text"
                value={voyageNo}
                onChange={(e) => setVoyageNo(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            {service === 'liner' ? (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Cargo Mode
                  </label>
                  <select
                    value={cargoMode}
                    onChange={(e) => setCargoMode(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  >
                    <option value="fcl">FCL (Full Container Load)</option>
                    <option value="lcl">LCL (Less than Container Load)</option>
                  </select>
                </div>

                {cargoMode === 'fcl' ? (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                        Container Type
                      </label>
                      <select
                        value={containerType}
                        onChange={(e) => setContainerType(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                      >
                        <option value="20GP">20GP ($950)</option>
                        <option value="40GP">40GP ($1,600)</option>
                        <option value="40HC">40HC ($1,750)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                        Quantity of Containers
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={qty}
                        onChange={(e) => setQty(parseInt(e.target.value) || 1)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                      Volume (CBM)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={1}
                      value={cbm}
                      onChange={(e) => setCbm(parseFloat(e.target.value) || 1)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                    />
                  </div>
                )}
              </>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Charter Type
                  </label>
                  <select
                    value={charterType}
                    onChange={(e) => setCharterType(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  >
                    <option value="voyage">Voyage Charter</option>
                    <option value="time">Time Charter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Daily Rate (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={dailyRate}
                    onChange={(e) => setDailyRate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Days
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={days}
                    onChange={(e) => setDays(parseInt(e.target.value) || 1)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Freight Payment Terms
              </label>
              <select
                value={freightTerms}
                onChange={(e) => setFreightTerms(e.target.value as any)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                <option value="prepaid">Prepaid</option>
                <option value="collect">Collect</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Freight Payable At
              </label>
              <input
                type="text"
                value={payableAt}
                onChange={(e) => setPayableAt(e.target.value)}
                placeholder="e.g. Alexandria"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Booking Agent (if any)
              </label>
              <select
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                <option value="">Direct Client (No Agent)</option>
                {db.m.agents?.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                IMO / Haz Containers
              </label>
              <input
                type="number"
                min={0}
                value={imoHaz}
                onChange={(e) => setImoHaz(parseInt(e.target.value) || 0)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                IMO Class (if Haz)
              </label>
              <select
                value={imoClass}
                onChange={(e) => setImoClass(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                <option value="">- Non-Hazardous -</option>
                {IMDG_CLASSES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Gate-in Terminal / Depot
              </label>
              <input
                type="text"
                value={gateIn}
                onChange={(e) => setGateIn(e.target.value)}
                placeholder="Depot name"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Dry Cut-Off (Date / Time)
              </label>
              <input
                type="datetime-local"
                value={cutoffDry}
                onChange={(e) => setCutoffDry(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                VGM (SOLAS) Cut-Off
              </label>
              <input
                type="datetime-local"
                value={vgmCutoff}
                onChange={(e) => setVgmCutoff(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ln)]">
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer"
            >
              {editingId ? 'Save Booking Changes' : 'Submit Booking Request'}
            </button>
          </div>
        </form>
      )}

      {/* Bookings List Table */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">
            Bookings Ledger ({filteredBookings.length})
          </h3>
          <span className="text-xs text-[var(--mut)]">
            Click &apos;Confirm&apos; to dispatch booking, instantiate Draft B/L and issue freight invoice.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Booking No.</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Service</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Client & Consignee</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Route & Vessel</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-right">Freight (USD)</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-center">Status</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {filteredBookings.map((b) => {
                const freight =
                  b.service === 'liner'
                    ? calculateLinerFreight(b.cargo_mode, b.container_type, b.qty, b.cbm)
                    : calculateCharterFreight(b.daily_rate, b.days);

                return (
                  <tr key={b.id} className="hover:bg-[var(--ln)]/15 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-[var(--ink)]">
                      {b.no}
                      {b.ref_id && (
                        <div className="text-[10px] font-normal text-[var(--mut)]">
                          Ref: {db.refs?.find((r) => r.id === b.ref_id)?.no || b.ref_id}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold uppercase text-[11px] text-[var(--ink)]">
                        {b.service}
                      </span>
                      <div className="text-[10px] text-[var(--mut)]">
                        {b.service === 'liner'
                          ? b.cargo_mode === 'fcl'
                            ? `${b.qty} x ${b.container_type}`
                            : `${b.cbm} CBM LCL`
                          : `${b.charter_type} (${b.days}d)`}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[var(--ink)]">{b.customer}</div>
                      <div className="text-[10px] text-[var(--mut)]">&rarr; {b.consignee}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-[var(--ink)]">
                        {b.pol.slice(0, 5)} &rarr; {b.pod.slice(0, 5)}
                      </div>
                      <div className="text-[10px] text-[var(--mut)]">
                        {b.vessel} / {b.voyage_no}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-[var(--ink)]">
                      ${freight}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          b.status === 'confirmed'
                            ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                            : b.status === 'cancelled'
                            ? 'bg-red-500/15 text-red-500 border border-red-500/30'
                            : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        {/* Print confirmation */}
                        <button
                          onClick={() => onPrintBooking(b)}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[11px] font-semibold text-[var(--ink)] cursor-pointer"
                          title="Print Booking Confirmation"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Advice</span>
                        </button>

                        {/* Edit */}
                        {canWrite && b.status !== 'cancelled' && (
                          <button
                            onClick={() => handleEditClick(b)}
                            className="p-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[var(--mut)] hover:text-[var(--ink)]"
                            title="Edit Booking"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Fees */}
                        {b.status !== 'cancelled' && (
                          <>
                            <button
                              onClick={() => onNavigateToFee('booking', b.id)}
                              className="px-2 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] font-medium text-[var(--mut)] hover:text-[var(--ink)]"
                              title="Charge amendment fee"
                            >
                              Amend fee
                            </button>
                            <button
                              onClick={() => onNavigateToFee('cancel', b.id)}
                              className="px-2 py-1 rounded-lg border border-[var(--ln)] hover:bg-red-500/15 text-[10px] font-medium text-red-400"
                              title="Cancel booking and charge cancellation fee"
                            >
                              Cancel + fee
                            </button>
                          </>
                        )}

                        {/* Confirm / Cancel requested booking */}
                        {canWrite && b.status === 'requested' && (
                          <>
                            <button
                              onClick={() => handleConfirmBooking(b)}
                              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer ${
                                confirmWarnId === b.id
                                  ? 'bg-amber-500 text-black animate-pulse'
                                  : 'bg-[var(--ac)] text-[var(--onac)] hover:brightness-105'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{confirmWarnId === b.id ? 'Confirm anyway' : 'Confirm'}</span>
                            </button>
                            <button
                              onClick={() => handleCancelBooking(b)}
                              className="p-1 rounded-lg border border-[var(--ln)] hover:bg-red-500/20 text-red-400"
                              title="Cancel Request"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredBookings.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-xs text-[var(--mut)] italic">
                    No bookings found in this branch scope. Create a new booking using the form above.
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
