import React from 'react';
import { DocHeader } from './MaritimeDocuments';
import { A4Sheet } from './A4Sheet';
import type { DocBrand } from './docHeaders';
import { fmtDate, fmtDateOr } from '../../utils/dates';
import {
  ImportFile, ImportContainer, DND_TARIFF, DEPOSIT_PER_CONTAINER, IMPORT_STAGES, RELEASE_TYPES,
  dndFor, importChargeLines, lastFreeDay, requiredDeposit, sizeKey, stageIndex, tierSplit,
} from '../../utils/imports';

/**
 * Printable import documents. All share one frame: the company letterhead (Appearance › Document headers › Import
 * documents), a reference strip, the parties / voyage block and a signature footer, in the same black-on-white
 * style as the B/L and manifest prints.
 */

export type ImportDesign = 'classic' | 'modern' | 'minimal' | 'compact';
export const IMPORT_DESIGNS: Array<{ key: ImportDesign; label: string; hint: string }> = [
  { key: 'classic', label: 'Classic', hint: 'Black ruled boxes, like the B/L and manifest' },
  { key: 'modern', label: 'Modern', hint: 'Brand-colour header band and table heads, soft grey lines' },
  { key: 'minimal', label: 'Minimal', hint: 'No outer frame, hairline rules, lots of white space' },
  { key: 'compact', label: 'Compact', hint: 'Smaller type and tighter rows to keep long files on one page' },
];
export const DesignCtx = React.createContext<ImportDesign>('classic');

export type ImportDocKey = 'arrival' | 'do' | 'gatepass' | 'eir' | 'dnd' | 'deposit' | 'refund' | 'jobsheet';

export const IMPORT_DOCS: Array<{ key: ImportDocKey; label: string; hint: string; ready: (f: ImportFile) => boolean }> = [
  { key: 'jobsheet', label: 'Import job sheet', hint: 'File cover with every stage and its date', ready: () => true },
  { key: 'arrival', label: 'Arrival notice', hint: 'To consignee and notify party, with estimated charges', ready: () => true },
  { key: 'deposit', label: 'Deposit receipt', hint: 'Container guarantee received', ready: (f) => !!f.deposit_received_on },
  { key: 'do', label: 'Delivery order', hint: 'Terminal, customs and consignee copies', ready: (f) => !!f.do_no },
  { key: 'gatepass', label: 'Gate pass', hint: 'One release slip per container for the port gate', ready: (f) => !!f.do_no },
  { key: 'eir', label: 'Equipment interchange receipt', hint: 'Empty return condition survey per container', ready: (f) => f.containers.some((c) => c.empty_return_on) },
  { key: 'dnd', label: 'D&D statement', hint: 'Demurrage and detention day-by-day calculation', ready: (f) => f.containers.some((c) => c.discharge_on) },
  { key: 'refund', label: 'Deposit refund voucher', hint: 'Deposit less D&D and repairs, paid back', ready: (f) => stageIndex(f.stage) >= stageIndex('empty_returned') && !!f.deposit_received_on },
];

const B = 'border border-black';
const Cell: React.FC<{ k: string; v?: React.ReactNode; className?: string; mono?: boolean }> = ({ k, v, className = '', mono }) => (
  <div className={`p-1.5 ${className}`}>
    <small className="block text-[9px] uppercase tracking-wide text-gray-600">{k}</small>
    <div className={`font-bold ${mono ? 'font-mono' : ''}`}>{v || '—'}</div>
  </div>
);

const FrameInner: React.FC<{ brand: DocBrand; title: string; refs: Array<[string, React.ReactNode]>; copy?: string; children: React.ReactNode; sign?: string[] }> = ({ brand, title, refs, copy, children, sign }) => (
  <div className="bl imp-doc relative bg-white text-black p-[7mm] font-sans leading-normal flex flex-col">
    {copy && <div className="absolute top-2 end-4 text-[10px] font-bold border border-black px-2 py-0.5 uppercase">{copy}</div>}
    <DocHeader brand={brand} title={title} />
    <div className={`grid ${B} mb-3`} style={{ gridTemplateColumns: `repeat(${refs.length}, minmax(0, 1fr))` }}>
      {refs.map(([k, v], i) => <Cell key={i} k={k} v={v} mono className={i < refs.length - 1 ? 'border-r border-black' : ''} />)}
    </div>
    {children}
    <div className="flex-1" />
    {sign && (
      <div className="grid gap-4 mt-6" style={{ gridTemplateColumns: `repeat(${sign.length}, minmax(0, 1fr))` }}>
        {sign.map((s) => (
          <div key={s} className="text-center"><div className="h-14 border-b border-black" /><div className="text-[10px] mt-1">{s}</div></div>
        ))}
      </div>
    )}
    <div className="mt-4 pt-1 border-t border-gray-400 text-[9px] text-gray-600 flex justify-between">
      <span>{brand.name || 'ShipERP'} · Import department</span>
      <span>Printed {fmtDate(new Date().toISOString())}</span>
    </div>
  </div>
);

const Parties: React.FC<{ f: ImportFile }> = ({ f }) => (
  <div className={`grid grid-cols-3 ${B} mb-3`}>
    <Cell k="Shipper" v={f.shipper} className="border-r border-b border-black" />
    <Cell k="Consignee" v={<>{f.consignee}{f.consignee_tax && <span className="block font-normal font-mono">Tax ID {f.consignee_tax}</span>}</>} className="border-r border-b border-black" />
    <Cell k="Notify party" v={f.notify || 'Same as consignee'} className="border-b border-black" />
    <Cell k="Vessel / voyage" v={`${f.vessel} / ${f.voyage}`} className="border-r border-b border-black" />
    <Cell k="Port of loading" v={f.pol} className="border-r border-b border-black" />
    <Cell k="Port of discharge / terminal" v={`${f.pod}${f.terminal ? ` · ${f.terminal}` : ''}`} className="border-b border-black" />
    <Cell k="ETA / ATA" v={`${fmtDate(f.eta)} / ${fmtDateOr(f.ata)}`} className="border-r border-black" />
    <Cell k="ACID / manifest" v={<span className="font-mono">{f.acid_exempt ? 'ACID exempt' : f.acid || 'missing'}{f.manifest_ref ? ` · ${f.manifest_ref}` : ''}</span>} className="border-r border-black" />
    <Cell k="Customs broker" v={f.broker} />
  </div>
);

const Cargo: React.FC<{ f: ImportFile; cols?: Array<'seal' | 'pkgs' | 'weight' | 'free' | 'dis' | 'out' | 'ret'> }> = ({ f, cols = ['seal', 'pkgs', 'weight'] }) => (
  <>
    <div className="mb-1"><b>Description of goods:</b> {f.commodity}{f.hs_code ? ` · HS ${f.hs_code}` : ''}{f.imdg ? ` · IMDG class ${f.imdg}` : ''}</div>
    <table className={`w-full ${B} mb-3 text-[11px]`}>
      <thead><tr className="bg-gray-100">
        <th className={`${B} p-1 text-start`}>#</th><th className={`${B} p-1 text-start`}>Container no.</th><th className={`${B} p-1 text-start`}>Size / type</th>
        {cols.includes('seal') && <th className={`${B} p-1 text-start`}>Seal</th>}
        {cols.includes('pkgs') && <th className={`${B} p-1 text-end`}>Packages</th>}
        {cols.includes('weight') && <th className={`${B} p-1 text-end`}>Gross kg</th>}
        {cols.includes('dis') && <th className={`${B} p-1 text-start`}>Discharged</th>}
        {cols.includes('free') && <th className={`${B} p-1 text-start`}>Last free day</th>}
        {cols.includes('out') && <th className={`${B} p-1 text-start`}>Gate-out</th>}
        {cols.includes('ret') && <th className={`${B} p-1 text-start`}>Empty returned</th>}
      </tr></thead>
      <tbody>
        {f.containers.map((c, i) => (
          <tr key={c.cno}>
            <td className={`${B} p-1`}>{i + 1}</td><td className={`${B} p-1 font-mono font-bold`}>{c.cno}</td><td className={`${B} p-1`}>{c.type}</td>
            {cols.includes('seal') && <td className={`${B} p-1 font-mono`}>{c.seal || ''}</td>}
            {cols.includes('pkgs') && <td className={`${B} p-1 text-end`}>{c.pkgs ?? ''}</td>}
            {cols.includes('weight') && <td className={`${B} p-1 text-end`}>{c.weight?.toLocaleString() ?? ''}</td>}
            {cols.includes('dis') && <td className={`${B} p-1`}>{fmtDateOr(c.discharge_on)}</td>}
            {cols.includes('free') && <td className={`${B} p-1`}>{fmtDateOr(lastFreeDay(c.discharge_on || f.ata || f.eta, f.dem_free ?? DND_TARIFF.demFree))}</td>}
            {cols.includes('out') && <td className={`${B} p-1`}>{fmtDateOr(c.gate_out_on)}</td>}
            {cols.includes('ret') && <td className={`${B} p-1`}>{fmtDateOr(c.empty_return_on)}</td>}
          </tr>
        ))}
        <tr className="font-bold bg-gray-50">
          <td className={`${B} p-1`} colSpan={3}>{f.containers.length} container(s)</td>
          {cols.includes('seal') && <td className={B} />}
          {cols.includes('pkgs') && <td className={`${B} p-1 text-end`}>{f.containers.reduce((s, c) => s + (c.pkgs || 0), 0)}</td>}
          {cols.includes('weight') && <td className={`${B} p-1 text-end`}>{f.containers.reduce((s, c) => s + (c.weight || 0), 0).toLocaleString()}</td>}
          {cols.filter((c) => !['seal', 'pkgs', 'weight'].includes(c)).map((c) => <td key={c} className={B} />)}
        </tr>
      </tbody>
    </table>
  </>
);

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ------------------------------------------------------------------ documents */

const Frame: React.FC<React.ComponentProps<typeof FrameInner>> = (props) => {
  const design = React.useContext(DesignCtx);
  return (
    <A4Sheet className={`imp-${design}`}>
      <FrameInner {...props} />
    </A4Sheet>
  );
};

export const ArrivalNoticeDoc: React.FC<{ f: ImportFile; brand: DocBrand; vat: number }> = ({ f, brand, vat }) => {
  const lines = importChargeLines(f);
  const sub = lines.reduce((s, l) => s + Number(l.unit) * l.qty, 0);
  const tax = lines.filter((l) => l.tx).reduce((s, l) => s + (Number(l.unit) * l.qty * vat) / 100, 0);
  return (
    <Frame brand={brand} title="ARRIVAL NOTICE" refs={[['File no.', f.no], ['B/L no.', f.bl_no], ['B/L type', RELEASE_TYPES.find((r) => r.value === f.release_type)?.label.split(' (')[0]], ['Notice date', fmtDate(f.arrival_notice_on || new Date().toISOString())]]} sign={['Import documentation officer', 'Company stamp']}>
      <p className="mb-2">To: <b>{f.consignee}</b>{f.notify && f.notify !== 'Same as consignee' ? <> · Notify: <b>{f.notify}</b></> : null}. We are pleased to advise that the cargo below is expected to arrive on <b>{fmtDate(f.eta)}</b> on board <b>{f.vessel}</b> voyage <b>{f.voyage}</b> at <b>{f.terminal || f.pod}</b>.</p>
      <Parties f={f} />
      <Cargo f={f} cols={['seal', 'pkgs', 'weight', 'free']} />
      <div className="grid grid-cols-5 gap-3">
        <div className="col-span-3">
          <div className="font-bold mb-1">Estimated local charges (USD)</div>
          <table className={`w-full ${B}`}>
            <tbody>
              {lines.map((l, i) => (<tr key={i}><td className={`${B} p-1 font-mono`}>{l.item}</td><td className={`${B} p-1`}>{l.desc}</td><td className={`${B} p-1 text-end`}>{l.qty} × {l.unit}</td><td className={`${B} p-1 text-end`}>{money(Number(l.unit) * l.qty)}</td></tr>))}
              <tr><td className={`${B} p-1`} colSpan={3}>Subtotal</td><td className={`${B} p-1 text-end`}>{money(sub)}</td></tr>
              <tr><td className={`${B} p-1`} colSpan={3}>VAT {vat}% on taxable services</td><td className={`${B} p-1 text-end`}>{money(tax)}</td></tr>
              <tr className="font-bold bg-gray-100"><td className={`${B} p-1`} colSpan={3}>Estimated total</td><td className={`${B} p-1 text-end`}>{money(sub + tax)}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="col-span-2">
          <div className="font-bold mb-1">To collect the delivery order bring</div>
          <ol className="list-decimal ps-4 space-y-0.5">
            <li>{f.release_type === 'original' ? 'Full set (3/3) of original B/Ls, endorsed' : f.release_type === 'telex' ? 'B/L copy (telex release from origin)' : 'Sea waybill copy and consignee ID'}</li>
            <li>Payment of the charges{f.freight_term === 'collect' ? ' and collect freight' : ''}</li>
            <li>Container guarantee USD {requiredDeposit(f).toLocaleString()} (refundable)</li>
            <li>Valid ACID on Nafeza and the importer's tax card</li>
            <li>Authorisation letter for the customs broker</li>
          </ol>
          <div className={`mt-2 p-1.5 ${B} text-[10px]`}>
            Free time: <b>{f.dem_free ?? DND_TARIFF.demFree} days</b> in port from discharge and <b>{f.det_free ?? DND_TARIFF.detFree} days</b> outside from gate-out. After that the line's D&D tariff applies per container per day. Cargo left uncleared for 90 days may be sold at customs auction.
          </div>
        </div>
      </div>
    </Frame>
  );
};

const DoCopy: React.FC<{ f: ImportFile; brand: DocBrand; copy: string }> = ({ f, brand, copy }) => (
  <Frame brand={brand} title="DELIVERY ORDER" copy={copy} refs={[['D/O no.', f.do_no], ['Issued', fmtDate(f.do_on)], ['Valid until', fmtDate(f.do_valid_until)], ['B/L no.', f.bl_no], ['File', f.no]]} sign={['Issued by (line agent)', 'Received by (consignee / broker)', 'Terminal operator']}>
    <p className="mb-2">To the terminal operator at <b>{f.terminal || f.pod}</b> and the Egyptian Customs Authority: please deliver the cargo below to <b>{f.consignee}</b> or their authorised broker <b>{f.broker || '—'}</b>, against customs release. All line charges up to the date of this order are settled.</p>
    <Parties f={f} />
    <Cargo f={f} cols={['seal', 'pkgs', 'weight', 'dis', 'free']} />
    <div className={`grid grid-cols-3 ${B} mb-2`}>
      <Cell k="Release basis" v={f.release_type === 'original' ? `Original B/L surrendered ${f.obl_received || 0}/3` : f.release_type === 'telex' ? `Telex release ${fmtDateOr(f.telex_on)}` : 'Sea waybill'} className="border-r border-black" />
      <Cell k="Container guarantee" v={f.deposit_received_on ? `USD ${Number(f.deposit_amount || 0).toLocaleString()} received ${fmtDate(f.deposit_received_on)}` : 'Not received'} className="border-r border-black" />
      <Cell k="Empty return depot" v={f.containers[0]?.return_depot || `${f.pod} empty depot (line nominated)`} />
    </div>
    <ul className="list-disc ps-4 text-[10px] space-y-0.5">
      <li>This order is void after its validity date; extensions are issued by the line only.</li>
      <li>Empties must be returned clean and undamaged within {f.det_free ?? DND_TARIFF.detFree} days of gate-out; detention and repairs are charged to the consignee.</li>
      {f.imdg && <li>Dangerous goods IMDG class {f.imdg}: direct delivery, no storage in the general yard.</li>}
      {(f.holds || []).length > 0 && <li><b>HOLD: {(f.holds || []).join(', ')}</b> — do not release until lifted.</li>}
    </ul>
  </Frame>
);

export const DeliveryOrderDoc: React.FC<{ f: ImportFile; brand: DocBrand }> = ({ f, brand }) => (
  <div>{['Terminal copy', 'Customs copy', 'Consignee copy'].map((c) => <DoCopy key={c} f={f} brand={brand} copy={c} />)}</div>
);

export const GatePassDoc: React.FC<{ f: ImportFile; brand: DocBrand }> = ({ f, brand }) => (
  <div>
    {f.containers.map((c, i) => (
      <Frame key={c.cno} brand={brand} title="GATE PASS — FULL CONTAINER OUT" copy={`${i + 1} of ${f.containers.length}`} refs={[['Gate pass no.', `${f.do_no}-${String(i + 1).padStart(2, '0')}`], ['D/O no.', f.do_no], ['Valid until', fmtDate(f.do_valid_until)], ['Customs decl.', f.customs_decl]]} sign={['Line agent', 'Customs officer', 'Gate security']}>
        <div className={`grid grid-cols-4 ${B} mb-3 text-sm`}>
          <Cell k="Container" v={c.cno} mono className="border-r border-black" />
          <Cell k="Size / type" v={c.type} className="border-r border-black" />
          <Cell k="Seal" v={c.seal} mono className="border-r border-black" />
          <Cell k="Gross weight" v={c.weight ? `${c.weight.toLocaleString()} kg` : ''} />
        </div>
        <div className={`grid grid-cols-3 ${B} mb-3`}>
          <Cell k="Consignee" v={f.consignee} className="border-r border-black" />
          <Cell k="Vessel / voyage" v={`${f.vessel} / ${f.voyage}`} className="border-r border-black" />
          <Cell k="Terminal" v={f.terminal || f.pod} />
        </div>
        <div className={`grid grid-cols-4 ${B}`}>
          {['Truck plate no.', 'Driver name', 'Driver ID / licence', 'Gate-out date & time'].map((k, j) => (
            <div key={k} className={`p-1.5 h-12 ${j < 3 ? 'border-r border-black' : ''}`}><small className="text-[9px] uppercase text-gray-600">{k}</small>{j === 3 && c.gate_out_on ? <div className="font-bold">{fmtDate(c.gate_out_on)}</div> : null}</div>
          ))}
        </div>
        <p className="text-[10px] mt-2">Return the empty to <b>{c.return_depot || `${f.pod} empty depot`}</b> by <b>{c.gate_out_on ? fmtDate(lastFreeDay(c.gate_out_on, f.det_free ?? DND_TARIFF.detFree)) : `${f.det_free ?? DND_TARIFF.detFree} days after gate-out`}</b> to avoid detention.</p>
      </Frame>
    ))}
  </div>
);

const SIDES = ['Front / doors', 'Rear', 'Left side', 'Right side', 'Roof', 'Floor', 'Interior', 'Understructure'];

export const EirDoc: React.FC<{ f: ImportFile; brand: DocBrand }> = ({ f, brand }) => (
  <div>
    {f.containers.filter((c) => c.empty_return_on).map((c, i) => (
      <Frame key={c.cno} brand={brand} title="EQUIPMENT INTERCHANGE RECEIPT (EIR) — EMPTY IN" refs={[['EIR no.', `EIR-${f.no.slice(-5)}-${String(i + 1).padStart(2, '0')}`], ['Container', c.cno], ['Size / type', c.type], ['Date in', fmtDate(c.empty_return_on)], ['Depot', c.return_depot]]} sign={['Depot surveyor', 'Truck driver', 'Line equipment control']}>
        <div className={`grid grid-cols-3 ${B} mb-3`}>
          <Cell k="Returned by (consignee)" v={f.consignee} className="border-r border-black" />
          <Cell k="Import B/L / file" v={`${f.bl_no} / ${f.no}`} className="border-r border-black" />
          <Cell k="Out full on" v={fmtDateOr(c.gate_out_on)} />
        </div>
        <div className="font-bold mb-1">Condition survey</div>
        <table className={`w-full ${B} mb-3`}>
          <thead><tr className="bg-gray-100"><th className={`${B} p-1 text-start`}>Area</th><th className={`${B} p-1`}>Sound</th><th className={`${B} p-1`}>Dented</th><th className={`${B} p-1`}>Holed / broken</th><th className={`${B} p-1`}>Dirty</th><th className={`${B} p-1 text-start`}>Remarks</th></tr></thead>
          <tbody>{SIDES.map((s) => {
            const dmg = (c.damage || '').toLowerCase().includes(s.split(' ')[0].toLowerCase());
            return (
              <tr key={s}><td className={`${B} p-1`}>{s}</td><td className={`${B} p-1 text-center`}>{dmg ? '' : '✓'}</td><td className={`${B} p-1`} /><td className={`${B} p-1 text-center`}>{dmg ? '✓' : ''}</td><td className={`${B} p-1`} /><td className={`${B} p-1`}>{dmg ? c.damage : ''}</td></tr>
            );
          })}</tbody>
        </table>
        <div className={`grid grid-cols-3 ${B}`}>
          <Cell k="Overall condition" v={c.damage ? 'DAMAGED — repair required' : 'SOUND'} className="border-r border-black" />
          <Cell k="Repair estimate" v={Number(c.damage_amount) > 0 ? `USD ${money(Number(c.damage_amount))} (charged to consignee)` : 'None'} className="border-r border-black" />
          <Cell k="Seal removed / labels" v="Removed · hazard labels removed" />
        </div>
      </Frame>
    ))}
  </div>
);

export const DndStatementDoc: React.FC<{ f: ImportFile; brand: DocBrand; today: string }> = ({ f, brand, today }) => {
  const lines = dndFor(f, today);
  const total = lines.reduce((s, l) => s + l.amount, 0) / 100;
  const tiers = (l: (typeof lines)[number]) => {
    const rates = (l.kind === 'demurrage' ? DND_TARIFF.dem : DND_TARIFF.det)[sizeKey(f.containers.find((c) => c.cno === l.cno)?.type || '')];
    return tierSplit(l.days, l.free).map((d, i) => (d ? `${d} d × ${rates[i]}` : '')).filter(Boolean).join(' + ') || '—';
  };
  return (
    <Frame brand={brand} title="DEMURRAGE & DETENTION STATEMENT" refs={[['File no.', f.no], ['B/L no.', f.bl_no], ['Consignee', f.consignee], ['Statement date', fmtDate(today)]]} sign={['Prepared by (import billing)', 'Approved by']}>
      <table className={`w-full ${B} mb-3`}>
        <thead><tr className="bg-gray-100">{['Container', 'Type', 'Charge', 'From', 'To', 'Days', 'Free', 'Chargeable', 'Calculation (USD/day)', 'Amount USD'].map((h) => <th key={h} className={`${B} p-1 text-start`}>{h}</th>)}</tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.cno + l.kind}>
              <td className={`${B} p-1 font-mono`}>{l.cno}</td><td className={`${B} p-1`}>{f.containers.find((c) => c.cno === l.cno)?.type}</td>
              <td className={`${B} p-1`}>{l.kind === 'demurrage' ? 'Demurrage (in port)' : 'Detention (outside)'}</td>
              <td className={`${B} p-1`}>{fmtDate(l.from)}</td><td className={`${B} p-1`}>{l.running ? `${fmtDate(l.to)} (running)` : fmtDate(l.to)}</td>
              <td className={`${B} p-1 text-end`}>{l.days}</td><td className={`${B} p-1 text-end`}>{l.free}</td><td className={`${B} p-1 text-end font-bold`}>{l.chargeable}</td>
              <td className={`${B} p-1`}>{tiers(l)}</td><td className={`${B} p-1 text-end`}>{money(l.amount / 100)}</td>
            </tr>
          ))}
          {f.containers.filter((c) => Number(c.damage_amount) > 0).map((c) => (
            <tr key={c.cno + 'dmg'}><td className={`${B} p-1 font-mono`}>{c.cno}</td><td className={`${B} p-1`}>{c.type}</td><td className={`${B} p-1`} colSpan={7}>Repair: {c.damage}</td><td className={`${B} p-1 text-end`}>{money(Number(c.damage_amount))}</td></tr>
          ))}
          <tr className="font-bold bg-gray-100"><td className={`${B} p-1`} colSpan={9}>Total due</td><td className={`${B} p-1 text-end`}>{money(total + f.containers.reduce((s, c) => s + (Number(c.damage_amount) || 0), 0))}</td></tr>
        </tbody>
      </table>
      <div className="text-[10px]">Tariff tiers after free time: days 1–7, 8–14, 15 onwards. Both the first and last day count. Demurrage runs from discharge to gate-out; detention from gate-out to empty return. Amounts not yet invoiced are provisional while a clock is running.</div>
    </Frame>
  );
};

const VoucherBody: React.FC<{ rows: Array<[string, string]>; total: [string, string]; words?: string }> = ({ rows, total, words }) => (
  <table className={`w-full ${B} mb-3 text-[12px]`}>
    <tbody>
      {rows.map(([k, v]) => <tr key={k}><td className={`${B} p-1.5`}>{k}</td><td className={`${B} p-1.5 text-end font-mono`}>{v}</td></tr>)}
      <tr className="font-bold bg-gray-100"><td className={`${B} p-1.5`}>{total[0]}</td><td className={`${B} p-1.5 text-end font-mono`}>{total[1]}</td></tr>
      {words && <tr><td className={`${B} p-1.5 italic`} colSpan={2}>{words}</td></tr>}
    </tbody>
  </table>
);

export const DepositReceiptDoc: React.FC<{ f: ImportFile; brand: DocBrand }> = ({ f, brand }) => {
  const per = f.containers.map((c) => [`Guarantee ${c.cno} (${c.type})`, money(DEPOSIT_PER_CONTAINER[sizeKey(c.type)] || 0)] as [string, string]);
  return (
    <Frame brand={brand} title="CONTAINER DEPOSIT RECEIPT" refs={[['Receipt no.', `DEP-${f.no.slice(-5)}`], ['Date', fmtDate(f.deposit_received_on)], ['File / B/L', `${f.no} / ${f.bl_no}`], ['Currency', f.deposit_currency || 'USD']]} sign={['Cashier', 'Received from (consignee)']}>
      <p className="mb-2">Received from <b>{f.consignee}</b> the refundable container guarantee below for the containers released under B/L <b>{f.bl_no}</b>.</p>
      <VoucherBody rows={per} total={['Total deposit received', money(Number(f.deposit_amount) || requiredDeposit(f))]} />
      <p className="text-[10px]">Refundable after every empty is returned to the line's depot and all demurrage, detention and repair charges are settled. Any amount due may be set off against this deposit. Keep this receipt: it is required for the refund.</p>
    </Frame>
  );
};

export const DepositRefundDoc: React.FC<{ f: ImportFile; brand: DocBrand; today: string; dndOpen: number }> = ({ f, brand, today, dndOpen }) => {
  const dep = Number(f.deposit_amount) || 0;
  const repairs = f.containers.reduce((s, c) => s + (Number(c.damage_amount) || 0), 0);
  const setoff = dndOpen / 100;
  const net = Math.max(0, dep - setoff);
  return (
    <Frame brand={brand} title="DEPOSIT REFUND VOUCHER" refs={[['Voucher no.', `RFD-${f.no.slice(-5)}`], ['Date', fmtDate(f.deposit_refunded_on || today)], ['Deposit receipt', `DEP-${f.no.slice(-5)}`], ['File / B/L', `${f.no} / ${f.bl_no}`]]} sign={['Prepared by', 'Approved by (finance)', 'Received by (consignee)']}>
      <p className="mb-2">Refund of the container guarantee to <b>{f.consignee}</b>. All containers returned: {f.containers.map((c) => `${c.cno} on ${fmtDateOr(c.empty_return_on)}`).join('; ')}.</p>
      <VoucherBody
        rows={[
          ['Deposit received ' + fmtDateOr(f.deposit_received_on), money(dep)],
          ['Less: open demurrage, detention and repairs set off', `(${money(setoff)})`],
          ['Repairs included above (from EIR)', money(repairs)],
        ]}
        total={[`Net refund (${f.deposit_currency || 'USD'})`, money(net)]}
      />
      <div className={`grid grid-cols-3 ${B}`}>
        {['Payment method', 'Bank / cheque no.', 'Payee ID'].map((k, i) => <div key={k} className={`p-1.5 h-10 ${i < 2 ? 'border-r border-black' : ''}`}><small className="text-[9px] uppercase text-gray-600">{k}</small></div>)}
      </div>
    </Frame>
  );
};

export const JobSheetDoc: React.FC<{ f: ImportFile; brand: DocBrand; invoices: Array<{ no: string; amount: string; status: string; label: string }> }> = ({ f, brand, invoices }) => {
  const dates: Record<string, string | undefined> = {
    pre_alert: f.created_at, manifested: f.manifest_on, arrival_notice: f.arrival_notice_on, discharged: f.containers[0]?.discharge_on || f.ata,
    invoiced: undefined, do_released: f.do_on, cleared: f.cleared_on, gate_out: f.containers.map((c) => c.gate_out_on).filter(Boolean).sort().pop(),
    empty_returned: f.containers.map((c) => c.empty_return_on).filter(Boolean).sort().pop(), closed: f.closed_on,
  };
  return (
    <Frame brand={brand} title="IMPORT JOB SHEET" refs={[['File no.', f.no], ['B/L no.', f.bl_no], ['Stage', IMPORT_STAGES.find((s) => s.key === f.stage)?.label], ['Load-port agent', f.load_agent]]} sign={['Import operator', 'Supervisor']}>
      <Parties f={f} />
      <Cargo f={f} cols={['dis', 'out', 'ret']} />
      <div className="grid grid-cols-2 gap-3">
        <table className={`w-full ${B}`}>
          <thead><tr className="bg-gray-100"><th className={`${B} p-1 text-start`}>Stage</th><th className={`${B} p-1 text-start`}>Date</th><th className={`${B} p-1`}>✓</th></tr></thead>
          <tbody>{IMPORT_STAGES.map((s, i) => (
            <tr key={s.key}><td className={`${B} p-1`}>{i + 1}. {s.label}</td><td className={`${B} p-1`}>{fmtDateOr(dates[s.key], '')}</td><td className={`${B} p-1 text-center`}>{i <= stageIndex(f.stage) ? '✓' : ''}</td></tr>
          ))}</tbody>
        </table>
        <div className="space-y-2">
          <table className={`w-full ${B}`}>
            <thead><tr className="bg-gray-100"><th className={`${B} p-1 text-start`}>Billing</th><th className={`${B} p-1 text-start`}>No.</th><th className={`${B} p-1 text-end`}>USD</th><th className={`${B} p-1`}>Status</th></tr></thead>
            <tbody>{invoices.length ? invoices.map((i) => <tr key={i.no}><td className={`${B} p-1`}>{i.label}</td><td className={`${B} p-1 font-mono`}>{i.no}</td><td className={`${B} p-1 text-end`}>{i.amount}</td><td className={`${B} p-1 text-center`}>{i.status}</td></tr>) : <tr><td className={`${B} p-1`} colSpan={4}>Not invoiced yet</td></tr>}</tbody>
          </table>
          <div className={`grid grid-cols-2 ${B}`}>
            <Cell k="D/O" v={f.do_no ? `${f.do_no} · ${fmtDate(f.do_on)}` : ''} className="border-r border-b border-black" />
            <Cell k="Customs declaration" v={f.customs_decl} className="border-b border-black" />
            <Cell k="Deposit" v={f.deposit_received_on ? `USD ${Number(f.deposit_amount || 0).toLocaleString()}${f.deposit_refunded_on ? ' · refunded' : ' · held'}` : ''} className="border-r border-black" />
            <Cell k="Holds" v={(f.holds || []).join(', ') || 'None'} />
          </div>
          {f.notes && <div className={`${B} p-1.5`}><small className="text-[9px] uppercase text-gray-600">Notes</small><div>{f.notes}</div></div>}
        </div>
      </div>
    </Frame>
  );
};

export type { ImportContainer };

/* ------------------------------------------------------------------ Appearance › Import document designs */

const renderSample = (key: ImportDocKey, f: ImportFile, brand: DocBrand, today: string): React.ReactNode =>
  key === 'arrival' ? <ArrivalNoticeDoc f={f} brand={brand} vat={14} />
  : key === 'do' ? <DoCopy f={f} brand={brand} copy="Terminal copy" />
  : key === 'gatepass' ? <GatePassDoc f={{ ...f, containers: f.containers.slice(0, 1) }} brand={brand} />
  : key === 'eir' ? <EirDoc f={{ ...f, containers: f.containers.filter((c) => c.empty_return_on).slice(0, 1) }} brand={brand} />
  : key === 'dnd' ? <DndStatementDoc f={f} brand={brand} today={today} />
  : key === 'deposit' ? <DepositReceiptDoc f={f} brand={brand} />
  : key === 'refund' ? <DepositRefundDoc f={f} brand={brand} today={today} dndOpen={0} />
  : <JobSheetDoc f={f} brand={brand} invoices={[]} />;

/** A4 page shrunk to fit a box of the given width (210 mm ≈ 794 px). */
const Mini: React.FC<{ width: number; height: number; children: React.ReactNode }> = ({ width, height, children }) => {
  const scale = width / 794;
  return (
    <div style={{ width, height, overflow: 'hidden', position: 'relative', background: '#fff' }} className="rounded-md border border-[var(--ln)] pointer-events-none">
      <div style={{ width: 794, transform: `scale(${scale})`, transformOrigin: 'top left', position: 'absolute', top: 0, left: 0 }}>{children}</div>
    </div>
  );
};

export const ImportDesignsPanel: React.FC<{
  files: ImportFile[];
  brand: DocBrand;
  value: ImportDesign;
  readOnly?: boolean;
  onChange: (d: ImportDesign) => void;
}> = ({ files, brand, value, readOnly, onChange }) => {
  const today = new Date().toISOString().slice(0, 10);
  const [doc, setDoc] = React.useState<ImportDocKey>('arrival');
  // Sample: the most advanced demo file so every document has data to show.
  const sample = [...files].sort((a, b) => stageIndex(b.stage) - stageIndex(a.stage)).find((f) => f.stage !== 'closed' && f.do_no) || files[0];
  if (!sample) return null;
  return (
    <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] m-0">Import department documents</h3>
          <p className="text-xs text-[var(--mut)] mt-1 mb-0">
            One design for every import print: job sheet, arrival notice, deposit receipt, delivery order, gate pass, EIR, D&D statement and deposit refund. A4, Arial, with the "Import documents" letterhead below.
          </p>
        </div>
        <label className="text-[11px] font-semibold text-[var(--mut)]">
          Preview document
          <select value={doc} onChange={(e) => setDoc(e.target.value as ImportDocKey)} className="block mt-1 p-2 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)] text-xs">
            {IMPORT_DOCS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {IMPORT_DESIGNS.map((d) => {
          const active = value === d.key;
          return (
            <button key={d.key} disabled={readOnly} aria-pressed={active} onClick={() => onChange(d.key)}
              className={`p-3 rounded-xl border text-left flex flex-col gap-2 ${active ? 'border-[var(--ac)] ring-2 ring-[var(--ac)]/40' : 'border-[var(--ln)] hover:border-[var(--mut)]'} bg-[var(--sf)]`}>
              <Mini width={220} height={300}>
                <DesignCtx.Provider value={d.key}>{renderSample(doc, sample, brand, today)}</DesignCtx.Provider>
              </Mini>
              <span className="text-xs font-bold text-[var(--ink)]">{d.label}{active ? ' ✓ in use' : ''}</span>
              <span className="text-[11px] text-[var(--mut)] leading-snug">{d.hint}</span>
            </button>
          );
        })}
      </div>
      <div>
        <div className="text-[11px] font-bold uppercase text-[var(--mut)] mb-2">Selected design · {IMPORT_DOCS.find((x) => x.key === doc)?.label} · sample {sample.no}</div>
        <div className="overflow-x-auto">
          <Mini width={560} height={792}>
            <DesignCtx.Provider value={value}>{renderSample(doc, sample, brand, today)}</DesignCtx.Provider>
          </Mini>
        </div>
      </div>
    </div>
  );
};
