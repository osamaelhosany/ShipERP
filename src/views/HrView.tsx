import React, { useMemo, useState } from 'react';
import { QuickSelect } from '../components/MasterForm';
import { departmentNames } from '../utils/masterData';
import { EmpCommission, Employee, EmployeeDoc, KpiRecord, ShipERPDatabase, User } from '../types/erp';
import { getBranchCode, logAudit, nowIso, seq, uid } from '../services/db';
import { fromMinor, toMinor } from '../utils/calculations';
import { LedgerError, isMoneyAccount } from '../utils/ledger';
import { COMMISSION_BASIS_LABELS } from '../utils/refProfit';
import {
  COMMISSION_STATUS_LABELS,
  EMP_DOC_TYPES,
  EMP_STATUS,
  EMP_TYPES,
  KPI_TEMPLATES,
  KPI_UNITS,
  PERIOD_TYPES,
  approveCommission,
  calcCommission,
  commissionBasisText,
  commissionOutstanding,
  currentPeriod,
  deleteCommission,
  employeeDeleteBlockers,
  kpiScore,
  monthlyGross,
  parseEgyptianNationalId,
  payCommission,
  periodLabel,
  saveCommission,
  scoreBand,
  scorecards,
  suggestKpiActual,
  unpayCommission,
  validateEmployee,
  validateKpi,
} from '../utils/hr';
import { accountLabel, btnGhost, btnPrimary, cardCls, inputCls, labelCls, thCls } from './LedgerPanels';
import { TabBar } from './ReceivablesView';
import { DateInput } from '../components/DateInput';
import { fmtDate, fmtDateOr } from '../utils/dates';
import { AlertTriangle, Briefcase, Check, Edit3, Percent, Plus, Search, Target, Trash2, Undo2, Users, Wallet, X } from 'lucide-react';

interface HrViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

const today = () => new Date().toISOString().slice(0, 10);
const errMsg = (e: unknown) => (e instanceof LedgerError || e instanceof Error ? e.message : String(e));
const canEditHr = (u: User) => u.role === 'admin' || u.role === 'hr';
const canPay = (u: User) => u.role === 'admin' || u.role === 'finance';

const Badge: React.FC<{ tone: 'ok' | 'warn' | 'bad' | 'none' | 'info'; children: React.ReactNode }> = ({ tone, children }) => {
  const cls = {
    ok: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    warn: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    bad: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    info: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
    none: 'bg-[var(--ln)]/30 text-[var(--mut)] border-[var(--ln)]',
  }[tone];
  return <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${cls}`}>{children}</span>;
};

const Stat: React.FC<{ label: string; value: React.ReactNode; sub?: string; tone?: string }> = ({ label, value, sub, tone }) => (
  <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
    <div className="text-[10px] font-semibold uppercase text-[var(--mut)]">{label}</div>
    <div className={`text-xl font-black mt-1 ${tone || 'text-[var(--ink)]'}`}>{value}</div>
    {sub && <div className="text-[10px] text-[var(--mut)] mt-0.5">{sub}</div>}
  </div>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <fieldset className="border border-[var(--ln)] rounded-xl p-4">
    <legend className="px-2 text-[11px] font-bold uppercase text-[var(--ac)]">{title}</legend>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">{children}</div>
  </fieldset>
);

const statusTone = (s?: string): 'ok' | 'warn' | 'bad' | 'none' =>
  !s || s === 'active' ? 'ok' : s === 'terminated' ? 'bad' : s === 'suspended' ? 'bad' : 'warn';
const statusLabel = (s?: string) => EMP_STATUS.find((x) => x.value === (s || 'active'))?.label || s || 'Active';

export const HrView: React.FC<HrViewProps> = (props) => {
  const [tab, setTab] = useState<'employees' | 'kpis' | 'commissions'>('employees');
  return (
    <div className="space-y-6">
      <TabBar
        tabs={[
          { key: 'employees', label: 'Employees', icon: <Users className="w-4 h-4" /> },
          { key: 'kpis', label: 'KPIs', icon: <Target className="w-4 h-4" /> },
          { key: 'commissions', label: 'Commissions', icon: <Percent className="w-4 h-4" /> },
        ]}
        active={tab}
        onChange={(k) => setTab(k as typeof tab)}
      />
      {tab === 'employees' && <EmployeesPanel {...props} />}
      {tab === 'kpis' && <KpiPanel {...props} />}
      {tab === 'commissions' && <CommissionsPanel {...props} />}
    </div>
  );
};

/* ===================================================================== Employees */

type EmpForm = Partial<Employee> & { name: string };
const blankEmp = (branch?: string): EmpForm => ({
  name: '',
  nationality: 'Egyptian',
  dept: 'Operations',
  title: '',
  hire_date: today(),
  emp_type: 'Full time',
  status: 'active',
  salary: '',
  allowances: '',
  currency: 'EGP',
  pay_method: 'bank',
  branch_id: branch,
});

type DocDraft = { id?: string; type: string; title: string; expiry: string };

const EmployeesPanel: React.FC<HrViewProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const canEdit = canEditHr(user);
  const branches = user.role === 'admin' ? db.branches.filter((b) => b.active) : db.branches.filter((b) => b.active && user.branches.includes(b.id));
  const defBranch = selectedBranch === 'all' ? branches[0]?.id : selectedBranch;
  const emps = db.emps || [];
  const empdocs = db.empdocs || [];
  const [search, setSearch] = useState('');
  const [deptF, setDeptF] = useState('all');
  const [statusF, setStatusF] = useState('current');
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [f, setF] = useState<EmpForm>(blankEmp(defBranch));
  const [docs, setDocs] = useState<DocDraft[]>([]);
  const [docDraft, setDocDraft] = useState<DocDraft>({ type: 'Port security permit', title: '', expiry: '' });
  const [errors, setErrors] = useState<string[]>([]);
  const [armDelete, setArmDelete] = useState<string | null>(null);
  const now = today();
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const deptOptions = useMemo(() => departmentNames(db), [db]);
  const currencies = useMemo(() => [...new Set(['EGP', 'USD', 'EUR', ...(db.rates || []).map((r) => r.code)])], [db.rates]);
  const branchName = (id?: string) => db.branches.find((b) => b.id === id)?.name || '—';
  const userOf = (id?: string) => db.users.find((u) => u.id === id);

  const list = emps
    .filter((e) => selectedBranch === 'all' || !e.branch_id || e.branch_id === selectedBranch)
    .filter((e) => deptF === 'all' || e.dept === deptF)
    .filter((e) => (statusF === 'all' ? true : statusF === 'current' ? e.status !== 'terminated' : (e.status || 'active') === statusF))
    .filter((e) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return [e.no, e.name, e.title, e.dept, e.national_id, e.mobile, e.email].some((v) => (v || '').toLowerCase().includes(q));
    })
    .sort((a, b) => a.no.localeCompare(b.no));

  const active = emps.filter((e) => e.status !== 'terminated');
  const payroll = active.reduce<Record<string, number>>((m, e) => {
    const c = e.currency || 'EGP';
    m[c] = (m[c] || 0) + monthlyGross(e);
    return m;
  }, {});
  const expiring = empdocs.filter((d) => d.expiry && d.expiry <= in30 && active.some((e) => e.id === d.emp_id));
  const noUser = active.filter((e) => !e.user_id).length;

  const docsOf = (empId: string) => empdocs.filter((d) => d.emp_id === empId).sort((a, b) => (a.expiry || '9').localeCompare(b.expiry || '9'));

  const openNew = () => {
    setF(blankEmp(defBranch));
    setDocs([]);
    setErrors([]);
    setEditing('new');
  };
  const openEdit = (e: Employee) => {
    setF({ ...blankEmp(defBranch), ...e });
    setDocs(docsOf(e.id).map((d) => ({ id: d.id, type: d.type, title: d.title, expiry: d.expiry || '' })));
    setErrors([]);
    setEditing(e.id);
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };
  const close = () => {
    setEditing(null);
    setErrors([]);
  };

  const onNationalId = (v: string) => {
    const digits = v.replace(/\D/g, '').slice(0, 14);
    const next: EmpForm = { ...f, national_id: digits };
    const parsed = (f.nationality || 'Egyptian') === 'Egyptian' ? parseEgyptianNationalId(digits) : null;
    if (parsed) {
      if (!f.dob) next.dob = parsed.dob;
      if (!f.gender) next.gender = parsed.gender;
    }
    setF(next);
  };

  const addDoc = () => {
    if (!docDraft.type) return;
    setDocs([...docs, { ...docDraft, title: docDraft.title.trim() || docDraft.type }]);
    setDocDraft({ type: docDraft.type, title: '', expiry: '' });
  };

  const save = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (toMinor(f.salary || '0') < 0 || toMinor(f.allowances || '0') < 0) return alert('Salary and allowances cannot be negative.');
    const clean: EmpForm = {
      ...f,
      name: f.name.trim(),
      title: f.title?.trim(),
      email: f.email?.trim() || undefined,
      national_id: f.national_id?.trim() || undefined,
      salary: f.salary ? fromMinor(toMinor(f.salary)) : '',
      allowances: f.allowances ? fromMinor(toMinor(f.allowances)) : '',
      user_id: f.user_id || undefined,
      end_date: f.status === 'terminated' ? f.end_date || today() : undefined,
    };
    const errs = validateEmployee(db, clean, editing === 'new' ? undefined : editing || undefined);
    if (errs.length) {
      setErrors(errs);
      return;
    }
    const next: ShipERPDatabase = { ...db, seq: { ...(db.seq || {}) } };
    let emp: Employee;
    if (editing === 'new') {
      emp = { ...(clean as Employee), id: uid(), no: seq(next, 'EMP', getBranchCode(db, clean.branch_id || defBranch)), created_at: nowIso(), created_by: user.email };
      next.emps = [emp, ...emps];
    } else {
      const old = emps.find((e) => e.id === editing)!;
      emp = { ...old, ...(clean as Employee), id: old.id, no: old.no, updated_at: nowIso(), updated_by: user.email };
      next.emps = emps.map((e) => (e.id === old.id ? emp : e));
      // keep custody / commission names in step with the record
      if (old.name !== emp.name) {
        next.custodies = (db.custodies || []).map((c) => (c.emp_id === emp.id ? { ...c, emp_name: emp.name } : c));
        next.commissions = (db.commissions || []).map((c) => (c.emp_id === emp.id ? { ...c, emp_name: emp.name } : c));
        next.kpis = (db.kpis || []).map((k) => (k.emp_id === emp.id ? { ...k, emp_name: emp.name } : k));
      }
    }
    const keep = new Set(docs.filter((d) => d.id).map((d) => d.id));
    const others = empdocs.filter((d) => d.emp_id !== emp.id || keep.has(d.id));
    const updated = others.map((d) => {
      const dd = docs.find((x) => x.id === d.id);
      return dd ? { ...d, type: dd.type, title: dd.title, expiry: dd.expiry || undefined } : d;
    });
    const added: EmployeeDoc[] = docs.filter((d) => !d.id).map((d) => ({ id: uid(), emp_id: emp.id, type: d.type, title: d.title, expiry: d.expiry || undefined, created_at: nowIso(), created_by: user.email }));
    next.empdocs = [...added, ...updated];
    logAudit(next, editing === 'new' ? 'hr.employee_added' : 'hr.employee_updated', `${emp.no} ${emp.name} (${emp.title}, ${emp.dept})`, user.email);
    onSaveDb(next);
    onNotify?.(editing === 'new' ? `Employee ${emp.name} added as ${emp.no}.` : `${emp.no} ${emp.name} saved.`);
    close();
  };

  const remove = (e: Employee) => {
    const blockers = employeeDeleteBlockers(db, e.id);
    if (blockers.length) {
      onNotify?.(`${e.name} has ${blockers.join(', ')}. Set the status to "Left / terminated" instead of deleting.`);
      setArmDelete(null);
      return;
    }
    if (armDelete !== e.id) {
      setArmDelete(e.id);
      return;
    }
    const next: ShipERPDatabase = {
      ...db,
      emps: emps.filter((x) => x.id !== e.id),
      empdocs: empdocs.filter((d) => d.emp_id !== e.id),
      kpis: (db.kpis || []).filter((k) => k.emp_id !== e.id),
    };
    logAudit(next, 'hr.employee_deleted', `${e.no} ${e.name}`, user.email);
    onSaveDb(next);
    onNotify?.(`${e.no} ${e.name} deleted.`);
    setArmDelete(null);
  };

  const set = (k: keyof EmpForm) => (ev: { target: { value: string } }) => setF({ ...f, [k]: ev.target.value });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Active employees" value={active.length} sub={`${emps.length - active.length} left`} />
        <Stat label="Monthly gross payroll" value={Object.entries(payroll).map(([c, v]) => `${c} ${fromMinor(v)}`).join(' · ') || '—'} sub="Basic + allowances, active staff" />
        <Stat label="Documents expiring ≤ 30 days" value={expiring.length} tone={expiring.length ? 'text-[var(--rd)]' : undefined} sub="Port permits, passports, licences" />
        <Stat label="Without a user account" value={noUser} sub="Needed for KPI counts" />
      </div>

      {editing && canEdit && (
        <form onSubmit={save} className={`${cardCls} space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">{editing === 'new' ? 'New employee' : `Edit ${f.no} ${f.name}`}</h3>
            <button type="button" onClick={close} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button>
          </div>
          {errors.length > 0 && (
            <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500 space-y-0.5">
              {errors.map((e) => <div key={e}>{e}</div>)}
            </div>
          )}
          <Section title="Personal">
            <label className={`${labelCls} lg:col-span-2`}>Full name *<input className={inputCls} value={f.name} onChange={set('name')} placeholder="e.g. Ahmed Mahmoud Ali" required /></label>
            <label className={labelCls}>Nationality<input className={inputCls} value={f.nationality || ''} onChange={set('nationality')} /></label>
            <label className={labelCls}>National ID / passport no.<input className={`${inputCls} font-mono`} value={f.national_id || ''} onChange={(e) => ((f.nationality || 'Egyptian') === 'Egyptian' ? onNationalId(e.target.value) : setF({ ...f, national_id: e.target.value }))} placeholder={(f.nationality || 'Egyptian') === 'Egyptian' ? '14 digits' : ''} /></label>
            <label className={labelCls}>Date of birth<DateInput className={inputCls} value={f.dob || ''} onChange={set('dob')} /></label>
            <label className={labelCls}>Gender<select className={inputCls} value={f.gender || ''} onChange={set('gender')}><option value="">—</option><option>Male</option><option>Female</option></select></label>
            <label className={labelCls}>Marital status<select className={inputCls} value={f.marital || ''} onChange={set('marital')}><option value="">—</option><option>Single</option><option>Married</option><option>Divorced</option><option>Widowed</option></select></label>
          </Section>
          <Section title="Contact">
            <label className={labelCls}>Mobile<input className={inputCls} value={f.mobile || ''} onChange={set('mobile')} placeholder="+20 1xx xxx xxxx" /></label>
            <label className={labelCls}>Work email<input type="email" className={inputCls} value={f.email || ''} onChange={set('email')} /></label>
            <label className={labelCls}>Emergency contact<input className={inputCls} value={f.emergency_name || ''} onChange={set('emergency_name')} /></label>
            <label className={labelCls}>Emergency phone<input className={inputCls} value={f.emergency_phone || ''} onChange={set('emergency_phone')} /></label>
            <label className={`${labelCls} sm:col-span-2 lg:col-span-4`}>Address<input className={inputCls} value={f.address || ''} onChange={set('address')} /></label>
          </Section>
          <Section title="Employment">
            <label className={labelCls}>Employee code<input className={`${inputCls} font-mono`} value={f.no || 'Assigned on save'} disabled /></label>
            <label className={labelCls}>Department *<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'departments' }} className={inputCls} value={f.dept || ''} onChange={(v) => set('dept')({ target: { value: v } })}>{deptOptions.map((d) => <option key={d}>{d}</option>)}</QuickSelect></label>
            <label className={labelCls}>Job title *<input className={inputCls} value={f.title || ''} onChange={set('title')} placeholder="e.g. Documentation officer" list="hr-titles" /></label>
            <label className={labelCls}>Branch<select className={inputCls} value={f.branch_id || ''} onChange={set('branch_id')}>{branches.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select></label>
            <label className={labelCls}>Reports to<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'employees' }} className={inputCls} value={f.manager || ''} onChange={(v) => set('manager')({ target: { value: v } })}><option value="">—</option>{emps.filter((e) => e.id !== editing && e.status !== 'terminated').map((e) => <option key={e.id} value={e.id}>{e.no} {e.name}</option>)}</QuickSelect></label>
            <label className={labelCls}>Hire date *<DateInput className={inputCls} value={f.hire_date || ''} onChange={set('hire_date')} /></label>
            <label className={labelCls}>Employment type<select className={inputCls} value={f.emp_type || ''} onChange={set('emp_type')}>{EMP_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className={labelCls}>Contract end<DateInput className={inputCls} value={f.contract_end || ''} onChange={set('contract_end')} /></label>
            <label className={labelCls}>Status<select className={inputCls} value={f.status || 'active'} onChange={set('status')}>{EMP_STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
            {f.status === 'terminated' && <label className={labelCls}>Leaving date<DateInput className={inputCls} value={f.end_date || ''} onChange={set('end_date')} /></label>}
            <label className={`${labelCls} lg:col-span-2`}>Linked ShipERP user<select className={inputCls} value={f.user_id || ''} onChange={set('user_id')}><option value="">No system access</option>{db.users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email}, {u.role})</option>)}</select></label>
            <datalist id="hr-titles">
              {['Operations executive', 'Operations manager', 'Documentation officer', 'Customs clearance officer', 'Sales executive', 'Key account manager', 'Customer service officer', 'Equipment controller', 'Accountant', 'Chief accountant', 'Treasury officer', 'Branch manager', 'General manager'].map((t) => <option key={t} value={t} />)}
            </datalist>
          </Section>
          <Section title="Pay & statutory">
            <label className={labelCls}>Basic salary / month<input type="number" step="0.01" min="0" className={`${inputCls} font-mono`} value={f.salary || ''} onChange={set('salary')} /></label>
            <label className={labelCls}>Allowances / month<input type="number" step="0.01" min="0" className={`${inputCls} font-mono`} value={f.allowances || ''} onChange={set('allowances')} placeholder="Transport, housing, mobile" /></label>
            <label className={labelCls}>Currency<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} className={inputCls} value={f.currency || 'EGP'} onChange={(v) => set('currency')({ target: { value: v } })}>{currencies.map((c) => <option key={c}>{c}</option>)}</QuickSelect></label>
            <label className={labelCls}>Paid by<select className={inputCls} value={f.pay_method || 'bank'} onChange={set('pay_method')}><option value="bank">Bank transfer</option><option value="cash">Cash</option></select></label>
            <label className={labelCls}>Bank<input className={inputCls} value={f.bank_name || ''} onChange={set('bank_name')} /></label>
            <label className={labelCls}>Account no. / IBAN<input className={`${inputCls} font-mono`} value={f.iban || ''} onChange={set('iban')} placeholder="EG.." /></label>
            <label className={labelCls}>Social insurance no.<input className={`${inputCls} font-mono`} value={f.ins_no || ''} onChange={set('ins_no')} /></label>
            <label className={labelCls}>Tax registration no.<input className={`${inputCls} font-mono`} value={f.tax_no || ''} onChange={set('tax_no')} /></label>
          </Section>
          <fieldset className="border border-[var(--ln)] rounded-xl p-4 space-y-3">
            <legend className="px-2 text-[11px] font-bold uppercase text-[var(--ac)]">Documents & expiry tracking</legend>
            {docs.length > 0 && (
              <table className="w-full text-xs">
                <thead><tr className="text-[var(--mut)] text-left"><th className="py-1">Type</th><th>Number / title</th><th>Expiry</th><th></th></tr></thead>
                <tbody>
                  {docs.map((d, i) => (
                    <tr key={d.id || `n${i}`} className="border-t border-[var(--ln)]">
                      <td className="py-1.5">{d.type}</td>
                      <td>{d.title}</td>
                      <td>{d.expiry ? <span className={d.expiry < now ? 'text-[var(--rd)] font-bold' : d.expiry <= in30 ? 'text-amber-500 font-bold' : ''}>{fmtDate(d.expiry)}</span> : '—'}</td>
                      <td className="text-right"><button type="button" onClick={() => setDocs(docs.filter((_, j) => j !== i))} className="text-[var(--rd)]" title="Remove"><Trash2 className="w-3.5 h-3.5" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
              <label className={labelCls}>Type<select className={inputCls} value={docDraft.type} onChange={(e) => setDocDraft({ ...docDraft, type: e.target.value })}>{EMP_DOC_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
              <label className={labelCls}>Number / title<input className={inputCls} value={docDraft.title} onChange={(e) => setDocDraft({ ...docDraft, title: e.target.value })} /></label>
              <label className={labelCls}>Expiry<DateInput className={inputCls} value={docDraft.expiry} onChange={(e) => setDocDraft({ ...docDraft, expiry: e.target.value })} /></label>
              <button type="button" onClick={addDoc} className={btnGhost}><Plus className="w-3.5 h-3.5 inline" /> Add document</button>
            </div>
          </fieldset>
          <label className={`${labelCls} block`}>Notes<textarea className={inputCls} rows={2} value={f.notes || ''} onChange={set('notes')} /></label>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={close} className={btnGhost}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editing === 'new' ? 'Add employee' : 'Save changes'}</button>
          </div>
        </form>
      )}

      <div className={`${cardCls} space-y-4`}>
        <div className="flex flex-wrap items-end gap-2 justify-between">
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2"><Briefcase className="w-5 h-5 text-[var(--ac)]" /> Employees</h3>
          <div className="flex flex-wrap gap-2 items-center">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--mut)]" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Code, name, ID, mobile" className="pl-8 pr-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]" />
            </div>
            <select value={deptF} onChange={(e) => setDeptF(e.target.value)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]"><option value="all">All departments</option>{deptOptions.map((d) => <option key={d}>{d}</option>)}</select>
            <select value={statusF} onChange={(e) => setStatusF(e.target.value)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]"><option value="current">Current staff</option><option value="all">All</option>{EMP_STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
            {canEdit && <button type="button" onClick={openNew} className={btnPrimary}><Plus className="w-3.5 h-3.5 inline" /> New employee</button>}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className={thCls}>Code</th><th className={thCls}>Employee</th><th className={thCls}>Job title / dept</th><th className={thCls}>Branch</th><th className={thCls}>Hired</th><th className={thCls}>Contact</th><th className={`${thCls} text-right`}>Gross / month</th><th className={thCls}>Documents</th><th className={thCls}>User</th><th className={thCls}>Status</th><th className={thCls}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {list.length === 0 && <tr><td colSpan={11} className="py-6 text-center text-[var(--mut)] italic">No employees match. {canEdit && 'Use "New employee" to add one.'}</td></tr>}
              {list.map((e) => {
                const ds = docsOf(e.id);
                const next = ds.find((d) => d.expiry);
                const expired = ds.filter((d) => d.expiry && d.expiry < now).length;
                const soon = ds.filter((d) => d.expiry && d.expiry >= now && d.expiry <= in30).length;
                const u = userOf(e.user_id);
                return (
                  <tr key={e.id} className="align-top">
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)] whitespace-nowrap">{e.no}</td>
                    <td className="py-2.5 px-3"><div className="font-semibold text-[var(--ink)]">{e.name}</div>{e.national_id && <div className="text-[10px] text-[var(--mut)] font-mono">ID {e.national_id}</div>}</td>
                    <td className="py-2.5 px-3"><div>{e.title || '—'}</div><div className="text-[10px] text-[var(--mut)]">{e.dept}</div></td>
                    <td className="py-2.5 px-3">{branchName(e.branch_id)}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{fmtDateOr(e.hire_date)}{e.hire_date && e.hire_date > now && <div className="text-[10px] text-amber-500 font-bold">Not started yet</div>}{e.contract_end && <div className="text-[10px] text-[var(--mut)]">to {fmtDate(e.contract_end)}</div>}</td>
                    <td className="py-2.5 px-3"><div>{e.mobile || '—'}</div><div className="text-[10px] text-[var(--mut)]">{e.email}</div></td>
                    <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">{monthlyGross(e) ? `${e.currency || 'EGP'} ${fromMinor(monthlyGross(e))}` : '—'}</td>
                    <td className="py-2.5 px-3">
                      {ds.length === 0 ? '—' : <div>{ds.length} on file</div>}
                      {expired > 0 && <div className="text-[10px] text-[var(--rd)] font-bold flex items-center gap-0.5"><AlertTriangle className="w-3 h-3" /> {expired} expired</div>}
                      {soon > 0 && <div className="text-[10px] text-amber-500 font-bold">{soon} expiring ≤ 30 days</div>}
                      {!expired && !soon && next && <div className="text-[10px] text-[var(--mut)]">next {fmtDate(next.expiry)}</div>}
                    </td>
                    <td className="py-2.5 px-3">{u ? <span title={u.email}>{u.name}</span> : <span className="text-[var(--mut)]">—</span>}</td>
                    <td className="py-2.5 px-3"><Badge tone={statusTone(e.status)}>{statusLabel(e.status)}</Badge></td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right">
                      {canEdit && (
                        <>
                          <button type="button" onClick={() => openEdit(e)} className="text-[var(--ac)] mr-2" title="Edit"><Edit3 className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={() => remove(e)} className={armDelete === e.id ? 'text-white bg-[var(--rd)] rounded px-1.5 py-0.5 text-[10px] font-bold' : 'text-[var(--rd)]'} title="Delete">
                            {armDelete === e.id ? 'Confirm delete' : <Trash2 className="w-3.5 h-3.5" />}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-[var(--mut)] m-0">An employee with custodies, commissions or ledger postings cannot be deleted; set the status to "Left / terminated" to keep the history. Link each employee to their ShipERP user so KPIs such as bookings, TEU and B/Ls can be counted from the system.</p>
      </div>
    </div>
  );
};

/* ===================================================================== KPIs */

type KpiForm = Omit<KpiRecord, 'id' | 'created_at'>;
const blankKpi = (): KpiForm => ({
  name: '',
  metric: '',
  category: '',
  owner_kind: 'employee',
  emp_id: '',
  dept: 'Operations',
  period_type: 'month',
  period: currentPeriod('month'),
  direction: 'higher',
  target: '',
  actual: '',
  unit: 'count',
  weight: '20',
  notes: '',
});

const PeriodInput: React.FC<{ type: KpiRecord['period_type']; value: string; onChange: (v: string) => void }> = ({ type, value, onChange }) => {
  if (type === 'month') return <input type="month" className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} />;
  const year = (value.match(/^\d{4}/) || [String(new Date().getFullYear())])[0];
  if (type === 'year') return <input type="number" min="2000" max="2100" className={inputCls} value={year} onChange={(e) => onChange(e.target.value)} />;
  const q = (value.match(/Q([1-4])$/) || ['', '1'])[1];
  return (
    <div className="flex gap-1">
      <input type="number" min="2000" max="2100" className={inputCls} value={year} onChange={(e) => onChange(`${e.target.value}-Q${q}`)} />
      <select className={inputCls} value={q} onChange={(e) => onChange(`${year}-Q${e.target.value}`)}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>Q{n}</option>)}</select>
    </div>
  );
};

const scoreCls = (s: number | null) => (s === null ? 'text-[var(--mut)]' : s >= 90 ? 'text-[var(--ok)]' : s >= 75 ? 'text-amber-500' : 'text-[var(--rd)]');

const KpiPanel: React.FC<HrViewProps> = ({ db, user, onSaveDb, onNotify }) => {
  const canEdit = canEditHr(user);
  const kpis = db.kpis || [];
  const emps = (db.emps || []).filter((e) => e.status !== 'terminated');
  const depts = useMemo(() => departmentNames(db), [db]);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [f, setF] = useState<KpiForm>(blankKpi());
  const [errors, setErrors] = useState<string[]>([]);
  const [periodF, setPeriodF] = useState('all');
  const [ownerF, setOwnerF] = useState('all');
  const [search, setSearch] = useState('');
  const [armDelete, setArmDelete] = useState<string | null>(null);

  const periods = [...new Set(kpis.map((k) => k.period))].sort().reverse();
  const ownerKey = (k: Pick<KpiRecord, 'owner_kind' | 'emp_id' | 'dept'>) => (k.owner_kind === 'employee' ? `e:${k.emp_id}` : `d:${k.dept}`);
  const owners = [...new Map(kpis.map((k) => [ownerKey(k), k.owner_kind === 'employee' ? k.emp_name || '—' : `${k.dept} (dept)`])).entries()];
  const list = kpis
    .filter((k) => periodF === 'all' || k.period === periodF)
    .filter((k) => ownerF === 'all' || ownerKey(k) === ownerF)
    .filter((k) => !search.trim() || `${k.name} ${k.category} ${k.notes}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => b.period.localeCompare(a.period) || ownerKey(a).localeCompare(ownerKey(b)) || a.name.localeCompare(b.name));
  const cards = scorecards(list);
  const tpl = KPI_TEMPLATES.find((t) => t.key === f.metric);

  const applyTemplate = (key: string) => {
    const t = KPI_TEMPLATES.find((x) => x.key === key);
    if (!t) return setF({ ...f, metric: '' });
    setF({ ...f, metric: t.key, name: t.name, category: t.category, unit: t.unit, direction: t.direction, dept: f.owner_kind === 'department' ? t.dept : f.dept });
  };

  const suggest = () => {
    const v = suggestKpiActual(db, f);
    if (v === null) onNotify?.('Nothing to count: link the employee (or the department staff) to a ShipERP user under Employees.');
    else {
      setF({ ...f, actual: String(v) });
      onNotify?.(`Counted ${v} ${f.unit} from ShipERP for ${periodLabel(f.period)}.`);
    }
  };

  const openNew = () => {
    setF({ ...blankKpi(), emp_id: emps[0]?.id || '' });
    setErrors([]);
    setEditing('new');
  };
  const openEdit = (k: KpiRecord) => {
    const { id: _id, created_at: _c, ...rest } = k;
    setF({ ...blankKpi(), ...rest });
    setErrors([]);
    setEditing(k.id);
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };
  const duplicateNext = (k: KpiRecord) => {
    const { id: _id, created_at: _c, ...rest } = k;
    setF({ ...blankKpi(), ...rest, actual: '', notes: '', period: currentPeriod(k.period_type) });
    setErrors([]);
    setEditing('new');
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const save = (ev: React.FormEvent) => {
    ev.preventDefault();
    const emp = (db.emps || []).find((e) => e.id === f.emp_id);
    const clean: KpiForm = {
      ...f,
      name: f.name.trim(),
      emp_id: f.owner_kind === 'employee' ? f.emp_id : undefined,
      emp_name: f.owner_kind === 'employee' ? emp?.name : undefined,
      dept: f.owner_kind === 'department' ? f.dept : emp?.dept,
      metric: f.metric || undefined,
      notes: f.notes?.trim() || undefined,
    };
    const errs = validateKpi(clean);
    if (errs.length) return setErrors(errs);
    const now = nowIso();
    const next: ShipERPDatabase = { ...db };
    if (editing === 'new') {
      next.kpis = [{ ...clean, id: uid(), created_at: now, created_by: user.email }, ...kpis];
    } else {
      next.kpis = kpis.map((k) => (k.id === editing ? { ...k, ...clean, updated_at: now, updated_by: user.email } : k));
    }
    logAudit(next, editing === 'new' ? 'hr.kpi_added' : 'hr.kpi_updated', `${clean.name} · ${clean.owner_kind === 'employee' ? clean.emp_name : clean.dept} · ${clean.period}`, user.email);
    onSaveDb(next);
    onNotify?.(`KPI "${clean.name}" saved.`);
    setEditing(null);
  };

  const remove = (k: KpiRecord) => {
    if (armDelete !== k.id) return setArmDelete(k.id);
    const next: ShipERPDatabase = { ...db, kpis: kpis.filter((x) => x.id !== k.id) };
    logAudit(next, 'hr.kpi_deleted', `${k.name} · ${k.period}`, user.email);
    onSaveDb(next);
    onNotify?.(`KPI "${k.name}" deleted.`);
    setArmDelete(null);
  };

  const preview = kpiScore(f);

  return (
    <div className="space-y-6">
      {editing && canEdit && (
        <form onSubmit={save} className={`${cardCls} space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">{editing === 'new' ? 'New KPI' : 'Edit KPI'}</h3>
            <button type="button" onClick={() => setEditing(null)} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button>
          </div>
          {errors.length > 0 && <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500">{errors.map((e) => <div key={e}>{e}</div>)}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className={`${labelCls} lg:col-span-2`}>Start from a shipping-line KPI
              <select className={inputCls} value={f.metric || ''} onChange={(e) => applyTemplate(e.target.value)}>
                <option value="">Custom KPI</option>
                {[...new Set(KPI_TEMPLATES.map((t) => t.category))].map((c) => (
                  <optgroup key={c} label={c}>{KPI_TEMPLATES.filter((t) => t.category === c).map((t) => <option key={t.key} value={t.key}>{t.name}{t.auto ? ' (auto count)' : ''}</option>)}</optgroup>
                ))}
              </select>
              {tpl && <span className="block mt-1 text-[10px] font-normal">{tpl.hint}</span>}
            </label>
            <label className={`${labelCls} lg:col-span-2`}>KPI name *<input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
            <label className={labelCls}>Owner
              <select className={inputCls} value={f.owner_kind} onChange={(e) => setF({ ...f, owner_kind: e.target.value as KpiForm['owner_kind'] })}><option value="employee">Employee</option><option value="department">Department</option></select>
            </label>
            {f.owner_kind === 'employee' ? (
              <label className={labelCls}>Employee *<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'employees' }} className={inputCls} value={f.emp_id || ''} onChange={(qv) => setF({ ...f, emp_id: qv })}><option value="">Select…</option>{emps.map((e) => <option key={e.id} value={e.id}>{e.no} {e.name} · {e.dept}</option>)}</QuickSelect></label>
            ) : (
              <label className={labelCls}>Department *<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'departments' }} className={inputCls} value={f.dept || ''} onChange={(qv) => setF({ ...f, dept: qv })}>{depts.map((d) => <option key={d}>{d}</option>)}</QuickSelect></label>
            )}
            <label className={labelCls}>Period type<select className={inputCls} value={f.period_type} onChange={(e) => { const t = e.target.value as KpiForm['period_type']; setF({ ...f, period_type: t, period: currentPeriod(t) }); }}>{PERIOD_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
            <label className={labelCls}>Period *<PeriodInput type={f.period_type} value={f.period} onChange={(v) => setF({ ...f, period: v })} /></label>
            <label className={labelCls}>Target *<input type="number" step="any" className={`${inputCls} font-mono`} value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></label>
            <label className={labelCls}>Actual
              <div className="flex gap-1">
                <input type="number" step="any" className={`${inputCls} font-mono`} value={f.actual} onChange={(e) => setF({ ...f, actual: e.target.value })} />
                {tpl?.auto && <button type="button" onClick={suggest} className={`${btnGhost} mt-1 whitespace-nowrap`} title="Count from ShipERP records">Count</button>}
              </div>
            </label>
            <label className={labelCls}>Unit<select className={inputCls} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>{[...new Set([...KPI_UNITS, f.unit])].map((u) => <option key={u}>{u}</option>)}</select></label>
            <label className={labelCls}>Direction<select className={inputCls} value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value as KpiForm['direction'] })}><option value="higher">Higher is better</option><option value="lower">Lower is better (e.g. DSO, delays)</option></select></label>
            <label className={labelCls}>Weight %<input type="number" min="0" max="100" step="any" className={`${inputCls} font-mono`} value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} /></label>
            <div className={labelCls}>Score
              <div className={`mt-1 py-2 text-lg font-black ${scoreCls(preview)}`}>{preview === null ? '—' : `${preview}%`} <span className="text-[10px] font-semibold">{scoreBand(preview).label}</span></div>
            </div>
            <label className={`${labelCls} sm:col-span-2 lg:col-span-4`}>Notes<input className={inputCls} value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Evidence, comments, action plan" /></label>
          </div>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setEditing(null)} className={btnGhost}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editing === 'new' ? 'Add KPI' : 'Save changes'}</button>
          </div>
        </form>
      )}

      <div className={`${cardCls} space-y-3`}>
        <h3 className="text-base font-bold text-[var(--ink)] m-0">Scorecards</h3>
        <p className="text-[10px] text-[var(--mut)] m-0">Weighted average of each owner's KPIs in the period. Score = actual ÷ target (target ÷ actual when lower is better), capped at 150%. 100%+ exceeds, 90%+ meets, 75%+ partly meets.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Owner</th><th className={thCls}>Period</th><th className={`${thCls} text-center`}>KPIs</th><th className={`${thCls} text-right`}>Weight</th><th className={`${thCls} text-right`}>Weighted score</th><th className={thCls}>Rating</th></tr></thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {cards.length === 0 && <tr><td colSpan={6} className="py-4 text-center text-[var(--mut)] italic">No KPIs yet.</td></tr>}
              {cards.map((c) => (
                <tr key={c.key}>
                  <td className="py-2 px-3 font-semibold">{c.owner}{c.owner_kind === 'department' && <span className="text-[10px] text-[var(--mut)]"> (dept)</span>}</td>
                  <td className="py-2 px-3">{periodLabel(c.period)}</td>
                  <td className="py-2 px-3 text-center">{c.count}</td>
                  <td className="py-2 px-3 text-right font-mono">{c.weight}%</td>
                  <td className={`py-2 px-3 text-right font-mono font-bold ${scoreCls(c.score)}`}>{c.score === null ? '—' : `${c.score}%`}</td>
                  <td className="py-2 px-3"><Badge tone={scoreBand(c.score).tone}>{scoreBand(c.score).label}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={`${cardCls} space-y-4`}>
        <div className="flex flex-wrap items-end gap-2 justify-between">
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2"><Target className="w-5 h-5 text-[var(--ac)]" /> KPIs</h3>
          <div className="flex flex-wrap gap-2 items-center">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search KPI" className="px-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]" />
            <select value={periodF} onChange={(e) => setPeriodF(e.target.value)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]"><option value="all">All periods</option>{periods.map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}</select>
            <select value={ownerF} onChange={(e) => setOwnerF(e.target.value)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]"><option value="all">All owners</option>{owners.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            {canEdit && <button type="button" onClick={openNew} className={btnPrimary}><Plus className="w-3.5 h-3.5 inline" /> New KPI</button>}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>KPI</th><th className={thCls}>Owner</th><th className={thCls}>Period</th><th className={`${thCls} text-right`}>Target</th><th className={`${thCls} text-right`}>Actual</th><th className={thCls}>Unit</th><th className={`${thCls} text-right`}>Weight</th><th className={`${thCls} text-right`}>Score</th><th className={thCls}>Notes</th><th className={thCls}></th></tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {list.length === 0 && <tr><td colSpan={10} className="py-6 text-center text-[var(--mut)] italic">No KPIs. {canEdit && 'Use "New KPI" and pick one of the shipping-line templates.'}</td></tr>}
              {list.map((k) => {
                const s = kpiScore(k);
                return (
                  <tr key={k.id} className="align-top">
                    <td className="py-2 px-3"><div className="font-semibold text-[var(--ink)]">{k.name}</div><div className="text-[10px] text-[var(--mut)]">{k.category || 'Custom'} · {k.direction === 'lower' ? 'lower is better' : 'higher is better'}</div></td>
                    <td className="py-2 px-3">{k.owner_kind === 'employee' ? <><div>{k.emp_name}</div><div className="text-[10px] text-[var(--mut)]">{k.dept}</div></> : <><div>{k.dept}</div><div className="text-[10px] text-[var(--mut)]">Department</div></>}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{periodLabel(k.period)}</td>
                    <td className="py-2 px-3 text-right font-mono">{k.target}</td>
                    <td className="py-2 px-3 text-right font-mono">{k.actual || '—'}</td>
                    <td className="py-2 px-3">{k.unit}</td>
                    <td className="py-2 px-3 text-right font-mono">{k.weight}%</td>
                    <td className={`py-2 px-3 text-right font-mono font-bold ${scoreCls(s)}`}>{s === null ? '—' : `${s}%`}</td>
                    <td className="py-2 px-3 max-w-[220px] text-[var(--mut)]">{k.notes}</td>
                    <td className="py-2 px-3 whitespace-nowrap text-right">
                      {canEdit && (
                        <>
                          <button type="button" onClick={() => openEdit(k)} className="text-[var(--ac)] mr-2" title="Edit"><Edit3 className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={() => duplicateNext(k)} className="text-[var(--mut)] mr-2" title="Copy to the current period"><Plus className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={() => remove(k)} className={armDelete === k.id ? 'text-white bg-[var(--rd)] rounded px-1.5 py-0.5 text-[10px] font-bold' : 'text-[var(--rd)]'} title="Delete">{armDelete === k.id ? 'Confirm delete' : <Trash2 className="w-3.5 h-3.5" />}</button>
                        </>
                      )}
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

/* ===================================================================== Commissions */

type ComForm = { emp_id: string; period: string; date: string; basis: EmpCommission['basis']; value: string; base_amount: string; ref_id: string; booking_id: string; currency: string; notes: string };
const blankCom = (): ComForm => ({ emp_id: '', period: currentPeriod('month'), date: today(), basis: 'fixed', value: '', base_amount: '', ref_id: '', booking_id: '', currency: 'EGP', notes: '' });

const comTone = (s: EmpCommission['status']): 'warn' | 'info' | 'ok' => (s === 'paid' ? 'ok' : s === 'approved' ? 'info' : 'warn');

export const CommissionsPanel: React.FC<HrViewProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const canEdit = canEditHr(user);
  const payer = canPay(user);
  const coms = db.commissions || [];
  const emps = (db.emps || []).filter((e) => e.status !== 'terminated');
  const refs = (db.refs || []).slice().sort((a, b) => b.no.localeCompare(a.no));
  const money = (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group && a.active !== false);
  const currencies = useMemo(() => [...new Set(['EGP', 'USD', 'EUR', ...(db.rates || []).map((r) => r.code)])], [db.rates]);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [f, setF] = useState<ComForm>(blankCom());
  const [error, setError] = useState('');
  const [statusF, setStatusF] = useState<'all' | EmpCommission['status']>('all');
  const [empF, setEmpF] = useState('all');
  const [payId, setPayId] = useState<string | null>(null);
  const [pay, setPay] = useState({ date: today(), acct: money[0]?.id || '' });
  const [armDelete, setArmDelete] = useState<string | null>(null);

  const refBookings = f.ref_id ? (db.bookings || []).filter((b) => b.ref_id === f.ref_id || b.ref_id === refs.find((r) => r.id === f.ref_id)?.no) : [];
  const jno = (id?: string) => (db.journals || []).find((j) => j.id === id)?.no;
  const refNo = (id?: string) => refs.find((r) => r.id === id)?.no;
  const bkNo = (id?: string) => (db.bookings || []).find((b) => b.id === id)?.no;

  const preview = useMemo(() => {
    try {
      if (!f.value) return null;
      return calcCommission(db, { ...f, ref_id: f.ref_id || undefined, booking_id: f.booking_id || undefined });
    } catch (e) {
      return { error: errMsg(e) };
    }
  }, [db, f]);

  const list = coms
    .filter((c) => statusF === 'all' || c.status === statusF)
    .filter((c) => empF === 'all' || c.emp_id === empF)
    .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
  const outstanding = commissionOutstanding(db).filter((r) => r.accrued || r.approved);

  const run = (fn: () => void) => {
    setError('');
    try {
      fn();
    } catch (e) {
      setError(errMsg(e));
      onNotify?.(errMsg(e));
    }
  };

  const openNew = () => {
    setF({ ...blankCom(), emp_id: emps.find((e) => /sales/i.test(e.dept || ''))?.id || emps[0]?.id || '' });
    setError('');
    setEditing('new');
  };
  const openEdit = (c: EmpCommission) => {
    setF({ emp_id: c.emp_id, period: c.period, date: c.date, basis: c.basis, value: c.value, base_amount: c.ref_id ? '' : c.base_amount || '', ref_id: c.ref_id || '', booking_id: c.booking_id || '', currency: c.currency, notes: c.notes || '' });
    setError('');
    setEditing(c.id);
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const save = (ev: React.FormEvent) => {
    ev.preventDefault();
    run(() => {
      const { db: next, commission } = saveCommission(
        db,
        { ...f, ref_id: f.ref_id || undefined, booking_id: f.booking_id || undefined, base_amount: f.base_amount || undefined, branch_id: selectedBranch === 'all' ? undefined : selectedBranch },
        user.email,
        editing === 'new' ? undefined : editing || undefined
      );
      logAudit(next, editing === 'new' ? 'hr.commission_added' : 'hr.commission_updated', `${commission.no} ${commission.emp_name} ${commission.currency} ${commission.amount}`, user.email);
      onSaveDb(next);
      onNotify?.(`${commission.no} accrued: ${commission.currency} ${commission.amount} for ${commission.emp_name}.`);
      setEditing(null);
    });
  };

  const doApprove = (c: EmpCommission, yes: boolean) =>
    run(() => {
      const next = approveCommission(db, c.id, user.email, yes);
      logAudit(next, yes ? 'hr.commission_approved' : 'hr.commission_unapproved', c.no, user.email);
      onSaveDb(next);
    });
  const doPay = (c: EmpCommission) =>
    run(() => {
      const next = payCommission(db, c.id, pay, user.email);
      onSaveDb(next);
      onNotify?.(`${c.no} paid to ${c.emp_name}.`);
      setPayId(null);
    });
  const doUnpay = (c: EmpCommission) =>
    run(() => {
      onSaveDb(unpayCommission(db, c.id, 'Payment undone', user.email));
      onNotify?.(`Payment of ${c.no} reversed.`);
    });
  const doDelete = (c: EmpCommission) => {
    if (armDelete !== c.id) return setArmDelete(c.id);
    run(() => {
      const next = deleteCommission(db, c.id, user.email);
      logAudit(next, 'hr.commission_deleted', c.no, user.email);
      onSaveDb(next);
      onNotify?.(`${c.no} deleted and its accrual reversed.`);
    });
    setArmDelete(null);
  };

  const editingPaid = editing && editing !== 'new' && coms.find((c) => c.id === editing)?.status === 'paid';

  return (
    <div className="space-y-6">
      {error && !editing && <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500">{error}</div>}
      {editing && canEdit && !editingPaid && (
        <form onSubmit={save} className={`${cardCls} space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">{editing === 'new' ? 'New commission' : `Edit ${coms.find((c) => c.id === editing)?.no}`}</h3>
            <button type="button" onClick={() => setEditing(null)} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button>
          </div>
          {error && <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className={labelCls}>Employee *<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'employees' }} className={inputCls} value={f.emp_id} onChange={(qv) => setF({ ...f, emp_id: qv })}><option value="">Select…</option>{emps.map((e) => <option key={e.id} value={e.id}>{e.no} {e.name} · {e.dept}</option>)}</QuickSelect></label>
            <label className={labelCls}>Period *<input type="month" className={inputCls} value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} /></label>
            <label className={labelCls}>Accrual date *<DateInput className={inputCls} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
            <label className={labelCls}>Basis<select className={inputCls} value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value as ComForm['basis'] })}>{Object.entries(COMMISSION_BASIS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className={labelCls}>{f.basis === 'fixed' ? 'Amount *' : 'Rate % *'}<input type="number" step="0.01" min="0" className={`${inputCls} font-mono`} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></label>
            {(f.basis === 'fixed' || !f.ref_id) && <label className={labelCls}>Currency<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} className={inputCls} value={f.currency} onChange={(qv) => setF({ ...f, currency: qv })}>{currencies.map((c) => <option key={c}>{c}</option>)}</QuickSelect></label>}
            <label className={labelCls}>Reference (optional)<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'references' }} className={inputCls} value={f.ref_id} onChange={(qv) => setF({ ...f, ref_id: qv, booking_id: '' })}><option value="">No reference</option>{refs.map((r) => <option key={r.id} value={r.id}>{r.no} · {r.name} · {r.customer}</option>)}</QuickSelect></label>
            {f.ref_id && <label className={labelCls}>Booking (optional)<select className={inputCls} value={f.booking_id} onChange={(e) => setF({ ...f, booking_id: e.target.value })}><option value="">Whole reference</option>{refBookings.map((b) => <option key={b.id} value={b.id}>{b.no}</option>)}</select></label>}
            {f.basis !== 'fixed' && !f.ref_id && <label className={labelCls}>Base amount *<input type="number" step="0.01" min="0" className={`${inputCls} font-mono`} value={f.base_amount} onChange={(e) => setF({ ...f, base_amount: e.target.value })} placeholder="Freight / revenue / profit" /></label>}
            <label className={`${labelCls} sm:col-span-2`}>Notes<input className={inputCls} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
          </div>
          <div className="p-3 rounded-lg bg-[var(--ln)]/20 text-xs flex flex-wrap gap-x-6 gap-y-1">
            {preview && 'error' in preview ? (
              <span className="text-[var(--rd)]">{preview.error}</span>
            ) : preview ? (
              <>
                {preview.base && <span>Base: <b className="font-mono">{preview.currency} {preview.base}</b>{f.ref_id && ' (from the reference profit report)'}</span>}
                <span>Commission: <b className="font-mono text-[var(--ac)]">{preview.currency} {preview.amount}</b></span>
              </>
            ) : (
              <span className="text-[var(--mut)]">Enter the amount or rate to see the commission.</span>
            )}
          </div>
          <p className="text-[10px] text-[var(--mut)] m-0">
            Saving posts the accrual: Dr Sales & agency commissions / Cr Commissions payable (employee). With a reference, the amount is also deducted in that reference's profit report, so do not enter it again there or as a vendor bill. Editing re-posts the accrual and sends it back for approval.
          </p>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setEditing(null)} className={btnGhost}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editing === 'new' ? 'Accrue commission' : 'Save & re-post'}</button>
          </div>
        </form>
      )}

      {outstanding.length > 0 && (
        <div className={`${cardCls} space-y-3`}>
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2"><Wallet className="w-5 h-5 text-[var(--ac)]" /> Unpaid commissions by employee</h3>
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Employee</th><th className={thCls}>Currency</th><th className={`${thCls} text-right`}>Accrued</th><th className={`${thCls} text-right`}>Approved, to pay</th><th className={`${thCls} text-right`}>Paid to date</th></tr></thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {outstanding.map((r) => (
                <tr key={`${r.emp_id}|${r.currency}`}><td className="py-2 px-3 font-semibold">{r.emp_name}</td><td className="py-2 px-3 font-mono">{r.currency}</td><td className="py-2 px-3 text-right font-mono">{fromMinor(r.accrued)}</td><td className="py-2 px-3 text-right font-mono font-bold">{fromMinor(r.approved)}</td><td className="py-2 px-3 text-right font-mono text-[var(--mut)]">{fromMinor(r.paid)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className={`${cardCls} space-y-4`}>
        <div className="flex flex-wrap items-end gap-2 justify-between">
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2"><Percent className="w-5 h-5 text-[var(--ac)]" /> Commissions</h3>
          <div className="flex flex-wrap gap-2 items-center">
            <select value={statusF} onChange={(e) => setStatusF(e.target.value as typeof statusF)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]"><option value="all">All statuses</option>{Object.entries(COMMISSION_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select value={empF} onChange={(e) => setEmpF(e.target.value)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]"><option value="all">All employees</option>{(db.emps || []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
            {canEdit && <button type="button" onClick={openNew} className={btnPrimary} disabled={!emps.length}><Plus className="w-3.5 h-3.5 inline" /> New commission</button>}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>No.</th><th className={thCls}>Date</th><th className={thCls}>Employee</th><th className={thCls}>Period</th><th className={thCls}>Basis</th><th className={thCls}>Reference / booking</th><th className={`${thCls} text-right`}>Amount</th><th className={thCls}>Status</th><th className={thCls}>Ledger</th><th className={thCls}></th></tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {list.length === 0 && <tr><td colSpan={10} className="py-6 text-center text-[var(--mut)] italic">No commissions.</td></tr>}
              {list.map((c) => (
                <React.Fragment key={c.id}>
                  <tr className="align-top">
                    <td className="py-2 px-3 font-mono font-bold text-[var(--ac)] whitespace-nowrap">{c.no}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{fmtDate(c.date)}</td>
                    <td className="py-2 px-3 font-semibold">{c.emp_name}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{periodLabel(c.period)}</td>
                    <td className="py-2 px-3">{commissionBasisText(c)}{c.basis !== 'fixed' && c.base_amount && <div className="text-[10px] text-[var(--mut)]">base {c.currency} {c.base_amount}</div>}</td>
                    <td className="py-2 px-3">{c.ref_id ? <><div className="font-mono">{refNo(c.ref_id) || '—'}</div>{c.booking_id && <div className="text-[10px] text-[var(--mut)]">{bkNo(c.booking_id)}</div>}</> : '—'}</td>
                    <td className="py-2 px-3 text-right font-mono font-bold whitespace-nowrap">{c.currency} {c.amount}</td>
                    <td className="py-2 px-3"><Badge tone={comTone(c.status)}>{COMMISSION_STATUS_LABELS[c.status]}</Badge>{c.status === 'paid' && c.pay_date && <div className="text-[10px] text-[var(--mut)]">{fmtDate(c.pay_date)}</div>}</td>
                    <td className="py-2 px-3 font-mono text-[10px]"><div>{jno(c.accrual_journal_id)}</div>{c.pay_journal_id && <div>{jno(c.pay_journal_id)}</div>}</td>
                    <td className="py-2 px-3 whitespace-nowrap text-right space-x-2">
                      {canEdit && c.status !== 'paid' && <button type="button" onClick={() => openEdit(c)} className="text-[var(--ac)]" title="Edit"><Edit3 className="w-3.5 h-3.5 inline" /></button>}
                      {canEdit && c.status === 'accrued' && <button type="button" onClick={() => doApprove(c, true)} className={btnGhost} title="Approve for payment"><Check className="w-3 h-3 inline" /> Approve</button>}
                      {canEdit && c.status === 'approved' && <button type="button" onClick={() => doApprove(c, false)} className="text-[var(--mut)]" title="Back to accrued"><Undo2 className="w-3.5 h-3.5 inline" /></button>}
                      {payer && c.status === 'approved' && <button type="button" onClick={() => setPayId(payId === c.id ? null : c.id)} className={btnGhost}><Wallet className="w-3 h-3 inline" /> Pay</button>}
                      {payer && c.status === 'paid' && <button type="button" onClick={() => doUnpay(c)} className={btnGhost} title="Reverse the payment voucher"><Undo2 className="w-3 h-3 inline" /> Undo payment</button>}
                      {canEdit && c.status !== 'paid' && <button type="button" onClick={() => doDelete(c)} className={armDelete === c.id ? 'text-white bg-[var(--rd)] rounded px-1.5 py-0.5 text-[10px] font-bold' : 'text-[var(--rd)]'} title="Delete">{armDelete === c.id ? 'Confirm delete' : <Trash2 className="w-3.5 h-3.5 inline" />}</button>}
                    </td>
                  </tr>
                  {payId === c.id && (
                    <tr>
                      <td colSpan={10} className="px-3 pb-3">
                        <div className="p-3 rounded-lg border border-[var(--ln)] bg-[var(--ln)]/10 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                          <label className={labelCls}>Payment date<DateInput className={inputCls} value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></label>
                          <label className={`${labelCls} sm:col-span-2`}>Pay from (bank / cash)<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={[{ category: 'bank_accounts', initial: { type: 'cash' }, label: '+ Add new cash box…' }, { category: 'bank_accounts', initial: { type: 'bank' } }]} className={inputCls} value={pay.acct} onChange={(qv) => setPay({ ...pay, acct: qv })}><option value="">Select…</option>{money.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</QuickSelect></label>
                          <button type="button" onClick={() => doPay(c)} className={btnPrimary}>Post payment {c.currency} {c.amount}</button>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-[var(--mut)] m-0">Flow: accrue (posted to Commissions payable) → approve → pay from a bank or cash account in the same currency or EGP. Commissions linked to a reference appear in its profit report automatically; manage them here. HR can accrue and approve; admin or finance posts the payment.</p>
      </div>
    </div>
  );
};
