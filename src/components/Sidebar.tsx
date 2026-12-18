import React, { useState, useEffect } from 'react';
import { User, CompanyBrand } from '../types/erp';
import { canSeeView } from '../utils/roles';
import {
  LayoutDashboard,
  Package,
  FileText,
  FileSpreadsheet,
  ShieldCheck,
  Tag,
  Boxes,
  Percent,
  Receipt,
  DollarSign,
  Landmark,
  Coins,
  Palette,
  Users,
  KeyRound,
  Bug,
  Truck,
  Briefcase,
  Layers,
  Building,
  Network,
  UserCheck,
  History,
  Paintbrush,
  ChevronDown,
  ChevronRight,
  Ship,
  Scale,
  BarChart3,
  FilePlus2,
} from 'lucide-react';

export type ViewKey =
  | 'dashboard'
  | 'shipping_inst'
  | 'bookings'
  | 'bls'
  | 'manifest'
  | 'manifestreports'
  | 'acid'
  | 'ucr'
  | 'refs'
  | 'storage'
  | 'fees'
  | 'imp_files'
  | 'imp_do'
  | 'imp_dnd'
  | 'imp_reports'
  | 'imp_rates'
  | 'invoices'
  | 'receipts'
  | 'arreports'
  | 'apreports'
  | 'custody'
  | 'treasury'
  | 'banks'
  | 'bankrec'
  | 'cheques'
  | 'banktx'
  | 'bankstmt'
  | 'bills'
  | 'stmt'
  | 'agstmt'
  | 'costs'
  | 'accounting'
  | 'refreport'
  | 'rates'
  | 'taxreports'
  | 'taxrates'
  | 'finreports'
  | 'invlayout'
  | 'clients'
  | 'vendors'
  | 'hr'
  | 'commissions'
  | 'masters'
  | 'company'
  | 'branches'
  | 'users'
  | 'roles'
  | 'problems'
  | 'audit'
  | 'appearance';

interface SidebarProps {
  currentView: ViewKey;
  onSelectView: (view: ViewKey) => void;
  user: User;
  brand?: Partial<CompanyBrand>;
  badgeCounts?: {
    bookings?: number;
    bls?: number;
    invoices?: number;
    acids?: number;
  };
}

interface NavItem {
  key: ViewKey;
  label: string;
  icon: React.ReactNode;
  adminOnly?: boolean;
  hrOnly?: boolean;
  badge?: number;
  /** Sub-heading shown above this item (starts a new group inside the department). */
  section?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onSelectView,
  user,
  brand,
  badgeCounts = {},
}) => {
  const [openDepts, setOpenDepts] = useState<Record<string, boolean>>(() => {
    try {
      const stored = localStorage.getItem('shiperp.dopen');
      if (stored) return JSON.parse(stored);
    } catch (e) {
      // ignore
    }
    return { Operations: true, Import: true, Accounting: true, Admin: true };
  });

  const toggleDept = (deptName: string) => {
    setOpenDepts((prev) => {
      const next = { ...prev, [deptName]: !prev[deptName] };
      try {
        localStorage.setItem('shiperp.dopen', JSON.stringify(next));
      } catch (e) {
        // ignore
      }
      return next;
    });
  };

  // Keep active department open automatically
  useEffect(() => {
    const opsKeys = ['shipping_inst', 'bookings', 'bls', 'manifest', 'manifestreports', 'acid', 'ucr', 'refs', 'storage', 'fees'];
    const accKeys = ['vendors', 'clients', 'accounting', 'invoices', 'receipts', 'arreports', 'apreports', 'custody', 'treasury', 'banks', 'bankrec', 'cheques', 'banktx', 'bankstmt', 'bills', 'rates', 'taxrates', 'taxreports', 'finreports', 'invlayout', 'stmt', 'agstmt', 'costs', 'refreport', 'commissions'];
    const admKeys = ['hr', 'masters', 'company', 'branches', 'users', 'roles', 'audit', 'appearance', 'problems'];

    if (opsKeys.includes(currentView) && !openDepts.Operations) {
      setOpenDepts((prev) => ({ ...prev, Operations: true }));
    } else if (currentView.startsWith('imp_') && !openDepts.Import) {
      setOpenDepts((prev) => ({ ...prev, Import: true }));
    } else if (accKeys.includes(currentView) && !openDepts.Accounting) {
      setOpenDepts((prev) => ({ ...prev, Accounting: true }));
    } else if (admKeys.includes(currentView) && !openDepts.Admin) {
      setOpenDepts((prev) => ({ ...prev, Admin: true }));
    }
  }, [currentView]);

  const departments: Array<{
    name: string;
    icon: string;
    items: NavItem[];
  }> = [
    {
      name: 'Operations',
      icon: '🚢',
      items: [
        { key: 'shipping_inst', label: 'Shipping instructions', icon: <FilePlus2 className="w-4 h-4" /> },
        { key: 'bookings', label: 'Bookings', icon: <Package className="w-4 h-4" />, badge: badgeCounts.bookings },
        { key: 'bls', label: 'Bills of lading', icon: <FileText className="w-4 h-4" />, badge: badgeCounts.bls },
        { key: 'manifest', label: 'Manifest', icon: <FileSpreadsheet className="w-4 h-4" /> },
        { key: 'manifestreports', label: 'Manifest reports', icon: <BarChart3 className="w-4 h-4" /> },
        { key: 'acid', label: 'NAFEZA ACID', icon: <ShieldCheck className="w-4 h-4" />, badge: badgeCounts.acids },
        { key: 'ucr', label: 'UCR tracking', icon: <Tag className="w-4 h-4" /> },
        { key: 'refs', label: 'References', icon: <Layers className="w-4 h-4" /> },
        { key: 'storage', label: 'Container storage', icon: <Boxes className="w-4 h-4" /> },
        { key: 'fees', label: 'Amend & cancel fees', icon: <Percent className="w-4 h-4" /> },
      ],
    },
    {
      name: 'Import',
      icon: '📥',
      items: [
        { key: 'imp_files', label: 'Import files', icon: <Ship className="w-4 h-4" /> },
        { key: 'imp_do', label: 'Delivery orders & release', icon: <ShieldCheck className="w-4 h-4" /> },
        { key: 'imp_dnd', label: 'Demurrage & detention', icon: <Boxes className="w-4 h-4" /> },
        { key: 'imp_reports', label: 'Import dashboard', icon: <BarChart3 className="w-4 h-4" /> },
        { key: 'imp_rates', label: 'Import rates', icon: <Coins className="w-4 h-4" /> },
      ],
    },
    {
      name: 'Accounting',
      icon: '💰',
      items: [
        { key: 'accounting', label: 'Chart of accounts', icon: <Landmark className="w-4 h-4" />, section: 'General ledger' },
        { key: 'clients', label: 'Clients & agents', icon: <Users className="w-4 h-4" />, section: 'Clients & agents' },
        { key: 'invoices', label: 'Invoices', icon: <Receipt className="w-4 h-4" />, badge: badgeCounts.invoices },
        { key: 'receipts', label: 'Receipts, debit & credit notes', icon: <Coins className="w-4 h-4" /> },
        { key: 'stmt', label: 'Client statements', icon: <FileText className="w-4 h-4" /> },
        { key: 'agstmt', label: 'Agent statements', icon: <FileText className="w-4 h-4" /> },
        { key: 'arreports', label: 'Client & agent reports', icon: <BarChart3 className="w-4 h-4" /> },
        { key: 'vendors', label: 'Vendors', icon: <Truck className="w-4 h-4" />, section: 'Vendors' },
        { key: 'bills', label: 'Bills & payments', icon: <DollarSign className="w-4 h-4" /> },
        { key: 'apreports', label: 'Vendor reports', icon: <BarChart3 className="w-4 h-4" /> },
        { key: 'custody', label: 'Employee custodies', icon: <Briefcase className="w-4 h-4" />, section: 'Custodies' },
        { key: 'commissions', label: 'Employee commissions', icon: <Percent className="w-4 h-4" /> },
        { key: 'treasury', label: 'Treasury general ledger', icon: <Scale className="w-4 h-4" />, section: 'Treasury' },
        { key: 'banks', label: 'Banks', icon: <Building className="w-4 h-4" />, section: 'Banks' },
        { key: 'bankrec', label: 'Bank reconciliation', icon: <ShieldCheck className="w-4 h-4" /> },
        { key: 'cheques', label: 'Cheques', icon: <FileSpreadsheet className="w-4 h-4" /> },
        { key: 'banktx', label: 'Deposits & withdrawals', icon: <Coins className="w-4 h-4" /> },
        { key: 'bankstmt', label: 'Bank statements', icon: <FileText className="w-4 h-4" /> },
        { key: 'rates', label: 'Currencies & FX rates', icon: <Coins className="w-4 h-4" />, section: 'Settings & reports' },
        { key: 'taxrates', label: 'Tax rates', icon: <Scale className="w-4 h-4" /> },
        { key: 'taxreports', label: 'Tax reports', icon: <Scale className="w-4 h-4" /> },
        { key: 'finreports', label: 'Financial reports', icon: <BarChart3 className="w-4 h-4" /> },
        { key: 'invlayout', label: 'Invoice layout', icon: <Palette className="w-4 h-4" /> },
      ],
    },
    {
      name: 'Admin',
      icon: '🏢',
      items: [
        { key: 'hr', label: 'HR, KPIs & commissions', icon: <Briefcase className="w-4 h-4" />, hrOnly: true },
        { key: 'masters', label: 'All categories', icon: <Layers className="w-4 h-4" /> },
        { key: 'appearance', label: 'Appearance', icon: <Paintbrush className="w-4 h-4" /> },
        { key: 'company', label: 'Company profile', icon: <Building className="w-4 h-4" />, adminOnly: true },
        { key: 'branches', label: 'Branches', icon: <Network className="w-4 h-4" />, adminOnly: true },
        { key: 'users', label: 'Users', icon: <UserCheck className="w-4 h-4" />, adminOnly: true },
        { key: 'roles', label: 'Roles & permissions', icon: <KeyRound className="w-4 h-4" />, adminOnly: true },
        { key: 'audit', label: 'Audit log', icon: <History className="w-4 h-4" />, adminOnly: true },
        { key: 'problems', label: 'Report a problem', icon: <Bug className="w-4 h-4" /> },
      ],
    },
  ];

  // Department access: each role only sees its own department's screens (admin sees all).
  const filterItem = (item: NavItem) => canSeeView(user.role, item.key);

  return (
    <nav className="w-full md:w-64 max-h-[35dvh] md:max-h-none md:h-full bg-[var(--nav)] text-[var(--navt)] flex flex-col shrink-0 shadow-xl select-none overflow-y-auto">
      {/* Brand logo */}
      <div className="flex items-center gap-3 p-5 border-b border-white/10">
        {brand?.logo ? (
          <img
            src={brand.logo}
            alt={brand.name || 'ShipERP'}
            className="h-9 max-w-[80px] object-contain rounded bg-white/90 p-1"
          />
        ) : (
          <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-[var(--ac)] border border-white/20 shadow-inner">
            <Ship className="w-5 h-5 text-[var(--ac)]" />
          </div>
        )}
        <div className="flex flex-col">
          <span className="font-extrabold text-lg tracking-tight text-white leading-tight">
            {brand?.name || 'ShipERP'}
          </span>
          <span className="text-[10px] tracking-widest uppercase font-semibold text-white/60">
            {brand?.tag || 'Shipping line suite'}
          </span>
        </div>
      </div>

      {/* Nav List */}
      <div className="p-3 flex-1 flex flex-col gap-1.5">
        {/* Dashboard button */}
        <button
          onClick={() => onSelectView('dashboard')}
          className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
            currentView === 'dashboard'
              ? 'bg-[var(--ac)] text-[var(--onac)] font-bold shadow-md'
              : 'text-[var(--navt)] hover:bg-white/10 hover:text-white'
          }`}
        >
          <LayoutDashboard className="w-4 h-4" />
          <span>Dashboard</span>
        </button>

        {/* Departments */}
        {departments.map((dept) => {
          const visibleItems = dept.items.filter(filterItem);
          if (visibleItems.length === 0) return null;
          const isOpen = openDepts[dept.name] !== false;

          return (
            <div key={dept.name} className="mt-3">
              <button
                onClick={() => toggleDept(dept.name)}
                className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white/50 hover:text-white/90 transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <span>{dept.icon}</span>
                  <span>{dept.name}</span>
                </span>
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>

              {isOpen && (
                <div className="flex flex-col gap-1 mt-1 pl-1">
                  {visibleItems.map((item) => {
                    const isActive = currentView === item.key;
                    return (
                      <React.Fragment key={item.key}>
                      {item.section && (
                        <div className="mt-2 first:mt-0 px-3 pt-1 pb-0.5 text-[9px] font-bold uppercase tracking-widest text-white/35 border-t border-white/10 first:border-t-0">
                          {item.section}
                        </div>
                      )}
                      <button
                        onClick={() => onSelectView(item.key)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                          isActive
                            ? 'bg-[var(--ac)] text-[var(--onac)] font-bold shadow-sm'
                            : 'text-[var(--navt)] hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          {item.icon}
                          <span>{item.label}</span>
                        </span>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                              isActive
                                ? 'bg-black/20 text-[var(--onac)]'
                                : 'bg-[var(--ac2)] text-white'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
};
