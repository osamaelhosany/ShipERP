import React from 'react';
import {
  Booking,
  BillOfLading,
  CompanyBrand,
  Branch,
} from '../../types/erp';
import { DocHeader } from './MaritimeDocuments';
import { fmtDate, fmtDateOr } from '../../utils/dates';

export const BookingConfirmationDoc: React.FC<{
  booking: Booking;
  bl?: BillOfLading;
  brand?: Partial<CompanyBrand>;
  branch?: Branch;
}> = ({ booking, bl, brand, branch }) => {
  const dt = (v?: string) => fmtDateOr(v);
  const polClean = booking.pol.replace(/^[A-Z]{5}\s+/, '');
  const podClean = booking.pod.replace(/^[A-Z]{5}\s+/, '');

  return (
    <div className="bl max-w-[850px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs leading-normal relative shadow-lg">
      <div className="bg-[#ffc20e] text-black font-black text-xl p-3 -mx-6 -mt-6 mb-4 flex items-center justify-between border-b-2 border-black">
        <span>{brand?.name || 'ShipERP LINES'}</span>
        <span className="text-xs font-mono font-semibold">BOOKING ADVICE</span>
      </div>

      <div className="flex justify-between items-baseline mb-2">
        <h2 className="text-xl font-black uppercase tracking-tight m-0">
          BOOKING CONFIRMATION
        </h2>
        <span className={`px-2 py-0.5 text-xs font-bold uppercase rounded border ${
          booking.status === 'confirmed' ? 'bg-emerald-100 text-emerald-800 border-emerald-400' : 'bg-amber-100 text-amber-800 border-amber-400'
        }`}>
          {booking.status}
        </span>
      </div>

      <p className="text-[11px] text-gray-700 mb-4">
        Dear Customer, we are pleased to confirm your ocean carriage booking based on the particulars communicated to our liner booking desk.
      </p>

      <div className="g12 grid grid-cols-12 border border-black mb-3">
        <div className="col-span-4 bx p-1.5 border-r border-b border-black">
          <small>Booking Reference</small>
          <div className="font-mono font-bold text-sm text-[#c8102e]">{booking.no}</div>
        </div>
        <div className="col-span-4 bx p-1.5 border-r border-b border-black">
          <small>Original / Sea Waybill No.</small>
          <div className="font-mono font-bold">{bl?.no || 'Not yet issued'}</div>
        </div>
        <div className="col-span-4 bx p-1.5 border-b border-black">
          <small>Booking Date</small>
          <div>{fmtDate(booking.created_at)}</div>
        </div>

        <div className="col-span-12 bx p-1.5 border-b border-black">
          <small>Booking Client (Merchant)</small>
          <div className="font-bold text-sm">{booking.customer}</div>
        </div>

        <div className="col-span-6 bx p-1.5 border-r border-b border-black">
          <small>Shipper (if different)</small>
          <div className="font-semibold">{booking.shipper_name || booking.customer}</div>
        </div>
        <div className="col-span-6 bx p-1.5 border-b border-black">
          <small>Consignee</small>
          <div className="font-semibold">{booking.consignee}</div>
        </div>

        <div className="col-span-6 bx p-1.5 border-r border-b border-black">
          <small>Service Contract Ref No.</small>
          <div>{booking.service_contract || '-'}</div>
        </div>
        <div className="col-span-6 bx p-1.5 border-b border-black">
          <small>EDI Transaction No.</small>
          <div>{booking.edi_ref || '-'}</div>
        </div>

        <div className="col-span-6 bx p-1.5 border-r border-b border-black">
          <small>Freight Payment Terms</small>
          <div className="font-bold uppercase">{booking.freight_terms}</div>
        </div>
        <div className="col-span-6 bx p-1.5 border-b border-black">
          <small>Freight Payable At</small>
          <div>{booking.payable_at || polClean}</div>
        </div>

        <div className="col-span-6 bx p-1.5 border-r border-black">
          <small>Gate-in Terminal / Depot</small>
          <div className="font-semibold">{booking.gate_in || 'Standard Carrier Depot'}</div>
        </div>
        <div className="col-span-6 bx p-1.5">
          <small>Depot Contact Details</small>
          <div>{booking.gate_contact || '-'}</div>
        </div>
      </div>

      {/* Routing and Vessel */}
      <div className="g12 grid grid-cols-12 border border-black mb-3">
        <div className="col-span-6 bx p-1.5 border-r border-b border-black">
          <small>Port of Loading (POL)</small>
          <div className="font-bold text-sm">{polClean}</div>
        </div>
        <div className="col-span-6 bx p-1.5 border-b border-black">
          <small>Port of Discharge (POD)</small>
          <div className="font-bold text-sm">{podClean}</div>
        </div>

        <div className="col-span-6 bx p-1.5 border-r border-b border-black">
          <small>Carrying Vessel</small>
          <div className="font-bold">{booking.vessel}</div>
        </div>
        <div className="col-span-6 bx p-1.5 border-b border-black">
          <small>Voyage Number</small>
          <div className="font-mono font-bold">{booking.voyage_no}</div>
        </div>

        <div className="col-span-6 bx p-1.5 border-r border-b border-black">
          <small>Estimated Time of Arrival (ETA POL)</small>
          <div>{dt(booking.eta_pol)}</div>
        </div>
        <div className="col-span-6 bx p-1.5 border-b border-black">
          <small>Estimated Departure (ETD POL)</small>
          <div>{dt(booking.etd_pol)}</div>
        </div>

        <div className="col-span-3 bx p-1.5 border-r border-black">
          <small>Container Quantity & Type</small>
          <div className="font-bold">
            {booking.cargo_mode === 'fcl' ? `${booking.qty} x ${booking.container_type}` : `${booking.cbm} CBM LCL`}
          </div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-black">
          <small>Out of which IMO / Haz</small>
          <div>{booking.imo_haz || 0} {booking.imo_class ? `(${booking.imo_class.slice(0, 3)})` : ''}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-black">
          <small>Reefer Units</small>
          <div>{booking.reefer || 0}</div>
        </div>
        <div className="col-span-3 bx p-1.5">
          <small>Shipper Owned (S.O.C.)</small>
          <div>{booking.soc || 0}</div>
        </div>
      </div>

      {/* Cut-off Dates Table */}
      <h3 className="font-bold text-xs uppercase mb-1">Terminal Gate-in & Cut-Off Milestones</h3>
      <table className="w-full border-collapse border border-black mb-3 text-[11px]">
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-black p-1.5 text-left">Milestone Description</th>
            <th className="border border-black p-1.5 text-left">First Receiving Date / Time</th>
            <th className="border border-black p-1.5 text-left">Cut-Off Deadline (Date)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border border-black p-1.5 font-semibold">Dry Containers Gate-in</td>
            <td className="border border-black p-1.5">{dt(booking.first_receiving)}</td>
            <td className="border border-black p-1.5 font-bold text-red-700">{dt(booking.cutoff_dry)}</td>
          </tr>
          <tr>
            <td className="border border-black p-1.5 font-semibold">Reefer Containers Gate-in</td>
            <td className="border border-black p-1.5">{dt(booking.first_receiving)}</td>
            <td className="border border-black p-1.5 font-bold text-red-700">{dt(booking.cutoff_reefer)}</td>
          </tr>
          <tr>
            <td className="border border-black p-1.5 font-semibold">Shipping Instructions (SI) Cut-Off</td>
            <td className="border border-black p-1.5">-</td>
            <td className="border border-black p-1.5 font-bold">{dt(booking.si_cutoff)}</td>
          </tr>
          <tr>
            <td className="border border-black p-1.5 font-semibold">Dangerous Goods / Haz IMO Cut-Off</td>
            <td className="border border-black p-1.5">-</td>
            <td className="border border-black p-1.5 font-bold">{dt(booking.haz_cutoff)}</td>
          </tr>
          <tr>
            <td className="border border-black p-1.5 font-semibold">Verified Gross Mass (SOLAS VGM) Cut-Off</td>
            <td className="border border-black p-1.5">-</td>
            <td className="border border-black p-1.5 font-bold text-red-700">{dt(booking.vgm_cutoff)}</td>
          </tr>
        </tbody>
      </table>

      <p className="text-[10px] text-gray-600 mb-4">
        <strong>Notice:</strong> Missing any of the above deadlines will result in cargo rollover to the subsequent scheduled voyage,
        subject to prevailing carrier detention, demurrage, and port storage tariffs.
      </p>

      <div className="flex justify-between items-center text-[10px] border-t border-gray-300 pt-3">
        <span>Issued by {branch?.name || brand?.name || 'ShipERP Lines'}, {branch?.city || 'Alexandria'} as agent for carrier</span>
        <span className="font-mono">Page 1 of 1</span>
      </div>
    </div>
  );
};

export const ManifestDoc: React.FC<{
  voyageKey: string;
  bls: BillOfLading[];
  isDgOnly: boolean;
  voyData?: Record<string, any>;
  brand?: Partial<CompanyBrand>;
}> = ({ voyageKey, bls, isDgOnly, voyData = {}, brand }) => {
  const [vesselName, voyageNo] = voyageKey.split(/\s+\/\s+/);
  const totalContainers = new Set(bls.map((b) => b.container_no).filter(Boolean)).size;
  const totalPkgs = bls.reduce((s, b) => s + (parseInt(String(b.packages)) || 0), 0);
  const totalWeight = bls.reduce((s, b) => s + (parseFloat(String(b.gross_weight)) || 0), 0);

  return (
    <div className="bl max-w-[950px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs leading-tight relative shadow-lg">
      <DocHeader brand={brand} title={isDgOnly ? 'DANGEROUS GOODS MANIFEST' : 'SEA CARGO MANIFEST'} />

      {/* General Information Header */}
      <div className="ct text-center font-bold uppercase py-1 border border-black bg-gray-100 text-[10px] tracking-wider mb-2">
        VESSEL & VOYAGE GENERAL INFORMATION
      </div>

      <div className="grid grid-cols-12 border border-black mb-4 text-[11px]">
        <div className="col-span-3 bx p-1.5 border-r border-b border-black">
          <small>Vessel Name</small>
          <div className="font-bold">{vesselName || bls[0]?.vessel}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-b border-black">
          <small>Voyage Number</small>
          <div className="font-mono font-bold">{voyageNo || bls[0]?.voyage_no}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-b border-black">
          <small>Date of Departure</small>
          <div>{fmtDateOr(voyData.date_dep || bls[0]?.on_board_date)}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-b border-black">
          <small>Date of Arrival</small>
          <div>{fmtDateOr(voyData.date_arr)}</div>
        </div>

        <div className="col-span-3 bx p-1.5 border-r border-b border-black">
          <small>Master Name</small>
          <div>{voyData.master || 'Capt. Ahmed Galal'}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-b border-black">
          <small>Vessel Flag / Nationality</small>
          <div>{voyData.nationality || 'Egypt (EG)'}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-b border-black">
          <small>Net Tonnage</small>
          <div>{voyData.net_ton || '14,200 NT'}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-b border-black">
          <small>Gross Tonnage</small>
          <div>{voyData.gross_ton || '28,500 GT'}</div>
        </div>

        <div className="col-span-3 bx p-1.5 border-r border-black">
          <small>Total Bills of Lading</small>
          <div className="font-bold">{bls.length}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-black">
          <small>Total Containers</small>
          <div className="font-bold">{totalContainers}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-black">
          <small>Total Packages</small>
          <div>{totalPkgs}</div>
        </div>
        <div className="col-span-3 bx p-1.5">
          <small>Total Gross Weight</small>
          <div className="font-bold">{totalWeight.toLocaleString()} KG</div>
        </div>
      </div>

      {isDgOnly ? (
        /* Dangerous goods table */
        <div>
          <div className="ct text-center font-bold uppercase py-1 border border-black bg-red-100 text-red-900 text-[10px] tracking-wider mb-2">
            IMDG DANGEROUS GOODS DECLARATION LIST
          </div>
          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-gray-100 font-bold">
                <th className="border border-black p-1 text-left">Container No.</th>
                <th className="border border-black p-1 text-left">Proper Shipping Name (PSN)</th>
                <th className="border border-black p-1 text-center">Class</th>
                <th className="border border-black p-1 text-center">UN No.</th>
                <th className="border border-black p-1 text-center">PG</th>
                <th className="border border-black p-1 text-center">Flash Point</th>
                <th className="border border-black p-1 text-center">Pollutant</th>
                <th className="border border-black p-1 text-right">Net / Gross KG</th>
                <th className="border border-black p-1 text-left">B/L No.</th>
              </tr>
            </thead>
            <tbody>
              {bls.filter((b) => b.dg === 'yes').map((b, i) => (
                <tr key={i} className="hover:bg-red-50">
                  <td className="border border-black p-1 font-mono font-bold">{b.container_no || '-'}</td>
                  <td className="border border-black p-1">{b.psn || b.cargo}</td>
                  <td className="border border-black p-1 text-center font-bold">{b.imo_class?.slice(0, 3) || '-'}</td>
                  <td className="border border-black p-1 text-center font-mono font-bold">{b.un_no || '-'}</td>
                  <td className="border border-black p-1 text-center">{b.packing_group || '-'}</td>
                  <td className="border border-black p-1 text-center">{b.flash_point || '-'}</td>
                  <td className="border border-black p-1 text-center uppercase">{b.marine_pollutant || 'no'}</td>
                  <td className="border border-black p-1 text-right font-mono">{b.net_weight || '-'}/{b.gross_weight || '-'}</td>
                  <td className="border border-black p-1 font-mono">{b.no}</td>
                </tr>
              ))}
              {bls.filter((b) => b.dg === 'yes').length === 0 && (
                <tr>
                  <td colSpan={9} className="border border-black p-3 text-center text-gray-500 italic">
                    No dangerous goods / IMDG declarations registered for this voyage.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        /* Sea cargo manifest table */
        <div>
          <div className="ct text-center font-bold uppercase py-1 border border-black bg-gray-100 text-[10px] tracking-wider mb-2">
            BILL OF LADING SUMMARY LIST
          </div>
          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-gray-100 font-bold">
                <th className="border border-black p-1 text-left w-24">B/L No.</th>
                <th className="border border-black p-1 text-left">Shipper / Consignee</th>
                <th className="border border-black p-1 text-left w-28">Container / Seal</th>
                <th className="border border-black p-1 text-left">Description of Goods / HS / ACID</th>
                <th className="border border-black p-1 text-right w-20">Weight / CBM</th>
                <th className="border border-black p-1 text-center w-16">Freight</th>
              </tr>
            </thead>
            <tbody>
              {bls.map((b, i) => (
                <tr key={i} className="hover:bg-gray-50 border-b border-black">
                  <td className="border border-black p-1 font-mono font-bold align-top">
                    <div>{b.no}</div>
                    <div className="text-[9px] text-gray-500">{b.bl_type?.replace('_', ' ') || 'original'}</div>
                  </td>
                  <td className="border border-black p-1 align-top text-[9.5px]">
                    <div><strong>Shipper:</strong> {b.shipper}</div>
                    <div><strong>Consignee:</strong> {b.consignee}</div>
                    <div><strong>Route:</strong> {b.pol} &rarr; {b.pod}</div>
                  </td>
                  <td className="border border-black p-1 align-top font-mono text-[9px]">
                    <div className="font-bold">{b.container_no || '-'}</div>
                    <div>{b.container_type || ''}</div>
                    <div>SEAL: {b.seal_no || '-'}</div>
                  </td>
                  <td className="border border-black p-1 align-top">
                    <div className="font-semibold">{b.cargo}</div>
                    {b.hs_code && <div className="text-[9px] text-gray-600 font-mono">HS: {b.hs_code}</div>}
                    {b.acid_no && <div className="text-[9px] font-mono text-blue-800 font-bold">ACID: {b.acid_no}</div>}
                    {b.dg === 'yes' && <div className="text-[9px] text-red-600 font-bold">DG CLASS: {b.imo_class}</div>}
                  </td>
                  <td className="border border-black p-1 text-right font-mono align-top">
                    <div>{b.gross_weight || '-'} KG</div>
                    <div className="text-gray-600">{b.cbm || '-'} CBM</div>
                  </td>
                  <td className="border border-black p-1 text-center align-top uppercase font-bold text-[9px]">
                    {b.freight_terms}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const VgmCertificateDoc: React.FC<{
  booking: Booking;
  brand?: Partial<CompanyBrand>;
}> = ({ booking, brand }) => {
  const vgm = booking.vgm;
  if (!vgm) return null;
  const m2 = vgm.method === 'method_2';
  // Older records may still carry a weighbridge ticket; show the column only then.
  const hasTicket = vgm.containers.some((c) => c.weighbridge_ticket);

  return (
    <div className="bl max-w-[850px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs leading-normal shadow-lg">
      <DocHeader brand={brand} title="SOLAS VERIFIED GROSS MASS (VGM) DECLARATION" />

      <div className="grid grid-cols-12 border border-black mb-4 text-[11px]">
        <div className="col-span-4 bx p-1.5 border-r border-b border-black">
          <small>Booking Reference</small>
          <div className="font-mono font-bold text-sm">{booking.no}</div>
        </div>
        <div className="col-span-4 bx p-1.5 border-r border-b border-black">
          <small>Vessel / Voyage</small>
          <div className="font-bold">{booking.vessel} / {booking.voyage_no}</div>
        </div>
        <div className="col-span-4 bx p-1.5 border-b border-black">
          <small>VGM Weighing Method</small>
          <div className="font-bold uppercase">
            {vgm.method === 'method_1' ? 'Method 1 (Weighbridge)' : 'Method 2 (Calculated Cargo + Tare)'}
          </div>
        </div>

        <div className="col-span-6 bx p-1.5 border-r border-b border-black">
          <small>Shipper (Responsible Party)</small>
          <div className="font-bold">{booking.shipper_name || booking.customer}</div>
        </div>
        <div className="col-span-6 bx p-1.5 border-b border-black">
          <small>Route (POL &rarr; POD)</small>
          <div>{booking.pol} &rarr; {booking.pod}</div>
        </div>

        <div className="col-span-4 bx p-1.5 border-r border-black">
          <small>Authorised Signatory</small>
          <div className="font-bold">{vgm.authorized_person}</div>
          {vgm.authorized_title && <div className="text-[10px] text-gray-600">{vgm.authorized_title}</div>}
        </div>
        <div className="col-span-4 bx p-1.5 border-r border-black">
          <small>Date of Weighing / Declaration</small>
          <div className="font-mono">{fmtDate(vgm.declaration_date)}</div>
        </div>
        <div className="col-span-4 bx p-1.5">
          <small>VGM Cut-Off</small>
          <div className="font-mono">{fmtDateOr(booking.vgm_cutoff)}</div>
        </div>
      </div>

      <table className="w-full border-collapse border border-black mb-4 text-[11px]">
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-black p-1.5 text-left">Container No.</th>
            <th className="border border-black p-1.5 text-center">Type</th>
            <th className="border border-black p-1.5 text-left">Seal No.</th>
            {m2 && <th className="border border-black p-1.5 text-right">Cargo + Packing (KG)</th>}
            {m2 && <th className="border border-black p-1.5 text-right">Tare Weight (KG)</th>}
            <th className="border border-black p-1.5 text-right">Verified Gross Mass (KG)</th>
            {hasTicket && <th className="border border-black p-1.5 text-left">Ticket No.</th>}
          </tr>
        </thead>
        <tbody>
          {vgm.containers.map((c) => (
            <tr key={c.id}>
              <td className="border border-black p-1.5 font-mono font-bold">{c.container_no}</td>
              <td className="border border-black p-1.5 text-center">{c.container_type}</td>
              <td className="border border-black p-1.5 font-mono">{c.seal_no || '-'}</td>
              {m2 && <td className="border border-black p-1.5 text-right font-mono">{c.cargo_weight_kg}</td>}
              {m2 && <td className="border border-black p-1.5 text-right font-mono">{c.tare_weight_kg}</td>}
              <td className="border border-black p-1.5 text-right font-mono font-black">{c.vgm_weight_kg} KG</td>
              {hasTicket && <td className="border border-black p-1.5 font-mono">{c.weighbridge_ticket || '-'}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      {vgm.notes && (
        <p className="text-[11px] mb-3">
          <strong>Remarks:</strong> {vgm.notes}
        </p>
      )}

      <p className="text-[10px] text-gray-600">
        Declared in accordance with SOLAS Chapter VI, Regulation 2 guidelines for Verified Gross Mass (VGM) of packed containers.
      </p>
    </div>
  );
};

