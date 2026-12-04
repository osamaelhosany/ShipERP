import React, { useState, useEffect, useRef } from 'react';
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
  getRateOfForDate,
} from '../utils/calculations';
import { downloadShippingDocx, parseShippingDocx } from '../utils/docxHelper';
import {
  Printer,
  Edit3,
  CheckCircle2,
  XCircle,
  Upload,
  FileDown,
  Scale,
  Plus,
  Trash2,
  X,
  FileCheck,
} from 'lucide-react';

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
  const [showMoreFields, setShowMoreFields] = useState(false);

  // Uploaded / Prefilled SI metadata banner
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
  const [vgmModalBooking, setVgmModalBooking] = useState<Booking | null>(null);
  const [vgmMethod, setVgmMethod] = useState<'method_1' | 'method_2'>('method_2');
  const [vgmContainers, setVgmContainers] = useState<VgmContainerEntry[]>([]);
  const [vgmAuthPerson, setVgmAuthPerson] = useState('');
  const [vgmAuthTitle, setVgmAuthTitle] = useState('Logistics & Export Manager');
  const [vgmDate, setVgmDate] = useState(new Date().toISOString().slice(0, 10));
  const [vgmStatus, setVgmStatus] = useState<'submitted' | 'verified'>('submitted');
  const [vgmNotes, setVgmNotes] = useState('');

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
    if (fields.pol) setPol(matchListOption(fields.pol, PORTS_LIST, PORTS_LIST[0]));
    if (fields.pod) setPod(matchListOption(fields.pod, PORTS_LIST, PORTS_LIST[3]));
    if (fields.final_dest) setFinalDest(fields.final_dest);
    if (fields.vessel) setVessel(matchListOption(fields.vessel, VESSELS_LIST, VESSELS_LIST[0]));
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

    setShowMoreFields(true);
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

  const handleUploadSiDocx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSiError(null);
    try {
      const parsed = await parseShippingDocx(file);
      if (parsed.matchedKeys.length === 0) {
        setSiError(
          `Uploaded "${file.name}", but no Shipping Instruction/Declaration fields were recognized. Ensure the .docx uses the standard template table or "Field: Value" lines.`
        );
        return;
      }
      applySiFieldsToForm(
        parsed.fields,
        `Uploaded "${file.name}" (${
          parsed.docType === 'shipping_declaration' ? 'Shipping Declaration' : 'Shipping Instruction'
        }) — ${parsed.matchedKeys.length} fields populated.`,
        file.name
      );
      if (onNotify) {
        onNotify(`Loaded ${parsed.matchedKeys.length} fields from ${file.name}`);
      }
    } catch (err: any) {
      setSiError(err?.message || 'Failed to parse .docx file. Ensure it is a valid Word (.docx) file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadSiTemplate = async (docType: 'shipping_instruction' | 'shipping_declaration') => {
    await downloadShippingDocx(
      {
        doc_type: docType,
        service,
        customer,
        shipper_name: shipperName || customer,
        consignee,
        notify_party: notifyParty,
        requestor,
        service_contract: serviceContract,
        freight_terms: freightTerms,
        payable_at: payableAt,
        pol,
        pod,
        vessel,
        voyage_no: voyageNo,
        cargo_mode: cargoMode,
        container_type: containerType,
        qty,
        cbm,
        cargo_desc: cargoDesc,
        packages,
        hs_code: hsCode,
        gross_weight: grossWeight,
        net_weight: netWeight,
        gate_in: gateIn,
        gate_contact: gateContact,
        notes,
      },
      db.brand?.name || 'ShipERP Lines Ltd.',
      `${docType === 'shipping_declaration' ? 'Shipping_Declaration' : 'Shipping_Instruction'}_Template.docx`
    );
    if (onNotify) onNotify('Downloaded .docx template.');
  };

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
    setShowMoreFields(true);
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
          qty: bkg.qty || 1,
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
      targetDb.bls.push(bl);
    }

    logAudit(targetDb, 'booking.confirmed', bkg.no, user.email);
  };

  const saveBooking = (approveImmediately: boolean) => {
    if (!customer.trim() || !consignee.trim()) {
      alert('Please fill in Client/Customer and Consignee.');
      return;
    }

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

      newBooking.ucr_id = createNewUcr(newDb, newBooking, user.email).id;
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
    if (!confirm(`Cancel booking ${b.no}?`)) return;
    const newDb = { ...db };
    const bkg = newDb.bookings.find((x) => x.id === b.id);
    if (!bkg) return;
    bkg.status = 'cancelled';
    bkg.cancelled_on = nowIso().slice(0, 10);
    logAudit(newDb, 'booking.cancelled', bkg.no, user.email);
    onSaveDb(newDb);
  };

  // VGM Form Handlers
  const openVgmModal = (b: Booking) => {
    setVgmModalBooking(b);
    if (b.vgm) {
      setVgmMethod(b.vgm.method);
      setVgmContainers(b.vgm.containers);
      setVgmAuthPerson(b.vgm.authorized_person);
      setVgmAuthTitle(b.vgm.authorized_title || '');
      setVgmDate(b.vgm.declaration_date);
      setVgmStatus(b.vgm.status);
      setVgmNotes(b.vgm.notes || '');
    } else {
      const count = b.cargo_mode === 'fcl' ? Math.max(1, Math.min(b.qty || 1, 20)) : 1;
      const defaultTare = b.container_type === '20GP' ? '2200' : b.container_type === '40GP' ? '3700' : '3900';
      const totalCargoNum = parseFloat(String(b.gross_weight || '20000')) || 20000;
      const perUnitCargo = (totalCargoNum / count).toFixed(0);
      const linkedBl = db.bls.find((bl) => bl.booking_id === b.id);

      const initialRows: VgmContainerEntry[] = Array.from({ length: count }).map((_, idx) => {
        const cargoNum = parseFloat(perUnitCargo) || 0;
        const tareNum = parseFloat(defaultTare) || 0;
        return {
          id: uid(),
          container_no: idx === 0 && linkedBl?.container_no ? linkedBl.container_no : '',
          container_type: b.container_type || '40HC',
          seal_no: idx === 0 && linkedBl?.seal_no ? linkedBl.seal_no : '',
          cargo_weight_kg: perUnitCargo,
          tare_weight_kg: defaultTare,
          vgm_weight_kg: String(cargoNum + tareNum),
          weighbridge_ticket: '',
        };
      });

      setVgmMethod('method_2');
      setVgmContainers(initialRows);
      setVgmAuthPerson(b.requestor || b.shipper_name || b.customer);
      setVgmAuthTitle('Authorized Shipper Representative');
      setVgmDate(new Date().toISOString().slice(0, 10));
      setVgmStatus('submitted');
      setVgmNotes('');
    }
  };

  const updateVgmRow = (idx: number, field: keyof VgmContainerEntry, val: string) => {
    setVgmContainers((prev) => {
      const next = [...prev];
      const updated = { ...next[idx], [field]: val };
      if (vgmMethod === 'method_2' && (field === 'cargo_weight_kg' || field === 'tare_weight_kg')) {
        const cargo = parseFloat(updated.cargo_weight_kg) || 0;
        const tare = parseFloat(updated.tare_weight_kg) || 0;
        updated.vgm_weight_kg = String(Math.round((cargo + tare) * 100) / 100);
      }
      next[idx] = updated;
      return next;
    });
  };

  const addVgmRow = () => {
    if (!vgmModalBooking) return;
    const defaultTare = vgmModalBooking.container_type === '20GP' ? '2200' : '3900';
    setVgmContainers((prev) => [
      ...prev,
      {
        id: uid(),
        container_no: '',
        container_type: vgmModalBooking.container_type || '40HC',
        seal_no: '',
        cargo_weight_kg: '0',
        tare_weight_kg: defaultTare,
        vgm_weight_kg: defaultTare,
        weighbridge_ticket: '',
      },
    ]);
  };

  const removeVgmRow = (idx: number) => {
    setVgmContainers((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveVgm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vgmModalBooking) return;
    if (vgmContainers.some((c) => !c.container_no.trim() || !(parseFloat(c.vgm_weight_kg) > 0))) {
      alert('Please enter Container Number and valid VGM weight (> 0 KG) for every row.');
      return;
    }

    const vgmPayload: VgmSubmission = {
      method: vgmMethod,
      containers: vgmContainers.map((c) => ({
        ...c,
        container_no: c.container_no.trim().toUpperCase(),
      })),
      authorized_person: vgmAuthPerson.trim() || vgmModalBooking.customer,
      authorized_title: vgmAuthTitle.trim(),
      declaration_date: vgmDate,
      status: vgmStatus,
      notes: vgmNotes.trim(),
      submitted_at: nowIso(),
      submitted_by: user.email,
    };

    const totalVgmKg = vgmPayload.containers.reduce(
      (s, c) => s + (parseFloat(c.vgm_weight_kg) || 0),
      0
    );
    const totalTareKg = vgmPayload.containers.reduce(
      (s, c) => s + (parseFloat(c.tare_weight_kg) || 0),
      0
    );

    const nextBookings = db.bookings.map((b) =>
      b.id === vgmModalBooking.id ? { ...b, vgm: vgmPayload } : b
    );

    // Sync first container/seal/weights into linked draft B/L if applicable
    const nextBls = db.bls.map((bl) => {
      if (bl.booking_id === vgmModalBooking.id) {
        const first = vgmPayload.containers[0];
        return {
          ...bl,
          container_no: bl.container_no || vgmPayload.containers.map((c) => c.container_no).join(', '),
          seal_no: bl.seal_no || first?.seal_no || '',
          tare_weight: bl.tare_weight || String(totalTareKg),
          gross_weight: String(totalVgmKg),
        };
      }
      return bl;
    });

    const newDb: ShipERPDatabase = {
      ...db,
      bookings: nextBookings,
      bls: nextBls,
      audit: [...db.audit],
    };
    logAudit(
      newDb,
      'booking.vgm_submitted',
      `${vgmModalBooking.no} (${vgmPayload.containers.length} ctr, ${totalVgmKg} KG)`,
      user.email
    );
    onSaveDb(newDb);
    if (onNotify) onNotify(`VGM declaration saved for ${vgmModalBooking.no} (${totalVgmKg.toLocaleString()} KG)`);
    setVgmModalBooking(null);
  };

  const filteredBookings = db.bookings.filter((b) => {
    if (selectedBranch === 'all') {
      return allowedBranches.some((br) => br.id === b.branch_id);
    }
    return b.branch_id === selectedBranch;
  });

  const portOptions = Array.from(new Set([...PORTS_LIST, pol, pod].filter(Boolean)));
  const vesselOptions = Array.from(new Set([...VESSELS_LIST, vessel].filter(Boolean)));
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
                Upload a Shipping Instruction or Shipping Declaration (.docx) to auto-fill all booking data, then Submit or Submit &amp; Approve.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".docx"
                onChange={handleUploadSiDocx}
                className="hidden"
                id="si-docx-upload"
              />
              <label
                htmlFor="si-docx-upload"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--ac2)] text-white hover:brightness-105 cursor-pointer shadow-sm"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload SI / Declaration (.docx)</span>
              </label>

              <button
                type="button"
                onClick={() => handleDownloadSiTemplate('shipping_instruction')}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/20 cursor-pointer"
                title="Download Shipping Instruction .docx template"
              >
                <FileDown className="w-3.5 h-3.5" /> SI .docx
              </button>

              <button
                type="button"
                onClick={() => handleDownloadSiTemplate('shipping_declaration')}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/20 cursor-pointer"
                title="Download Shipping Declaration .docx template"
              >
                <FileDown className="w-3.5 h-3.5" /> Declaration .docx
              </button>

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

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Service Type
              </label>
              <select
                value={service}
                onChange={(e) => setService(e.target.value as 'liner' | 'charter')}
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
                list="bkg-customers-list"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="Client legal name"
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
              />
              <datalist id="bkg-customers-list">
                {(db.m.customers || []).map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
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
                {portOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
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
                {portOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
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
                {vesselOptions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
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
                    onChange={(e) => setCargoMode(e.target.value as 'fcl' | 'lcl')}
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
                        onChange={(e) => setQty(parseInt(e.target.value, 10) || 1)}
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
                    onChange={(e) => setCharterType(e.target.value as 'voyage' | 'time')}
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
                    onChange={(e) => setDays(parseInt(e.target.value, 10) || 1)}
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
                onChange={(e) => setFreightTerms(e.target.value as 'prepaid' | 'collect')}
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
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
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
                onChange={(e) => setImoHaz(parseInt(e.target.value, 10) || 0)}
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
                {imdgOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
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

          {/* Toggle & Extended Shipping Instruction Particulars */}
          <div>
            <button
              type="button"
              onClick={() => setShowMoreFields((prev) => !prev)}
              className="text-[11px] font-bold text-[var(--ac)] hover:underline cursor-pointer"
            >
              {showMoreFields
                ? 'Hide Extended Cargo, Shipper & Cut-off Particulars'
                : '+ Show Extended Cargo, Shipper, HS Code, Weight & Reference Particulars'}
            </button>

            {showMoreFields && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs mt-3 pt-3 border-t border-[var(--ln)]/60">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Shipper Name
                  </label>
                  <input
                    type="text"
                    value={shipperName}
                    onChange={(e) => setShipperName(e.target.value)}
                    placeholder="Defaults to Customer"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Notify Party
                  </label>
                  <input
                    type="text"
                    value={notifyParty}
                    onChange={(e) => setNotifyParty(e.target.value)}
                    placeholder="Notify party"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Requestor / Contact
                  </label>
                  <input
                    type="text"
                    value={requestor}
                    onChange={(e) => setRequestor(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Service Contract / EDI Ref
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={serviceContract}
                      onChange={(e) => setServiceContract(e.target.value)}
                      placeholder="SC No."
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                    />
                    <input
                      type="text"
                      value={ediRef}
                      onChange={(e) => setEdiRef(e.target.value)}
                      placeholder="EDI Ref"
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Cargo Description
                  </label>
                  <input
                    type="text"
                    value={cargoDesc}
                    onChange={(e) => setCargoDesc(e.target.value)}
                    placeholder="Commodity / Goods"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Packages &amp; HS Code
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={packages}
                      onChange={(e) => setPackages(e.target.value)}
                      placeholder="Packages"
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                    />
                    <input
                      type="text"
                      value={hsCode}
                      onChange={(e) => setHsCode(e.target.value)}
                      placeholder="HS Code"
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Gross / Net Weight (KG)
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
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
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Origin / Final Destination
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={placeOrigin}
                      onChange={(e) => setPlaceOrigin(e.target.value)}
                      placeholder="Place of Origin"
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                    />
                    <input
                      type="text"
                      value={finalDest}
                      onChange={(e) => setFinalDest(e.target.value)}
                      placeholder="Final Dest"
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Customer Ref / PO No.
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={customerRef}
                      onChange={(e) => setCustomerRef(e.target.value)}
                      placeholder="Cust Ref"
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
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Reefer / SOC Count
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={reefer}
                      onChange={(e) => setReefer(parseInt(e.target.value, 10) || 0)}
                      placeholder="Reefer"
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      value={soc}
                      onChange={(e) => setSoc(parseInt(e.target.value, 10) || 0)}
                      placeholder="SOC"
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    SI Cut-Off
                  </label>
                  <input
                    type="datetime-local"
                    value={siCutoff}
                    onChange={(e) => setSiCutoff(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Booking Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Special instructions"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>
              </div>
            )}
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
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-center">VGM</th>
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
                const totalVgmKg = b.vgm
                  ? b.vgm.containers.reduce((s, c) => s + (parseFloat(c.vgm_weight_kg) || 0), 0)
                  : 0;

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
                      {b.vgm ? (
                        <div className="space-y-0.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              b.vgm.status === 'verified'
                                ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                                : 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                            }`}
                          >
                            VGM {b.vgm.status}
                          </span>
                          <div className="text-[10px] font-mono text-[var(--mut)]">
                            {totalVgmKg.toLocaleString()} KG
                          </div>
                        </div>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--bg)] text-[var(--mut)] border border-[var(--ln)]">
                          Pending VGM
                        </span>
                      )}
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
                            onClick={() => openVgmModal(b)}
                            className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ac2)]/50 text-[var(--ac2)] hover:bg-[var(--ac2)]/10 text-[11px] font-bold cursor-pointer"
                            title="Submit or update Client VGM data"
                          >
                            <Scale className="w-3.5 h-3.5" />
                            <span>VGM Form</span>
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
                    No bookings found in this branch scope. Upload an SI/Declaration .docx or create a booking above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* VGM Data Collection Modal */}
      {vgmModalBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveVgm}
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3">
              <div>
                <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
                  <Scale className="w-5 h-5 text-[var(--ac)]" />
                  Client VGM (SOLAS Verified Gross Mass) Data Form — {vgmModalBooking.no}
                </h3>
                <p className="text-[11px] text-[var(--mut)] m-0 mt-0.5">
                  Client: {vgmModalBooking.customer} &bull; Vessel: {vgmModalBooking.vessel} / {vgmModalBooking.voyage_no}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVgmModalBooking(null)}
                className="p-1.5 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <label className="font-semibold text-[var(--mut)]">
                SOLAS Weighing Method
                <select
                  value={vgmMethod}
                  onChange={(e) => setVgmMethod(e.target.value as 'method_1' | 'method_2')}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                >
                  <option value="method_2">Method 2 (Cargo + Dunnage + Tare)</option>
                  <option value="method_1">Method 1 (Certified Weighbridge)</option>
                </select>
              </label>

              <label className="font-semibold text-[var(--mut)]">
                Authorized Signatory (Client) *
                <input
                  type="text"
                  value={vgmAuthPerson}
                  onChange={(e) => setVgmAuthPerson(e.target.value)}
                  required
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>

              <label className="font-semibold text-[var(--mut)]">
                Declaration Date
                <input
                  type="date"
                  value={vgmDate}
                  onChange={(e) => setVgmDate(e.target.value)}
                  required
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>

              <label className="font-semibold text-[var(--mut)]">
                Verification Status
                <select
                  value={vgmStatus}
                  onChange={(e) => setVgmStatus(e.target.value as 'submitted' | 'verified')}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                >
                  <option value="submitted">Submitted by Client</option>
                  <option value="verified">Verified at Terminal</option>
                </select>
              </label>
            </div>

            {/* Container Rows */}
            <div className="space-y-2 pt-2 border-t border-[var(--ln)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--mut)]">
                  Container Weight Particulars ({vgmContainers.length})
                </span>
                <button
                  type="button"
                  onClick={addVgmRow}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ln)] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Container Row
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                      <th className="py-2 px-2">Container No. *</th>
                      <th className="py-2 px-2">Type</th>
                      <th className="py-2 px-2">Seal No.</th>
                      <th className="py-2 px-2 text-right">Cargo (KG)</th>
                      <th className="py-2 px-2 text-right">Tare (KG)</th>
                      <th className="py-2 px-2 text-right">VGM Weight (KG) *</th>
                      <th className="py-2 px-2">Ticket / Cert No.</th>
                      <th className="py-2 px-1"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ln)]">
                    {vgmContainers.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="py-1.5 px-1">
                          <input
                            type="text"
                            placeholder="MSKU1234567"
                            value={row.container_no}
                            onChange={(e) => updateVgmRow(idx, 'container_no', e.target.value)}
                            required
                            className="w-full min-w-[115px] px-2 py-1 rounded border border-[var(--ln)] bg-[var(--sf)] font-mono uppercase"
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <select
                            value={row.container_type}
                            onChange={(e) => updateVgmRow(idx, 'container_type', e.target.value)}
                            className="px-2 py-1 rounded border border-[var(--ln)] bg-[var(--sf)]"
                          >
                            <option value="20GP">20GP</option>
                            <option value="40GP">40GP</option>
                            <option value="40HC">40HC</option>
                          </select>
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="text"
                            placeholder="SL-9901"
                            value={row.seal_no || ''}
                            onChange={(e) => updateVgmRow(idx, 'seal_no', e.target.value)}
                            className="w-full min-w-[85px] px-2 py-1 rounded border border-[var(--ln)] bg-[var(--sf)] font-mono"
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="number"
                            step="0.01"
                            value={row.cargo_weight_kg}
                            onChange={(e) => updateVgmRow(idx, 'cargo_weight_kg', e.target.value)}
                            className="w-full min-w-[85px] px-2 py-1 rounded border border-[var(--ln)] bg-[var(--sf)] font-mono text-right"
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="number"
                            step="0.01"
                            value={row.tare_weight_kg}
                            onChange={(e) => updateVgmRow(idx, 'tare_weight_kg', e.target.value)}
                            className="w-full min-w-[75px] px-2 py-1 rounded border border-[var(--ln)] bg-[var(--sf)] font-mono text-right"
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="number"
                            step="0.01"
                            value={row.vgm_weight_kg}
                            onChange={(e) => updateVgmRow(idx, 'vgm_weight_kg', e.target.value)}
                            required
                            className="w-full min-w-[90px] px-2 py-1 rounded border border-[var(--ln)] bg-[var(--bg)] font-mono font-bold text-right text-[var(--ac)]"
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="text"
                            placeholder="WB-001"
                            value={row.weighbridge_ticket || ''}
                            onChange={(e) => updateVgmRow(idx, 'weighbridge_ticket', e.target.value)}
                            className="w-full min-w-[90px] px-2 py-1 rounded border border-[var(--ln)] bg-[var(--sf)] font-mono"
                          />
                        </td>
                        <td className="py-1.5 px-1 text-right">
                          <button
                            type="button"
                            disabled={vgmContainers.length === 1}
                            onClick={() => removeVgmRow(idx)}
                            className="p-1 text-red-400 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="font-semibold text-[var(--mut)]">
                Authorized Title / Role
                <input
                  type="text"
                  value={vgmAuthTitle}
                  onChange={(e) => setVgmAuthTitle(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>
              <label className="font-semibold text-[var(--mut)]">
                VGM Remarks / Terminal Notes
                <input
                  type="text"
                  value={vgmNotes}
                  onChange={(e) => setVgmNotes(e.target.value)}
                  placeholder="Optional calibration or terminal notes"
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--ln)]">
              <div className="text-xs text-[var(--mut)]">
                Total Declared VGM:{' '}
                <strong className="font-mono text-sm text-[var(--ac)]">
                  {vgmContainers
                    .reduce((s, c) => s + (parseFloat(c.vgm_weight_kg) || 0), 0)
                    .toLocaleString()}{' '}
                  KG
                </strong>
              </div>
              <div className="flex gap-2">
                {vgmModalBooking.vgm && onPrintVgm && (
                  <button
                    type="button"
                    onClick={() => onPrintVgm(vgmModalBooking)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border border-[var(--ln)] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print VGM Certificate
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setVgmModalBooking(null)}
                  className="px-4 py-2 rounded-xl text-xs border border-[var(--ln)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] shadow-md cursor-pointer"
                >
                  Save VGM Submission
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
