import React, { useState } from 'react';
import { ShipERPDatabase, User } from '../types/erp';
import { normalizeAccountType, accountTypeMeta, ACCOUNT_TYPES } from '../utils/ledger';
import { ChartOfAccountsPanel, JournalPanel, TrialBalancePanel } from './LedgerPanels';
import { BookOpen, Layers, Scale } from 'lucide-react';

interface AccountingViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

/** Kept for older imports: account type list and helpers now live in utils/ledger.ts. */
export const ACCOUNT_TYPE_OPTIONS = ACCOUNT_TYPES;
export { normalizeAccountType };
export const getAccountTypeMeta = accountTypeMeta;

type Tab = 'coa' | 'journal' | 'trial';

export const AccountingView: React.FC<AccountingViewProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const [activeTab, setActiveTab] = useState<Tab>('coa');

  const accounts = db.acct || [];

  const tabs: Array<{ key: Tab; label: string; icon: React.ReactNode }> = [
    { key: 'coa', label: `Chart of accounts (${accounts.length})`, icon: <Layers className="w-4 h-4" /> },
    { key: 'journal', label: `Journal entries (${(db.journals || []).length})`, icon: <BookOpen className="w-4 h-4" /> },
    { key: 'trial', label: 'Trial balance', icon: <Scale className="w-4 h-4" /> },
  ];
  const panelProps = { db, user, selectedBranch, onSaveDb, onNotify };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-[var(--ln)] pb-3">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeTab === t.key
                ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
                : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'coa' && <ChartOfAccountsPanel {...panelProps} />}
      {activeTab === 'journal' && <JournalPanel {...panelProps} />}
      {activeTab === 'trial' && <TrialBalancePanel {...panelProps} />}

    </div>
  );
};

