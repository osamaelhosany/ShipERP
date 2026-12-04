import React from 'react';
import { User } from '../types/erp';
import { LogOut } from 'lucide-react';

interface HeaderProps {
  title: string;
  user: User;
  onSignOut: () => void;
}

export const THEME_OPTIONS = [
  { key: 'ocean', name: 'Ocean Light' },
  { key: 'harbor', name: 'Harbor Dark' },
];

export const Header: React.FC<HeaderProps> = ({
  title,
  user,
  onSignOut,
}) => {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 mb-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-bold tracking-tight text-[var(--ink)] m-0">
          {title}
        </h1>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        {/* User profile */}
        <div className="flex items-center gap-2 pl-2 border-l border-[var(--ln)] text-xs text-[var(--mut)]">
          <span className="font-semibold text-[var(--ink)]">{user.name}</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[var(--ac)]/15 text-[var(--ac)] border border-[var(--ac)]/30">
            {user.role}
          </span>
        </div>

        {/* Sign out */}
        <button
          onClick={onSignOut}
          className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--ln)]/30 transition-colors"
          title="Sign out of ShipERP"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </header>
  );
};
