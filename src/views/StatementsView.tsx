import React, { useState } from 'react';
import { ShipERPDatabase, User } from '../types/erp';
import { StatementDoc } from '../components/documents/StatementDoc';
import { Printer } from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { docBrand } from '../components/documents/docHeaders';

interface StatementsViewProps {
  db: ShipERPDatabase;
  user: User;
  kind: 'client' | 'agent';
  onPrintStatement: (docElement: React.ReactNode) => void;
}

export const StatementsView: React.FC<StatementsViewProps> = ({
  db,
  user,
  kind,
  onPrintStatement,
}) => {
  const isAgent = kind === 'agent';
  const allInvoices = db.invoices;

  const entities = isAgent
    ? (db.m.agents || []).map((a) => ({ id: a.id, name: a.name, record: a }))
    : [
        ...new Set([
          ...allInvoices.filter((i) => !i.agent_id).map((i) => i.customer),
          ...(db.m.customers || []).map((c) => c.name),
        ]),
      ]
        .filter(Boolean)
        .sort()
        .map((name) => {
          const record = db.m.customers?.find((c) => c.name === name);
          return { id: name, name, record };
        });

  const [selectedId, setSelectedId] = useState<string>(entities[0]?.id || '');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));

  const activeEntity = entities.find((e) => e.id === selectedId) || entities[0];

  const matchedInvoices = allInvoices.filter((i) => {
    if (isAgent) {
      return i.agent_id === activeEntity?.id;
    }
    return i.customer === activeEntity?.name && !i.agent_id;
  });

  const agentCommission = isAgent && activeEntity?.record?.commission
    ? parseFloat(activeEntity.record.commission)
    : undefined;

  const creditTerms = activeEntity?.record?.credit_type === 'credit'
    ? `Credit ${activeEntity.record.credit_days || 30} days`
    : activeEntity?.record?.credit_type === 'cash'
    ? 'Cash terms'
    : undefined;

  const creditLimit = activeEntity?.record?.credit_limit
    ? `${activeEntity.record.currency || 'USD'} ${activeEntity.record.credit_limit}`
    : undefined;

  const statementNode = (
    <StatementDoc
      title={isAgent ? 'AGENT COMMISSION & FREIGHT STATEMENT' : 'STATEMENT OF ACCOUNT'}
      accountName={activeEntity?.name || 'Client Account'}
      startDate={startDate}
      endDate={endDate}
      invoices={matchedInvoices}
      brand={docBrand(db, 'statement')}
      agentCommissionPct={agentCommission}
      creditTermsText={creditTerms}
      creditLimitText={creditLimit}
    />
  );

  return (
    <div className="space-y-6">
      {/* Control bar */}
      <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm flex flex-wrap items-end justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
              Select {isAgent ? 'Agent Account' : 'Client / Customer'}
            </label>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-bold min-w-[240px]"
            >
              {entities.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">From Date</label>
            <DateInput
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">To Date</label>
            <DateInput
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
            />
          </div>
        </div>

        <button
          onClick={() => onPrintStatement(statementNode)}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 transition-all shadow-sm cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>Print / Export Statement</span>
        </button>
      </div>

      {/* Render Statement Document */}
      {entities.length > 0 ? (
        <div>{statementNode}</div>
      ) : (
        <div className="p-8 text-center rounded-2xl border border-[var(--ln)] bg-[var(--sf)] text-xs text-[var(--mut)] italic">
          No {isAgent ? 'agents' : 'clients'} registered in the system yet.
        </div>
      )}
    </div>
  );
};
