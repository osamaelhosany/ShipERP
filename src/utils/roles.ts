import type { RoleDef, UserRole } from '../types/erp';

/**
 * Department access by user role.
 * admin sees every department; ops / finance / hr see only their own department's dashboard and menus;
 * viewer keeps read-only access to the working screens and gets the export and import dashboards.
 */
/** Main dashboard tabs, in display order: Export, Import, Financial, Admin (system administration and HR). */
export type Department = 'export' | 'import' | 'finance' | 'admin';

export const DEPARTMENT_LABELS: Record<Department, string> = {
  export: 'Export',
  import: 'Import',
  finance: 'Financial',
  admin: 'Admin',
};

export const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: 'admin', label: 'System admin (all departments)' },
  { value: 'ops', label: 'Operations' },
  { value: 'finance', label: 'Accounting & finance' },
  { value: 'hr', label: 'HR & personnel' },
  { value: 'viewer', label: 'Viewer (read-only)' },
];

export const roleLabel = (r: UserRole | string): string =>
  registry.find((x) => x.id === r && !x.builtin)?.name || ROLE_OPTIONS.find((o) => o.value === r)?.label || String(r);

/** Dashboards a role may open, in tab order. A custom role gets each department dashboard it has a screen in. */
export function dashboardsFor(role: UserRole | string): Department[] {
  const custom = customRole(role);
  if (custom) {
    const has = (views: string[]) => views.some((v) => custom.permissions.includes(`${v}.view`));
    const out: Department[] = [];
    if (has(EXPORT_VIEWS)) out.push('export');
    if (has(IMPORT_VIEWS)) out.push('import');
    if (has(FINANCE_VIEWS)) out.push('finance');
    if (has([...HR_VIEWS, ...ADMIN_ONLY_VIEWS])) out.push('admin');
    return out;
  }
  switch (role) {
    case 'admin':
      return ['export', 'import', 'finance', 'admin'];
    case 'finance':
      return ['finance'];
    case 'hr':
      return ['admin'];
    case 'ops':
    case 'viewer':
    default:
      return ['export', 'import'];
  }
}

export const OPS_VIEWS = ['shipping_inst', 'bookings', 'bls', 'manifest', 'manifestreports', 'acid', 'ucr', 'refs', 'storage', 'fees', 'imp_files', 'imp_do', 'imp_dnd', 'imp_reports', 'imp_rates'];
/** Screens behind the Export dashboard tab (booking to sailing). */
export const EXPORT_VIEWS = ['shipping_inst', 'bookings', 'bls', 'manifest', 'manifestreports', 'ucr', 'refs', 'storage', 'fees'];
/** Screens behind the Import dashboard tab. NAFEZA ACID and the e-manifest are Egyptian import formalities. */
export const IMPORT_VIEWS = ['imp_files', 'imp_do', 'imp_dnd', 'imp_reports', 'imp_rates', 'acid'];
export const FINANCE_VIEWS = [
  'accounting', 'clients', 'invoices', 'receipts', 'arreports', 'vendors', 'bills', 'apreports', 'custody',
  'treasury', 'banks', 'bankrec', 'cheques', 'banktx', 'bankstmt', 'rates', 'taxrates', 'taxreports', 'finreports', 'invlayout',
  'refreport', 'commissions',
];
/** Operations screens finance also works in: fee approval and fee invoicing. */
export const FINANCE_SHARED_OPS_VIEWS = ['fees'];
export const HR_VIEWS = ['hr'];
export const ADMIN_ONLY_VIEWS = ['company', 'branches', 'users', 'roles', 'audit'];
/** Open to every signed-in user. */
export const COMMON_VIEWS = ['dashboard', 'appearance', 'problems'];
/** Master data (ports, vessels, customers...) is needed by operations and finance alike. */
export const SHARED_MASTER_VIEWS = ['masters'];

/** Default screen access of the built-in department roles. */
export function builtinCanSeeView(role: UserRole | string, view: string): boolean {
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

/* ---------------- Roles & permissions (roles as data) ---------------- */

export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete'] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

/** Every screen a role can be granted, grouped like the sidebar. */
export const PERMISSION_MODULES: Array<{ group: string; key: string; label: string }> = [
  { group: 'Operations', key: 'shipping_inst', label: 'Shipping instructions' },
  { group: 'Operations', key: 'bookings', label: 'Bookings' },
  { group: 'Operations', key: 'bls', label: 'Bills of lading' },
  { group: 'Operations', key: 'manifest', label: 'Manifest' },
  { group: 'Operations', key: 'manifestreports', label: 'Manifest reports' },
  { group: 'Operations', key: 'acid', label: 'NAFEZA ACID' },
  { group: 'Operations', key: 'ucr', label: 'UCR tracking' },
  { group: 'Operations', key: 'refs', label: 'References' },
  { group: 'Operations', key: 'storage', label: 'Container storage' },
  { group: 'Operations', key: 'fees', label: 'Amend & cancel fees' },
  { group: 'Import', key: 'imp_files', label: 'Import files' },
  { group: 'Import', key: 'imp_do', label: 'Delivery orders & release' },
  { group: 'Import', key: 'imp_dnd', label: 'Demurrage & detention' },
  { group: 'Import', key: 'imp_reports', label: 'Import dashboard' },
  { group: 'Import', key: 'imp_rates', label: 'Import rates' },
  { group: 'Accounting', key: 'accounting', label: 'Chart of accounts' },
  { group: 'Accounting', key: 'treasury', label: 'Treasury (debit / credit)' },
  { group: 'Accounting', key: 'banktx', label: 'Bank transactions' },
  { group: 'Accounting', key: 'cheques', label: 'Cheques (in bank transactions)' },
  { group: 'Accounting', key: 'banks', label: 'Bank accounts (in bank transactions)' },
  { group: 'Accounting', key: 'bankstmt', label: 'Bank statements' },
  { group: 'Accounting', key: 'bankrec', label: 'Bank reconciliation' },
  { group: 'Accounting', key: 'finreports', label: 'Financial reports' },
  { group: 'Accounting', key: 'taxreports', label: 'Tax reports' },
  { group: 'Accounting', key: 'refreport', label: 'Reference profitability' },
  { group: 'Accounting', key: 'custody', label: 'Employee custodies' },
  { group: 'Accounting', key: 'commissions', label: 'Employee commissions' },
  { group: 'Accounting', key: 'rates', label: 'Currencies & FX rates' },
  { group: 'Accounting', key: 'taxrates', label: 'Tax rates' },
  { group: 'Accounting', key: 'invlayout', label: 'Invoice layout' },
  { group: 'Customers & agents', key: 'clients', label: 'Clients & agents' },
  { group: 'Customers & agents', key: 'invoices', label: 'Invoices' },
  { group: 'Customers & agents', key: 'receipts', label: 'Receipts, debit & credit notes' },
  { group: 'Customers & agents', key: 'arreports', label: 'Reports (balances, aging, statements)' },
  { group: 'Vendors', key: 'vendors', label: 'Vendors' },
  { group: 'Vendors', key: 'bills', label: 'Bills & pay bills' },
  { group: 'Vendors', key: 'apreports', label: 'Reports (balances, aging, statements)' },
  { group: 'Admin', key: 'hr', label: 'HR, KPIs & commissions' },
  { group: 'Admin', key: 'masters', label: 'All categories' },
  { group: 'Admin', key: 'company', label: 'Company profile' },
  { group: 'Admin', key: 'branches', label: 'Branches' },
  { group: 'Admin', key: 'users', label: 'Users' },
  { group: 'Admin', key: 'roles', label: 'Roles & permissions' },
  { group: 'Admin', key: 'audit', label: 'Audit log' },
];

/** Screens that are read-only by nature: only the View permission applies. */
export const VIEW_ONLY_MODULES = new Set([
  'manifestreports', 'arreports', 'apreports', 'refreport', 'bankstmt', 'taxreports', 'finreports', 'imp_reports', 'audit',
]);

export const permKey = (module: string, action: PermissionAction) => `${module}.${action}`;

export function modulePermissionKeys(module: string): string[] {
  return VIEW_ONLY_MODULES.has(module) ? [permKey(module, 'view')] : PERMISSION_ACTIONS.map((a) => permKey(module, a));
}

/** Dedicated operations granted on their own (the matrix's "Special actions" column). */
export const SPECIAL_PERMISSIONS: Array<{ module: string; key: string; label: string; defaultFor: string[] }> = [
  { module: 'acid', key: 'acid.issue_do', label: 'Issue D/O', defaultFor: ['ops'] },
];

export const ALL_PERMISSION_KEYS: string[] = [
  ...PERMISSION_MODULES.flatMap((m) => modulePermissionKeys(m.key)),
  ...SPECIAL_PERMISSIONS.map((p) => p.key),
];

/** Permissions a built-in role starts with: what its department opens today (viewer gets View only). */
export function builtinPermissions(role: UserRole | string): string[] {
  if (role === 'admin') return [...ALL_PERMISSION_KEYS];
  return [
    ...PERMISSION_MODULES.filter((m) => builtinCanSeeView(role, m.key)).flatMap((m) =>
      role === 'viewer' ? [permKey(m.key, 'view')] : modulePermissionKeys(m.key),
    ),
    ...SPECIAL_PERMISSIONS.filter((p) => p.defaultFor.includes(String(role))).map((p) => p.key),
  ];
}

/** The role list shown on Roles & permissions: built-ins (as saved, or their defaults) then custom roles. */
export function resolveRoles(saved: RoleDef[] | undefined): RoleDef[] {
  const list = saved || [];
  const builtins: RoleDef[] = ROLE_OPTIONS.map((o) => {
    const s = list.find((r) => r.id === o.value);
    return { id: o.value, name: o.label, builtin: true, permissions: o.value === 'admin' ? [...ALL_PERMISSION_KEYS] : s?.permissions ?? builtinPermissions(o.value) };
  });
  return [...builtins, ...list.filter((r) => !r.builtin)];
}

let registry: RoleDef[] = [];
/** Called by the app with the saved roles so screen access follows them. */
export function setRoleRegistry(saved: RoleDef[] | undefined): void {
  registry = (saved || []).map((r) => ({ ...r, permissions: upgradeRetiredPermissions(r.permissions) }));
}

/**
 * Screens retired in the accounting restructure and the screen that now does their job: the invoice-only
 * client / agent statements gave way to the statement of account under Customers & agents › Reports, and the
 * unlinked direct-costs screen to the Direct costs tab of Vendors › Bills & pay bills.
 */
export const RETIRED_VIEWS: Record<string, string> = { stmt: 'arreports', agstmt: 'arreports', costs: 'bills' };

/** A saved role's keys with each retired screen's key carried over to its replacement (only actions it has). */
export function upgradeRetiredPermissions(keys: string[] | undefined): string[] {
  const out = new Set<string>();
  for (const k of keys || []) {
    const [mod, action] = k.split('.');
    const to = RETIRED_VIEWS[mod];
    if (!to) out.add(k);
    else if (modulePermissionKeys(to).includes(permKey(to, action as PermissionAction))) out.add(permKey(to, action as PermissionAction));
  }
  return [...out];
}

/** A custom role, or a built-in whose permissions were edited (admin is never overridden). */
function customRole(role: UserRole | string): RoleDef | undefined {
  if (role === 'admin') return undefined;
  return registry.find((r) => r.id === role);
}

/** Whether a role holds a permission key (admin holds all). */
export function hasPermission(role: UserRole | string, key: string): boolean {
  if (role === 'admin') return true;
  const r = customRole(role);
  return r ? r.permissions.includes(key) : builtinPermissions(role).includes(key);
}

/** Whether a role may open a screen. */
export function canSeeView(role: UserRole | string, view: string): boolean {
  if (COMMON_VIEWS.includes(view)) return true;
  if (role === 'admin') return true;
  const r = customRole(role);
  return r ? r.permissions.includes(permKey(view, 'view')) : builtinCanSeeView(role, view);
}
