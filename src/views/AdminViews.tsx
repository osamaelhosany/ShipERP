import React, { useState } from 'react';
import { ShipERPDatabase, User, Branch, CompanyBrand, RoleDef } from '../types/erp';
import { hashPassword, logAudit, uid, nowIso } from '../services/db';
import { THEME_OPTIONS } from '../components/Header';
import { applyFont } from '../utils/appearance';
import { DocHeadersPanel } from '../components/documents/DocHeadersPanel';
import { ImportDesignsPanel, ImportDesign } from '../components/documents/ImportDocs';
import { docBrand } from '../components/documents/docHeaders';
import { DesignThumb } from '../components/documents/InvoiceDesignDoc';
import { PRESETS, resolveDesignStore, sampleCtx } from '../components/documents/invoiceDesign';
import { LAYOUT_OPTIONS } from '../components/documents/printLayouts';
import { VOUCHER_LAYOUT_OPTIONS } from '../components/documents/voucherLayouts';
import { resolveLayouts, type LayoutKey, type PrintLayouts } from '../utils/printData';
import { 
  Building2, GitBranch, ShieldCheck, History, Palette, 
  Plus, KeyRound, Check, RefreshCw, Printer, Pencil, Trash2, X
} from 'lucide-react';
import { fmtDate } from '../utils/dates';
import { tempPassword } from '../utils/demo';
import {
  roleLabel, dashboardsFor, DEPARTMENT_LABELS, resolveRoles, PERMISSION_MODULES, PERMISSION_ACTIONS,
  VIEW_ONLY_MODULES, SPECIAL_PERMISSIONS, modulePermissionKeys, permKey, type PermissionAction,
} from '../utils/roles';

interface AdminViewProps {
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onThemeChange?: (theme: string) => void;
  onOpenInvoiceDesigner?: () => void;
}

/* ----------------------------------------------------
   1. COMPANY PROFILE VIEW
---------------------------------------------------- */
export const CompanyView: React.FC<AdminViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
}) => {
  const brand = db.brand || {
    name: 'ShipERP Maritime Shipping Line',
    tag: 'Liner and charter operations, documents and finance in one place.',
    address: '14 Al-Horeya Avenue, Port of Alexandria, Egypt',
    phone: '+20 3 481 9283',
    email: 'operations@shiperp.local',
    tax_no: '200-482-192',
  };

  const [name, setName] = useState(brand.name || '');
  const [tag, setTag] = useState(brand.tag || '');
  const [address, setAddress] = useState(brand.address || '');
  const [phone, setPhone] = useState(brand.phone || '');
  const [email, setEmail] = useState(brand.email || '');
  const [taxNo, setTaxNo] = useState(brand.tax_no || '');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const nextBrand: CompanyBrand = {
      ...db.brand,
      name,
      tag,
      address,
      phone,
      email,
      tax_no: taxNo,
    };

    logAudit(db, 'company.updated', `Company profile updated: ${name}`, user.email);
    onSaveDb({ ...db, brand: nextBrand });
    if (onNotify) onNotify('Company profile updated successfully!');
  };

  return (
    <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
      <h3 className="text-base font-bold text-[var(--ink)] mb-2 flex items-center gap-2">
        <Building2 className="w-5 h-5 text-[var(--ac)]" /> Shipping Line Carrier Profile
      </h3>
      <p className="text-xs text-[var(--mut)] mb-4">
        Carrier legal identity appearing on Bills of Lading, Freight Invoices, and Port Manifests.
      </p>

      <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="text-xs font-semibold text-[var(--mut)]">
          Legal Company Name
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-bold"
            required
          />
        </label>

        <label className="text-xs font-semibold text-[var(--mut)]">
          Tagline / Slogan
          <input
            type="text"
            value={tag}
            onChange={e => setTag(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>

        <label className="text-xs font-semibold text-[var(--mut)] sm:col-span-2">
          Headquarters Registered Maritime Address
          <input
            type="text"
            value={address}
            onChange={e => setAddress(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>

        <label className="text-xs font-semibold text-[var(--mut)]">
          Operations Telephone
          <input
            type="text"
            value={phone}
            onChange={e => setPhone(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>

        <label className="text-xs font-semibold text-[var(--mut)]">
          Corporate Invoicing Email
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>

        <label className="text-xs font-semibold text-[var(--mut)]">
          Egyptian Tax Registration Number
          <input
            type="text"
            value={taxNo}
            onChange={e => setTaxNo(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
          />
        </label>

        <div className="sm:col-span-2 pt-2">
          <button type="submit" className="rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 transition-opacity px-6 py-2 text-sm">
            Save Company Profile
          </button>
        </div>
      </form>
    </div>
  );
};

/* ----------------------------------------------------
   2. BRANCHES VIEW
---------------------------------------------------- */
export const BranchesView: React.FC<AdminViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
}) => {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [locode, setLocode] = useState('EGPSD');
  const [currency, setCurrency] = useState('EGP');

  const branches = db.branches;

  const handleAddBranch = (e: React.FormEvent) => {
    e.preventDefault();
    const newBr: Branch = {
      id: uid(),
      code: code.trim().toUpperCase(),
      name: name.trim(),
      city: city.trim(),
      locode: locode.trim().toUpperCase(),
      currency,
      active: true,
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextBranches = [...branches, newBr];
    logAudit(db, 'branch.added', `${newBr.name} (${newBr.code})`, user.email);
    onSaveDb({ ...db, branches: nextBranches });
    if (onNotify) onNotify(`Branch ${newBr.name} added!`);
    setCode('');
    setName('');
    setCity('');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleAddBranch} className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
        <label className="text-xs font-semibold text-[var(--mut)]">
          Branch Code
          <input
            type="text"
            placeholder="e.g. PSD"
            maxLength={4}
            value={code}
            onChange={e => setCode(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono uppercase"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Branch Name
          <input
            type="text"
            placeholder="e.g. Port Said Port Office"
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          City
          <input
            type="text"
            placeholder="e.g. Port Said"
            value={city}
            onChange={e => setCity(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Port LOCODE
          <input
            type="text"
            value={locode}
            onChange={e => setLocode(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono uppercase"
            required
          />
        </label>
        <div>
          <button type="submit" className="rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 transition-opacity w-full py-2 text-sm flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Add Branch
          </button>
        </div>
      </form>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <h3 className="text-base font-bold mb-3 text-[var(--ink)] flex items-center gap-2">
          <GitBranch className="w-5 h-5 text-[var(--ac)]" /> Operational Maritime Branches
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold text-left">Code</th>
                <th className="py-2.5 px-3 font-semibold text-left">Branch Name</th>
                <th className="py-2.5 px-3 font-semibold text-left">Port City</th>
                <th className="py-2.5 px-3 font-semibold text-left">UN/LOCODE</th>
                <th className="py-2.5 px-3 font-semibold text-left">Local Currency</th>
                <th className="py-2.5 px-3 font-semibold text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {branches.map(b => (
                <tr key={b.id}>
                  <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{b.code}</td>
                  <td className="py-2.5 px-3 font-semibold text-[var(--ink)]">{b.name}</td>
                  <td className="py-2.5 px-3">{b.city}</td>
                  <td className="py-2.5 px-3 font-mono">{b.locode}</td>
                  <td className="py-2.5 px-3"><span className="inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold border-[var(--ln)] text-[var(--ink)]">{b.currency}</span></td>
                  <td className="py-2.5 px-3"><span className="inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10">Active</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   3. USERS & ROLES VIEW
---------------------------------------------------- */
export const UsersView: React.FC<AdminViewProps> = ({
  db,
  user: currentUser,
  onSaveDb,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<User['role']>('ops');
  const [password, setPassword] = useState(() => tempPassword());
  const [resetShown, setResetShown] = useState<{ email: string; temp: string } | null>(null);

  const users = db.users;
  const roleOptions = resolveRoles(db.roles).map((r) => ({ value: r.id, label: r.name }));

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const hashed = await hashPassword(password);
    const newUser: User = {
      id: uid(),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      pass: hashed,
      role,
      branches: db.branches.map(b => b.id),
      active: true,
      must_change: true,
      created_at: nowIso(),
      created_by: currentUser.email,
    };

    const nextUsers = [...users, newUser];
    logAudit(db, 'users.created', `${newUser.name} (${newUser.role})`, currentUser.email);
    onSaveDb({ ...db, users: nextUsers });
    if (onNotify) onNotify(`User ${newUser.name} registered!`);
    setName('');
    setEmail('');
    setPassword(tempPassword());
  };

  const handleResetPass = async (targetUser: User) => {
    // One-time password, shown once to the admin; the user must change it at the next sign-in.
    const temp = tempPassword();
    const defaultHash = await hashPassword(temp);
    const nextUsers = users.map(u => {
      if (u.id === targetUser.id) {
        return { ...u, pass: defaultHash, must_change: true };
      }
      return u;
    });

    logAudit(db, 'users.pass_reset', `Reset password for ${targetUser.email}`, currentUser.email);
    onSaveDb({ ...db, users: nextUsers });
    setResetShown({ email: targetUser.email, temp });
    if (onNotify) onNotify(`One-time password for ${targetUser.email} is shown on the Users screen.`);
  };

  const activeAdmins = users.filter((u) => u.role === 'admin' && u.active).length;

  const updateUser = (target: User, patch: Partial<User>, what: string) => {
    const nextUsers = users.map((u) => (u.id === target.id ? { ...u, ...patch } : u));
    logAudit(db, 'users.updated', `${target.email}: ${what}`, currentUser.email);
    onSaveDb({ ...db, users: nextUsers });
    if (onNotify) onNotify(`${target.name}: ${what}`);
  };

  const handleRoleChange = (target: User, next: User['role']) => {
    if (next === target.role) return;
    if (target.role === 'admin' && target.active && activeAdmins <= 1) {
      if (onNotify) onNotify('At least one active system admin is required.');
      return;
    }
    updateUser(target, { role: next }, `role changed from ${roleLabel(target.role)} to ${roleLabel(next)}`);
  };

  const handleToggleActive = (target: User) => {
    if (target.id === currentUser.id) {
      if (onNotify) onNotify('You cannot disable your own account.');
      return;
    }
    if (target.active && target.role === 'admin' && activeAdmins <= 1) {
      if (onNotify) onNotify('At least one active system admin is required.');
      return;
    }
    updateUser(target, { active: !target.active }, target.active ? 'disabled' : 'enabled');
  };

  return (
    <div className="space-y-6">
      {resetShown && (
        <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-xs text-[var(--ink)] flex flex-wrap items-center justify-between gap-3">
          <span>
            One-time password for <strong>{resetShown.email}</strong>:{' '}
            <code className="px-1.5 py-0.5 rounded bg-black/10 font-mono font-bold select-all">{resetShown.temp}</code>. Give it to the user privately; they must change it at the next sign-in. It is not shown again.
          </span>
          <button type="button" onClick={() => setResetShown(null)} className="px-3 py-1 rounded-lg border border-[var(--ln)] font-semibold cursor-pointer">Done</button>
        </div>
      )}
      <form onSubmit={handleAddUser} className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
        <label className="text-xs font-semibold text-[var(--mut)]">
          Full Name
          <input
            type="text"
            placeholder="e.g. Sara Nabil"
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Email Address
          <input
            type="email"
            placeholder="sara@shiperp.local"
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Department / role
          <select
            value={role}
            onChange={e => setRole(e.target.value as any)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          >
            {roleOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Initial Password
          <input
            type="text"
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
            required
          />
        </label>
        <div>
          <button type="submit" className="rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 transition-opacity w-full py-2 text-sm flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Create User
          </button>
        </div>
      </form>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <h3 className="text-base font-bold mb-3 text-[var(--ink)] flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[var(--ac)]" /> Enterprise Access Control & Workstations
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold text-left">User</th>
                <th className="py-2.5 px-3 font-semibold text-left">Email</th>
                <th className="py-2.5 px-3 font-semibold text-left">Department / role</th>
                <th className="py-2.5 px-3 font-semibold text-left">Dashboards</th>
                <th className="py-2.5 px-3 font-semibold text-left">Status</th>
                <th className="py-2.5 px-3 font-semibold text-left">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {users.map(u => (
                <tr key={u.id}>
                  <td className="py-2.5 px-3 font-semibold text-[var(--ink)]">{u.name}</td>
                  <td className="py-2.5 px-3 font-mono text-xs">{u.email}</td>
                  <td className="py-2.5 px-3">
                    <select
                      value={u.role}
                      onChange={(e) => handleRoleChange(u, e.target.value as User['role'])}
                      aria-label={`Department / role of ${u.name}`}
                      className="px-2 py-1 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]"
                    >
                      {roleOptions.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 px-3 text-[11px] text-[var(--mut)]">
                    {dashboardsFor(u.role).map((d) => DEPARTMENT_LABELS[d]).join(', ')}
                  </td>
                  <td className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(u)}
                      title={u.active ? 'Click to disable' : 'Click to enable'}
                      className={`inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold cursor-pointer ${u.active ? 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10' : 'border-[var(--rd)] text-[var(--rd)] bg-[var(--rd)]/10'}`}
                    >
                      {u.active ? 'Active' : 'Disabled'}
                    </button>
                  </td>
                  <td className="py-2.5 px-3">
                    <button
                      onClick={() => handleResetPass(u)}
                      className="px-2 py-1 text-xs rounded border border-[var(--ln)] hover:bg-[var(--bg)] flex items-center gap-1 whitespace-nowrap"
                    >
                      <KeyRound className="w-3 h-3 text-[var(--mut)]" /> Reset Pass
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/** Audit action key as words: "booking.cancelled" -> "Booking cancelled", "nafeza.release_do_on" -> "Nafeza release do on". */
const AUDIT_NOUNS: Record<string, string> = { bl: 'B/L', bls: 'B/Ls', acid: 'ACID', ucr: 'UCR', si: 'SI', do: 'D/O', vgm: 'VGM', fx: 'FX', gl: 'GL', ap: 'AP', ar: 'AR', pass: 'password' };
export function auditActionLabel(action: string): string {
  const words = String(action || '').replace(/[._]+/g, ' ').trim().split(/\s+/).map((w) => AUDIT_NOUNS[w.toLowerCase()] || w.toLowerCase());
  const out = words.join(' ');
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/* ----------------------------------------------------
   ROLES & PERMISSIONS
   Roles are data: a name plus permission keys per screen (View / Create / Edit / Delete).
   The system admin role always holds every permission and is locked.
---------------------------------------------------- */
export const RolesView: React.FC<AdminViewProps> = ({ db, user: currentUser, onSaveDb, onNotify }) => {
  const roles = resolveRoles(db.roles);
  const [editing, setEditing] = useState<RoleDef | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [toDelete, setToDelete] = useState<RoleDef | null>(null);
  const usersCount = (id: string) => db.users.filter((u) => u.role === id).length;

  const save = (role: RoleDef) => {
    const name = role.name.trim();
    if (!name) return onNotify?.('Enter a role name.');
    if (role.permissions.length === 0) return onNotify?.('Choose at least one permission.');
    if (roles.some((r) => r.id !== role.id && r.name.trim().toLowerCase() === name.toLowerCase()))
      return onNotify?.('A role with this name already exists.');
    const saved = (db.roles || []).filter((r) => r.id !== role.id);
    const next: RoleDef = role.builtin
      ? { id: role.id, name: role.name, builtin: true, permissions: role.permissions }
      : { ...role, name, created_at: role.created_at || nowIso(), created_by: role.created_by || currentUser.email };
    logAudit(db, isNew ? 'roles.created' : 'roles.updated', `${next.name} (${next.permissions.length} permissions)`, currentUser.email);
    onSaveDb({ ...db, roles: [...saved, next] });
    onNotify?.(isNew ? `Role ${next.name} created.` : `Role ${next.name} saved.`);
    setEditing(null);
  };

  const remove = (role: RoleDef) => {
    if (usersCount(role.id) > 0) {
      onNotify?.('This role is assigned to users. Move them to another role first.');
      setToDelete(null);
      return;
    }
    logAudit(db, 'roles.deleted', role.name, currentUser.email);
    onSaveDb({ ...db, roles: (db.roles || []).filter((r) => r.id !== role.id) });
    onNotify?.(`Role ${role.name} deleted.`);
    setToDelete(null);
  };

  if (editing) {
    return (
      <RoleForm
        role={editing}
        isNew={isNew}
        onCancel={() => setEditing(null)}
        onSave={save}
        onReset={editing.builtin && editing.id !== 'admin' ? () => {
          logAudit(db, 'roles.updated', `${editing.name}: reset to defaults`, currentUser.email);
          onSaveDb({ ...db, roles: (db.roles || []).filter((r) => r.id !== editing.id) });
          onNotify?.(`${editing.name} reset to its default permissions.`);
          setEditing(null);
        } : undefined}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[var(--ac)]" /> Roles & Permissions
            </h3>
            <p className="text-xs text-[var(--mut)] mt-1">Create roles and choose exactly what each one can do in every feature.</p>
          </div>
          <button
            type="button"
            onClick={() => { setIsNew(true); setEditing({ id: uid(), name: '', permissions: [] }); }}
            className="rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 px-4 py-2 text-sm flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Add role
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold text-left">Role</th>
                <th className="py-2.5 px-3 font-semibold text-left">Permissions</th>
                <th className="py-2.5 px-3 font-semibold text-right">Users</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {roles.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[var(--ink)]">{r.name}</span>
                      {r.id === 'admin' && (
                        <span className="px-2 py-0.5 rounded-full border border-[var(--ac)] text-[var(--ac)] bg-[var(--ac)]/10 text-[10px] font-bold">System role</span>
                      )}
                      {r.builtin && r.id !== 'admin' && (
                        <span className="px-2 py-0.5 rounded-full border border-[var(--ln)] text-[var(--mut)] text-[10px] font-bold">Built-in</span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-[var(--mut)]">
                    {r.id === 'admin' ? 'All permissions' : `${r.permissions.length} permissions`}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{usersCount(r.id)}</td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        title={r.id === 'admin' ? 'View' : 'Edit'}
                        aria-label={`Edit ${r.name}`}
                        onClick={() => { setIsNew(false); setEditing(r); }}
                        className="p-1.5 rounded-lg border border-[var(--ln)] hover:bg-[var(--bg)] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {!r.builtin && (
                        <button
                          type="button"
                          title="Delete"
                          aria-label={`Delete ${r.name}`}
                          onClick={() => setToDelete(r)}
                          className="p-1.5 rounded-lg border border-[var(--rd)] text-[var(--rd)] hover:bg-[var(--rd)]/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {toDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-6 shadow-xl space-y-4">
            <h4 className="text-base font-bold text-[var(--ink)]">Delete this role?</h4>
            <p className="text-sm text-[var(--mut)]">
              The role "{toDelete.name}" will be removed. This only works when no user is assigned to it.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setToDelete(null)} className="px-4 py-2 rounded-lg border border-[var(--ln)] text-sm font-semibold cursor-pointer">Cancel</button>
              <button type="button" onClick={() => remove(toDelete)} className="px-4 py-2 rounded-lg bg-[var(--rd)] text-white text-sm font-semibold cursor-pointer">Delete role</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ACTION_LABELS: Record<PermissionAction, string> = { view: 'View', create: 'Create', edit: 'Edit', delete: 'Delete' };

const RoleForm: React.FC<{
  role: RoleDef;
  isNew: boolean;
  onCancel: () => void;
  onSave: (r: RoleDef) => void;
  onReset?: () => void;
}> = ({ role, isNew, onCancel, onSave, onReset }) => {
  const [name, setName] = useState(role.name);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(role.permissions));
  const locked = role.id === 'admin';
  const nameLocked = locked || !!role.builtin;

  const setMany = (keys: string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
      return next;
    });
  };

  const groups = Array.from(new Set(PERMISSION_MODULES.map((m) => m.group)));
  const allKeys = [...PERMISSION_MODULES.flatMap((m) => modulePermissionKeys(m.key)), ...SPECIAL_PERMISSIONS.map((p) => p.key)];
  const specialsOf = (mod: string) => SPECIAL_PERMISSIONS.filter((p) => p.module === mod);

  const Box: React.FC<{ keys: string[]; label: string }> = ({ keys, label }) => {
    const n = keys.filter((k) => selected.has(k)).length;
    return (
      <input
        type="checkbox"
        aria-label={label}
        checked={n === keys.length && n > 0}
        ref={(el) => { if (el) el.indeterminate = n > 0 && n < keys.length; }}
        disabled={locked}
        onChange={(e) => {
          const on = e.target.checked;
          // Granting create/edit/delete implies view; removing view removes the rest.
          const extra: string[] = [];
          keys.forEach((k) => {
            const [mod, act] = k.split('.');
            if (on && act !== 'view') extra.push(permKey(mod, 'view'));
            if (!on && act === 'view') extra.push(...modulePermissionKeys(mod));
          });
          setMany([...keys, ...extra], on);
        }}
        className="h-4 w-4 cursor-pointer accent-[var(--ac)] disabled:cursor-not-allowed disabled:opacity-60"
      />
    );
  };

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSave({ ...role, name, permissions: allKeys.filter((k) => selected.has(k)) }); }}
      className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[var(--ac)]" /> {isNew ? 'New role' : 'Edit role'}
          </h3>
          <p className="text-xs text-[var(--mut)] mt-1">
            {isNew ? 'Name the role, then tick what it is allowed to do.' : 'Changes apply to every user with this role right away.'}
          </p>
        </div>
        <button type="button" onClick={onCancel} aria-label="Close" className="p-1.5 rounded-lg border border-[var(--ln)] hover:bg-[var(--bg)] cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      {locked && (
        <p className="rounded-xl bg-amber-500/10 border border-amber-500/40 px-4 py-3 text-sm text-[var(--ink)]">
          The system admin role always has every permission and cannot be edited or deleted.
        </p>
      )}

      <label className="block max-w-md text-xs font-semibold text-[var(--mut)]">
        Role name
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={nameLocked}
          placeholder="e.g. Documentation clerk"
          className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] disabled:opacity-60"
          required
        />
      </label>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[var(--ink)]">Permissions</h4>
            <p className="text-xs text-[var(--mut)]">Tick the operations this role can perform in each feature.</p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full border border-[var(--ac)] text-[var(--ac)] bg-[var(--ac)]/10 text-[11px] font-bold">
            {selected.size} selected
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[var(--ln)]">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--ln)] bg-[var(--bg)] text-xs text-[var(--mut)]">
                <th className="px-4 py-3 text-left font-medium">Feature</th>
                <th className="px-2 py-3 text-center font-medium">All</th>
                {PERMISSION_ACTIONS.map((a) => (
                  <th key={a} className="px-2 py-3 text-center font-medium">{ACTION_LABELS[a]}</th>
                ))}
                <th className="px-4 py-3 text-left font-medium">Special actions</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const mods = PERMISSION_MODULES.filter((m) => m.group === g);
                const gKeys = mods.flatMap((m) => modulePermissionKeys(m.key));
                return (
                  <React.Fragment key={g}>
                    <tr className="border-b border-[var(--ln)] bg-[var(--bg)]/60">
                      <td className="px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-[var(--mut)]">{g}</td>
                      <td className="px-2 py-2 text-center"><Box keys={gKeys} label={`All - ${g}`} /></td>
                      {PERMISSION_ACTIONS.map((a) => {
                        const keys = mods.filter((m) => a === 'view' || !VIEW_ONLY_MODULES.has(m.key)).map((m) => permKey(m.key, a));
                        return <td key={a} className="px-2 py-2 text-center"><Box keys={keys} label={`${ACTION_LABELS[a]} - ${g}`} /></td>;
                      })}
                      <td />
                    </tr>
                    {mods.map((m) => (
                      <tr key={m.key} className="border-b border-[var(--ln)] last:border-b-0">
                        <td className="px-4 py-2.5 font-semibold text-[var(--ink)]">{m.label}</td>
                        <td className="px-2 py-2.5 text-center"><Box keys={[...modulePermissionKeys(m.key), ...specialsOf(m.key).map((p) => p.key)]} label={`All - ${m.label}`} /></td>
                        {PERMISSION_ACTIONS.map((a) => (
                          <td key={a} className="px-2 py-2.5 text-center">
                            {a !== 'view' && VIEW_ONLY_MODULES.has(m.key) ? (
                              <span className="text-[var(--mut)]/40">-</span>
                            ) : (
                              <Box keys={[permKey(m.key, a)]} label={`${ACTION_LABELS[a]} - ${m.label}`} />
                            )}
                          </td>
                        ))}
                        <td className="px-4 py-2.5">
                          {specialsOf(m.key).length === 0 ? (
                            <span className="text-[var(--mut)]/40">-</span>
                          ) : (
                            specialsOf(m.key).map((p) => (
                              <label key={p.key} className="flex items-center gap-2 text-xs text-[var(--ink)] cursor-pointer">
                                <Box keys={[p.key]} label={p.label} /> {p.label}
                              </label>
                            ))
                          )}
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {!locked && (
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 px-5 py-2 text-sm flex items-center gap-2">
            <Check className="w-4 h-4" /> {isNew ? 'Create role' : 'Save role'}
          </button>
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg border border-[var(--ln)] text-sm font-semibold cursor-pointer">Cancel</button>
          {onReset && (
            <button type="button" onClick={onReset} className="px-4 py-2 rounded-lg border border-[var(--ln)] text-sm font-semibold cursor-pointer flex items-center gap-2">
              <RefreshCw className="w-4 h-4" /> Reset to defaults
            </button>
          )}
        </div>
      )}
    </form>
  );
};

/* ----------------------------------------------------
   4. AUDIT LOG VIEW
---------------------------------------------------- */
export const AuditView: React.FC<AdminViewProps> = ({ db }) => {
  const audit = db.audit || [];

  return (
    <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <History className="w-5 h-5 text-[var(--ac)]" /> Immutable System Audit Trail
          </h3>
          <p className="text-xs text-[var(--mut)] m-0 mt-1">
            Tracks all document generations, cargo releases, and financial actions.
          </p>
        </div>
        <span className="inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10">{audit.length} Logged Events</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
              <th className="py-2.5 px-3 font-semibold text-left">Timestamp</th>
              <th className="py-2.5 px-3 font-semibold text-left">Operator</th>
              <th className="py-2.5 px-3 font-semibold text-left">Action Category</th>
              <th className="py-2.5 px-3 font-semibold text-left">Event Parameters & Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {audit.map((a, i) => (
              <tr key={i}>
                <td className="py-2.5 px-3 font-mono text-[var(--mut)] whitespace-nowrap">
                  {fmtDate(a.at)}
                </td>
                <td className="py-2.5 px-3 font-semibold text-[var(--ink)]">{a.user}</td>
                <td className="py-2.5 px-3">
                  <span className="inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold border-[var(--ln)] text-[var(--ink)]" title={a.action}>{auditActionLabel(a.action)}</span>
                </td>
                <td className="py-2.5 px-3 font-mono text-xs">{a.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   5. APPEARANCE & THEMES VIEW
---------------------------------------------------- */
export const AppearanceView: React.FC<AdminViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
  onThemeChange,
  onOpenInvoiceDesigner,
}) => {
  const layouts = resolveLayouts(db.print_layouts);
  const invStore = resolveDesignStore(db);
  const invCtx = sampleCtx(db);
  const selectInvoiceDesign = (id: string) => {
    onSaveDb({ ...db, inv_designs: { ...invStore, active: id } });
    onNotify?.(`Invoices will print with the "${invStore.items.find((d) => d.id === id)?.name}" design`);
  };
  const docGroups: Array<{ key: keyof PrintLayouts; title: string; hint: string }> = [
    { key: 'booking', title: 'Booking confirmation', hint: 'Printed from Bookings > Print confirmation.' },
    { key: 'bl', title: 'Bill of lading / sea waybill', hint: 'Used for drafts, originals and copies. Containers and seals come from the booking container list.' },
    { key: 'manifest', title: 'Cargo manifest', hint: 'Landscape A4. The dangerous goods manifest keeps its own IMDG format.' },
    { key: 'receipt', title: 'Receipt voucher', hint: 'Money received from clients and agents. Printed from Receipts and from an invoice after Receive payment.' },
    { key: 'payment', title: 'Payment voucher', hint: 'Money paid to vendors. Printed from Vendor bills > Bill payments after Pay bills.' },
  ];
  const layoutOptions = { ...LAYOUT_OPTIONS, receipt: VOUCHER_LAYOUT_OPTIONS, payment: VOUCHER_LAYOUT_OPTIONS };
  const handleSelectLayout = (doc: keyof PrintLayouts, key: LayoutKey) => {
    onSaveDb({ ...db, print_layouts: { ...layouts, [doc]: key } });
    const name = layoutOptions[doc].find((o) => o.key === key)?.name || key;
    if (onNotify) onNotify(`${docGroups.find((g) => g.key === doc)?.title} will print with layout ${key}: ${name}`);
  };

  const rawTheme = localStorage.getItem('shiperp.theme') || user.prefs?.theme || 'ocean';
  const currentTheme = rawTheme === 'harbor' ? 'harbor' : 'ocean';
  const currentFont = localStorage.getItem('shiperp.font') || user.prefs?.font || 'system';

  const fonts = [
    { id: 'system', name: 'System Default Sans (SF / Segoe UI / Roboto)' },
    { id: 'inter', name: 'Inter (Modern Technical Sans)' },
    { id: 'poppins', name: 'Poppins (Geometric Modern)' },
    { id: 'ibm', name: 'IBM Plex Sans (Industrial Maritime)' },
    { id: 'merriweather', name: 'Merriweather (Classic Editorial Serif)' }
  ];

  const handleSelectTheme = (tid: string) => {
    const nextTheme = tid === 'harbor' ? 'harbor' : 'ocean';
    localStorage.setItem('shiperp.theme', nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
    if (onThemeChange) onThemeChange(nextTheme);
    const label = THEME_OPTIONS.find((t) => t.key === nextTheme)?.name || nextTheme;
    if (onNotify) onNotify(`Theme updated to ${label}`);
  };

  const handleSelectFont = (fid: string) => {
    localStorage.setItem('shiperp.font', fid);
    applyFont(fid);
    if (onNotify) onNotify(`Typography font changed to [${fid}]`);
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
          <Palette className="w-5 h-5 text-[var(--ac)]" /> Color Palette & Theme Engine
        </h3>
        <p className="text-xs text-[var(--mut)]">
          Choose between Ocean Light for daytime terminal operations or Harbor Dark for low-light bridge monitoring.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {THEME_OPTIONS.map(t => (
            <button
              key={t.key}
              onClick={() => handleSelectTheme(t.key)}
              className={`p-4 rounded-xl border text-left transition flex flex-col justify-between h-24 relative overflow-hidden cursor-pointer ${
                currentTheme === t.key
                  ? 'border-[var(--ac)] ring-2 ring-[var(--ac)]/40 bg-[var(--sf)]'
                  : 'border-[var(--ln)] bg-[var(--sf)] hover:border-[var(--mut)]'
              }`}
            >
              <div className="flex justify-between items-center">
                <span className="text-sm font-bold text-[var(--ink)]">{t.name}</span>
                <span
                  className="w-5 h-5 rounded-full border border-[var(--ln)]"
                  style={{
                    background: t.key === 'harbor' ? '#0b1520' : '#eaf1f6',
                    boxShadow: `inset 0 0 0 4px ${t.key === 'harbor' ? '#4aa3e0' : '#0f6cbd'}`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--mut)]">
                <span>{t.key === 'harbor' ? 'Low-light dark mode' : 'Crisp daytime light mode'}</span>
                {currentTheme === t.key && (
                  <span className="font-bold text-[var(--ac)] flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" /> Active
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
        <h3 className="text-base font-bold text-[var(--ink)] m-0">Typography & Interface Font</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {fonts.map(f => (
            <button
              key={f.id}
              onClick={() => handleSelectFont(f.id)}
              className={`p-3 rounded-xl border text-left text-xs transition ${
                currentFont === f.id
                  ? 'border-[var(--ac)] ring-2 ring-[var(--ac)]/40 bg-[var(--sf)] font-bold text-[var(--ink)]'
                  : 'border-[var(--ln)] bg-[var(--sf)] text-[var(--mut)] hover:border-[var(--mut)]'
              }`}
            >
              {f.name}
            </button>
          ))}
        </div>
      </div>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-5">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <Printer className="w-5 h-5 text-[var(--ac)]" /> Document Print Layouts
          </h3>
          <p className="text-xs text-[var(--mut)] mt-1 mb-0">
            Choose how each document prints for the whole company. All layouts are A4; the logo and company details each one prints are set under Document headers below.
          </p>
        </div>
        {docGroups.map((g) => (
          <div key={g.key} className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-sm font-bold text-[var(--ink)] m-0">{g.title}</h4>
              <span className="text-[11px] text-[var(--mut)]">{g.hint}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {layoutOptions[g.key].map((o) => {
                const active = layouts[g.key] === o.key;
                return (
                  <button
                    key={o.key}
                    onClick={() => handleSelectLayout(g.key, o.key)}
                    aria-pressed={active}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer flex gap-3 items-start ${
                      active
                        ? 'border-[var(--ac)] ring-2 ring-[var(--ac)]/40 bg-[var(--sf)]'
                        : 'border-[var(--ln)] bg-[var(--sf)] hover:border-[var(--mut)]'
                    }`}
                  >
                    <span
                      className={`shrink-0 w-7 h-7 rounded-lg grid place-items-center text-xs font-black ${
                        active ? 'bg-[var(--ac)] text-[var(--onac)]' : 'bg-[var(--ln)] text-[var(--ink)]'
                      }`}
                    >
                      {o.key}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                        {o.name}
                        {active && <Check className="w-3.5 h-3.5 text-[var(--ac)]" />}
                      </span>
                      <span className="block text-[11px] text-[var(--mut)] mt-0.5 leading-snug">{o.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <ImportDesignsPanel
        files={db.imports || []}
        brand={docBrand(db, 'import')}
        value={db.print_layouts?.import || 'classic'}
        readOnly={user.role === 'viewer'}
        onChange={(k: ImportDesign) => {
          const next = { ...db, print_layouts: { ...(db.print_layouts || {}), import: k } };
          logAudit(next, 'appearance.import_design', k, user.email);
          onSaveDb(next);
          onNotify?.(`Import documents now print in the ${k} design.`);
        }}
      />
      <DocHeadersPanel db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} />

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
              <Printer className="w-5 h-5 text-[var(--ac)]" /> Invoice designs
            </h3>
            <p className="text-xs text-[var(--mut)] mt-1 mb-0">
              Pick the design every tax invoice prints with. Open the designer to move elements, choose the data to print, add labels and tables, and type the company details.
            </p>
          </div>
          {onOpenInvoiceDesigner && (
            <button onClick={onOpenInvoiceDesigner} className="px-3 py-1.5 text-xs rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer">
              Open invoice designer
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {invStore.items.map((d) => {
            const active = invStore.active === d.id;
            return (
              <button
                key={d.id}
                onClick={() => selectInvoiceDesign(d.id)}
                aria-pressed={active}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col gap-2 items-center ${
                  active ? 'border-[var(--ac)] ring-2 ring-[var(--ac)]/40' : 'border-[var(--ln)] hover:border-[var(--mut)]'
                } bg-[var(--sf)]`}
              >
                <DesignThumb design={d} ctx={invCtx} width={170} />
                <span className="w-full">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                    {d.name} {active && <Check className="w-3.5 h-3.5 text-[var(--ac)]" />}
                  </span>
                  <span className="block text-[11px] text-[var(--mut)] leading-snug">
                    {PRESETS.find((p) => p.key === d.preset)?.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {!invStore.active && (
          <p className="text-[11px] text-[var(--mut)] m-0">No design picked yet: invoices print with the standard layout until you choose one.</p>
        )}
      </div>
    </div>
  );
};
