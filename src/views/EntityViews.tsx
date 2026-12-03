import React, { useState } from 'react';
import { ShipERPDatabase, User, Employee, EmployeeDoc, MasterGenericItem } from '../types/erp';
import {
  seq,
  getBranchCode,
  logAudit,
  uid,
  nowIso,
  PORTS_LIST,
  VESSELS_LIST,
  IMDG_CLASSES,
  VENDOR_TYPES,
} from '../services/db';
import { calculateKpiBonus, toMinor, fromMinor, convertToEgp } from '../utils/calculations';
import { StatementDoc } from '../components/documents/StatementDoc';
import {
  Users,
  Building,
  Briefcase,
  Plus,
  AlertTriangle,
  Edit3,
  Trash2,
  Printer,
  Search,
  BarChart3,
  UserPlus,
  FileText,
} from 'lucide-react';

interface EntityViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onPrintStatement?: (docElement: React.ReactNode) => void;
}

/* ----------------------------------------------------
   1. CLIENTS & AGENTS DIRECTORY + REPORTS VIEW
---------------------------------------------------- */
export const ClientsView: React.FC<EntityViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
  onPrintStatement,
}) => {
  const [activeTab, setActiveTab] = useState<'list' | 'create' | 'reports'>('list');
  const [listFilter, setListFilter] = useState<'all' | 'client' | 'agent'>('all');
  const [search, setSearch] = useState('');
  const [editingEntity, setEditingEntity] = useState<{ kind: 'client' | 'agent'; id: string } | null>(null);
  const [deleteArmKey, setDeleteArmKey] = useState<string | null>(null);

  // Create/Edit Client or Agent form state
  const [entityKind, setEntityKind] = useState<'client' | 'agent'>('client');
  const [name, setName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [taxNo, setTaxNo] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [accEmail, setAccEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('Egypt');
  const [city, setCity] = useState('Alexandria');
  const [creditType, setCreditType] = useState<'cash' | 'credit'>('credit');
  const [creditDays, setCreditDays] = useState('30');
  const [creditLimit, setCreditLimit] = useState('50000.00');
  const [currency, setCurrency] = useState('USD');
  const [commission, setCommission] = useState('5');

  // Reports state
  const [reportKind, setReportKind] = useState<'clients' | 'agents' | 'statement'>('clients');
  const [stmtTargetKind, setStmtTargetKind] = useState<'client' | 'agent'>('client');
  const [stmtEntityId, setStmtEntityId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));

  const clients = db.m.customers || [];
  const agents = db.m.agents || [];
  const rates = db.rates || [];
  const canWrite = user.role === 'admin' || user.role === 'finance' || user.role === 'ops';

  const resetForm = () => {
    setEditingEntity(null);
    setName('');
    setLegalName('');
    setTaxNo('');
    setContactPerson('');
    setEmail('');
    setAccEmail('');
    setPhone('');
    setCountry('Egypt');
    setCity('Alexandria');
    setCreditType('credit');
    setCreditDays('30');
    setCreditLimit('50000.00');
    setCurrency('USD');
    setCommission('5');
  };

  const handleEditStart = (kind: 'client' | 'agent', item: MasterGenericItem) => {
    setEditingEntity({ kind, id: item.id });
    setEntityKind(kind);
    setName(item.name || '');
    setLegalName(item.legal || '');
    setTaxNo(item.tax_no || '');
    setContactPerson(item.contact_person || '');
    setEmail(item.email || '');
    setAccEmail(item.acc_email || '');
    setPhone(item.phone || '');
    setCountry(item.country || 'Egypt');
    setCity(item.city || '');
    setCreditType(item.credit_type === 'cash' ? 'cash' : 'credit');
    setCreditDays(String(item.credit_days ?? '30'));
    setCreditLimit(String(item.credit_limit ?? '50000.00'));
    setCurrency(item.currency || 'USD');
    setCommission(String(item.commission ?? '5'));
    setActiveTab('create');
  };

  const handleSaveEntity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (entityKind === 'client') {
      const payload: MasterGenericItem = {
        id: editingEntity?.kind === 'client' ? editingEntity.id : uid(),
        name: name.trim(),
        legal: legalName.trim() || name.trim(),
        tax_no: taxNo.trim() || 'EG-TAX-REG',
        contact_person: contactPerson.trim(),
        email: email.trim(),
        acc_email: accEmail.trim(),
        phone: phone.trim(),
        country: country.trim(),
        city: city.trim(),
        credit_type: creditType,
        credit_days: creditType === 'credit' ? creditDays : '0',
        credit_limit: fromMinor(toMinor(creditLimit)),
        currency,
        created_at:
          editingEntity?.kind === 'client'
            ? clients.find((c) => c.id === editingEntity.id)?.created_at || nowIso()
            : nowIso(),
        created_by: user.email,
      };

      const nextClients =
        editingEntity?.kind === 'client'
          ? clients.map((c) => (c.id === editingEntity.id ? { ...c, ...payload } : c))
          : [payload, ...clients];

      logAudit(
        db,
        editingEntity ? 'clients.updated' : 'clients.added',
        payload.name,
        user.email
      );
      onSaveDb({ ...db, m: { ...db.m, customers: nextClients } });
      if (onNotify) onNotify(`Client ${payload.name} ${editingEntity ? 'updated' : 'created'}!`);
    } else {
      const payload: MasterGenericItem = {
        id: editingEntity?.kind === 'agent' ? editingEntity.id : uid(),
        name: name.trim(),
        tax_no: taxNo.trim() || 'AG-TAX-REG',
        contact_person: contactPerson.trim(),
        email: email.trim(),
        phone: phone.trim(),
        commission: commission || '5',
        credit_limit: fromMinor(toMinor(creditLimit)),
        currency,
        created_at:
          editingEntity?.kind === 'agent'
            ? agents.find((a) => a.id === editingEntity.id)?.created_at || nowIso()
            : nowIso(),
        created_by: user.email,
      };

      const nextAgents =
        editingEntity?.kind === 'agent'
          ? agents.map((a) => (a.id === editingEntity.id ? { ...a, ...payload } : a))
          : [payload, ...agents];

      logAudit(
        db,
        editingEntity ? 'agents.updated' : 'agents.added',
        payload.name,
        user.email
      );
      onSaveDb({ ...db, m: { ...db.m, agents: nextAgents } });
      if (onNotify) onNotify(`Agent ${payload.name} ${editingEntity ? 'updated' : 'created'}!`);
    }

    resetForm();
    setActiveTab('list');
  };

  const handleDelete = (kind: 'client' | 'agent', id: string) => {
    const key = `${kind}:${id}`;
    if (deleteArmKey !== key) {
      setDeleteArmKey(key);
      setTimeout(() => setDeleteArmKey(null), 3000);
      return;
    }

    if (kind === 'client') {
      const target = clients.find((c) => c.id === id);
      onSaveDb({ ...db, m: { ...db.m, customers: clients.filter((c) => c.id !== id) } });
      logAudit(db, 'clients.deleted', target?.name || id, user.email);
      if (onNotify) onNotify(`Client removed.`);
    } else {
      const target = agents.find((a) => a.id === id);
      onSaveDb({ ...db, m: { ...db.m, agents: agents.filter((a) => a.id !== id) } });
      logAudit(db, 'agents.deleted', target?.name || id, user.email);
      if (onNotify) onNotify(`Agent removed.`);
    }
    setDeleteArmKey(null);
  };

  const combinedList = [
    ...(listFilter === 'agent' ? [] : clients.map((c) => ({ kind: 'client' as const, item: c }))),
    ...(listFilter === 'client' ? [] : agents.map((a) => ({ kind: 'agent' as const, item: a }))),
  ].filter(({ item }) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (item.name || '').toLowerCase().includes(q) ||
      (item.tax_no || '').toLowerCase().includes(q) ||
      (item.email || '').toLowerCase().includes(q)
    );
  });

  // Date-filtered invoices for reports
  const reportInvoices = db.invoices.filter((inv) => {
    const d = inv.created_at.slice(0, 10);
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  });

  const activeStmtClients = [
    ...new Set([
      ...db.invoices.filter((i) => !i.agent_id).map((i) => i.customer),
      ...clients.map((c) => c.name),
    ]),
  ]
    .filter(Boolean)
    .sort();

  const resolvedStmtId =
    stmtEntityId ||
    (stmtTargetKind === 'agent' ? agents[0]?.id || '' : activeStmtClients[0] || '');

  const activeAgentObj =
    stmtTargetKind === 'agent' ? agents.find((a) => a.id === resolvedStmtId) || agents[0] : undefined;
  const activeClientRecord =
    stmtTargetKind === 'client' ? clients.find((c) => c.name === resolvedStmtId) : undefined;

  const stmtInvoices = db.invoices.filter((i) => {
    if (stmtTargetKind === 'agent') return i.agent_id === activeAgentObj?.id;
    return i.customer === resolvedStmtId && !i.agent_id;
  });

  const statementElement = (
    <StatementDoc
      title={stmtTargetKind === 'agent' ? 'AGENT COMMISSION & FREIGHT STATEMENT' : 'CLIENT STATEMENT OF ACCOUNT'}
      accountName={stmtTargetKind === 'agent' ? activeAgentObj?.name || 'Agent' : resolvedStmtId || 'Client'}
      startDate={fromDate}
      endDate={toDate}
      invoices={stmtInvoices}
      brand={db.brand}
      agentCommissionPct={
        activeAgentObj?.commission ? parseFloat(String(activeAgentObj.commission)) : undefined
      }
      creditTermsText={
        activeClientRecord?.credit_type === 'credit'
          ? `Credit ${activeClientRecord.credit_days || 30} days`
          : activeClientRecord?.credit_type === 'cash'
          ? 'Cash terms'
          : undefined
      }
      creditLimitText={
        activeClientRecord?.credit_limit
          ? `${activeClientRecord.currency || 'USD'} ${activeClientRecord.credit_limit}`
          : undefined
      }
    />
  );

  const openEntityStatement = (kind: 'client' | 'agent', idOrName: string) => {
    setStmtTargetKind(kind);
    setStmtEntityId(idOrName);
    setReportKind('statement');
    setActiveTab('reports');
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ln)] pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveTab('list')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeTab === 'list'
                ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
                : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
            }`}
          >
            <Users className="w-4 h-4" /> Clients & Agents List ({clients.length + agents.length})
          </button>
          {canWrite && (
            <button
              onClick={() => {
                if (activeTab !== 'create') resetForm();
                setActiveTab('create');
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeTab === 'create'
                  ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
                  : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
              }`}
            >
              <UserPlus className="w-4 h-4" /> {editingEntity ? 'Edit Client / Agent' : 'Create Client or Agent'}
            </button>
          )}
          <button
            onClick={() => setActiveTab('reports')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeTab === 'reports'
                ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
                : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
            }`}
          >
            <BarChart3 className="w-4 h-4" /> Clients & Agents Reports
          </button>
        </div>
      </div>

      {/* 1. LIST TAB */}
      {activeTab === 'list' && (
        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['all', 'client', 'agent'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setListFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                    listFilter === f
                      ? 'bg-[var(--ac)] text-[var(--onac)]'
                      : 'border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]'
                  }`}
                >
                  {f === 'all' ? `All (${clients.length + agents.length})` : f === 'client' ? `Clients (${clients.length})` : `Agents (${agents.length})`}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--mut)]" />
              <input
                type="text"
                placeholder="Search name, tax ID, email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[var(--ln)] bg-[var(--bg)] text-xs text-[var(--ink)]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Type</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Company / Agent Name</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Tax ID</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Contact</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Terms / Comm.</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-right">Invoiced (EGP)</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-right">Unpaid Balance</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {combinedList.map(({ kind, item }) => {
                  const invs =
                    kind === 'agent'
                      ? db.invoices.filter((i) => i.agent_id === item.id)
                      : db.invoices.filter(
                          (i) => !i.agent_id && i.customer.toLowerCase() === item.name.toLowerCase()
                        );
                  const totalEgp = invs.reduce(
                    (s, i) => s + convertToEgp(i.amount, i.currency, i.rate, rates),
                    0
                  );
                  const unpaidEgp = invs
                    .filter((i) => i.status === 'unpaid')
                    .reduce((s, i) => s + convertToEgp(i.amount, i.currency, i.rate, rates), 0);
                  const delKey = `${kind}:${item.id}`;

                  return (
                    <tr key={delKey} className="hover:bg-[var(--ln)]/15">
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            kind === 'agent'
                              ? 'bg-purple-500/15 text-purple-400 border border-purple-500/30'
                              : 'bg-sky-500/15 text-sky-500 border border-sky-500/30'
                          }`}
                        >
                          {kind}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-[var(--ink)]">{item.name}</div>
                        {item.city && (
                          <div className="text-[10px] text-[var(--mut)]">
                            {item.city}, {item.country || 'Egypt'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono">{item.tax_no || '—'}</td>
                      <td className="py-3 px-3">
                        <div>{item.email || '—'}</div>
                        <div className="text-[10px] text-[var(--mut)]">{item.phone || ''}</div>
                      </td>
                      <td className="py-3 px-3">
                        {kind === 'agent' ? (
                          <span className="font-mono font-semibold text-[var(--ac)]">
                            {item.commission || '0'}% Comm.
                          </span>
                        ) : (
                          <div>
                            <span className="capitalize font-semibold">{item.credit_type || 'credit'}</span>
                            {item.credit_limit && (
                              <div className="text-[10px] text-[var(--mut)] font-mono">
                                Limit: {item.currency || 'USD'} {item.credit_limit}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold">
                        EGP {fromMinor(totalEgp)}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono font-bold ${unpaidEgp > 0 ? 'text-[var(--rd)]' : 'text-[var(--ok)]'}`}>
                        EGP {fromMinor(unpaidEgp)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openEntityStatement(kind, kind === 'agent' ? item.id : item.name)}
                            className="px-2 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/20 text-[11px] font-semibold text-[var(--ink)] cursor-pointer"
                          >
                            Statement
                          </button>
                          {canWrite && (
                            <>
                              <button
                                onClick={() => handleEditStart(kind, item)}
                                className="p-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/20 text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                                title="Edit"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDelete(kind, item.id)}
                                className={`p-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                  deleteArmKey === delKey
                                    ? 'bg-red-500 text-white border-red-500 px-2'
                                    : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'
                                }`}
                                title="Delete"
                              >
                                {deleteArmKey === delKey ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {combinedList.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">
                      No clients or agents matching your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. CREATE / EDIT CLIENT OR AGENT TAB */}
      {activeTab === 'create' && canWrite && (
        <form
          onSubmit={handleSaveEntity}
          className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ln)] pb-3">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              {editingEntity
                ? `Edit ${entityKind === 'agent' ? 'Shipping Agent' : 'Commercial Client'}`
                : 'Create New Client or Shipping Agent'}
            </h3>

            {!editingEntity && (
              <div className="flex rounded-xl border border-[var(--ln)] overflow-hidden text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setEntityKind('client')}
                  className={`px-4 py-1.5 cursor-pointer ${
                    entityKind === 'client' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'bg-[var(--bg)] text-[var(--mut)]'
                  }`}
                >
                  Client / Customer
                </button>
                <button
                  type="button"
                  onClick={() => setEntityKind('agent')}
                  className={`px-4 py-1.5 cursor-pointer ${
                    entityKind === 'agent' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'bg-[var(--bg)] text-[var(--mut)]'
                  }`}
                >
                  Shipping Agent
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <label className="block font-semibold text-[var(--mut)]">
              {entityKind === 'agent' ? 'Agent Name *' : 'Client / Company Name *'}
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={entityKind === 'agent' ? 'e.g. Genoa Maritime Agency' : 'e.g. Nile Valley Exports'}
                required
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>

            {entityKind === 'client' && (
              <label className="block font-semibold text-[var(--mut)]">
                Legal Entity Name
                <input
                  type="text"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Registered legal name"
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                />
              </label>
            )}

            <label className="block font-semibold text-[var(--mut)]">
              Tax ID / VAT Registration
              <input
                type="text"
                value={taxNo}
                onChange={(e) => setTaxNo(e.target.value)}
                placeholder="e.g. EG-492817291"
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
              />
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Contact Person
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="Primary contact name"
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Operations Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ops@company.com"
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>

            {entityKind === 'client' && (
              <label className="block font-semibold text-[var(--mut)]">
                Finance / Billing Email
                <input
                  type="email"
                  value={accEmail}
                  onChange={(e) => setAccEmail(e.target.value)}
                  placeholder="finance@company.com"
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                />
              </label>
            )}

            <label className="block font-semibold text-[var(--mut)]">
              Phone
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+20 ..."
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>

            {entityKind === 'client' ? (
              <>
                <label className="block font-semibold text-[var(--mut)]">
                  Country
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                  />
                </label>
                <label className="block font-semibold text-[var(--mut)]">
                  City
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                  />
                </label>
                <label className="block font-semibold text-[var(--mut)]">
                  Payment Terms
                  <select
                    value={creditType}
                    onChange={(e) => setCreditType(e.target.value as 'cash' | 'credit')}
                    className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                  >
                    <option value="credit">Credit Account</option>
                    <option value="cash">Cash on Delivery / BL</option>
                  </select>
                </label>
                {creditType === 'credit' && (
                  <label className="block font-semibold text-[var(--mut)]">
                    Credit Days
                    <input
                      type="number"
                      min={0}
                      value={creditDays}
                      onChange={(e) => setCreditDays(e.target.value)}
                      className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                    />
                  </label>
                )}
              </>
            ) : (
              <label className="block font-semibold text-[var(--mut)]">
                Agency Commission (%)
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={commission}
                  onChange={(e) => setCommission(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                />
              </label>
            )}

            <label className="block font-semibold text-[var(--mut)]">
              Billing Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              >
                {(rates.length > 0 ? rates : [{ code: 'USD' }, { code: 'EGP' }, { code: 'EUR' }]).map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.code}
                  </option>
                ))}
              </select>
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Credit Limit ({currency})
              <input
                type="number"
                step="0.01"
                min={0}
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--ln)]">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setActiveTab('list');
              }}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 shadow-md cursor-pointer"
            >
              {editingEntity ? 'Save Changes' : entityKind === 'agent' ? 'Create Agent' : 'Create Client'}
            </button>
          </div>
        </form>
      )}

      {/* 3. CLIENTS & AGENTS REPORTS TAB */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] flex flex-wrap items-end justify-between gap-3 text-xs">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setReportKind('clients')}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  reportKind === 'clients' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'border border-[var(--ln)] text-[var(--ink)]'
                }`}
              >
                Clients Report
              </button>
              <button
                onClick={() => setReportKind('agents')}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  reportKind === 'agents' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'border border-[var(--ln)] text-[var(--ink)]'
                }`}
              >
                Agents Report
              </button>
              <button
                onClick={() => setReportKind('statement')}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  reportKind === 'statement' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'border border-[var(--ln)] text-[var(--ink)]'
                }`}
              >
                Statement of Account
              </button>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <label className="text-[11px] font-semibold text-[var(--mut)]">
                From
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="ml-1.5 px-2 py-1 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
                />
              </label>
              <label className="text-[11px] font-semibold text-[var(--mut)]">
                To
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="ml-1.5 px-2 py-1 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
                />
              </label>
            </div>
          </div>

          {reportKind === 'clients' && (
            <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[var(--ink)] m-0">
                  Commercial Clients Receivable & Activity Report
                </h3>
                <span className="text-xs text-[var(--mut)]">All amounts consolidated in EGP</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                      <th className="py-2 px-3">Client</th>
                      <th className="py-2 px-3">Tax ID</th>
                      <th className="py-2 px-3 text-right">Bookings</th>
                      <th className="py-2 px-3 text-right">Invoices</th>
                      <th className="py-2 px-3 text-right">Total Billed (EGP)</th>
                      <th className="py-2 px-3 text-right">Collected (EGP)</th>
                      <th className="py-2 px-3 text-right">Outstanding (EGP)</th>
                      <th className="py-2 px-3 text-right">Statement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ln)]">
                    {clients.map((c) => {
                      const bks = db.bookings.filter((b) => b.customer.toLowerCase() === c.name.toLowerCase());
                      const invs = reportInvoices.filter(
                        (i) => !i.agent_id && i.customer.toLowerCase() === c.name.toLowerCase()
                      );
                      const billed = invs.reduce(
                        (s, i) => s + convertToEgp(i.amount, i.currency, i.rate, rates),
                        0
                      );
                      const paid = invs
                        .filter((i) => i.status === 'paid')
                        .reduce((s, i) => s + convertToEgp(i.amount, i.currency, i.rate, rates), 0);
                      const unpaid = billed - paid;
                      return (
                        <tr key={c.id} className="hover:bg-[var(--ln)]/15">
                          <td className="py-2.5 px-3 font-bold text-[var(--ink)]">{c.name}</td>
                          <td className="py-2.5 px-3 font-mono">{c.tax_no || '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{bks.length}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{invs.length}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{fromMinor(billed)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-[var(--ok)]">{fromMinor(paid)}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--rd)]">{fromMinor(unpaid)}</td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              onClick={() => openEntityStatement('client', c.name)}
                              className="px-2 py-1 rounded border border-[var(--ln)] text-[11px] font-semibold hover:bg-[var(--ln)]/20 cursor-pointer"
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {reportKind === 'agents' && (
            <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
              <h3 className="text-base font-bold text-[var(--ink)] m-0">
                Shipping Agents Volume & Commission Report (EGP)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                      <th className="py-2 px-3">Agent Name</th>
                      <th className="py-2 px-3">Tax ID</th>
                      <th className="py-2 px-3 text-right">Comm. %</th>
                      <th className="py-2 px-3 text-right">Bookings</th>
                      <th className="py-2 px-3 text-right">Billed Freight (EGP)</th>
                      <th className="py-2 px-3 text-right">Accrued Comm. (EGP)</th>
                      <th className="py-2 px-3 text-right">Net Receivable (EGP)</th>
                      <th className="py-2 px-3 text-right">Statement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ln)]">
                    {agents.map((a) => {
                      const bks = db.bookings.filter((b) => b.agent_id === a.id);
                      const invs = reportInvoices.filter((i) => i.agent_id === a.id);
                      const billed = invs.reduce(
                        (s, i) => s + convertToEgp(i.amount, i.currency, i.rate, rates),
                        0
                      );
                      const unpaid = invs
                        .filter((i) => i.status === 'unpaid')
                        .reduce((s, i) => s + convertToEgp(i.amount, i.currency, i.rate, rates), 0);
                      const commPct = parseFloat(String(a.commission || 0)) || 0;
                      const commMinor = Math.round((billed * commPct) / 100);
                      return (
                        <tr key={a.id} className="hover:bg-[var(--ln)]/15">
                          <td className="py-2.5 px-3 font-bold text-[var(--ink)]">{a.name}</td>
                          <td className="py-2.5 px-3 font-mono">{a.tax_no || '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{commPct}%</td>
                          <td className="py-2.5 px-3 text-right font-mono">{bks.length}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{fromMinor(billed)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-[var(--ac2)]">{fromMinor(commMinor)}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--rd)]">{fromMinor(unpaid)}</td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              onClick={() => openEntityStatement('agent', a.id)}
                              className="px-2 py-1 rounded border border-[var(--ln)] text-[11px] font-semibold hover:bg-[var(--ln)]/20 cursor-pointer"
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {reportKind === 'statement' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] flex flex-wrap items-end justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="font-semibold text-[var(--mut)]">
                    Account Type
                    <select
                      value={stmtTargetKind}
                      onChange={(e) => {
                        const k = e.target.value as 'client' | 'agent';
                        setStmtTargetKind(k);
                        setStmtEntityId('');
                      }}
                      className="block mt-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                    >
                      <option value="client">Client</option>
                      <option value="agent">Agent</option>
                    </select>
                  </label>
                  <label className="font-semibold text-[var(--mut)]">
                    Select {stmtTargetKind === 'agent' ? 'Agent' : 'Client'}
                    <select
                      value={resolvedStmtId}
                      onChange={(e) => setStmtEntityId(e.target.value)}
                      className="block mt-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] min-w-[220px]"
                    >
                      {stmtTargetKind === 'agent'
                        ? agents.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))
                        : activeStmtClients.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                    </select>
                  </label>
                </div>

                {onPrintStatement && (
                  <button
                    onClick={() => onPrintStatement(statementElement)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs bg-[var(--ac)] text-[var(--onac)] cursor-pointer"
                  >
                    <Printer className="w-4 h-4" /> Print Statement
                  </button>
                )}
              </div>

              {statementElement}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ----------------------------------------------------
   2. VENDORS LIST + CREATE + REPORTS VIEW
---------------------------------------------------- */
export const VendorsView: React.FC<EntityViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
  onPrintStatement,
}) => {
  const [activeTab, setActiveTab] = useState<'list' | 'create' | 'reports'>('list');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteArmId, setDeleteArmId] = useState<string | null>(null);

  // Create / Edit Vendor form state
  const [name, setName] = useState('');
  const [type, setType] = useState(VENDOR_TYPES[0]);
  const [taxNo, setTaxNo] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [payType, setPayType] = useState<'credit' | 'cash'>('credit');
  const [payDays, setPayDays] = useState('30');
  const [currency, setCurrency] = useState('EGP');
  const [bankDetails, setBankDetails] = useState('');

  // Report filters
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));

  const vendors = db.m.vendors || [];
  const bills = db.bills || [];
  const costs = db.costs || [];
  const rates = db.rates || [];
  const canWrite = user.role === 'admin' || user.role === 'finance' || user.role === 'ops';

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setType(VENDOR_TYPES[0]);
    setTaxNo('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setPayType('credit');
    setPayDays('30');
    setCurrency('EGP');
    setBankDetails('');
  };

  const handleEditVendor = (v: MasterGenericItem) => {
    setEditingId(v.id);
    setName(v.name || '');
    setType(v.type || VENDOR_TYPES[0]);
    setTaxNo(v.tax_no || '');
    setContactPerson(v.contact_person || '');
    setPhone(v.phone || '');
    setEmail(v.email || '');
    setPayType(v.pay_type === 'cash' ? 'cash' : 'credit');
    setPayDays(String(v.pay_days ?? '30'));
    setCurrency(v.currency || 'EGP');
    setBankDetails(v.bank_details || '');
    setActiveTab('create');
  };

  const handleSaveVendor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const payload: MasterGenericItem = {
      id: editingId || uid(),
      name: name.trim(),
      type,
      tax_no: taxNo.trim() || 'VND-TAX-EG',
      contact_person: contactPerson.trim(),
      phone: phone.trim(),
      email: email.trim(),
      pay_type: payType,
      pay_days: payType === 'credit' ? payDays : '0',
      currency,
      bank_details: bankDetails.trim(),
      created_at: editingId
        ? vendors.find((v) => v.id === editingId)?.created_at || nowIso()
        : nowIso(),
      created_by: user.email,
    };

    const nextVendors = editingId
      ? vendors.map((v) => (v.id === editingId ? { ...v, ...payload } : v))
      : [payload, ...vendors];

    logAudit(
      db,
      editingId ? 'vendors.updated' : 'vendors.added',
      `${payload.name} (${payload.type})`,
      user.email
    );
    onSaveDb({ ...db, m: { ...db.m, vendors: nextVendors } });
    if (onNotify) onNotify(`Vendor ${payload.name} ${editingId ? 'updated' : 'added'}!`);
    resetForm();
    setActiveTab('list');
  };

  const handleDeleteVendor = (id: string) => {
    if (deleteArmId !== id) {
      setDeleteArmId(id);
      setTimeout(() => setDeleteArmId(null), 3000);
      return;
    }
    const target = vendors.find((v) => v.id === id);
    onSaveDb({ ...db, m: { ...db.m, vendors: vendors.filter((v) => v.id !== id) } });
    logAudit(db, 'vendors.deleted', target?.name || id, user.email);
    setDeleteArmId(null);
    if (onNotify) onNotify(`Vendor removed.`);
  };

  const filteredVendors = vendors.filter((v) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (v.name || '').toLowerCase().includes(q) ||
      (v.type || '').toLowerCase().includes(q) ||
      (v.tax_no || '').toLowerCase().includes(q)
    );
  });

  // Compute vendor metrics for report
  const vendorMetrics = vendors.map((v) => {
    const vBills = bills.filter((b) => {
      const match = b.vendor_id === v.id || b.vendor.toLowerCase() === v.name.toLowerCase();
      if (!match) return false;
      if (fromDate && b.bill_date < fromDate) return false;
      if (toDate && b.bill_date > toDate) return false;
      return true;
    });
    const vCosts = costs.filter((c) => {
      const match = c.vendor.toLowerCase() === v.name.toLowerCase();
      if (!match) return false;
      if (fromDate && c.date < fromDate) return false;
      if (toDate && c.date > toDate) return false;
      return true;
    });

    const billedEgp = vBills.reduce(
      (s, b) => s + convertToEgp(b.amount, b.currency, b.rate, rates),
      0
    );
    const paidBillsEgp = vBills
      .filter((b) => b.status === 'paid')
      .reduce((s, b) => s + convertToEgp(b.amount, b.currency, b.rate, rates), 0);
    const unpaidBillsEgp = billedEgp - paidBillsEgp;
    const directCostsEgp = vCosts.reduce(
      (s, c) => s + convertToEgp(c.amount, c.currency, undefined, rates),
      0
    );

    return {
      vendor: v,
      billsCount: vBills.length,
      costsCount: vCosts.length,
      billedEgp,
      paidBillsEgp,
      unpaidBillsEgp,
      directCostsEgp,
      totalSpendEgp: billedEgp + directCostsEgp,
    };
  });

  const totalBilledAll = vendorMetrics.reduce((s, m) => s + m.totalSpendEgp, 0);
  const totalPaidAll = vendorMetrics.reduce((s, m) => s + m.paidBillsEgp + m.directCostsEgp, 0);
  const totalPayableAll = vendorMetrics.reduce((s, m) => s + m.unpaidBillsEgp, 0);

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--ln)] pb-3">
        <button
          onClick={() => setActiveTab('list')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'list'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
          }`}
        >
          <Building className="w-4 h-4" /> Vendors List ({vendors.length})
        </button>
        {canWrite && (
          <button
            onClick={() => {
              if (activeTab !== 'create') resetForm();
              setActiveTab('create');
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeTab === 'create'
                ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
                : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
            }`}
          >
            <Plus className="w-4 h-4" /> {editingId ? 'Edit Vendor' : 'Create Vendor'}
          </button>
        )}
        <button
          onClick={() => setActiveTab('reports')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'reports'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
          }`}
        >
          <BarChart3 className="w-4 h-4" /> Vendors Reports
        </button>
      </div>

      {/* 1. VENDORS LIST */}
      {activeTab === 'list' && (
        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              Maritime Vendors & Suppliers Directory
            </h3>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--mut)]" />
              <input
                type="text"
                placeholder="Search vendor, category, tax ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[var(--ln)] bg-[var(--bg)] text-xs text-[var(--ink)]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Vendor Name</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Category</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Tax ID</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Contact</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Terms</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-right">Bills & Costs (EGP)</th>
                  <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-right">Payable Balance</th>
                  {canWrite && <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {filteredVendors.map((v) => {
                  const m = vendorMetrics.find((x) => x.vendor.id === v.id);
                  return (
                    <tr key={v.id} className="hover:bg-[var(--ln)]/15">
                      <td className="py-3 px-3 font-bold text-[var(--ink)]">
                        <div>{v.name}</div>
                        {v.bank_details && (
                          <div className="text-[10px] font-normal text-[var(--mut)] truncate max-w-[220px]">
                            {v.bank_details}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--bg)] border border-[var(--ln)] text-[10px] font-semibold">
                          {v.type}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono">{v.tax_no || '—'}</td>
                      <td className="py-3 px-3">
                        <div>{v.contact_person || '—'}</div>
                        <div className="text-[10px] text-[var(--mut)]">{v.email || v.phone || ''}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="capitalize font-semibold">{v.pay_type || 'credit'}</span>
                        {v.pay_type === 'credit' && (
                          <span className="text-[var(--mut)]"> ({v.pay_days || 30}d)</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold">
                        EGP {fromMinor(m?.totalSpendEgp || 0)}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono font-bold ${(m?.unpaidBillsEgp || 0) > 0 ? 'text-[var(--rd)]' : 'text-[var(--ok)]'}`}>
                        EGP {fromMinor(m?.unpaidBillsEgp || 0)}
                      </td>
                      {canWrite && (
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleEditVendor(v)}
                              className="p-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/20 text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                              title="Edit Vendor"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteVendor(v.id)}
                              className={`p-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                deleteArmId === v.id
                                  ? 'bg-red-500 text-white border-red-500 px-2'
                                  : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'
                              }`}
                              title="Delete Vendor"
                            >
                              {deleteArmId === v.id ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filteredVendors.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">
                      No vendors found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. CREATE / EDIT VENDOR */}
      {activeTab === 'create' && canWrite && (
        <form
          onSubmit={handleSaveVendor}
          className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4"
        >
          <div className="border-b border-[var(--ln)] pb-3 flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              {editingId ? 'Edit Vendor Profile' : 'Create New Vendor'}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <label className="block font-semibold text-[var(--mut)] sm:col-span-2">
              Vendor / Supplier Legal Name *
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Alexandria Port Authority"
                required
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Service Category
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              >
                {VENDOR_TYPES.map((vt) => (
                  <option key={vt} value={vt}>
                    {vt}
                  </option>
                ))}
              </select>
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Tax ID / VAT No.
              <input
                type="text"
                value={taxNo}
                onChange={(e) => setTaxNo(e.target.value)}
                placeholder="e.g. EG100293847"
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
              />
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Contact Person
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="Account manager name"
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Phone
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+20 ..."
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Billing Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="billing@vendor.com"
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Default Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              >
                {(rates.length > 0 ? rates : [{ code: 'EGP' }, { code: 'USD' }, { code: 'EUR' }]).map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.code}
                  </option>
                ))}
              </select>
            </label>

            <label className="block font-semibold text-[var(--mut)]">
              Payment Terms
              <select
                value={payType}
                onChange={(e) => setPayType(e.target.value as 'credit' | 'cash')}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              >
                <option value="credit">Credit Terms</option>
                <option value="cash">Cash / Immediate</option>
              </select>
            </label>

            {payType === 'credit' && (
              <label className="block font-semibold text-[var(--mut)]">
                Payment Days
                <input
                  type="number"
                  min={0}
                  value={payDays}
                  onChange={(e) => setPayDays(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                />
              </label>
            )}

            <label className="block font-semibold text-[var(--mut)] sm:col-span-2">
              Bank / IBAN Remittance Details
              <input
                type="text"
                value={bankDetails}
                onChange={(e) => setBankDetails(e.target.value)}
                placeholder="Bank name, branch, IBAN / account no."
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--ln)]">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setActiveTab('list');
              }}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-[var(--ln)] text-[var(--mut)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] shadow-md cursor-pointer"
            >
              {editingId ? 'Save Vendor Changes' : 'Create Vendor'}
            </button>
          </div>
        </form>
      )}

      {/* 3. VENDORS REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] flex flex-wrap items-end justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-end gap-3">
              <label className="font-semibold text-[var(--mut)]">
                From Date
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="block mt-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
                />
              </label>
              <label className="font-semibold text-[var(--mut)]">
                To Date
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="block mt-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
                />
              </label>
            </div>
            {onPrintStatement && (
              <button
                onClick={() =>
                  onPrintStatement(
                    <div className="bl max-w-[900px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs">
                      <h2 className="text-lg font-black uppercase m-0 mb-1">
                        {db.brand?.name || 'ShipERP'} — VENDORS PAYABLES & SPEND REPORT
                      </h2>
                      <p className="text-[11px] text-gray-600 mb-4">
                        Period: {fromDate || 'Inception'} to {toDate || 'Present'} | Consolidated in EGP
                      </p>
                      <table className="w-full border-collapse border border-black text-[11px]">
                        <thead>
                          <tr className="bg-gray-100">
                            <th className="border border-black p-1.5 text-left">Vendor</th>
                            <th className="border border-black p-1.5 text-left">Category</th>
                            <th className="border border-black p-1.5 text-right">Bills</th>
                            <th className="border border-black p-1.5 text-right">Total Spend (EGP)</th>
                            <th className="border border-black p-1.5 text-right">Paid (EGP)</th>
                            <th className="border border-black p-1.5 text-right">Payable Balance (EGP)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {vendorMetrics.map((m) => (
                            <tr key={m.vendor.id}>
                              <td className="border border-black p-1.5 font-bold">{m.vendor.name}</td>
                              <td className="border border-black p-1.5">{m.vendor.type}</td>
                              <td className="border border-black p-1.5 text-right">{m.billsCount}</td>
                              <td className="border border-black p-1.5 text-right font-mono">{fromMinor(m.totalSpendEgp)}</td>
                              <td className="border border-black p-1.5 text-right font-mono">{fromMinor(m.paidBillsEgp + m.directCostsEgp)}</td>
                              <td className="border border-black p-1.5 text-right font-mono font-bold">{fromMinor(m.unpaidBillsEgp)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                }
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs bg-[var(--ac)] text-[var(--onac)] cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print Vendor Report
              </button>
            )}
          </div>

          {/* Summary KPI cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Registered Vendors</div>
              <div className="text-2xl font-black text-[var(--ink)] mt-1">{vendors.length}</div>
            </div>
            <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Total Billed & Costs</div>
              <div className="text-2xl font-black font-mono text-[var(--ink)] mt-1">
                EGP {fromMinor(totalBilledAll)}
              </div>
            </div>
            <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Settled / Paid</div>
              <div className="text-2xl font-black font-mono text-[var(--ok)] mt-1">
                EGP {fromMinor(totalPaidAll)}
              </div>
            </div>
            <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Accounts Payable Due</div>
              <div className="text-2xl font-black font-mono text-[var(--rd)] mt-1">
                EGP {fromMinor(totalPayableAll)}
              </div>
            </div>
          </div>

          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
            <h3 className="text-base font-bold text-[var(--ink)] mb-3 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--ac)]" /> Vendor Payables & Spend Breakdown (EGP)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                    <th className="py-2 px-3">Vendor</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Tax ID</th>
                    <th className="py-2 px-3 text-right">Bills</th>
                    <th className="py-2 px-3 text-right">Direct Costs</th>
                    <th className="py-2 px-3 text-right">Total Spend (EGP)</th>
                    <th className="py-2 px-3 text-right">Paid (EGP)</th>
                    <th className="py-2 px-3 text-right">Balance Due (EGP)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ln)]">
                  {vendorMetrics.map((m) => (
                    <tr key={m.vendor.id} className="hover:bg-[var(--ln)]/15">
                      <td className="py-2.5 px-3 font-bold text-[var(--ink)]">{m.vendor.name}</td>
                      <td className="py-2.5 px-3">{m.vendor.type}</td>
                      <td className="py-2.5 px-3 font-mono">{m.vendor.tax_no || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{m.billsCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{m.costsCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold">{fromMinor(m.totalSpendEgp)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--ok)]">
                        {fromMinor(m.paidBillsEgp + m.directCostsEgp)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--rd)]">
                        {fromMinor(m.unpaidBillsEgp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ----------------------------------------------------
   3. HR DIRECTORY & KPI BONUS VIEW
---------------------------------------------------- */
export const HrView: React.FC<EntityViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
}) => {
  const [empName, setEmpName] = useState('');
  const [title, setTitle] = useState('Operations Specialist');
  const [dept, setDept] = useState('Operations');
  const [salary, setSalary] = useState('18000.00');
  const [docType, setDocType] = useState('Port Security ID');
  const [docExpiry, setDocExpiry] = useState(
    new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10)
  );

  const emps = db.emps || [];
  const empdocs = db.empdocs || [];
  const branches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const branchCode = getBranchCode(
    db,
    selectedBranch === 'all' ? branches[0]?.id : selectedBranch
  );

  const handleAddEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    const assignedNo = seq(db, 'EMP', branchCode);
    const empId = uid();

    const newEmp: Employee = {
      id: empId,
      no: assignedNo,
      name: empName.trim(),
      title,
      dept,
      hire_date: new Date().toISOString().slice(0, 10),
      salary: fromMinor(toMinor(salary)),
      currency: 'EGP',
      branch_id: selectedBranch === 'all' ? branches[0]?.id : selectedBranch,
      created_at: nowIso(),
      created_by: user.email,
    };

    const newDoc: EmployeeDoc = {
      id: uid(),
      emp_id: empId,
      type: 'pass',
      title: docType,
      expiry: docExpiry,
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextEmps = [newEmp, ...emps];
    const nextDocs = [newDoc, ...empdocs];

    logAudit(db, 'hr.employee_added', `${newEmp.name} (${newEmp.title})`, user.email);
    onSaveDb({ ...db, emps: nextEmps, empdocs: nextDocs });
    if (onNotify) onNotify(`Employee ${newEmp.name} registered with ID ${assignedNo}!`);
    setEmpName('');
  };

  const now = new Date();

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAddEmployee}
        className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <label className="text-xs font-semibold text-[var(--mut)]">
          Employee Full Name
          <input
            type="text"
            placeholder="e.g. Ahmed Mahmoud"
            value={empName}
            onChange={(e) => setEmpName(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Department
          <select
            value={dept}
            onChange={(e) => setDept(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          >
            <option>Operations</option>
            <option>Finance & Accounting</option>
            <option>Documentation & Customs</option>
            <option>Commercial Sales</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Job Title
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Monthly Salary (EGP)
          <input
            type="number"
            step="500"
            value={salary}
            onChange={(e) => setSalary(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Document Title
          <input
            type="text"
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Document Expiry Date
          <input
            type="date"
            value={docExpiry}
            onChange={(e) => setDocExpiry(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="w-full py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Onboard Employee
          </button>
        </div>
      </form>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
          <Briefcase className="w-5 h-5 text-[var(--ac)]" /> Employee Roster, Document Expiry Tracking & KPI Bonuses
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2 px-3">Emp No.</th>
                <th className="py-2 px-3">Employee Name</th>
                <th className="py-2 px-3">Title / Dept</th>
                <th className="py-2 px-3">Monitored Document</th>
                <th className="py-2 px-3">Document Expiry</th>
                <th className="py-2 px-3 text-right">Base Salary</th>
                <th className="py-2 px-3 text-right">KPI Performance Bonus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {emps.map((emp) => {
                const doc = empdocs.find((d) => d.emp_id === emp.id);
                let isExpiringSoon = false;
                let daysLeft = 999;
                if (doc?.expiry) {
                  daysLeft = Math.ceil(
                    (new Date(doc.expiry).getTime() - now.getTime()) / 86400000
                  );
                  isExpiringSoon = daysLeft <= 30;
                }
                const bonusRateMinor = toMinor('250.00');
                const kpi = calculateKpiBonus(38, 40, bonusRateMinor, 85, 30);

                return (
                  <tr key={emp.id}>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{emp.no}</td>
                    <td className="py-2.5 px-3 font-semibold text-[var(--ink)]">{emp.name}</td>
                    <td className="py-2.5 px-3">
                      <div>{emp.title || 'Specialist'}</div>
                      <div className="text-[10px] text-[var(--mut)]">{emp.dept}</div>
                    </td>
                    <td className="py-2.5 px-3">{doc ? doc.title : '—'}</td>
                    <td className="py-2.5 px-3">
                      {doc?.expiry ? (
                        <div>
                          <span>{doc.expiry}</span>
                          {isExpiringSoon && (
                            <span className="block text-[10px] text-[var(--rd)] font-bold flex items-center gap-0.5 mt-0.5">
                              <AlertTriangle className="w-3 h-3 inline" /> Expires in {daysLeft}d
                            </span>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {emp.currency} {emp.salary}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--ok)]">
                      {kpi.qualified ? `+EGP ${fromMinor(kpi.bonus)}` : '—'}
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
   4. MASTERS CATEGORIES VIEW
---------------------------------------------------- */
export const MastersView: React.FC<EntityViewProps> = () => {
  const [activeTab, setActiveTab] = useState<'ports' | 'vessels' | 'dg'>('ports');

  return (
    <div className="space-y-6">
      <div className="flex gap-2 border-b border-[var(--ln)] pb-3">
        <button
          onClick={() => setActiveTab('ports')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
            activeTab === 'ports'
              ? 'bg-[var(--ac)] text-white'
              : 'bg-[var(--sf)] border border-[var(--ln)]'
          }`}
        >
          Ports & Terminals
        </button>
        <button
          onClick={() => setActiveTab('vessels')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
            activeTab === 'vessels'
              ? 'bg-[var(--ac)] text-white'
              : 'bg-[var(--sf)] border border-[var(--ln)]'
          }`}
        >
          Fleet Vessels
        </button>
        <button
          onClick={() => setActiveTab('dg')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
            activeTab === 'dg'
              ? 'bg-[var(--ac)] text-white'
              : 'bg-[var(--sf)] border border-[var(--ln)]'
          }`}
        >
          IMDG Dangerous Goods Classes
        </button>
      </div>

      {activeTab === 'ports' && (
        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
          <h3 className="text-base font-bold mb-3 text-[var(--ink)]">Port UN/LOCODE Directory</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2 px-3">UN/LOCODE</th>
                  <th className="py-2 px-3">Port Name</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {PORTS_LIST.map((p) => (
                  <tr key={p}>
                    <td className="py-2 px-3 font-mono font-bold text-[var(--ac)]">{p.slice(0, 5)}</td>
                    <td className="py-2 px-3 font-semibold">{p.slice(6)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'vessels' && (
        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
          <h3 className="text-base font-bold mb-3 text-[var(--ink)]">Commercial Fleet Registry</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2 px-3">Vessel Name</th>
                  <th className="py-2 px-3">Flag State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {VESSELS_LIST.map((v) => (
                  <tr key={v}>
                    <td className="py-2 px-3 font-semibold text-[var(--ink)]">{v}</td>
                    <td className="py-2 px-3">
                      <span className="px-2 py-0.5 rounded bg-[var(--bg)] border border-[var(--ln)]">
                        EG - Egypt
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'dg' && (
        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
          <h3 className="text-base font-bold mb-3 text-[var(--ink)]">IMO Dangerous Goods Matrix</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2 px-3">Class / Code</th>
                  <th className="py-2 px-3">Hazard Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {IMDG_CLASSES.map((dg) => (
                  <tr key={dg}>
                    <td className="py-2 px-3 font-mono font-bold text-[var(--rd)]">
                      {dg.split(' ')[0]}
                    </td>
                    <td className="py-2 px-3 font-semibold">
                      {dg.slice(dg.indexOf(' ') + 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
