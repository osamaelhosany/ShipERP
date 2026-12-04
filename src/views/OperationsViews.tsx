import React, { useState } from 'react';
import { ShipERPDatabase, User, ReferenceItem, UcrItem, ContainerMove, FeeTariff, FeeLogItem, BillOfLading } from '../types/erp';
import { seq, getBranchCode, logAudit, uid, nowIso } from '../services/db';
import { calculateNetProfit, toMinor, fromMinor, convertToEgp } from '../utils/calculations';
import { ViewKey } from '../components/Sidebar';
import { MasterSelect } from '../components/MasterForm';
import { masterOptions } from '../utils/masterData';
import { 
  FolderKanban, BarChart3, Binary, Container, Wrench, 
  Plus, CheckCircle2, AlertTriangle, ArrowRight, ShieldCheck, Trash2
} from 'lucide-react';

interface OperationsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onNavigate?: (view: ViewKey) => void;
}

/* ----------------------------------------------------
   1. REFERENCES VIEW
---------------------------------------------------- */
export const ReferencesView: React.FC<OperationsViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
  onNavigate,
}) => {
  const [name, setName] = useState('');
  const [customer, setCustomer] = useState('');
  const [type, setType] = useState<ReferenceItem['type']>('liner');
  const [extra, setExtra] = useState('0.00');

  const refs = db.refs || [];
  const branches = user.role === 'admin'
    ? db.branches.filter(b => b.active)
    : db.branches.filter(b => b.active && user.branches.includes(b.id));

  const branchCode = getBranchCode(db, selectedBranch === 'all' ? branches[0]?.id : selectedBranch);

  const filteredRefs = selectedBranch === 'all'
    ? refs
    : refs.filter(r => !r.branch_id || r.branch_id === selectedBranch);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const assignedNo = seq(db, 'REF', branchCode);
    const newRef: ReferenceItem = {
      id: uid(),
      no: assignedNo,
      name: name.trim() || 'General Cargo Shipment',
      customer: customer.trim() || 'Direct Client',
      type,
      status: 'open',
      extra: fromMinor(toMinor(extra)),
      branch_id: selectedBranch === 'all' ? branches[0]?.id : selectedBranch,
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextRefs = [newRef, ...refs];
    logAudit(db, 'references.created', `${assignedNo}: ${newRef.name}`, user.email);
    onSaveDb({ ...db, refs: nextRefs });
    if (onNotify) onNotify(`Reference file ${assignedNo} created!`);
    setName('');
    setCustomer('');
    setExtra('0.00');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <label className="text-xs font-semibold text-[var(--mut)]">
          Client / Shipper
          <input
            type="text"
            placeholder="Client company name"
            value={customer}
            onChange={e => setCustomer(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Reference Name / Description
          <input
            type="text"
            placeholder="e.g. Export Citrus Damietta"
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Operation Category
          <select
            value={type}
            onChange={e => setType(e.target.value as any)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          >
            <option value="liner">Liner Service</option>
            <option value="charter">Charter Service</option>
            <option value="nvocc">NVOCC Freight</option>
            <option value="other">Other Operations</option>
          </select>
        </label>
        <div>
          <button type="submit" className="rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 transition-opacity w-full py-2 text-sm flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Open New Reference
          </button>
        </div>
      </form>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <h3 className="text-base font-bold mb-3 text-[var(--ink)] flex items-center gap-2">
          <FolderKanban className="w-5 h-5 text-[var(--ac)]" /> Operational Shipment References
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold text-left">Reference No.</th>
                <th className="py-2.5 px-3 font-semibold text-left">Client Name</th>
                <th className="py-2.5 px-3 font-semibold text-left">Description</th>
                <th className="py-2.5 px-3 font-semibold text-left">Category</th>
                <th className="py-2.5 px-3 font-semibold text-left">Linked Bookings</th>
                <th className="py-2.5 px-3 font-semibold text-left">Status</th>
                <th className="py-2.5 px-3 font-semibold text-left">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {filteredRefs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-[var(--mut)]">
                    No reference files found. Create one above or confirm a booking.
                  </td>
                </tr>
              ) : (
                filteredRefs.map(ref => {
                  const linkedBks = db.bookings.filter(b => b.ref_id === ref.no || b.ref_id === ref.id);
                  return (
                    <tr key={ref.id}>
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{ref.no}</td>
                      <td className="py-2.5 px-3 font-semibold text-[var(--ink)]">{ref.customer}</td>
                      <td className="py-2.5 px-3">{ref.name}</td>
                      <td className="py-2.5 px-3"><span className="inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold border-[var(--ln)] text-[var(--ink)] capitalize">{ref.type}</span></td>
                      <td className="py-2.5 px-3">
                        <span className="inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10">{linkedBks.length} Booking(s)</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${ref.status === 'open' ? 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10' : 'border-[var(--ac2)] text-[var(--ac2)] bg-[var(--ac2)]/10'}`}>
                          {ref.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          onClick={() => {
                            if (onNavigate) onNavigate('refreport');
                          }}
                          className="px-2 py-1 text-xs rounded border border-[var(--ln)] hover:bg-[var(--bg)]"
                        >
                          Profit Report
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   2. REFERENCE PROFITABILITY REPORT VIEW
---------------------------------------------------- */
export const RefReportView: React.FC<OperationsViewProps> = ({
  db,
  selectedBranch,
  onSaveDb,
}) => {
  const [overheadPct, setOverheadPct] = useState<number>(Number(db.rpt?.oh) || 5);
  const [taxPct, setTaxPct] = useState<number>(Number(db.rpt?.tax) || 22.5);

  const refs = db.refs || [];
  const rates = db.rates || [];
  const filteredRefs = selectedBranch === 'all'
    ? refs
    : refs.filter(r => !r.branch_id || r.branch_id === selectedBranch);

  const handleUpdateDefaults = () => {
    onSaveDb({
      ...db,
      rpt: { oh: overheadPct, tax: taxPct },
    });
  };

  return (
    <div className="space-y-6">
      {/* Parameters toolbar */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
        <div>
          <label className="text-xs font-semibold text-[var(--mut)]">
            Overhead % of Gross Revenue
            <input
              type="number"
              min="0"
              max="50"
              step="0.5"
              value={overheadPct}
              onChange={e => setOverheadPct(parseFloat(e.target.value) || 0)}
              onBlur={handleUpdateDefaults}
              className="w-full mt-1 px-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
            />
          </label>
        </div>
        <div>
          <label className="text-xs font-semibold text-[var(--mut)]">
            Corporate Income Tax %
            <input
              type="number"
              min="0"
              max="50"
              step="0.5"
              value={taxPct}
              onChange={e => setTaxPct(parseFloat(e.target.value) || 0)}
              onBlur={handleUpdateDefaults}
              className="w-full mt-1 px-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
            />
          </label>
        </div>
        <div className="text-xs text-[var(--mut)]">
          Calculates reference file profitability converted to base Egyptian Pounds (EGP) using live rates.
        </div>
      </div>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <h3 className="text-base font-bold mb-3 text-[var(--ink)] flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-[var(--ac)]" /> Operational Reference Profitability Matrix (EGP)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold text-left">Reference No.</th>
                <th className="py-2.5 px-3 font-semibold text-left">Client</th>
                <th className="py-2.5 px-3 font-semibold text-right">Revenue (EGP)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Direct Costs (EGP)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Gross Margin</th>
                <th className="py-2.5 px-3 font-semibold text-right">Overhead ({overheadPct}%)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Income Tax ({taxPct}%)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Net Profit (EGP)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {filteredRefs.map(ref => {
                const bks = db.bookings.filter(b => b.ref_id === ref.no || b.ref_id === ref.id);
                const bkIds = bks.map(b => b.id);
                const invs = db.invoices.filter(i => bkIds.includes(i.booking_id || '') || i.ref_id === ref.no);
                
                // Calculate revenue in EGP
                let revEgpMinor = 0;
                invs.forEach(inv => {
                  revEgpMinor += convertToEgp(inv.amount, inv.currency, inv.rate, rates);
                });

                // Calculate direct costs in EGP
                let costEgpMinor = 0;
                (db.costs || []).filter(c => bkIds.includes(c.booking_id || '') || c.ref_id === ref.no).forEach(c => {
                  costEgpMinor += convertToEgp(c.amount, c.currency, undefined, rates);
                });

                const extraMinor = toMinor(ref.extra || '0');
                const calc = calculateNetProfit(revEgpMinor, costEgpMinor, overheadPct, extraMinor, taxPct);
                const marginPct = revEgpMinor > 0 ? (calc.net / revEgpMinor) * 100 : 0;

                return (
                  <tr key={ref.id}>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{ref.no}</td>
                    <td className="py-2.5 px-3 font-semibold">{ref.customer}</td>
                    <td className="py-2.5 px-3 text-right font-mono">EGP {fromMinor(revEgpMinor)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--rd)]">EGP {fromMinor(costEgpMinor)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold">EGP {fromMinor(calc.gross)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--mut)]">EGP {fromMinor(calc.oh)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--mut)]">EGP {fromMinor(calc.tx)}</td>
                    <td className={`py-2.5 px-3 text-right font-mono font-bold ${calc.net >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>
                      EGP {fromMinor(calc.net)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${marginPct >= 15 ? 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10' : marginPct >= 5 ? 'border-[var(--ac2)] text-[var(--ac2)] bg-[var(--ac2)]/10' : 'border-[var(--rd)] text-[var(--rd)] bg-[var(--rd)]/10'}`}>
                        {marginPct.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   3. UCR TRACKING VIEW
---------------------------------------------------- */
export const UcrView: React.FC<OperationsViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
}) => {
  const [filterClosed, setFilterClosed] = useState<string>('all');

  const ucrs = db.ucrs || [];
  const filteredUcrs = ucrs.filter(u => {
    if (filterClosed === 'open' && u.closed) return false;
    if (filterClosed === 'closed' && !u.closed) return false;
    if (selectedBranch !== 'all' && u.branch_id && u.branch_id !== selectedBranch) return false;
    return true;
  });

  const toggleCloseUcr = (ucr: UcrItem) => {
    const nextUcrs = ucrs.map(u => {
      if (u.id === ucr.id) {
        return { ...u, closed: !u.closed };
      }
      return u;
    });
    logAudit(db, 'ucr.status_changed', `${ucr.no} marked ${!ucr.closed ? 'CLOSED' : 'OPEN'}`, user.email);
    onSaveDb({ ...db, ucrs: nextUcrs });
    if (onNotify) onNotify(`UCR ${ucr.no} updated!`);
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <Binary className="w-5 h-5 text-[var(--ac)]" /> Unique Consignment Reference (UCR) Lifecycle
          </h3>
          <p className="text-xs text-[var(--mut)] m-0 mt-1">
            Global Customs Organization (WCO) identifier following shipments through port customs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--mut)]">Status:</span>
          {['all', 'open', 'closed'].map(s => (
            <button
              key={s}
              onClick={() => setFilterClosed(s)}
              className={`px-2.5 py-1 text-xs rounded-md capitalize font-semibold transition ${
                filterClosed === s ? 'bg-[var(--ac)] text-white' : 'bg-[var(--sf)] border border-[var(--ln)] text-[var(--ink)]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold text-left">UCR Identifier</th>
                <th className="py-2.5 px-3 font-semibold text-left">Reference No.</th>
                <th className="py-2.5 px-3 font-semibold text-left">Shipper</th>
                <th className="py-2.5 px-3 font-semibold text-left">Consignee</th>
                <th className="py-2.5 px-3 font-semibold text-left">Notes / Description</th>
                <th className="py-2.5 px-3 font-semibold text-left">Created Date</th>
                <th className="py-2.5 px-3 font-semibold text-left">Status</th>
                <th className="py-2.5 px-3 font-semibold text-left">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {filteredUcrs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-[var(--mut)]">
                    No UCR records found.
                  </td>
                </tr>
              ) : (
                filteredUcrs.map(u => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{u.no}</td>
                    <td className="py-2.5 px-3 font-mono">{u.ref_id || '—'}</td>
                    <td className="py-2.5 px-3 font-semibold">{u.shipper || '—'}</td>
                    <td className="py-2.5 px-3">{u.consignee || '—'}</td>
                    <td className="py-2.5 px-3">{u.desc || u.notes || '—'}</td>
                    <td className="py-2.5 px-3">{u.created_at?.slice(0, 10)}</td>
                    <td className="py-2.5 px-3">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${u.closed ? 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10' : 'border-[var(--ac2)] text-[var(--ac2)] bg-[var(--ac2)]/10'}`}>
                        {u.closed ? 'CLOSED' : 'ACTIVE'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        onClick={() => toggleCloseUcr(u)}
                        className="px-2 py-1 text-xs rounded border border-[var(--ln)] hover:bg-[var(--bg)]"
                      >
                        {u.closed ? 'Reopen' : 'Close UCR'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   4. CONTAINER STORAGE & AUDIT VIEW
---------------------------------------------------- */
export const StorageView: React.FC<OperationsViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
}) => {
  const [cno, setCno] = useState('');
  const [ctype, setCtype] = useState('40HC');
  const [event, setEvent] = useState<ContainerMove['event']>('gate_in');
  const [loc, setLoc] = useState('Damietta Yard Zone B-04');
  const [seal, setSeal] = useState('EG-88291');
  const [note, setNote] = useState('');

  const cmoves = db.cmoves || [];
  const handleRecordMove = (e: React.FormEvent) => {
    e.preventDefault();
    const newMove: ContainerMove = {
      id: uid(),
      cno: cno.trim().toUpperCase(),
      ctype,
      event,
      loc,
      date: new Date().toISOString().slice(0, 10),
      seal,
      note,
      by: user.email,
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextMoves = [newMove, ...cmoves];
    logAudit(db, 'storage.move', `${newMove.cno} -> ${newMove.event} at ${newMove.loc}`, user.email);
    onSaveDb({ ...db, cmoves: nextMoves });
    if (onNotify) onNotify(`Container ${newMove.cno} event logged!`);
    setCno('');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <form onSubmit={handleRecordMove} className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm md:col-span-1 space-y-3">
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <Container className="w-5 h-5 text-[var(--ac)]" /> Gate & Yard Move Log
          </h3>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Container Prefix & Number
            <input
              type="text"
              placeholder="e.g. MSKU9281720"
              list="equipment-register-list"
              value={cno}
              onChange={e => {
                setCno(e.target.value);
                const known = (db.m?.containers || []).find((c) => String(c.no).toUpperCase() === e.target.value.trim().toUpperCase());
                if (known?.type) setCtype(String(known.type));
              }}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono uppercase"
              required
            />
            <datalist id="equipment-register-list">
              {masterOptions(db, 'containers').map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </datalist>
          </label>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Container Type
            <MasterSelect
              db={db}
              user={user}
              onSaveDb={onSaveDb}
              onNotify={onNotify}
              category="container_types"
              value={ctype}
              onChange={setCtype}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            />
          </label>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Movement Event
            <select
              value={event}
              onChange={e => setEvent(e.target.value as any)}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            >
              <option value="gate_in">Gate-In (Depot Arrival)</option>
              <option value="gate_out">Gate-Out (Depot Exit / Haulage)</option>
              <option value="load_vessel">Loaded Onboard Vessel</option>
              <option value="discharge_vessel">Discharged From Vessel</option>
              <option value="transfer">Inter-terminal Transfer</option>
              <option value="repair">Workshop Repair</option>
            </select>
          </label>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Yard Location / Terminal
            <input
              type="text"
              value={loc}
              list="storage-locations-list"
              onChange={e => setLoc(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              required
            />
            <datalist id="storage-locations-list">
              {masterOptions(db, 'storage_locations').map((o) => (
                <option key={o.value} value={o.value} />
              ))}
            </datalist>
          </label>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Customs Seal No.
            <input
              type="text"
              value={seal}
              onChange={e => setSeal(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
            />
          </label>

          <button type="submit" className="rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 transition-opacity w-full py-2 text-sm">
            Save Container Movement
          </button>
        </form>

        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm md:col-span-2 space-y-4">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">Depot Movement History & Equipment Tracking</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2.5 px-3 font-semibold text-left">Container No.</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Type</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Event</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Yard Location</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Seal No.</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Date</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {cmoves.map(m => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ink)]">{m.cno}</td>
                    <td className="py-2.5 px-3"><span className="inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold border-[var(--ln)] text-[var(--ink)]">{m.ctype || '20GP'}</span></td>
                    <td className="py-2.5 px-3">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                        m.event === 'gate_in' ? 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10' : m.event === 'load_vessel' ? 'border-[var(--ac2)] text-[var(--ac2)] bg-[var(--ac2)]/10' : 'border-[var(--ln)] text-[var(--ink)]'
                      }`}>
                        {m.event.replace('_', ' ').toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">{m.loc || '—'}</td>
                    <td className="py-2.5 px-3 font-mono">{m.seal || '—'}</td>
                    <td className="py-2.5 px-3">{m.date}</td>
                    <td className="py-2.5 px-3 text-[var(--mut)]">{m.by || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

// Amend & cancel fees moved to ./FeesView.tsx
export { FeesView } from './FeesView';
