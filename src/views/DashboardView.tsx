import React from 'react';
import { ShipERPDatabase, User } from '../types/erp';
import { ViewKey } from '../components/Sidebar';
import { fromMinor, toMinor, calculateLinerFreight, calculateCharterFreight, calculateTeu } from '../utils/calculations';
import { Package, FileText, Receipt, AlertTriangle, ArrowRight, ShieldCheck, CheckCircle2 } from 'lucide-react';

interface DashboardViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onNavigate: (view: ViewKey) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  db,
  user,
  selectedBranch,
  onNavigate,
}) => {
  const allowedBranchIds =
    selectedBranch === 'all'
      ? (user.role === 'admin'
          ? db.branches.filter((b) => b.active).map((b) => b.id)
          : db.branches.filter((b) => b.active && user.branches.includes(b.id)).map((b) => b.id))
      : [selectedBranch];

  const bookings = db.bookings.filter((b) => allowedBranchIds.includes(b.branch_id || ''));
  const bls = db.bls.filter((b) => allowedBranchIds.includes(b.branch_id || ''));
  const invoices = db.invoices.filter((i) => allowedBranchIds.includes(i.branch_id || ''));

  const pendingBookings = bookings.filter((b) => b.status === 'requested').length;
  const inProgressBls = bls.filter((b) => b.status !== 'released').length;
  const manifestBls = bls.filter((b) => b.status === 'issued' || b.status === 'released').length;
  const openInvoices = invoices.filter((i) => i.status === 'unpaid');
  const openReceivablesMinor = openInvoices.reduce((sum, i) => sum + toMinor(i.amount), 0);

  const confirmedTeu = bookings
    .filter((b) => b.status === 'confirmed' && b.service === 'liner')
    .reduce((sum, b) => sum + calculateTeu(b.cargo_mode, b.container_type || '20GP', b.qty), 0);

  // Credit risk alerts for customers & agents
  const creditAlerts: string[] = [];
  const allCustomers = db.m.customers || [];
  const allAgents = db.m.agents || [];

  allCustomers.forEach((c) => {
    const custInvoices = invoices.filter((i) => i.customer === c.name && !i.agent_id && i.status === 'unpaid');
    const creditDays = c.credit_type === 'credit' ? parseInt(String(c.credit_days)) || 0 : 0;
    const now = Date.now();
    const overdue = custInvoices.filter(
      (i) => (now - new Date(i.created_at).getTime()) / (86400 * 1000) > creditDays
    );
    const totalOutstanding = custInvoices.reduce((s, i) => s + toMinor(i.amount), 0);
    const limitMinor = c.credit_limit ? toMinor(c.credit_limit) : 0;

    if (limitMinor > 0 && totalOutstanding > limitMinor) {
      creditAlerts.push(
        `Customer "${c.name}" exceeded credit limit (Outstanding USD ${fromMinor(totalOutstanding)} / Limit USD ${fromMinor(limitMinor)}).`
      );
    }
    if (overdue.length > 0) {
      creditAlerts.push(
        `Customer "${c.name}" has ${overdue.length} overdue unpaid invoice(s)${c.credit_type === 'cash' ? ' (payment terms are CASH)' : ''}.`
      );
    }
  });

  allAgents.forEach((a) => {
    const agInvoices = invoices.filter((i) => i.agent_id === a.id && i.status === 'unpaid');
    if (agInvoices.length > 0) {
      const totalOutstanding = agInvoices.reduce((s, i) => s + toMinor(i.amount), 0);
      creditAlerts.push(`Agent "${a.name}" has open receivables of USD ${fromMinor(totalOutstanding)}.`);
    }
  });

  return (
    <div className="space-y-6">
      {/* Hero card */}
      <div className="relative overflow-hidden rounded-3xl p-8 text-white shadow-xl bg-gradient-to-br from-[#0c2234] via-[#102d44] to-[#1d5c8a]">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[var(--ac)] mb-1 block">
              OPERATIONS CONTROL CENTER
            </span>
            <h2 className="text-3xl font-black tracking-tight text-white m-0">
              Welcome back, {user.name.split(' ')[0]}
            </h2>
            <p className="text-sm text-white/80 mt-1 max-w-xl">
              {new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              {' — '}
              {selectedBranch === 'all'
                ? 'All operating branches'
                : db.branches.find((b) => b.id === selectedBranch)?.name || 'Active branch'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={() => onNavigate('bookings')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer"
            >
              <Package className="w-4 h-4" />
              <span>New Booking</span>
            </button>
            <button
              onClick={() => onNavigate('bls')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs bg-white/15 text-white border border-white/25 hover:bg-white/25 active:scale-95 transition-all shadow-sm cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>Bills of Lading</span>
            </button>
            <button
              onClick={() => onNavigate('invoices')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs bg-white/15 text-white border border-white/25 hover:bg-white/25 active:scale-95 transition-all shadow-sm cursor-pointer"
            >
              <Receipt className="w-4 h-4" />
              <span>Invoices</span>
            </button>
          </div>
        </div>
      </div>

      {/* Credit Risk Alerts */}
      {creditAlerts.length > 0 && (
        <div className="p-4 rounded-2xl border border-red-500/40 bg-red-500/10 text-red-400 space-y-1.5 shadow-sm">
          <div className="flex items-center gap-2 font-bold text-sm text-red-500">
            <AlertTriangle className="w-4 h-4" />
            <span>Credit & Overdue Alerts ({creditAlerts.length})</span>
          </div>
          <div className="space-y-1 pl-6 text-xs text-[var(--ink)]">
            {creditAlerts.slice(0, 4).map((alert, i) => (
              <div key={i} className="list-disc leading-relaxed">
                • {alert}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cycle stats grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => onNavigate('bookings')}
          className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] hover:border-[var(--ac)] transition-all cursor-pointer shadow-sm group"
        >
          <div className="flex items-center justify-between text-xs text-[var(--mut)] mb-2">
            <span>Bookings to Confirm</span>
            <Package className="w-4 h-4 text-[var(--ac)]" />
          </div>
          <div className="text-3xl font-black text-[var(--ink)] group-hover:text-[var(--ac)] transition-colors">
            {pendingBookings}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1 flex items-center gap-1">
            <span>Awaiting dispatch confirmation</span>
            <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('bls')}
          className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] hover:border-[var(--ac2)] transition-all cursor-pointer shadow-sm group"
        >
          <div className="flex items-center justify-between text-xs text-[var(--mut)] mb-2">
            <span>B/Ls In Progress</span>
            <FileText className="w-4 h-4 text-[var(--ac2)]" />
          </div>
          <div className="text-3xl font-black text-[var(--ink)] group-hover:text-[var(--ac2)] transition-colors">
            {inProgressBls}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1 flex items-center gap-1">
            <span>Draft, approval & issue stages</span>
            <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('manifest')}
          className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] hover:border-emerald-500 transition-all cursor-pointer shadow-sm group"
        >
          <div className="flex items-center justify-between text-xs text-[var(--mut)] mb-2">
            <span>Cargo on Manifest</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-3xl font-black text-[var(--ink)] group-hover:text-emerald-500 transition-colors">
            {manifestBls}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1 flex items-center gap-1">
            <span>Issued maritime bills</span>
            <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('invoices')}
          className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] hover:border-[var(--rd)] transition-all cursor-pointer shadow-sm group"
        >
          <div className="flex items-center justify-between text-xs text-[var(--mut)] mb-2">
            <span>Open Invoices</span>
            <Receipt className="w-4 h-4 text-[var(--rd)]" />
          </div>
          <div className="text-3xl font-black text-[var(--ink)] group-hover:text-[var(--rd)] transition-colors">
            {openInvoices.length}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1 flex items-center gap-1">
            <span>USD {fromMinor(openReceivablesMinor)} outstanding</span>
            <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>
      </div>

      {/* Operational Highlights card */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs uppercase font-bold tracking-wider text-[var(--mut)]">Liner Volume & Receivables</div>
          <div className="text-xl font-bold text-[var(--ink)] mt-1">
            <span className="text-[var(--ac)] font-black text-2xl">{confirmedTeu} TEU</span> confirmed on active liner services.
          </div>
          <div className="text-sm text-[var(--mut)] mt-0.5">
            Total open receivables: <strong className="text-[var(--ink)]">USD {fromMinor(openReceivablesMinor)}</strong> across {openInvoices.length} invoices.
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => onNavigate('storage')}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[var(--ink)] transition-colors"
          >
            Container Yard Status
          </button>
          <button
            onClick={() => onNavigate('acid')}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[var(--ink)] transition-colors"
          >
            Egyptian Nafeza ACID
          </button>
        </div>
      </div>

      {/* Recent activity log */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 mb-3">
          Recent Activity & Audit Trail
        </h3>
        <div className="space-y-2">
          {db.audit.slice(0, 6).map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between p-2.5 rounded-xl border border-[var(--ln)]/40 bg-[var(--bg)]/50 text-xs"
            >
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded font-mono text-[10px] bg-[var(--ln)]/50 text-[var(--ink)]">
                  {item.action}
                </span>
                <span className="font-medium text-[var(--ink)]">{item.detail}</span>
              </div>
              <div className="text-[11px] text-[var(--mut)]">
                {item.user} &bull; {item.at.slice(0, 16).replace('T', ' ')}
              </div>
            </div>
          ))}
          {db.audit.length === 0 && (
            <div className="text-xs text-[var(--mut)] p-4 text-center italic">
              No recent activity recorded yet. Create a booking to start the cycle.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
