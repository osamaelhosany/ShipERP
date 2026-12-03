import React from 'react';
import { User, Branch } from '../types/erp';
import { LogOut, Building2, Palette } from 'lucide-react';

interface HeaderProps {
  title: string;
  user: User;
  branches: Branch[];
  selectedBranch: string;
  onBranchChange: (branchId: string) => void;
  currentTheme: string;
  onThemeChange: (themeKey: string) => void;
  onSignOut: () => void;
}

export const THEME_OPTIONS = [
  { key: 'ocean', name: 'Ocean Light' },
  { key: 'harbor', name: 'Harbor Dark' },
];

export const Header: React.FC<HeaderProps> = ({
  title,
  user,
  branches,
  selectedBranch,
  onBranchChange,
  currentTheme,
  onThemeChange,
  onSignOut,
}) => {
  const allowedBranches =
    user.role === 'admin'
      ? branches.filter((b) => b.active)
      : branches.filter((b) => b.active && user.branches.includes(b.id));

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 mb-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-bold tracking-tight text-[var(--ink)] m-0">
          {title}
        </h1>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        {/* Branch switcher */}
        <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--mut)]">
          <Building2 className="w-3.5 h-3.5" />
          <span>Branch</span>
          <select
            value={selectedBranch}
            onChange={(e) => onBranchChange(e.target.value)}
            className="px-2.5 py-1 text-xs rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ac)]"
          >
            <option value="all">All branches</option>
            {allowedBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} - {b.name}
              </option>
            ))}
          </select>
        </label>

        {/* Theme switcher */}
        <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--mut)]">
          <Palette className="w-3.5 h-3.5" />
          <span>Theme</span>
          <select
            value={currentTheme}
            onChange={(e) => onThemeChange(e.target.value)}
            className="px-2.5 py-1 text-xs rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ac)]"
          >
            {THEME_OPTIONS.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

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
