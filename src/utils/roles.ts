import type { UserRole } from '../types/erp';

/**
 * Department access by user role.
 * admin sees every department; ops / finance / hr see only their own department's dashboard and menus;
 * viewer keeps read-only access to the working screens and gets the operations dashboard.
 */
export type Department = 'ops' | 'import' | 'finance' | 'hr';

export const DEPARTMENT_LABELS: Record<Department, string> = {
  ops: 'Operations',
  import: 'Import operations',
  finance: 'Accounting & finance',
  hr: 'HR & personnel',
};

export const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: 'admin', label: 'System admin (all departments)' },
  { value: 'ops', label: 'Operations' },
  { value: 'finance', label: 'Accounting & finance' },
  { value: 'hr', label: 'HR & personnel' },
  { value: 'viewer', label: 'Viewer (read-only)' },
];

export const roleLabel = (r: UserRole | string): string => ROLE_OPTIONS.find((o) => o.value === r)?.label || String(r);

/** Dashboards a role may open, in tab order. */
export function dashboardsFor(role: UserRole | string): Department[] {
  switch (role) {
    case 'admin':
      return ['ops', 'import', 'finance', 'hr'];
    case 'finance':
      return ['finance'];
    case 'hr':
      return ['hr'];
    case 'ops':
    case 'viewer':
    default:
      return ['ops', 'import'];
  }
}

export const OPS_VIEWS = ['shipping_inst', 'bookings', 'bls', 'manifest', 'manifestreports', 'acid', 'ucr', 'refs', 'storage', 'fees', 'imp_files', 'imp_do', 'imp_dnd', 'imp_reports', 'imp_rates'];
export const FINANCE_VIEWS = [
  'accounting', 'clients', 'invoices', 'receipts', 'stmt', 'agstmt', 'arreports', 'vendors', 'bills', 'apreports', 'custody',
  'treasury', 'banks', 'bankrec', 'cheques', 'banktx', 'bankstmt', 'rates', 'taxrates', 'taxreports', 'finreports', 'invlayout',
  'costs', 'refreport', 'commissions',
];
/** Operations screens finance also works in: fee approval and fee invoicing. */
export const FINANCE_SHARED_OPS_VIEWS = ['fees'];
export const HR_VIEWS = ['hr'];
export const ADMIN_ONLY_VIEWS = ['company', 'branches', 'users', 'audit'];
/** Open to every signed-in user. */
export const COMMON_VIEWS = ['dashboard', 'appearance'];
/** Master data (ports, vessels, customers...) is needed by operations and finance alike. */
export const SHARED_MASTER_VIEWS = ['masters'];

/** Whether a role may open a screen. */
export function canSeeView(role: UserRole | string, view: string): boolean {
  if (COMMON_VIEWS.includes(view)) return true;
  if (role === 'admin') return true;
  if (ADMIN_ONLY_VIEWS.includes(view)) return false;
  switch (role) {
    case 'ops':
      return OPS_VIEWS.includes(view) || SHARED_MASTER_VIEWS.includes(view);
    case 'finance':
      return FINANCE_VIEWS.includes(view) || FINANCE_SHARED_OPS_VIEWS.includes(view) || SHARED_MASTER_VIEWS.includes(view);
    case 'hr':
      return HR_VIEWS.includes(view);
    case 'viewer':
      // Read-only staff keep the working screens (not HR files or pay data, not admin).
      return !HR_VIEWS.includes(view) && view !== 'commissions';
    default:
      return false;
  }
}
