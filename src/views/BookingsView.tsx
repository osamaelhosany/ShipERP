import React, { useState, useEffect } from 'react';
import { bookingCancelImpact, cancelBookingBls } from '../utils/bookingCancel';
import {
  ShipERPDatabase,
  User,
  Booking,
  BillOfLading,
  Invoice,
  ShippingInstructionDoc,
  VgmContainerEntry,
  VgmSubmission,
} from '../types/erp';
import { legacyFromLines, linesFromBooking } from '../utils/blLines';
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
import { BookingContainersModal, containerProgress } from '../components/BookingContainersModal';
import { MasterSelect, QuickAddButton } from '../components/MasterForm';
import { masterOptions } from '../utils/masterData';
import { isEgyptPort } from '../utils/nafeza';
import { validateEgyptUcr, validateEgyptTaxId } from '../utils/ucr';
import {
  calculateLinerFreight,
  calculateCharterFreight,
  toMinor,
  getRateOfForDate,
} from '../utils/calculations';
import {
  Printer,
  Edit3,
  CheckCircle2,
  XCircle,
  Scale,
  Plus,
  Trash2,
  X,
  FileCheck,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';

interface BookingsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onPrintBooking: (booking: Booking) => void;
  onPrintVgm?: (booking: Booking) => void;
  onNavigateToFee: (type: 'booking' | 'cancel', id: string) => void;
  prefillSi?: Partial<ShippingInstructionDoc> | null;
  onClearPrefillSi?: () => void;
  onNotify?: (msg: string) => void;
}

function matchListOption(value: string | undefined, list: string[], fallback: string): string {
  if (!value || !value.trim()) return fallback;
  const clean = value.trim();
  const exact = list.find((item) => item.toLowerCase() === clean.toLowerCase());
  if (exact) return exact;
  const partial = list.find(
    (item) =>
      item.toLowerCase().includes(clean.toLowerCase()) ||
      clean.toLowerCase().includes(item.toLowerCase())
  );
  return partial || clean;
}

const bkInput =
  'w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]';

const BF: React.FC<{ label: React.ReactNode; children: React.ReactNode; wide?: boolean }> = ({ label, children, wide }) => (
  <div className={wide ? 'sm:col-span-2' : ''}>
    <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">{label}</label>
    {children}
  </div>
);

const BkSection: React.FC<{ n: number; title: string; children: React.ReactNode }> = ({ n, title, children }) => (
  <section className="space-y-2 pt-3 border-t border-[var(--ln)] first:border-t-0 first:pt-0">
    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ac)]">
      {n}. {title}
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3 text-xs">{children}</div>
  </section>
);

export const BookingsView: React.FC<BookingsViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onPrintBooking,
  onPrintVgm,
  onNavigateToFee,
  prefillSi,
  onClearPrefillSi,
  onNotify,
}) => {
  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmWarnId, setConfirmWarnId] = useState<string | null>(null);

  // Uploaded / Prefilled SI metadata banner
  const [siMeta, setSiMeta] = useState<Booking['si_doc'] | null>(null);
  const [siBanner, setSiBanner] = useState<string | null>(null);
  const [siError, setSiError] = useState<string | null>(null);

  // Form states
  const [service, setService] = useState<'liner' | 'charter'>('liner');
  const [branchId, setBranchId] = useState<string>(allowedBranches[0]?.id || '');
  const [customer, setCustomer] = useState('Mediterranean Agro Exports');
  const [consignee, setConsignee] = useState('Genoa Fruit & Produce Imports S.p.A.');
  const [shipperName, setShipperName] = useState('');
  const [notifyParty, setNotifyParty] = useState('');
  const [requestor, setRequestor] = useState('');
  const [serviceContract, setServiceContract] = useState('');
  const [ediRef, setEdiRef] = useState('');
  const [customerRef, setCustomerRef] = useState('');
  const [poNo, setPoNo] = useState('');
  const [freightTerms, setFreightTerms] = useState<'prepaid' | 'collect'>('prepaid');
  const [payableAt, setPayableAt] = useState('');
  const [placeOrigin, setPlaceOrigin] = useState('');
  const [haulagePol, setHaulagePol] = useState('');
  const [etaPol, setEtaPol] = useState('');
  const [etdPol, setEtdPol] = useState('');
  const [tr1, setTr1] = useState('');
  const [cv1, setCv1] = useState('');
  const [tr2, setTr2] = useState('');
  const [terminalPod, setTerminalPod] = useState('');
  const [etaPod, setEtaPod] = useState('');
  const [pol, setPol] = useState(PORTS_LIST[0]);
  const [pod, setPod] = useState(PORTS_LIST[3]); // Genoa
  const [finalDest, setFinalDest] = useState('');
  const [vessel, setVessel] = useState(VESSELS_LIST[0]);
  const [voyageNo, setVoyageNo] = useState('042E');
  const [cargoMode, setCargoMode] = useState<'fcl' | 'lcl'>('fcl');
  const [containerType, setContainerType] = useState('40HC');
  const [qty, setQty] = useState(1);
  const [cbm, setCbm] = useState(5);
  const [cargoDesc, setCargoDesc] = useState('');
  const [packages, setPackages] = useState('');
  const [hsCode, setHsCode] = useState('');
  const [grossWeight, setGrossWeight] = useState('');
  const [netWeight, setNetWeight] = useState('');
  const [charterType, setCharterType] = useState<'voyage' | 'time'>('voyage');
  const [dailyRate, setDailyRate] = useState('12000.00');
  const [days, setDays] = useState(10);
  const [refId, setRefId] = useState('');
  const [ucrId, setUcrId] = useState('');
  // Nafeza export UCR + exporter tax ID are stored on the UCR record, captured here at booking (carrier practice)
  const [ucrCustoms, setUcrCustoms] = useState('');
  const [exporterTax, setExporterTax] = useState('');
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
  const [notes, setNotes] = useState('');

  // VGM Modal state
  const [containersBooking, setContainersBooking] = useState<Booking | null>(null);
  const [commodity, setCommodity] = useState('');
  const [estWeight, setEstWeight] = useState('');
  const [reeferTemp, setReeferTemp] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const canWrite = user.role === 'admin' || user.role === 'ops';

  const applySiFieldsToForm = (
    fields: Partial<ShippingInstructionDoc>,
    sourceLabel: string,
    fileName?: string
  ) => {
    setEditingId(null);
    if (fields.service) setService(fields.service === 'charter' ? 'charter' : 'liner');
    if (fields.branch_id && allowedBranches.some((b) => b.id === fields.branch_id)) {
      setBranchId(fields.branch_id);
    }
    if (fields.customer) setCustomer(fields.customer);
    if (fields.ucr_no) setUcrCustoms(fields.ucr_no.replace(/\s/g, ''));
    if (fields.shipper_tax_id) setExporterTax(fields.shipper_tax_id.trim());
    if (fields.shipper_name) setShipperName(fields.shipper_name);
    if (fields.consignee) setConsignee(fields.consignee);
    if (fields.notify_party) setNotifyParty(fields.notify_party);
    if (fields.requestor) setRequestor(fields.requestor);
    if (fields.service_contract) setServiceContract(fields.service_contract);
    if (fields.edi_ref) setEdiRef(fields.edi_ref);
    if (fields.customer_ref) setCustomerRef(fields.customer_ref);
    if (fields.po_no) setPoNo(fields.po_no);
    if (fields.freight_terms) setFreightTerms(fields.freight_terms === 'collect' ? 'collect' : 'prepaid');
    if (fields.payable_at) setPayableAt(fields.payable_at);
    if (fields.place_origin) setPlaceOrigin(fields.place_origin);
    if (fields.haulage_pol) setHaulagePol(fields.haulage_pol);
    const masterPorts = masterOptions(db, 'ports').map((o) => o.value);
    const portList = masterPorts.length ? masterPorts : PORTS_LIST;
    if (fields.pol) setPol(matchListOption(fields.pol, portList, portList[0]));
    if (fields.pod) setPod(matchListOption(fields.pod, portList, portList[3] || portList[0]));
    if (fields.final_dest) setFinalDest(fields.final_dest);
    const masterVessels = masterOptions(db, 'vessels').map((o) => o.value);
    const vesselList = masterVessels.length ? masterVessels : VESSELS_LIST;
    if (fields.vessel) setVessel(matchListOption(fields.vessel, vesselList, vesselList[0]));
    if (fields.voyage_no) setVoyageNo(fields.voyage_no);
    if (fields.cargo_mode) setCargoMode(fields.cargo_mode === 'lcl' ? 'lcl' : 'fcl');
    if (fields.container_type) setContainerType(fields.container_type);
    if (fields.qty !== undefined) setQty(Number(fields.qty) || 1);
    if (fields.cbm !== undefined) setCbm(Number(fields.cbm) || 5);
    if (fields.cargo_desc) setCargoDesc(fields.cargo_desc);
    if (fields.packages) setPackages(fields.packages);
    if (fields.hs_code) setHsCode(fields.hs_code);
    if (fields.gross_weight) setGrossWeight(fields.gross_weight);
    if (fields.net_weight) setNetWeight(fields.net_weight);
    if (fields.gate_in) setGateIn(fields.gate_in);
    if (fields.gate_contact) setGateContact(fields.gate_contact);
    if (fields.imo_haz !== undefined) setImoHaz(Number(fields.imo_haz) || 0);
    if (fields.imo_class) setImoClass(matchListOption(fields.imo_class, IMDG_CLASSES, ''));
    if (fields.reefer !== undefined) setReefer(Number(fields.reefer) || 0);
    if (fields.soc !== undefined) setSoc(Number(fields.soc) || 0);
    if (fields.first_receiving) setFirstReceiving(fields.first_receiving);
    if (fields.cutoff_dry) setCutoffDry(fields.cutoff_dry);
    if (fields.si_cutoff) setSiCutoff(fields.si_cutoff);
    if (fields.vgm_cutoff) setVgmCutoff(fields.vgm_cutoff);
    if (fields.notes) setNotes(fields.notes);

    setSiMeta({
      name: fileName || fields.no || 'SI Form',
      doc_type: fields.doc_type || 'shipping_instruction',
      uploaded_at: nowIso(),
      si_id: fields.id,
    });
    setSiBanner(sourceLabel);
    setSiError(null);
  };

  useEffect(() => {
    if (prefillSi) {
      applySiFieldsToForm(
        prefillSi,
        `Auto-filled booking form from ${
          prefillSi.doc_type === 'shipping_declaration'
            ? 'Shipping Declaration'
            : 'Shipping Instruction'
        } (${prefillSi.no || 'Draft'}). Review details and Submit or Submit & Approve.`
      );
      if (onClearPrefillSi) onClearPrefillSi();
    }
  }, [prefillSi]);

  const resetForm = () => {
    setEditingId(null);
    setCustomer('');
    setConsignee('');
    setShipperName('');
    setNotifyParty('');
    setRequestor('');
    setServiceContract('');
    setEdiRef('');
    setCustomerRef('');
    setPoNo('');
    setPayableAt('');
    setPlaceOrigin('');
    setHaulagePol('');
    setEtaPol('');
    setEtdPol('');
    setTr1('');
    setCv1('');
    setTr2('');
    setTerminalPod('');
    setEtaPod('');
    setCommodity('');
    setEstWeight('');
    setReeferTemp('');
    setFormError(null);
    setFinalDest('');
    setQty(1);
    setCbm(5);
    setCargoDesc('');
    setPackages('');
    setHsCode('');
    setGrossWeight('');
    setNetWeight('');
    setDays(10);
    setDailyRate('12000.00');
    setRefId('');
    setUcrId('');
    setUcrCustoms('');
    setExporterTax('');
    setAgentId('');
    setImoHaz(0);
    setImoClass('');
    setReefer(0);
    setSoc(0);
    setNotes('');
    setSiMeta(null);
    setSiBanner(null);
    setSiError(null);
  };

  const handleEditClick = (b: Booking) => {
    setEditingId(b.id);
    setService(b.service);
    setBranchId(b.branch_id || allowedBranches[0]?.id || '');
    setCustomer(b.customer);
    setConsignee(b.consignee);
    setShipperName(b.shipper_name || '');
    setNotifyParty(b.notify_party || '');
    setRequestor(b.requestor || '');
    setServiceContract(b.service_contract || '');
    setEdiRef(b.edi_ref || '');
    setCustomerRef(b.customer_ref || '');
    setPoNo(b.po_no || '');
    setFreightTerms(b.freight_terms);
    setPayableAt(b.payable_at || '');
    setPlaceOrigin(b.place_origin || '');
    setHaulagePol(b.haulage_pol || '');
    setEtaPol(b.eta_pol || '');
    setEtdPol(b.etd_pol || '');
    setTr1(b.tr1 || '');
    setCv1(b.cv1 || '');
    setTr2(b.tr2 || '');
    setTerminalPod(b.terminal_pod || '');
    setEtaPod(b.eta_pod || '');
    setCommodity(b.commodity || '');
    setEstWeight(b.est_weight_kg || '');
    setReeferTemp(b.reefer_temp || '');
    setPol(b.pol);
    setPod(b.pod);
    setFinalDest(b.final_dest || '');
    setVessel(b.vessel);
    setVoyageNo(b.voyage_no);
    setCargoMode(b.cargo_mode);
    setContainerType(b.container_type || '20GP');
    setQty(b.qty);
    setCbm(b.cbm);
    setCargoDesc(b.cargo_desc || '');
    setPackages(b.packages || '');
    setHsCode(b.hs_code || '');
    setGrossWeight(b.gross_weight || '');
    setNetWeight(b.net_weight || '');
    setCharterType(b.charter_type || 'voyage');
    setDailyRate(b.daily_rate || '12000.00');
    setDays(b.days);
    setRefId(b.ref_id || '');
    setUcrId(b.ucr_id || '');
    {
      const u = (db.ucrs || []).find((x) => x.id === b.ucr_id);
      setUcrCustoms(u?.customs_ucr || '');
      setExporterTax(u?.exporter_tax || '');
    }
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
    setNotes(b.notes || '');
    setSiMeta(b.si_doc || null);
  };

  const executeApproveOnDb = (targetDb: ShipERPDatabase, bookingId: string) => {
    const bkg = targetDb.bookings.find((x) => x.id === bookingId);
    if (!bkg || bkg.status === 'confirmed') return;

    bkg.status = 'confirmed';
    const bCode = getBranchCode(targetDb, bkg.branch_id);

    const freightAmount =
      bkg.service === 'liner'
        ? calculateLinerFreight(bkg.cargo_mode, bkg.container_type, bkg.qty, bkg.cbm)
        : calculateCharterFreight(bkg.daily_rate, bkg.days);

    const usdRate = getRateOfForDate(
      'USD',
      nowIso().slice(0, 10),
      targetDb.rates || [],
      targetDb.rate_history || []
    );

    const invNo = seq(targetDb, 'INV', bCode);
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
      rate: usdRate > 0 ? String(usdRate) : '48.50',
      taxable: false,
      tax_rate: 0,
      created_at: nowIso(),
      created_by: user.email,
      lines: [
        {
          desc: `Ocean Freight ${bkg.no} (${bkg.pol} to ${bkg.pod})`,
          qty: 1, // freightAmount is already the total for all units
          unit: freightAmount,
          tx: false,
        },
      ],
    };
    targetDb.invoices.push(invoice);

    if (bkg.service === 'liner') {
      const blNo = seq(targetDb, 'BL', bCode);
      const cargoSummary = bkg.cargo_desc
        ? `${bkg.cargo_mode === 'fcl' ? `${bkg.qty} x ${bkg.container_type}` : `${bkg.cbm} CBM LCL`} - ${bkg.cargo_desc}`
        : bkg.cargo_mode === 'fcl'
        ? `${bkg.qty} x ${bkg.container_type}`
        : `${bkg.cbm} CBM LCL`;

      const bl: BillOfLading = {
        id: uid(),
        no: blNo,
        branch_id: bkg.branch_id,
        booking_id: bkg.id,
        status: 'draft',
        bl_type: null,
        doc_kind: 'draft',
        shipper: bkg.shipper_name || bkg.customer,
        consignee: bkg.consignee,
        notify: bkg.notify_party || bkg.consignee,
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
        cargo: cargoSummary,
        packages: bkg.packages || undefined,
        hs_code: bkg.hs_code || undefined,
        gross_weight: bkg.gross_weight || undefined,
        net_weight: bkg.net_weight || undefined,
        carrier_name: db.brand?.name || 'ShipERP Lines Ltd.',
        created_at: nowIso(),
        created_by: user.email,
      };
      // Container lines from the booking's SI / Containers & VGM list, when already known.
      const bkgLines = linesFromBooking(bkg, (targetDb.shipping_instructions || []).find((x) => x.booking_id === bkg.id));
      if (bkgLines.length) Object.assign(bl, legacyFromLines(bkgLines));
      targetDb.bls.push(bl);
    }

    logAudit(targetDb, 'booking.confirmed', bkg.no, user.email);
  };

  const saveBooking = (approveImmediately: boolean) => {
    const missing = [
      [!customer.trim(), 'Customer'],
      [!consignee.trim(), 'Consignee'],
      [!vessel, 'Vessel'],
      [!voyageNo.trim(), 'Voyage no.'],
      [!commodity.trim(), 'Commodity'],
    ]
      .filter(([m]) => m)
      .map(([, l]) => l);
    const problems: string[] = [];
    if (missing.length) problems.push(`Required: ${missing.join(', ')}`);
    if (pol === pod) problems.push('Port of discharge must differ from port of loading');
    if (imoHaz > 0 && !imoClass) problems.push('IMO class is required when there are haz containers');
    if (reefer > 0 && !reeferTemp.trim()) problems.push('Reefer set temperature is required when there are reefer containers');
    if (service === 'liner' && cargoMode === 'fcl' && (imoHaz > qty || reefer > qty || soc > qty)) {
      problems.push('Haz / reefer / SOC counts cannot exceed the container quantity');
    }
    if (isEgyptPort(pol) && ucrCustoms.trim() && validateEgyptUcr(ucrCustoms)) problems.push(validateEgyptUcr(ucrCustoms) as string);
    if (isEgyptPort(pol) && exporterTax.trim() && validateEgyptTaxId(exporterTax)) problems.push(validateEgyptTaxId(exporterTax) as string);
    if (etaPol && etdPol && etdPol < etaPol) problems.push('Departure from POL cannot be before arrival at POL');
    if (etdPol && etaPod && etaPod < etdPol) problems.push('Arrival at POD cannot be before departure from POL');
    if (problems.length) {
      setFormError(problems.join(' · '));
      return;
    }
    setFormError(null);

    const newDb: ShipERPDatabase = {
      ...db,
      bookings: [...db.bookings],
      bls: [...db.bls],
      invoices: [...db.invoices],
      refs: [...(db.refs || [])],
      ucrs: [...(db.ucrs || [])],
      audit: [...db.audit],
      seq: { ...db.seq },
    };
    const bCode = getBranchCode(newDb, branchId);

    if (editingId) {
      const idx = newDb.bookings.findIndex((b) => b.id === editingId);
      if (idx !== -1) {
        const prev = newDb.bookings[idx];
        const updated: Booking = {
          ...prev,
          service,
          branch_id: branchId,
          customer: customer.trim(),
          consignee: consignee.trim(),
          shipper_name: shipperName.trim() || customer.trim(),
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
          eta_pol: etaPol,
          etd_pol: etdPol,
          tr1: tr1.trim(),
          cv1: cv1.trim(),
          tr2: tr2.trim(),
          terminal_pod: terminalPod.trim(),
          eta_pod: etaPod,
          commodity: commodity.trim(),
          est_weight_kg: estWeight.trim(),
          reefer_temp: reeferTemp.trim(),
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
          charter_type: charterType,
          daily_rate: dailyRate,
          days: Number(days) || 1,
          ref_id: refId || prev.ref_id,
          ucr_id: ucrId || prev.ucr_id,
          agent_id: agentId,
          gate_in: gateIn.trim(),
          gate_contact: gateContact.trim(),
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
          notes: notes.trim(),
          si_doc: siMeta || prev.si_doc,
        };

        newDb.bookings[idx] = updated;
        if (updated.ucr_id) {
          newDb.ucrs = (newDb.ucrs || []).map((u) =>
            u.id === updated.ucr_id
              ? { ...u, customs_ucr: ucrCustoms.trim() || u.customs_ucr, exporter_tax: exporterTax.trim() || u.exporter_tax }
              : u
          );
        }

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
              notify: updated.notify_party || updated.consignee,
              cargo: updated.cargo_desc
                ? `${updated.cargo_mode === 'fcl' ? `${updated.qty} x ${updated.container_type}` : `${updated.cbm} CBM LCL`} - ${updated.cargo_desc}`
                : updated.cargo_mode === 'fcl'
                ? `${updated.qty} x ${updated.container_type}`
                : `${updated.cbm} CBM LCL`,
              packages: updated.packages || l.packages,
              hs_code: updated.hs_code || l.hs_code,
              gross_weight: updated.gross_weight || l.gross_weight,
              net_weight: updated.net_weight || l.net_weight,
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
                  qty: 1, // newFreight is already the total for all units
                  unit: newFreight,
                  tx: false,
                },
              ],
            };
          }
          return inv;
        });

        logAudit(newDb, 'booking.edited', updated.no, user.email);
        if (onNotify) onNotify(`Booking ${updated.no} updated!`);
      }
    } else {
      const newNo = seq(newDb, 'BKG', bCode);
      const bkgId = uid();

      let assignedRefId = refId;
      if (!assignedRefId) {
        assignedRefId = createNewReference(
          newDb,
          `${customer.trim()} - ${newNo}`,
          customer.trim(),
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
        customer: customer.trim(),
        consignee: consignee.trim(),
        shipper_name: shipperName.trim() || customer.trim(),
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
          eta_pol: etaPol,
          etd_pol: etdPol,
          tr1: tr1.trim(),
          cv1: cv1.trim(),
          tr2: tr2.trim(),
          terminal_pod: terminalPod.trim(),
          eta_pod: etaPod,
          commodity: commodity.trim(),
          est_weight_kg: estWeight.trim(),
          reefer_temp: reeferTemp.trim(),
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
        charter_type: charterType,
        daily_rate: dailyRate,
        days: Number(days) || 1,
        ref_id: assignedRefId,
        agent_id: agentId,
        gate_in: gateIn.trim(),
        gate_contact: gateContact.trim(),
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
        notes: notes.trim(),
        si_doc: siMeta || undefined,
        created_at: nowIso(),
        created_by: user.email,
      };

      const customs = { customs_ucr: ucrCustoms.trim(), exporter_tax: exporterTax.trim() };
      if (ucrId) {
        newBooking.ucr_id = ucrId;
        newDb.ucrs = (newDb.ucrs || []).map((u) =>
          u.id === ucrId
            ? { ...u, booking_id: u.booking_id || newBooking.id, customs_ucr: customs.customs_ucr || u.customs_ucr, exporter_tax: customs.exporter_tax || u.exporter_tax }
            : u
        );
      } else {
        newBooking.ucr_id = createNewUcr(newDb, newBooking, user.email, customs).id;
      }
      newDb.bookings.unshift(newBooking);
      logAudit(newDb, 'booking.created', newNo, user.email);

      // Mark linked saved SI as used if created from ShippingInstructionView
      if (siMeta?.si_id && newDb.shipping_instructions) {
        newDb.shipping_instructions = newDb.shipping_instructions.map((s) =>
          s.id === siMeta.si_id ? { ...s, status: 'used', booking_id: bkgId } : s
        );
      }

      if (approveImmediately) {
        executeApproveOnDb(newDb, bkgId);
        if (onNotify) onNotify(`Booking ${newNo} submitted & approved! Draft B/L & Invoice created.`);
      } else {
        if (onNotify) onNotify(`Booking ${newNo} submitted (awaiting approval).`);
      }
    }

    onSaveDb(newDb);
    resetForm();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveBooking(false);
  };

  const handleConfirmBooking = (b: Booking) => {
    const customerRecord = db.m.customers?.find((c) => c.name === b.customer);
    const agentRecord = b.agent_id ? db.m.agents?.find((a) => a.id === b.agent_id) : null;
    const targetEntity = agentRecord || customerRecord;

    let hasRisk = false;
    let riskMessage = '';
    if (targetEntity) {
      const openInvs = db.invoices.filter((i) =>
        i.status === 'unpaid' &&
        (agentRecord ? i.agent_id === agentRecord.id : i.customer === targetEntity.name)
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
    const newDb: ShipERPDatabase = {
      ...db,
      bookings: db.bookings.map((x) => ({ ...x })),
      bls: [...db.bls],
      invoices: [...db.invoices],
      audit: [...db.audit],
      seq: { ...db.seq },
    };
    executeApproveOnDb(newDb, b.id);
    onSaveDb(newDb);
    if (onNotify) onNotify(`Booking ${b.no} approved & confirmed!`);
  };

  const handleCancelBooking = (b: Booking) => {
    const imp = bookingCancelImpact(db, b.id);
    if (imp.blocked.length) return alert(`Booking ${b.no} can't be cancelled: B/L ${imp.blocked.join(', ')} is issued or released.`);
    const reason = window.prompt(
      [
        `Cancel booking ${b.no}? It can no longer be edited or approved. To charge for cancelling, use Cancel + fee instead.`,
        imp.openBls.length ? `Also cancels: ${imp.openBls.join(', ')}.` : '',
        imp.unpaid.length ? `Stays unpaid on the client's account: ${imp.unpaid.join(', ')}. Issue a credit note if the client isn't charged.` : '',
        '',
        'Reason:',
      ].filter((x, i, a) => x || i === a.length - 2).join('\n'),
    );
    if (reason === null) return;
    if (!reason.trim()) return alert('Enter the reason for cancelling.');
    const newDb = { ...db };
    const bkg = newDb.bookings.find((x) => x.id === b.id);
    if (!bkg) return;
    bkg.status = 'cancelled';
    bkg.cancelled_on = nowIso().slice(0, 10);
    cancelBookingBls(newDb, b.id);
    logAudit(newDb, 'booking.cancelled', `${bkg.no}: ${reason.trim()}${imp.openBls.length ? ` (B/Ls cancelled: ${imp.openBls.join(', ')})` : ''}`, user.email);
    onSaveDb(newDb);
  };

  const filteredBookings = db.bookings.filter((b) => {
    if (selectedBranch === 'all') {
      return allowedBranches.some((br) => br.id === b.branch_id);
    }
    return b.branch_id === selectedBranch;
  });

  const masterProps = { db, user, onSaveDb, onNotify };
  const imdgOptions = Array.from(new Set([...IMDG_CLASSES, imoClass].filter(Boolean)));

  return (
    <div className="space-y-6">
      {/* Creation / Edit Form */}
      {canWrite && (
        <form
          onSubmit={handleSubmit}
          className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ln)] pb-3">
            <div>
              <h3 className="text-base font-bold text-[var(--ink)] m-0">
                {editingId ? 'Edit Booking Particulars' : 'Create New Booking Request'}
              </h3>
              <p className="text-[11px] text-[var(--mut)] m-0 mt-0.5">
                Booking-stage data only: vessel, routing, equipment and cut-offs. Parties, cargo, containers and customs data go on the Shipping Instruction linked to this booking.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs px-2.5 py-1.5 rounded-xl border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>
          </div>

          {siBanner && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-500 font-semibold">
              <span className="flex items-center gap-2">
                <FileCheck className="w-4 h-4 shrink-0" />
                {siBanner}
              </span>
              <button
                type="button"
                onClick={() => setSiBanner(null)}
                className="p-0.5 hover:opacity-75 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {siError && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400 font-semibold">
              <span>{siError}</span>
              <button
                type="button"
                onClick={() => setSiError(null)}
                className="p-0.5 hover:opacity-75 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {formError && (
            <div className="px-3.5 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-[var(--rd)] font-semibold">
              {formError}
            </div>
          )}

          <BkSection n={1} title="Booking party & commercial terms">
            <BF label="Service">
              <select value={service} onChange={(e) => setService(e.target.value as 'liner' | 'charter')} className={bkInput}>
                <option value="liner">Liner</option>
                <option value="charter">Charter</option>
              </select>
            </BF>
            <BF label="Branch">
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={bkInput}>
                {allowedBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} - {b.name}
                  </option>
                ))}
              </select>
            </BF>
            <BF
              label={
                <span className="flex items-center justify-between gap-2">
                  <span>Customer *</span>
                  <QuickAddButton {...masterProps} category="customers" prefill={{ name: customer }} onCreated={setCustomer} />
                </span>
              }
              wide
            >
              <input type="text" list="bkg-customers-list" value={customer} onChange={(e) => setCustomer(e.target.value)} required className={`${bkInput} font-semibold`} />
              <datalist id="bkg-customers-list">
                {(db.m.customers || []).filter((c) => c.active !== false).map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </BF>
            <BF label="Consignee *" wide>
              <input type="text" value={consignee} onChange={(e) => setConsignee(e.target.value)} required className={bkInput} />
            </BF>
            <BF label="Shipper (if different)" wide>
              <input type="text" value={shipperName} onChange={(e) => setShipperName(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Booking requestor (name / phone / email)" wide>
              <input type="text" value={requestor} onChange={(e) => setRequestor(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Agent" wide>
              <MasterSelect {...masterProps} category="agents" value={agentId} onChange={setAgentId} emptyLabel="No agent (direct client)" className={bkInput} />
            </BF>
            <BF label="Reference">
              <select value={refId} onChange={(e) => setRefId(e.target.value)} className={bkInput}>
                <option value="">New reference (automatic)</option>
                {(db.refs || [])
                  .filter((r) => r.status === 'open' || r.id === refId)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.no} - {r.name}
                    </option>
                  ))}
              </select>
            </BF>
            <BF label="UCR">
              <select value={ucrId} onChange={(e) => setUcrId(e.target.value)} className={bkInput}>
                <option value="">New UCR (automatic)</option>
                {(db.ucrs || [])
                  .filter((u) => !u.closed || u.id === ucrId)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.no}{u.customs_ucr ? ` · ${u.customs_ucr}` : ''}
                    </option>
                  ))}
              </select>
            </BF>
            <BF label={isEgyptPort(pol) ? 'Nafeza export UCR (19 digits, required)' : 'Customs UCR (if known)'}>
              <input
                type="text"
                value={ucrCustoms}
                maxLength={isEgyptPort(pol) ? 19 : 35}
                onChange={(e) => setUcrCustoms(e.target.value.toUpperCase().replace(/\s/g, ''))}
                className={`${bkInput} font-mono`}
              />
              {isEgyptPort(pol) && ucrCustoms && validateEgyptUcr(ucrCustoms) && (
                <div className="text-[10px] text-red-500 mt-0.5">{validateEgyptUcr(ucrCustoms)}</div>
              )}
            </BF>
            <BF label={isEgyptPort(pol) ? 'Exporter tax ID (9 digits, required)' : 'Exporter tax ID'}>
              <input type="text" value={exporterTax} onChange={(e) => setExporterTax(e.target.value.trim())} className={`${bkInput} font-mono`} />
              {isEgyptPort(pol) && exporterTax && validateEgyptTaxId(exporterTax) && (
                <div className="text-[10px] text-red-500 mt-0.5">{validateEgyptTaxId(exporterTax)}</div>
              )}
            </BF>
            <BF label="Service contract ref.">
              <input type="text" value={serviceContract} onChange={(e) => setServiceContract(e.target.value)} className={`${bkInput} font-mono`} />
            </BF>
            <BF label="EDI transaction no.">
              <input type="text" value={ediRef} onChange={(e) => setEdiRef(e.target.value)} className={`${bkInput} font-mono`} />
            </BF>
            <BF label="Customer reference no.">
              <input type="text" value={customerRef} onChange={(e) => setCustomerRef(e.target.value)} className={`${bkInput} font-mono`} />
            </BF>
            <BF label="Purchase order no.">
              <input type="text" value={poNo} onChange={(e) => setPoNo(e.target.value)} className={`${bkInput} font-mono`} />
            </BF>
            <BF label="Freight payment terms">
              <select value={freightTerms} onChange={(e) => setFreightTerms(e.target.value as 'prepaid' | 'collect')} className={bkInput}>
                <option value="prepaid">Prepaid</option>
                <option value="collect">Collect</option>
              </select>
            </BF>
            <BF label="Freight payable at">
              <input type="text" value={payableAt} onChange={(e) => setPayableAt(e.target.value)} className={bkInput} />
            </BF>
          </BkSection>

          <BkSection n={2} title="Vessel, routing & schedule">
            <BF label="Vessel *">
              <MasterSelect {...masterProps} category="vessels" value={vessel} onChange={setVessel} className={bkInput} />
            </BF>
            <BF label="Voyage no. *">
              <input type="text" value={voyageNo} onChange={(e) => setVoyageNo(e.target.value)} required className={`${bkInput} font-mono`} />
            </BF>
            <BF label="Place of origin">
              <input type="text" value={placeOrigin} onChange={(e) => setPlaceOrigin(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Port of loading *">
              <MasterSelect {...masterProps} category="ports" value={pol} onChange={setPol} className={bkInput} />
            </BF>
            <BF label="Port of discharge *">
              <MasterSelect {...masterProps} category="ports" value={pod} onChange={setPod} className={bkInput} />
            </BF>
            <BF label="Est. arrival at POL">
              <DateInput value={etaPol} onChange={(e) => setEtaPol(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Est. departure from POL">
              <DateInput value={etdPol} onChange={(e) => setEtdPol(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Transhipment port 1">
              <input type="text" value={tr1} onChange={(e) => setTr1(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Connecting vessel 1">
              <input type="text" value={cv1} onChange={(e) => setCv1(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Transhipment port 2">
              <input type="text" value={tr2} onChange={(e) => setTr2(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Terminal of discharge">
              <input type="text" value={terminalPod} onChange={(e) => setTerminalPod(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Est. arrival at POD">
              <DateInput value={etaPod} onChange={(e) => setEtaPod(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Final destination">
              <input type="text" value={finalDest} onChange={(e) => setFinalDest(e.target.value)} className={bkInput} />
            </BF>
          </BkSection>

          <BkSection n={3} title="Equipment & cargo">
            {service === 'liner' ? (
              <>
                <BF label="Cargo">
                  <select value={cargoMode} onChange={(e) => setCargoMode(e.target.value as 'fcl' | 'lcl')} className={bkInput}>
                    <option value="fcl">FCL</option>
                    <option value="lcl">LCL</option>
                  </select>
                </BF>
                {cargoMode === 'fcl' ? (
                  <>
                    <BF label="Container">
                      <MasterSelect {...masterProps} category="container_types" value={containerType} onChange={setContainerType} className={bkInput} />
                    </BF>
                    <BF label="Quantity *">
                      <input type="number" min={1} value={qty} onChange={(e) => setQty(parseInt(e.target.value, 10) || 1)} className={`${bkInput} font-mono`} />
                    </BF>
                  </>
                ) : (
                  <BF label="Volume (CBM) *">
                    <input type="number" step="0.1" min={1} value={cbm} onChange={(e) => setCbm(parseFloat(e.target.value) || 1)} className={`${bkInput} font-mono`} />
                  </BF>
                )}
              </>
            ) : (
              <>
                <BF label="Charter type">
                  <select value={charterType} onChange={(e) => setCharterType(e.target.value as 'voyage' | 'time')} className={bkInput}>
                    <option value="voyage">Voyage charter</option>
                    <option value="time">Time charter</option>
                  </select>
                </BF>
                <BF label="Daily rate (USD)">
                  <input type="number" step="0.01" value={dailyRate} onChange={(e) => setDailyRate(e.target.value)} className={`${bkInput} font-mono`} />
                </BF>
                <BF label="Days">
                  <input type="number" min={1} value={days} onChange={(e) => setDays(parseInt(e.target.value, 10) || 1)} className={`${bkInput} font-mono`} />
                </BF>
              </>
            )}
            <BF label="Commodity *" wide>
              <input type="text" value={commodity} onChange={(e) => setCommodity(e.target.value)} placeholder="e.g. Fresh oranges" className={bkInput} />
            </BF>
            <BF label="Est. cargo weight per container (KG)">
              <input type="text" inputMode="decimal" value={estWeight} onChange={(e) => setEstWeight(e.target.value)} className={`${bkInput} font-mono`} />
            </BF>
            <BF label="IMO / haz containers">
              <input type="number" min={0} value={imoHaz} onChange={(e) => setImoHaz(parseInt(e.target.value, 10) || 0)} className={`${bkInput} font-mono`} />
            </BF>
            <BF label="IMO class (if haz)" wide>
              <select value={imoClass} onChange={(e) => setImoClass(e.target.value)} className={bkInput}>
                <option value="">-</option>
                {imdgOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </BF>
            <BF label="Reefer containers">
              <input type="number" min={0} value={reefer} onChange={(e) => setReefer(parseInt(e.target.value, 10) || 0)} className={`${bkInput} font-mono`} />
            </BF>
            <BF label="Reefer set temp (°C)">
              <input type="text" inputMode="decimal" value={reeferTemp} onChange={(e) => setReeferTemp(e.target.value)} className={`${bkInput} font-mono`} />
            </BF>
            <BF label="S.O.C. containers">
              <input type="number" min={0} value={soc} onChange={(e) => setSoc(parseInt(e.target.value, 10) || 0)} className={`${bkInput} font-mono`} />
            </BF>
            <BF label="Booking remarks" wide>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={bkInput} />
            </BF>
          </BkSection>

          <BkSection n={4} title="Terminal & cut-offs">
            <BF label="Gate-in terminal / depot" wide>
              <input type="text" value={gateIn} onChange={(e) => setGateIn(e.target.value)} className={bkInput} />
            </BF>
            <BF label="First receiving (gate-in)">
              <DateInput value={firstReceiving} onChange={(e) => setFirstReceiving(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Cut-off dry">
              <DateInput value={cutoffDry} onChange={(e) => setCutoffDry(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Cut-off reefer">
              <DateInput value={cutoffReefer} onChange={(e) => setCutoffReefer(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Haz / IMO cut-off">
              <DateInput value={hazCutoff} onChange={(e) => setHazCutoff(e.target.value)} className={bkInput} />
            </BF>
            <BF label="Shipping instructions cut-off">
              <DateInput value={siCutoff} onChange={(e) => setSiCutoff(e.target.value)} className={bkInput} />
            </BF>
            <BF label="VGM (SOLAS) cut-off">
              <DateInput value={vgmCutoff} onChange={(e) => setVgmCutoff(e.target.value)} className={bkInput} />
            </BF>
          </BkSection>

          <div className="text-[11px] text-[var(--mut)]">
            After the booking is approved, use <strong>Containers &amp; VGM</strong> in the ledger below for the empty release,
            container numbers, seals, gate-in and VGM.
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--ln)]">
            {editingId ? (
              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer"
              >
                Save Booking Changes
              </button>
            ) : (
              <>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold border border-[var(--ac)] text-[var(--ac)] hover:bg-[var(--ac)]/10 transition-all cursor-pointer"
                >
                  Submit Booking
                </button>
                <button
                  type="button"
                  onClick={() => saveBooking(true)}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Submit &amp; Approve Booking
                </button>
              </>
            )}
          </div>
        </form>
      )}

      {/* Bookings List Table */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">
            Bookings Ledger ({filteredBookings.length})
          </h3>
          <span className="text-xs text-[var(--mut)]">
            Approve pending bookings to issue Draft B/L &amp; Freight Invoice, and collect SOLAS VGM data from client after submission.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Booking No.</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Service</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Client &amp; Consignee</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Route &amp; Vessel</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-right">Freight (USD)</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-center">Containers &amp; VGM</th>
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
                      {b.si_doc && (
                        <div className="text-[10px] font-normal text-[var(--ac)]">
                          Doc: {b.si_doc.name}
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
                      {(() => {
                        const pr = containerProgress(b);
                        if (b.cargo_mode !== 'fcl' && !b.vgm) {
                          return <span className="text-[10px] text-[var(--mut)]">LCL</span>;
                        }
                        return (
                          <div className="space-y-0.5 text-[10px] leading-tight">
                            <div className="font-semibold text-[var(--ink)]">
                              {pr.numbered}/{pr.booked} ctr · {pr.gatedIn} in · {pr.loaded} loaded
                            </div>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full font-bold uppercase ${
                                pr.vgmDone
                                  ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                                  : 'bg-[var(--bg)] text-[var(--mut)] border border-[var(--ln)]'
                              }`}
                            >
                              {pr.vgmDone ? `VGM ${pr.vgmKg.toLocaleString()} KG` : 'VGM pending'}
                            </span>
                          </div>
                        );
                      })()}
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
                        {/* VGM Form */}
                        {b.status !== 'cancelled' && (
                          <button
                            onClick={() => setContainersBooking(b)}
                            className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ac2)]/50 text-[var(--ac2)] hover:bg-[var(--ac2)]/10 text-[11px] font-bold cursor-pointer"
                            title="Empty release, container numbers, seals and VGM"
                          >
                            <Scale className="w-3.5 h-3.5" />
                            <span>Containers &amp; VGM</span>
                          </button>
                        )}

                        {b.vgm && onPrintVgm && (
                          <button
                            onClick={() => onPrintVgm(b)}
                            className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[11px] font-semibold text-[var(--ink)] cursor-pointer"
                            title="Print SOLAS VGM Certificate"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>VGM Cert</span>
                          </button>
                        )}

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
                            className="p-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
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
                              className="px-2 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] font-medium text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                              title="Charge amendment fee"
                            >
                              Amend fee
                            </button>
                            <button
                              onClick={() => onNavigateToFee('cancel', b.id)}
                              className="px-2 py-1 rounded-lg border border-[var(--ln)] hover:bg-red-500/15 text-[10px] font-medium text-red-400 cursor-pointer"
                              title="Cancel booking and charge cancellation fee"
                            >
                              Cancel + fee
                            </button>
                          </>
                        )}

                        {/* Approve / Confirm requested booking */}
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
                              <span>{confirmWarnId === b.id ? 'Approve anyway' : 'Approve'}</span>
                            </button>
                            <button
                              onClick={() => handleCancelBooking(b)}
                              className="p-1 rounded-lg border border-[var(--ln)] hover:bg-red-500/20 text-red-400 cursor-pointer"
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
                  <td colSpan={8} className="py-6 text-center text-xs text-[var(--mut)] italic">
                    No bookings found in this branch scope. Create a booking above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {containersBooking && (
        <BookingContainersModal
          booking={containersBooking}
          db={db}
          user={user}
          onClose={() => setContainersBooking(null)}
          onSaveDb={onSaveDb}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
