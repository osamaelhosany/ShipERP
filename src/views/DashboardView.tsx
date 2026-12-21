import React, { useMemo, useState } from 'react';
import { ShipERPDatabase, User } from '../types/erp';
import { ViewKey } from '../components/Sidebar';
import { Package, FileText, Receipt, Ship, Landmark, Users, ShieldCheck, Coins, Briefcase, DollarSign, Boxes, FilePlus2, ScrollText, KeyRound, Settings2 } from 'lucide-react';
import { fmtDate, fmtDateOr, isoDay } from '../utils/dates';
import { exportDashboard, nafezaAlerts, financeDashboard, hrDashboard, adminDashboard, monthLabel, Scope } from '../utils/dashboard';
import { canSeeView, dashboardsFor, Department, DEPARTMENT_LABELS, roleLabel } from '../utils/roles';
import { BASE_CCY } from '../utils/ledger';
import { formatHours } from '../utils/nafeza';
import { periodLabel } from '../utils/hr';
import { importDashboard } from '../utils/imports';
import { invoiceOpen } from '../utils/receivables';
import { StatTile, ChartCard, ColumnChart, BarList, SegmentedBar, DataTable, StatusChip, SLOTS, ORDINAL, money, nf0, card, Tone } from '../components/DashCharts';

interface DashboardViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onNavigate: (view: ViewKey) => void;
}

const TAB_KEY = 'shiperp.dashtab';

export const DashboardView: React.FC<DashboardViewProps> = ({ db, user, selectedBranch, onNavigate }) => {
  const tabs = dashboardsFor(user.role);
  const [tab, setTab] = useState<Department>(() => {
    const saved = (typeof localStorage !== 'undefined' && localStorage.getItem(TAB_KEY)) as Department | null;
    return saved && tabs.includes(saved) ? saved : tabs[0];
  });
  const active = tabs.includes(tab) ? tab : tabs[0];
  const pick = (t: Department) => {
    setTab(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      // ignore
    }
  };

  const scope: Scope = useMemo(() => {
    const branchIds =
      selectedBranch === 'all'
        ? db.branches.filter((b) => b.active && (user.role === 'admin' || user.branches.includes(b.id))).map((b) => b.id)
        : [selectedBranch];
    return { branchIds, today: isoDay() };
  }, [db.branches, selectedBranch, user.role, user.branches]);

  const go = (v: ViewKey) => (canSeeView(user.role, v) ? () => onNavigate(v) : undefined);

  const actions: Record<Department, Array<{ view: ViewKey; label: string; icon: React.ReactNode }>> = {
    export: [
      { view: 'bookings', label: 'Bookings', icon: <Package className="w-4 h-4" /> },
      { view: 'shipping_inst', label: 'Shipping instructions', icon: <FilePlus2 className="w-4 h-4" /> },
      { view: 'bls', label: 'Bills of lading', icon: <FileText className="w-4 h-4" /> },
      { view: 'manifest', label: 'Manifest', icon: <Ship className="w-4 h-4" /> },
    ],
    import: [
      { view: 'imp_files', label: 'Import files', icon: <Ship className="w-4 h-4" /> },
      { view: 'imp_do', label: 'Delivery orders', icon: <ScrollText className="w-4 h-4" /> },
      { view: 'imp_dnd', label: 'Demurrage & detention', icon: <Boxes className="w-4 h-4" /> },
      { view: 'acid', label: 'NAFEZA ACID', icon: <ShieldCheck className="w-4 h-4" /> },
    ],
    finance: [
      { view: 'invoices', label: 'Invoices', icon: <Receipt className="w-4 h-4" /> },
      { view: 'receipts', label: 'Receipts', icon: <Coins className="w-4 h-4" /> },
      { view: 'bills', label: 'Bills & payments', icon: <DollarSign className="w-4 h-4" /> },
      { view: 'treasury', label: 'Treasury', icon: <Landmark className="w-4 h-4" /> },
    ],
    admin: [
      { view: 'users', label: 'Users', icon: <Users className="w-4 h-4" /> },
      { view: 'roles', label: 'Roles & permissions', icon: <KeyRound className="w-4 h-4" /> },
      { view: 'audit', label: 'Audit log', icon: <ScrollText className="w-4 h-4" /> },
      { view: 'hr', label: 'HR & KPIs', icon: <Briefcase className="w-4 h-4" /> },
    ],
  };
  const branchName = selectedBranch === 'all' ? 'All branches' : db.branches.find((b) => b.id === selectedBranch)?.name || 'Active branch';

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl p-6 text-white shadow-xl bg-gradient-to-br from-[#0c2234] via-[#102d44] to-[#1d5c8a]">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-5">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[var(--ac)] mb-1 block">
              {tabs.length > 1 ? 'Management control centre' : `${roleLabel(user.role)} dashboard`}
            </span>
            <h2 className="text-2xl font-black tracking-tight text-white m-0">Welcome back, {user.name.split(' ')[0]}</h2>
            <p className="text-sm text-white/80 mt-1">
              {new Date().toLocaleDateString('en-GB', { weekday: 'long' })}, {fmtDate(isoDay())} · {branchName} · {roleLabel(user.role)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {actions[active]
              .filter((a) => canSeeView(user.role, a.view))
              .map((a, i) => (
                <button
                  key={a.view}
                  onClick={() => onNavigate(a.view)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold text-xs active:scale-95 transition-all shadow-sm cursor-pointer ${
                    i === 0 ? 'bg-[var(--ac)] text-[var(--onac)] hover:brightness-105' : 'bg-white/15 text-white border border-white/25 hover:bg-white/25'
                  }`}
                >
                  {a.icon}
                  <span>{a.label}</span>
                </button>
              ))}
          </div>
        </div>
      </div>

      {tabs.length > 1 && (
        <div role="tablist" aria-label="Department dashboards" className="flex flex-wrap gap-1 p-1 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] w-fit">
          {tabs.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={active === t}
              onClick={() => pick(t)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${active === t ? 'bg-[var(--ac)] text-[var(--onac)]' : 'text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--bg)]'}`}
            >
              {DEPARTMENT_LABELS[t]}
            </button>
          ))}
        </div>
      )}

      {active === 'export' && <ExportPanel db={db} scope={scope} go={go} />}
      {active === 'import' && <ImportPanel db={db} scope={scope} go={go} />}
      {active === 'finance' && <FinancePanel db={db} scope={scope} go={go} />}
      {active === 'admin' && <AdminPanel db={db} scope={scope} go={go} canSee={(v) => canSeeView(user.role, v)} />}
    </div>
  );
};

type PanelProps = { db: ShipERPDatabase; scope: Scope; go: (v: ViewKey) => (() => void) | undefined };

const levelTone = (l: string): Tone => (l === 'overdue' ? 'critical' : l === 'due48' || l === 'urgent' ? 'serious' : l === 'soon' ? 'warning' : 'info');
const levelText: Record<string, string> = { overdue: 'Overdue', due48: 'Within 48h', urgent: 'Under 24h', soon: 'Under 72h', later: 'Open', none: 'No cut-off set' };
const B = BASE_CCY;

/* ================================================================== EXPORT */

const ExportPanel: React.FC<PanelProps> = ({ db, scope, go }) => {
  const d = useMemo(() => exportDashboard(db, scope), [db, scope]);
  const blOpen = d.bls.draft + d.bls.approved;
  const ctrTotal = d.containers.reduce((n, c) => n + c.count, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <StatTile label="Bookings to confirm" value={nf0(d.bookings.requested)} sub={`${nf0(d.bookings.thisMonth)} new this month`} tone={d.bookings.requested ? 'warning' : undefined} toneLabel="Pending" onClick={go('bookings')} />
        <StatTile label="Confirmed volume" value={`${nf0(d.teu.confirmed)} TEU`} sub={`${nf0(d.bookings.confirmed)} confirmed bookings`} onClick={go('bookings')} />
        <StatTile
          label="SI pending"
          value={nf0(d.cutoffs.siPending)}
          sub="Shipping instructions not received"
          tone={d.cutoffs.items.some((i) => i.kind === 'SI' && i.level === 'overdue') ? 'critical' : d.cutoffs.siPending ? 'warning' : 'good'}
          toneLabel={d.cutoffs.items.some((i) => i.kind === 'SI' && i.level === 'overdue') ? 'Past cut-off' : d.cutoffs.siPending ? 'Open' : 'Clear'}
          onClick={go('shipping_inst')}
        />
        <StatTile
          label="VGM pending (SOLAS)"
          value={nf0(d.cutoffs.vgmPending)}
          sub="FCL bookings without VGM"
          tone={d.cutoffs.items.some((i) => i.kind === 'VGM' && i.level === 'overdue') ? 'critical' : d.cutoffs.vgmPending ? 'warning' : 'good'}
          toneLabel={d.cutoffs.items.some((i) => i.kind === 'VGM' && i.level === 'overdue') ? 'Past cut-off' : d.cutoffs.vgmPending ? 'Open' : 'Clear'}
          onClick={go('bookings')}
        />
        <StatTile label="B/Ls draft / approved" value={nf0(blOpen)} sub={`${nf0(d.bls.issued)} issued · ${nf0(d.bls.released)} released`} onClick={go('bls')} />
        <StatTile label="Manifests pending" value={nf0(d.manifests.pending)} sub={`Voyages with issued B/Ls · ${nf0(d.manifests.final)} final`} tone={d.manifests.pending ? 'warning' : 'good'} toneLabel={d.manifests.pending ? 'Open' : 'Clear'} onClick={go('manifest')} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <ChartCard title="Upcoming sailings" subtitle="Next 21 days by vessel / voyage, earliest cut-offs" className="xl:col-span-2">
          <DataTable
            head={['Vessel / voyage', 'POL', 'ETD', 'SI cut-off', 'VGM cut-off', 'CY cut-off', 'Bookings', 'TEU', 'SI / VGM missing']}
            align={['l', 'l', 'l', 'l', 'l', 'l', 'r', 'r', 'r']}
            empty="No sailings with an ETD in the next 21 days."
            rows={d.sailings.slice(0, 8).map((s) => [
              <span className="font-semibold">{s.key}</span>,
              s.pol,
              fmtDate(s.etd),
              fmtDateOr(s.siCutoff),
              fmtDateOr(s.vgmCutoff),
              fmtDateOr(s.cyCutoff),
              nf0(s.bookings),
              nf0(s.teu),
              s.siPending + s.vgmPending ? <StatusChip tone="warning" label={`${s.siPending} SI · ${s.vgmPending} VGM`} /> : <StatusChip tone="good" label="Complete" />,
            ])}
          />
        </ChartCard>

        <ChartCard title="SI / VGM vs cut-off" subtitle={`${d.cutoffs.overdue} past cut-off · ${d.cutoffs.due48} due within 48h`}>
          <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
            {d.cutoffs.items.slice(0, 12).map((i, k) => (
              <div key={k} className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[var(--ln)] text-[11px]">
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--ink)] truncate">
                    {i.kind} · {i.booking}
                  </div>
                  <div className="text-[var(--mut)]">Cut-off {fmtDateOr(i.cutoff, 'not set')}</div>
                  <div className="text-[var(--mut)] truncate" title={`${i.customer} · ${i.vessel}`}>
                    {i.customer}
                  </div>
                </div>
                <StatusChip tone={i.level === 'later' ? 'info' : levelTone(i.level)} label={levelText[i.level]} />
              </div>
            ))}
            {!d.cutoffs.items.length && <div className="text-xs text-[var(--mut)] italic py-4 text-center">All confirmed bookings have SI and VGM.</div>}
          </div>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard
          title="Volume by month (TEU)"
          subtitle="Bookings by ETD, cancelled excluded"
          table={{ head: ['Month', 'TEU'], align: ['l', 'r'], rows: d.teu.byMonth.map((m) => [monthLabel(m.month), nf0(m.teu)]) }}
        >
          <ColumnChart data={d.teu.byMonth.map((m) => ({ label: monthLabel(m.month).slice(0, 3), value: m.teu, tip: `${monthLabel(m.month)}: ${nf0(m.teu)} TEU` }))} />
        </ChartCard>

        <ChartCard
          title="Documentation status"
          subtitle="Bills of lading and bookings"
          table={{
            head: ['Document', 'Status', 'Count'],
            align: ['l', 'l', 'r'],
            rows: [
              ['B/L', 'Draft', nf0(d.bls.draft)],
              ['B/L', 'Approved', nf0(d.bls.approved)],
              ['B/L', 'Issued', nf0(d.bls.issued)],
              ['B/L', 'Released', nf0(d.bls.released)],
              ['Booking', 'Requested', nf0(d.bookings.requested)],
              ['Booking', 'Confirmed', nf0(d.bookings.confirmed)],
              ['Booking', 'Cancelled', nf0(d.bookings.cancelled)],
            ],
          }}
        >
          <div className="space-y-5">
            <div>
              <div className="text-[11px] font-semibold text-[var(--mut)] mb-1.5">Bills of lading</div>
              <SegmentedBar
                segments={[
                  { label: 'Draft', value: d.bls.draft, color: SLOTS[0] },
                  { label: 'Approved', value: d.bls.approved, color: SLOTS[1] },
                  { label: 'Issued', value: d.bls.issued, color: SLOTS[2] },
                  { label: 'Released', value: d.bls.released, color: SLOTS[3] },
                ]}
              />
            </div>
            <div>
              <div className="text-[11px] font-semibold text-[var(--mut)] mb-1.5">Bookings</div>
              <SegmentedBar
                segments={[
                  { label: 'Requested', value: d.bookings.requested, color: SLOTS[0] },
                  { label: 'Confirmed', value: d.bookings.confirmed, color: SLOTS[1] },
                  { label: 'Cancelled', value: d.bookings.cancelled, color: SLOTS[2] },
                ]}
              />
            </div>
          </div>
        </ChartCard>

        <ChartCard
          title="Export containers by stage"
          subtitle={`${nf0(ctrTotal)} on VGM lists · ${nf0(d.yard.inYard)} in yard${d.yard.damaged ? ` · ${d.yard.damaged} damaged` : ''}`}
          table={{ head: ['Stage', 'Containers'], align: ['l', 'r'], rows: d.containers.map((c) => [c.stage, nf0(c.count)]) }}
          action={
            go('storage') && (
              <button onClick={go('storage')} className="p-1.5 rounded-lg border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]" title="Container storage" aria-label="Container storage">
                <Boxes className="w-3.5 h-3.5" />
              </button>
            )
          }
        >
          <BarList empty="No containers on VGM submissions yet." rows={d.containers.map((c, i) => ({ label: c.stage, value: c.count, color: ORDINAL[i + 1], tip: `${c.stage}: ${nf0(c.count)}` }))} />
        </ChartCard>
      </div>

    </div>
  );
};

const AlertRow: React.FC<{ tone: Tone; text: string }> = ({ tone, text }) => (
  <div className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[var(--ln)]">
    <span className="text-[var(--ink)]">{text}</span>
    <StatusChip tone={tone} label={tone === 'good' ? 'OK' : undefined} />
  </div>
);

/* ================================================================== FINANCE */

const FinancePanel: React.FC<PanelProps> = ({ db, scope, go }) => {
  const d = useMemo(() => financeDashboard(db, scope), [db, scope]);
  const fees = d.unbilledFees.byCcy.map((f) => `${f.currency} ${money(f.amount)}`).join(' · ') || 'None';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mut)]">
        <span>All cross-currency totals are in {B}, converted at the document rate (or the rate of the document date).</span>
        <button
          type="button"
          onClick={go('accounting')}
          disabled={!go('accounting')}
          className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-[var(--ln)] text-[var(--ink)] enabled:hover:bg-[var(--bg)] disabled:cursor-default"
          title="Period close (Chart of accounts › Period close)"
        >
          {d.period.through ? `Books closed through ${fmtDate(d.period.through)}` : 'No period closed yet'}
          {d.period.openMonths > 0 && <StatusChip tone={d.period.openMonths > 1 ? 'serious' : 'warning'} label={`${d.period.openMonths} month(s) to close`} />}
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <StatTile label="Revenue this month" value={`${B} ${money(d.revenue.mtd, true)}`} sub="Invoiced, net of VAT" onClick={go('invoices')} />
        <StatTile label="Revenue year to date" value={`${B} ${money(d.revenue.ytd, true)}`} sub={scope.today.slice(0, 4)} onClick={go('finreports')} />
        <StatTile
          label="Receivables open"
          value={`${B} ${money(d.aging.total, true)}`}
          sub={`${B} ${money(d.aging.overdue, true)} overdue`}
          tone={d.aging.overdue ? 'critical' : 'good'}
          toneLabel={d.aging.overdue ? 'Overdue' : 'Current'}
          onClick={go('arreports')}
        />
        <StatTile
          label="Payables due in 7 days"
          value={`${B} ${money(d.payables.due7 + d.payables.overdue, true)}`}
          sub={`${B} ${money(d.payables.overdue, true)} already overdue`}
          tone={d.payables.overdue ? 'critical' : d.payables.due7 ? 'warning' : 'good'}
          toneLabel={d.payables.overdue ? 'Overdue' : d.payables.due7 ? 'Due' : 'Clear'}
          onClick={go('bills')}
        />
        <StatTile
          label="Cheques due (7 days)"
          value={nf0(d.cheques.items.length)}
          sub={`In ${B} ${money(d.cheques.receivable, true)} · out ${B} ${money(d.cheques.payable, true)}`}
          tone={d.cheques.items.some((c) => c.overdue) ? 'critical' : d.cheques.items.length ? 'warning' : undefined}
          toneLabel={d.cheques.items.some((c) => c.overdue) ? 'Past due' : 'Due'}
          onClick={go('cheques')}
        />
        <StatTile label="Unbilled amend fees" value={nf0(d.unbilledFees.count)} sub={`${d.unbilledFees.pending} awaiting approval · ${fees}`} tone={d.unbilledFees.count ? 'warning' : undefined} toneLabel="To invoice" onClick={go('fees')} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <ChartCard title="Cash and bank by currency" subtitle={`Cash from the treasury day book, bank from the ledger, at ${fmtDate(scope.today)}`}>
          <DataTable
            head={['Currency', 'Cash', 'Bank', 'Total']}
            align={['l', 'r', 'r', 'r']}
            empty="No cash boxes or bank accounts yet."
            rows={d.balances.map((b) => [<strong>{b.currency}</strong>, money(b.cash), money(b.bank), <strong>{money(b.cash + b.bank)}</strong>])}
          />
        </ChartCard>
        <ChartCard title="Payables due" subtitle={`Overdue ${B} ${money(d.payables.overdue)} · next 7 days ${B} ${money(d.payables.due7)} · later ${B} ${money(d.payables.later)}`}>
          <DataTable
            head={['Vendor', 'Bill', 'Due', 'Open']}
            align={['l', 'l', 'l', 'r']}
            empty="No open vendor bills."
            rows={d.payables.next.map((p) => [p.vendor, <span className="whitespace-nowrap">{p.no}</span>, p.due < scope.today ? <StatusChip tone="critical" label={fmtDate(p.due)} /> : fmtDate(p.due), <span className="whitespace-nowrap">{`${p.currency} ${money(p.open)}`}</span>])}
          />
        </ChartCard>
        <ChartCard title="Cheques due" subtitle="Not yet cleared, due within 7 days or past due">
          <DataTable
            head={['Cheque', 'In / out', 'Party', 'Due', 'Amount']}
            align={['l', 'l', 'l', 'l', 'r']}
            empty="No cheques falling due."
            rows={d.cheques.items.map((c) => [c.no, c.kind === 'received' ? 'In' : 'Out', c.party, c.overdue ? <StatusChip tone="critical" label={fmtDate(c.due)} /> : fmtDate(c.due), <span className="whitespace-nowrap">{`${c.currency} ${money(c.amount)}`}</span>])}
          />
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard
          title={`Revenue by month (${B})`}
          subtitle="Invoices net of VAT, last 6 months"
          table={{ head: ['Month', `Revenue ${B}`], align: ['l', 'r'], rows: d.revenue.byMonth.map((m) => [monthLabel(m.month), money(m.egp)]) }}
        >
          <ColumnChart
            tick={(v) => money(v, true)}
            data={d.revenue.byMonth.map((m) => ({ label: monthLabel(m.month).slice(0, 3), value: m.egp, tip: `${monthLabel(m.month)}: ${B} ${money(m.egp)}`, short: money(m.egp, true) }))}
          />
        </ChartCard>

        <ChartCard
          title={`Receivables aging (${B})`}
          subtitle="Open balance after receipts and credit notes, by days past due"
          table={{ head: ['Bucket', 'Documents', `Open ${B}`], align: ['l', 'r', 'r'], rows: d.aging.buckets.map((b) => [b.label, nf0(b.count), money(b.egp)]) }}
        >
          <BarList
            empty="No open receivables."
            rows={d.aging.buckets.map((b, i) => ({ label: b.label, value: b.egp, display: money(b.egp, true), color: ORDINAL[i], tip: `${b.label}: ${nf0(b.count)} doc(s), ${B} ${money(b.egp)}` }))}
          />
          {d.aging.top.length > 0 && (
            <div className="mt-4 pt-3 border-t border-[var(--ln)]">
              <div className="text-[11px] font-semibold text-[var(--mut)] mb-1.5">Largest open balances</div>
              <DataTable head={['Client / agent', `Open ${B}`]} align={['l', 'r']} rows={d.aging.top.map((t) => [t.name, money(t.egp)])} />
            </div>
          )}
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <ChartCard
          className="xl:col-span-2"
          title="Reference profitability"
          subtitle={`${d.refs.count} open or closed this year · revenue ${B} ${money(d.refs.revenue)} · net ${B} ${money(d.refs.net)} · ${d.refs.losses} loss-making`}
          action={
            go('refreport') && (
              <button onClick={go('refreport')} className="px-2.5 py-1 rounded-lg border border-[var(--ln)] text-[11px] text-[var(--ink)] hover:bg-[var(--bg)]">
                Full report
              </button>
            )
          }
        >
          <DataTable
            head={['Reference', 'Customer', `Net ${B}`, 'Margin']}
            align={['l', 'l', 'r', 'r']}
            empty="No reference has invoices or costs yet."
            rows={d.refs.top.map((r) => [<strong>{r.no}</strong>, r.customer, r.net < 0 ? <StatusChip tone="critical" label={money(r.net)} /> : money(r.net), `${r.marginPct.toFixed(1)}%`])}
          />
        </ChartCard>
        <ChartCard
          title="Employee custodies"
          subtitle={`${nf0(d.custodies.count)} open cash advance(s) · ${nf0(d.custodies.overdue)} employee(s) past settlement date`}
          action={
            go('custody') && (
              <button onClick={go('custody')} className="px-2.5 py-1 rounded-lg border border-[var(--ln)] text-[11px] text-[var(--ink)] hover:bg-[var(--bg)]">
                Custodies
              </button>
            )
          }
        >
          <DataTable
            head={['Employee', 'Open', 'Past due']}
            align={['l', 'r', 'r']}
            empty="No open custodies."
            rows={d.custodies.rows.map((r) => [r.emp, <span className="whitespace-nowrap">{`${r.currency} ${money(r.open)}`}</span>, r.due ? <StatusChip tone="critical" label={`${r.currency} ${money(r.due)}`} /> : '-'])}
          />
        </ChartCard>
      </div>
    </div>
  );
};

/* ================================================================== ADMIN: HR & personnel */

const HrSection: React.FC<PanelProps> = ({ db, scope, go }) => {
  const d = useMemo(() => hrDashboard(db, scope), [db, scope]);
  const exp30 = d.expiring.filter((x) => x.daysLeft <= 30);
  const expired = d.expiring.filter((x) => x.daysLeft < 0).length;
  const unpaid = d.commissions.map((c) => `${c.currency} ${money(c.accrued + c.approved, true)}`).join(' · ') || 'None';

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <StatTile label="Headcount" value={nf0(d.headcount.total)} sub={`${d.headcount.onLeave} on leave · ${d.headcount.probation} on probation`} onClick={go('hr')} />
        <StatTile label="Joiners / leavers" value={`${d.headcount.newThisMonth} / ${d.headcount.leavers}`} sub="This month" onClick={go('hr')} />
        <StatTile
          label="Documents expiring"
          value={nf0(exp30.length)}
          sub={`Within 30 days · ${expired} already expired`}
          tone={expired ? 'critical' : exp30.length ? 'warning' : 'good'}
          toneLabel={expired ? 'Expired' : exp30.length ? 'Renew' : 'Clear'}
          onClick={go('hr')}
        />
        <StatTile
          label="Average KPI score"
          value={d.kpi.avg === null ? '-' : `${d.kpi.avg}%`}
          sub={`${periodLabel(d.kpi.period)} · ${d.kpi.scored} scorecards`}
          tone={d.kpi.below ? 'warning' : undefined}
          toneLabel={`${d.kpi.below} below 75%`}
          onClick={go('hr')}
        />
        <StatTile label="Commissions unpaid" value={nf0((db.commissions || []).filter((c) => c.status !== 'paid').length)} sub={unpaid} onClick={go('hr')} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard title="Documents and contracts expiring" subtitle="Next 60 days, expired first">
          <DataTable
            head={['Employee', 'Document', 'Expiry', '']}
            align={['l', 'l', 'l', 'r']}
            empty="Nothing expiring in the next 60 days."
            rows={d.expiring.slice(0, 10).map((x) => [
              x.who,
              x.what,
              fmtDate(x.date),
              <StatusChip tone={x.daysLeft < 0 ? 'critical' : x.daysLeft <= 30 ? 'serious' : 'warning'} label={x.daysLeft < 0 ? 'Expired' : `${x.daysLeft}d`} />,
            ])}
          />
        </ChartCard>
        <ChartCard title="Headcount by department" subtitle="Current staff (excludes leavers)" table={{ head: ['Department', 'Staff'], align: ['l', 'r'], rows: d.byDept.map((x) => [x.dept, nf0(x.count)]) }}>
          <BarList empty="No employees registered yet." rows={d.byDept.map((x) => ({ label: x.dept, value: x.count, tip: `${x.dept}: ${x.count}` }))} />
        </ChartCard>

        <ChartCard title={`KPI scores, ${periodLabel(d.kpi.period)}`} subtitle="Weighted score per employee / department (100% = target)" table={{ head: ['Owner', 'Score'], align: ['l', 'r'], rows: d.kpi.top.map((x) => [x.owner, `${x.score}%`]) }}>
          <BarList empty="No KPI actuals recorded for this period." rows={d.kpi.top.map((x) => ({ label: x.owner, value: x.score, display: `${x.score}%`, tip: `${x.owner}: ${x.score}%` }))} />
          {d.kpi.bottom.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[var(--ln)] space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--mut)]">Needs follow-up</div>
              {d.kpi.bottom.map((x) => (
                <div key={x.owner} className="flex justify-between text-[11px] text-[var(--ink)]">
                  <span>{x.owner}</span>
                  <StatusChip tone={x.score < 75 ? 'critical' : 'warning'} label={`${x.score}%`} />
                </div>
              ))}
            </div>
          )}
        </ChartCard>

      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Commissions" subtitle="Accrued, approved and paid, by currency">
          <DataTable
            head={['Currency', 'Accrued', 'Approved', 'Paid']}
            align={['l', 'r', 'r', 'r']}
            empty="No commissions recorded."
            rows={d.commissions.map((c) => [<strong>{c.currency}</strong>, money(c.accrued), money(c.approved), money(c.paid)])}
          />
        </ChartCard>
        <ChartCard title="Monthly payroll" subtitle="Basic salary plus allowances of current staff">
          <DataTable head={['Currency', 'Monthly gross']} align={['l', 'r']} empty="No salaries recorded." rows={d.payroll.map((p) => [<strong>{p.currency}</strong>, money(p.amount)])} />
        </ChartCard>
      </div>
    </div>
  );
};

const ImportPanel: React.FC<PanelProps> = ({ db, scope, go }) => {
  const d = useMemo(() => importDashboard(db, scope.today, scope.branchIds, (inv) => invoiceOpen(db, inv)), [db, scope]);
  const n = useMemo(() => nafezaAlerts(db, scope), [db, scope]);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <StatTile label="Open import files" value={nf0(d.open)} sub={`${nf0(d.teu)} TEU · ${nf0(d.closedMonth)} closed this month`} onClick={go('imp_files')} />
        <StatTile label="Arriving in 7 days" value={nf0(d.arriving.length)} sub={`${nf0(d.manifestDue)} manifest(s) not filed`} tone={d.manifestDue ? 'critical' : 'good'} toneLabel={d.manifestDue ? 'Nafeza' : 'Filed'} onClick={go('imp_files')} />
        <StatTile label="Awaiting D/O" value={nf0(d.awaitingDo)} sub={`${nf0(d.doReady)} ready to release`} tone={d.awaitingDo ? 'warning' : 'good'} toneLabel={d.awaitingDo ? 'Open' : 'Clear'} onClick={go('imp_do')} />
        <StatTile label="Boxes in port / out" value={`${nf0(d.inPort)} / ${nf0(d.outside)}`} sub={`Avg dwell ${d.avgDwell} days`} onClick={go('imp_dnd')} />
        <StatTile label="D&D over free time" value={nf0(d.overFree)} sub={`USD ${money(d.dndAccrued)} accrued, not invoiced`} tone={d.overFree ? 'critical' : 'good'} toneLabel={d.overFree ? 'Running' : 'Clear'} onClick={go('imp_dnd')} />
        <StatTile label="Import receivables" value={`USD ${money(d.arOpen)}`} sub={`USD ${money(d.billed)} billed · deposits USD ${money(d.deposits)}`} tone={d.arOpen ? 'warning' : 'good'} toneLabel={d.arOpen ? 'Open' : 'Paid'} onClick={go('imp_files')} />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <ChartCard title="Arrivals" subtitle="Import files with ETA in the next 7 days" className="xl:col-span-2">
          <DataTable
            head={['File', 'Vessel / voyage', 'POL → POD', 'ETA', 'Consignee', 'Boxes', 'Manifest', 'ACID']}
            align={['l', 'l', 'l', 'l', 'l', 'r', 'l', 'l']}
            empty="No arrivals in the next 7 days."
            rows={d.arriving.map((f) => [
              <span className="font-mono font-semibold">{f.no}</span>, `${f.vessel} / ${f.voyage}`, `${f.pol} → ${f.pod}`, fmtDate(f.eta), f.consignee, nf0(f.containers.length),
              f.manifest_ref ? <StatusChip tone="good" label="Filed" /> : <StatusChip tone="critical" label="Not filed" />,
              f.acid_exempt || /^\d{19}$/.test(f.acid || '') ? <StatusChip tone="good" label="Valid" /> : <StatusChip tone="critical" label="Missing" />,
            ])}
          />
        </ChartCard>
        <ChartCard title="Action needed" subtitle={`${d.alerts.length} alert(s) on the import desk`}>
          <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
            {d.alerts.length === 0 && <div className="text-xs text-[var(--mut)]">Nothing urgent.</div>}
            {d.alerts.slice(0, 14).map((a, k) => (
              <div key={k} className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[var(--ln)] text-[11px]">
                <div className="min-w-0"><div className="font-semibold text-[var(--ink)] font-mono">{a.file}</div><div className="text-[var(--mut)]">{a.msg}</div></div>
                <StatusChip tone={a.level === 'bad' ? 'critical' : 'warning'} label={a.level === 'bad' ? 'Urgent' : 'Soon'} />
              </div>
            ))}
          </div>
        </ChartCard>
      </div>
      <div className={card}>
        <h3 className="text-sm font-bold text-[var(--ink)] m-0 mb-3 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--ac)]" /> Egypt customs: NAFEZA ACID and e-manifest
          </span>
          {go('acid') && (
            <button onClick={go('acid')} className="px-2.5 py-1 rounded-lg border border-[var(--ln)] text-[11px] font-normal text-[var(--ink)] hover:bg-[var(--bg)]">
              NAFEZA ACID
            </button>
          )}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
          <AlertRow tone={n.missingAcid ? 'critical' : 'good'} text={`${n.missingAcid} Egypt-bound B/L(s) blocked: ACID missing or failing checks before loading`} />
          <AlertRow tone={n.acidExpired ? 'critical' : 'good'} text={`${n.acidExpired} ACID(s) expired before use`} />
          <AlertRow tone={n.acidExpiring ? 'warning' : 'good'} text={`${n.acidExpiring} ACID(s) expiring within 14 days`} />
          {n.manifestDue.map((m) => (
            <AlertRow
              key={m.key}
              tone={levelTone(m.level)}
              text={`${m.key}: e-manifest ${m.hoursLeft < 0 ? `overdue by ${formatHours(m.hoursLeft)}` : `due in ${formatHours(m.hoursLeft)}`} (48h before berthing)`}
            />
          ))}
          {!n.manifestDue.length && <AlertRow tone="good" text="No e-manifest filing due in the next 72 hours" />}
        </div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <ChartCard title="Import pipeline" subtitle="Open files by stage of the cycle" className="xl:col-span-2">
          <ColumnChart data={d.stages.map((s) => ({ label: s.label, short: s.label.split(' ')[0], value: s.n, tip: `${s.label}: ${s.n} file(s)` }))} />
        </ChartCard>
        <ChartCard title="TEU by discharge port" subtitle="All import files">
          <BarList rows={d.ports.map((p, i) => ({ label: p.port, value: p.teu, display: `${nf0(p.teu)} TEU · ${p.files} files`, color: SLOTS[i % SLOTS.length] }))} />
        </ChartCard>
      </div>
    </div>
  );
};

/* ================================================================== ADMIN */

const SEVERITY_TONE: Record<string, Tone> = { critical: 'critical', high: 'serious', medium: 'warning', low: 'info' };
const SEVERITY_LABEL: Record<string, string> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
const PROBLEM_STATUS: Record<string, string> = { new: 'New', in_progress: 'In progress', fixed: 'Fixed', closed: 'Closed' };

const SectionTitle: React.FC<{ icon: React.ReactNode; title: string; sub: string }> = ({ icon, title, sub }) => (
  <div className="flex items-end justify-between gap-2 border-b border-[var(--ln)] pb-2">
    <h3 className="text-sm font-bold text-[var(--ink)] m-0 flex items-center gap-2">
      {icon} {title}
    </h3>
    <span className="text-[11px] text-[var(--mut)]">{sub}</span>
  </div>
);

/** Admin tab: system administration (admin screens) and HR & personnel. Each section shows only if the role can open its screens. */
const AdminPanel: React.FC<PanelProps & { canSee: (v: ViewKey) => boolean }> = ({ db, scope, go, canSee }) => {
  const system = (['users', 'roles', 'audit', 'branches', 'company'] as ViewKey[]).some(canSee);
  const hr = canSee('hr');
  return (
    <div className="space-y-6">
      {system && (
        <section className="space-y-4">
          <SectionTitle icon={<Settings2 className="w-4 h-4 text-[var(--ac)]" />} title="System administration" sub="Accounts, access, problem reports and activity" />
          <SystemSection db={db} scope={scope} go={go} />
        </section>
      )}
      {hr && (
        <section className="space-y-4">
          <SectionTitle icon={<Briefcase className="w-4 h-4 text-[var(--ac)]" />} title="HR & personnel" sub="Staff, documents, KPIs, commissions and payroll" />
          <HrSection db={db} scope={scope} go={go} />
        </section>
      )}
    </div>
  );
};

const SystemSection: React.FC<PanelProps> = ({ db, scope, go }) => {
  const d = useMemo(() => adminDashboard(db, scope), [db, scope]);
  const urgent = d.problems.bySeverity.critical + d.problems.bySeverity.high;
  const roleName = (r: string) => (r === 'admin' ? 'System admin' : roleLabel(r));
  const at = (iso: string) => (iso ? `${fmtDate(iso.slice(0, 10))} ${iso.slice(11, 16)}` : '-');

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <StatTile label="Active users" value={nf0(d.users.active)} sub={`${nf0(d.users.inactive)} deactivated · ${nf0(d.users.total)} in all`} onClick={go('users')} />
        <StatTile
          label="Password change pending"
          value={nf0(d.users.mustChange)}
          sub="Must set their own password"
          tone={d.users.mustChange ? 'warning' : 'good'}
          toneLabel={d.users.mustChange ? 'Pending' : 'Clear'}
          onClick={go('users')}
        />
        <StatTile label="Roles" value={nf0(d.roles.builtin + d.roles.custom)} sub={`${nf0(d.roles.builtin)} built-in · ${nf0(d.roles.custom)} custom`} onClick={go('roles')} />
        <StatTile label="Branches" value={nf0(d.branches.active)} sub={`Active of ${nf0(d.branches.total)}`} onClick={go('branches')} />
        <StatTile
          label="Open problem reports"
          value={nf0(d.problems.open)}
          sub={`${nf0(d.problems.bySeverity.critical)} critical · ${nf0(d.problems.bySeverity.high)} high`}
          tone={urgent ? 'critical' : d.problems.open ? 'warning' : 'good'}
          toneLabel={urgent ? 'Urgent' : d.problems.open ? 'Open' : 'Clear'}
          onClick={go('problems')}
        />
        <StatTile label="Activity, last 7 days" value={nf0(d.audit.last7)} sub="Audit log entries" onClick={go('audit')} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <ChartCard title="Open problem reports" subtitle="New and in progress, most severe first" className="xl:col-span-2">
          <DataTable
            head={['Report', 'Screen', 'Severity', 'Status', 'Reported by', 'Date']}
            align={['l', 'l', 'l', 'l', 'l', 'l']}
            empty="No open problem reports."
            rows={d.problems.items.map((p) => [
              <span className="font-mono font-semibold whitespace-nowrap">{p.no}</span>,
              p.screen,
              <StatusChip tone={SEVERITY_TONE[p.severity]} label={SEVERITY_LABEL[p.severity]} />,
              PROBLEM_STATUS[p.status],
              p.by,
              <span className="whitespace-nowrap">{fmtDateOr(p.date)}</span>,
            ])}
          />
        </ChartCard>
        <ChartCard title="Users by role" subtitle="Active accounts" table={{ head: ['Role', 'Users'], align: ['l', 'r'], rows: d.users.byRole.map((r) => [roleName(r.role), nf0(r.count)]) }}>
          <BarList empty="No active users." rows={d.users.byRole.map((r, i) => ({ label: roleName(r.role), value: r.count, color: SLOTS[i % SLOTS.length], tip: `${roleName(r.role)}: ${r.count}` }))} />
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <ChartCard
          title="Recent activity"
          subtitle="Latest audit log entries"
          className="xl:col-span-2"
          action={
            go('audit') && (
              <button onClick={go('audit')} className="px-2.5 py-1 rounded-lg border border-[var(--ln)] text-[11px] text-[var(--ink)] hover:bg-[var(--bg)]">
                Audit log
              </button>
            )
          }
        >
          <DataTable
            head={['When', 'User', 'Action', 'Detail']}
            align={['l', 'l', 'l', 'l']}
            empty="No activity recorded yet."
            rows={d.audit.recent.map((a) => [<span className="whitespace-nowrap">{at(a.at)}</span>, a.user, <span className="font-mono text-[11px]">{a.action}</span>, a.detail])}
          />
        </ChartCard>
        <ChartCard title="Most active users" subtitle="Audit log entries, last 30 days" table={{ head: ['User', 'Entries'], align: ['l', 'r'], rows: d.audit.byUser.map((u) => [u.user, nf0(u.count)]) }}>
          <BarList empty="No activity in the last 30 days." rows={d.audit.byUser.map((u) => ({ label: u.user, value: u.count, tip: `${u.user}: ${u.count}` }))} />
        </ChartCard>
      </div>
    </div>
  );
};
