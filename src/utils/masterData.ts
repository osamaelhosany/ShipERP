/**
 * Master-data catalogue ("All categories").
 *
 * One definition per category: the fields a shipping-line ERP keeps for it,
 * where its rows are stored, how other screens pick it from a dropdown, how it
 * is validated, and where it is referenced (so delete can be blocked while the
 * item is still in use).
 *
 * This module must not import from services/db.ts at module level for values
 * used at init time, because db.ts is imported by most views. Only types and
 * call-time helpers are imported.
 */
import { MasterGenericItem, ShipERPDatabase } from '../types/erp';
import { checkContainerNo } from './siFields';
import { ACCOUNT_TYPES, accountDeleteBlockers, nextAccountCode, normalizeAccountType, relinkServiceItems } from './ledger';
import { DEPARTMENTS, EMP_STATUS, EMP_TYPES, employeeDeleteBlockers, parseEgyptianNationalId } from './hr';
import { TAX_KINDS, checkTaxRate } from './taxRates';
import { getBranchCode, seq } from '../services/db';

export type MasterGroup = 'Operations department' | 'Import department' | 'Accounting department' | 'Admin department';

export type MasterFieldKind = 'text' | 'number' | 'select' | 'date' | 'textarea' | 'yesno' | 'email';

export interface MasterOption {
  value: string;
  label: string;
}

export interface MasterField {
  key: string;
  label: string;
  kind?: MasterFieldKind;
  required?: boolean;
  /** Static options, or options computed from the database (e.g. ports, currencies). */
  options?: MasterOption[] | ((db: ShipERPDatabase) => MasterOption[]);
  placeholder?: string;
  hint?: string;
  upper?: boolean;
  mono?: boolean;
  wide?: boolean;
  /** Show as a column in the list table. */
  col?: boolean;
  /** Initial value; '@today' = today's date. */
  defaultValue?: string;
  /** Chart-of-accounts picker (value = account code) of these account types, with "+ New account". */
  accountTypes?: string[];
  /** yes/no field stored as a real boolean. */
  bool?: boolean;
}

export interface MasterValidation {
  errors: Record<string, string>;
  warnings: string[];
}

export interface MasterCategory {
  key: string;
  label: string;
  singular: string;
  group: MasterGroup;
  description: string;
  fields: MasterField[];
  /** Field that must be unique (case-insensitive) within the category. */
  unique?: string;
  /** Screen that also manages this category (shown as a hint). */
  alsoManagedIn?: string;
  get: (db: ShipERPDatabase) => MasterGenericItem[];
  put: (db: ShipERPDatabase, items: MasterGenericItem[]) => ShipERPDatabase;
  /** Value stored by other screens when this item is picked from a dropdown. */
  optionValue: (item: MasterGenericItem) => string;
  optionLabel: (item: MasterGenericItem) => string;
  validate?: (draft: MasterGenericItem, db: ShipERPDatabase) => MasterValidation;
  /** Extra values fixed on save (e.g. account type for bank accounts). */
  fixed?: Record<string, string>;
  /** Human-readable list of records that reference the item. */
  usage: (db: ShipERPDatabase, item: MasterGenericItem) => string[];
  /** Fill automatic values (numbers, codes) and side effects before the item is stored. */
  prepare?: (db: ShipERPDatabase, item: MasterGenericItem, existing?: MasterGenericItem) => { db: ShipERPDatabase; item: MasterGenericItem };
  /** Extra filter for dropdowns (e.g. hide terminated employees, closed references). */
  selectable?: (item: MasterGenericItem) => boolean;
}

/* ------------------------------------------------------------------ helpers */

const s = (v: unknown) => (v == null ? '' : String(v)).trim();
const lc = (v: unknown) => s(v).toLowerCase();

const opts = (list: string[]): MasterOption[] => list.map((v) => ({ value: v, label: v }));

export const isActive = (item: MasterGenericItem) => item.active !== false && item.active !== 'no';

const newId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'id_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

const fromM =
  (key: string) =>
  (db: ShipERPDatabase): MasterGenericItem[] =>
    (db.m?.[key] as MasterGenericItem[]) || [];

const toM =
  (key: string) =>
  (db: ShipERPDatabase, items: MasterGenericItem[]): ShipERPDatabase => ({
    ...db,
    m: { ...(db.m || {}), [key]: items },
  });

const count = (label: string, n: number) => (n > 0 ? [`${n} ${label}${n === 1 ? '' : 's'}`] : []);

/** IMO ship identification number: 7 digits, last one is a weighted check digit. */
export function checkImoNumber(raw: string): 'ok' | 'format' | 'check_digit' {
  const v = s(raw).replace(/^IMO\s*/i, '');
  if (!/^\d{7}$/.test(v)) return 'format';
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += Number(v[i]) * (7 - i);
  return sum % 10 === Number(v[6]) ? 'ok' : 'check_digit';
}

/** UN/LOCODE: 2-letter ISO 3166 country + 3 alphanumerics (digits 2-9 allowed). */
export const isUnLocode = (raw: string) => /^[A-Z]{2}[A-Z2-9]{3}$/.test(s(raw).toUpperCase());

/** UN number for dangerous goods: exactly 4 digits. */
export const isUnNumber = (raw: string) => /^\d{4}$/.test(s(raw).replace(/^UN\s*/i, ''));

/** Postable accounts of the given types, by code (service item revenue / cost accounts). */
export const accountCodeOptions = (types: string[]) => (db: ShipERPDatabase): MasterOption[] =>
  (db.acct || [])
    .filter((a) => !a.is_group && (!a.sys || ['revenue', 'cogs', 'expenses'].includes(a.sys)) && a.code && types.includes(normalizeAccountType(a.type, a)))
    .sort((a, b) => String(a.code).localeCompare(String(b.code)))
    .map((a) => ({ value: String(a.code), label: `${a.code} ${a.name}` }));

/** Service items that can be used on invoices (sales) or bills (purchases). */
export const serviceItemsFor = (db: ShipERPDatabase, side: 'sales' | 'purchases', current?: string): MasterOption[] =>
  ((db.m.service_items || []) as Array<{ id: string; name?: string; code?: string; use?: string; active?: boolean }>)
    .filter((i) => i.id === current || (i.active !== false && (!i.use || i.use === 'both' || i.use === side)))
    .map((i) => ({ value: i.id, label: `${i.code ? i.code + ' · ' : ''}${i.name || i.id}` }));

export const currencyOptions = (db: ShipERPDatabase): MasterOption[] => {
  const codes = (db.rates || []).filter((r) => r.active !== false).map((r) => r.code);
  return opts(codes.length ? codes : ['USD', 'EGP', 'EUR']);
};

/* ------------------------------------------------------- shared option lists */

export const IMDG_CLASS_LIST = [
  '1.1 Explosives - mass explosion hazard',
  '1.2 Explosives - projection hazard',
  '1.3 Explosives - fire hazard',
  '1.4 Explosives - no significant hazard',
  '1.5 Explosives - very insensitive',
  '1.6 Explosives - extremely insensitive',
  '2.1 Flammable gas',
  '2.2 Non-flammable, non-toxic gas',
  '2.3 Toxic gas',
  '3 Flammable liquids',
  '4.1 Flammable solids',
  '4.2 Spontaneously combustible',
  '4.3 Dangerous when wet',
  '5.1 Oxidizing substances',
  '5.2 Organic peroxides',
  '6.1 Toxic substances',
  '6.2 Infectious substances',
  '7 Radioactive material',
  '8 Corrosives',
  '9 Miscellaneous dangerous substances',
];

const VENDOR_TYPE_LIST = [
  'Shipping line (liner)',
  'Trucking / haulage',
  'Storage / depot / CFS',
  'Equipment / container lessor',
  'Agent',
  'Terminal / port',
  'Customs broker',
  'Bunker supplier',
  'Repair / maintenance',
  'Insurance',
  'Stevedoring / tug / pilot',
  'Other',
];

/** ISO 6346 size-type codes for the short codes used across the app. */
export const DEFAULT_CONTAINER_TYPES: MasterGenericItem[] = [
  { code: '20GP', iso: '22G1', size: '20', desc: "20' general purpose (dry)", teu: '1', tare_kg: '2200', mgw_kg: '30480', cbm: '33.2', reefer: 'no' },
  { code: '40GP', iso: '42G1', size: '40', desc: "40' general purpose (dry)", teu: '2', tare_kg: '3750', mgw_kg: '30480', cbm: '67.7', reefer: 'no' },
  { code: '40HC', iso: '45G1', size: '40', desc: "40' high cube (dry)", teu: '2', tare_kg: '3900', mgw_kg: '30480', cbm: '76.3', reefer: 'no' },
  { code: '45HC', iso: 'L5G1', size: '45', desc: "45' high cube (dry)", teu: '2.25', tare_kg: '4800', mgw_kg: '32500', cbm: '86.0', reefer: 'no' },
  { code: '20RF', iso: '22R1', size: '20', desc: "20' reefer", teu: '1', tare_kg: '3000', mgw_kg: '30480', cbm: '28.3', reefer: 'yes' },
  { code: '40RH', iso: '45R1', size: '40', desc: "40' high cube reefer", teu: '2', tare_kg: '4800', mgw_kg: '34000', cbm: '67.3', reefer: 'yes' },
  { code: '20OT', iso: '22U1', size: '20', desc: "20' open top", teu: '1', tare_kg: '2350', mgw_kg: '30480', cbm: '32.0', reefer: 'no' },
  { code: '40OT', iso: '42U1', size: '40', desc: "40' open top", teu: '2', tare_kg: '3850', mgw_kg: '30480', cbm: '65.9', reefer: 'no' },
  { code: '20FR', iso: '22P1', size: '20', desc: "20' flat rack (collapsible)", teu: '1', tare_kg: '2750', mgw_kg: '34000', cbm: '', reefer: 'no' },
  { code: '40FR', iso: '42P1', size: '40', desc: "40' flat rack (collapsible)", teu: '2', tare_kg: '5000', mgw_kg: '45000', cbm: '', reefer: 'no' },
  { code: '20TK', iso: '22T1', size: '20', desc: "20' tank", teu: '1', tare_kg: '3700', mgw_kg: '36000', cbm: '', reefer: 'no' },
].map((t) => ({ ...t, id: `ctype-${t.code}`, created_at: '2026-01-01T00:00:00.000Z' }));

const BANK_TYPES = ['bank_boxes', 'bank', 'cash'];

/* --------------------------------------------------------------- categories */

const portValue = (p: MasterGenericItem) => `${s(p.locode).toUpperCase()} ${s(p.name)}`.trim();

const matchesPort = (value: unknown, port: MasterGenericItem) => {
  const v = s(value).toUpperCase();
  const code = s(port.locode).toUpperCase();
  return !!code && (v === code || v.startsWith(code + ' ') || v === portValue(port).toUpperCase());
};

export const portOptions = (db: ShipERPDatabase): MasterOption[] =>
  fromM('ports')(db)
    .filter(isActive)
    .map((p) => ({ value: portValue(p), label: portValue(p) }));

const vesselOptions = (db: ShipERPDatabase): MasterOption[] =>
  fromM('vessels')(db)
    .filter(isActive)
    .map((v) => ({ value: s(v.name), label: s(v.name) }));

const containerTypeOptions = (db: ShipERPDatabase): MasterOption[] =>
  getContainerTypes(db)
    .filter(isActive)
    .map((t) => ({ value: s(t.code), label: `${s(t.code)} (${s(t.iso)})` }));

const vendorOptions = (db: ShipERPDatabase): MasterOption[] =>
  fromM('vendors')(db)
    .filter(isActive)
    .map((v) => ({ value: s(v.name), label: s(v.name) }));

const customerOptions = (db: ShipERPDatabase): MasterOption[] =>
  fromM('customers')(db)
    .filter(isActive)
    .map((c) => ({ value: s(c.name), label: s(c.name) }));

const storageOptions = (db: ShipERPDatabase): MasterOption[] =>
  fromM('storage_locations')(db)
    .filter(isActive)
    .map((l) => ({ value: s(l.name), label: s(l.name) }));

const serviceItemOptions = (db: ShipERPDatabase): MasterOption[] =>
  fromM('service_items')(db)
    .filter(isActive)
    .map((i) => ({ value: s(i.name), label: s(i.name) }));

export function getContainerTypes(db: ShipERPDatabase): MasterGenericItem[] {
  const stored = db.m?.container_types as MasterGenericItem[] | undefined;
  return stored && stored.length ? stored : DEFAULT_CONTAINER_TYPES;
}


/* ------------------------------------------------- helpers for newer categories */

const today = () => new Date().toISOString().slice(0, 10);

const branchOptions = (db: ShipERPDatabase): MasterOption[] =>
  (db.branches || []).filter((b) => b.active !== false).map((b) => ({ value: b.id, label: `${b.code} - ${b.name}` }));

const accountGroupOptions = (db: ShipERPDatabase): MasterOption[] =>
  (db.acct || [])
    .filter((a) => a.is_group)
    .map((a) => ({ value: a.id, label: `${a.code || ''} ${a.name} (${ACCOUNT_TYPES.find((t) => t.value === normalizeAccountType(a.type, a))?.label || ''})`.trim() }));

const allAccountCodeOptions = (db: ShipERPDatabase): MasterOption[] =>
  (db.acct || []).filter((a) => !a.is_group && a.code).map((a) => ({ value: String(a.code), label: `${a.code} ${a.name}` }));

const employeeOptions = (db: ShipERPDatabase): MasterOption[] =>
  (db.emps || []).filter((e) => e.status !== 'terminated').map((e) => ({ value: e.id, label: e.name }));

const firstBranchId = (db: ShipERPDatabase, id?: unknown) => s(id) || db.branches?.[0]?.id || '';

/** Clone the sequence table before numbering so the original db object is not mutated. */
const withSeq = (db: ShipERPDatabase, code: string, branchId: string) => {
  const next = { ...db, seq: { ...(db.seq || {}) } };
  return { db: next, no: seq(next, code, getBranchCode(next, branchId)) };
};

export const DEFAULT_DEPARTMENTS: MasterGenericItem[] = DEPARTMENTS.map((name) => ({
  id: `dept-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  name,
  created_at: '2026-01-01T00:00:00.000Z',
}));

export function getDepartments(db: ShipERPDatabase): MasterGenericItem[] {
  const stored = db.m?.departments as MasterGenericItem[] | undefined;
  return stored && stored.length ? stored : DEFAULT_DEPARTMENTS;
}

/** Department names for dropdowns: active master list plus any names already used on employees. */
export function departmentNames(db: ShipERPDatabase): string[] {
  const names = getDepartments(db).filter(isActive).map((d) => s(d.name));
  for (const e of db.emps || []) if (e.dept && !names.includes(e.dept)) names.push(e.dept);
  return names;
}

const activeField: MasterField = {
  key: 'active',
  label: 'Status',
  kind: 'select',
  options: [
    { value: 'yes', label: 'Active' },
    { value: 'no', label: 'Inactive (hidden from dropdowns)' },
  ],
  defaultValue: 'yes',
};

const yesNo: MasterOption[] = [
  { value: 'no', label: 'No' },
  { value: 'yes', label: 'Yes' },
];

export const MASTER_CATEGORIES: MasterCategory[] = [
  /* ---------------------------------------------------------------- Operations */
  {
    key: 'containers',
    label: 'Containers',
    singular: 'container',
    group: 'Operations department',
    description: 'Equipment register. Container numbers are checked against ISO 6346 (owner code, category, serial and check digit).',
    unique: 'no',
    fields: [
      { key: 'no', label: 'Container no.', required: true, upper: true, mono: true, col: true, placeholder: 'MSCU1234565' },
      { key: 'type', label: 'Size / type', kind: 'select', required: true, options: containerTypeOptions, col: true },
      {
        key: 'owner',
        label: 'Ownership',
        kind: 'select',
        options: [
          { value: 'coc', label: 'COC (carrier owned)' },
          { value: 'leased', label: 'Leased' },
          { value: 'soc', label: 'SOC (shipper owned)' },
        ],
        defaultValue: 'coc',
        col: true,
      },
      { key: 'lessor', label: 'Lessor / owner', kind: 'select', options: vendorOptions },
      { key: 'tare_kg', label: 'Tare (kg)', kind: 'number', mono: true, col: true },
      { key: 'mgw_kg', label: 'Max gross (kg)', kind: 'number', mono: true },
      { key: 'build_year', label: 'Build year', kind: 'number', mono: true },
      { key: 'csc_expiry', label: 'CSC plate / ACEP due', kind: 'date' },
      {
        key: 'status',
        label: 'Condition / status',
        kind: 'select',
        options: opts(['empty', 'loaded', 'in repair', 'off-hire', 'lost / total loss']),
        defaultValue: 'empty',
        col: true,
      },
      { key: 'location', label: 'Current location', kind: 'select', options: storageOptions },
      { key: 'notes', label: 'Notes', kind: 'textarea', wide: true },
    ],
    get: fromM('containers'),
    put: toM('containers'),
    optionValue: (c) => s(c.no),
    optionLabel: (c) => `${s(c.no)} (${s(c.type)})`,
    validate: (d) => {
      const errors: Record<string, string> = {};
      const warnings: string[] = [];
      const r = checkContainerNo(s(d.no));
      if (r === 'format') errors.no = 'Use 4 letters (ending in U, J, Z or R) and 7 digits, e.g. MSCU1234565.';
      else if (r === 'check_digit') warnings.push('The ISO 6346 check digit does not match. Check the container number.');
      if (s(d.tare_kg) && s(d.mgw_kg) && Number(d.tare_kg) >= Number(d.mgw_kg)) errors.mgw_kg = 'Max gross must exceed tare.';
      return { errors, warnings };
    },
    usage: (db, c) => {
      const no = s(c.no).toUpperCase();
      if (!no) return [];
      const eq = (v: unknown) => s(v).toUpperCase() === no;
      return [
        ...count('container move', (db.cmoves || []).filter((m) => eq(m.cno)).length),
        ...count('B/L', (db.bls || []).filter((b) => eq(b.container_no)).length),
        ...count('booking (VGM / pick-up)', (db.bookings || []).filter((b) => (b.vgm?.containers || []).some((x) => eq(x.container_no))).length),
        ...count('shipping instruction', (db.shipping_instructions || []).filter((si) => (si.containers || []).some((x) => eq(x.container_no))).length),
      ];
    },
  },
  {
    key: 'container_types',
    label: 'Container types (ISO 6346)',
    singular: 'container type',
    group: 'Operations department',
    description: 'Size-type codes offered in bookings, SIs and the equipment register. ISO code per ISO 6346 (e.g. 45G1 = 40\' high cube).',
    unique: 'code',
    fields: [
      { key: 'code', label: 'Short code', required: true, upper: true, mono: true, col: true, placeholder: '40HC' },
      { key: 'iso', label: 'ISO 6346 size-type', required: true, upper: true, mono: true, col: true, placeholder: '45G1' },
      { key: 'desc', label: 'Description', col: true, wide: true },
      { key: 'size', label: 'Length (ft)', kind: 'select', options: opts(['10', '20', '40', '45']), col: true },
      { key: 'teu', label: 'TEU factor', kind: 'number', mono: true, col: true },
      { key: 'tare_kg', label: 'Typical tare (kg)', kind: 'number', mono: true },
      { key: 'mgw_kg', label: 'Max gross (kg)', kind: 'number', mono: true },
      { key: 'cbm', label: 'Internal volume (CBM)', kind: 'number', mono: true },
      { key: 'reefer', label: 'Reefer', kind: 'yesno', options: yesNo, defaultValue: 'no' },
    ],
    get: getContainerTypes,
    put: toM('container_types'),
    optionValue: (t) => s(t.code),
    optionLabel: (t) => `${s(t.code)} (${s(t.iso)})`,
    validate: (d) => {
      const errors: Record<string, string> = {};
      if (s(d.iso) && !/^[A-Z0-9]{2}[A-Z][A-Z0-9]$/.test(s(d.iso).toUpperCase()))
        errors.iso = 'ISO size-type is 4 characters, e.g. 22G1, 45G1, 45R1.';
      return { errors, warnings: [] };
    },
    usage: (db, t) => {
      const code = s(t.code).toUpperCase();
      const eq = (v: unknown) => s(v).toUpperCase() === code;
      return [
        ...count('container', fromM('containers')(db).filter((c) => eq(c.type)).length),
        ...count('booking', (db.bookings || []).filter((b) => eq(b.container_type)).length),
        ...count('tariff', fromM('tariffs')(db).filter((x) => eq(x.container_type)).length),
      ];
    },
  },
  {
    key: 'storage_locations',
    label: 'Storage locations',
    singular: 'storage location',
    group: 'Operations department',
    description: 'Container yards, empty depots, CFS warehouses and dry ports used for gate moves and empty releases.',
    unique: 'name',
    fields: [
      { key: 'name', label: 'Location name', required: true, col: true, wide: true },
      { key: 'code', label: 'Code', upper: true, mono: true, col: true },
      {
        key: 'type',
        label: 'Type',
        kind: 'select',
        options: opts(['container yard', 'depot', 'CFS warehouse', 'dry port / ICD', 'terminal', 'repair shop']),
        col: true,
      },
      { key: 'port', label: 'Port', kind: 'select', options: portOptions, col: true },
      { key: 'operator', label: 'Operator', kind: 'select', options: vendorOptions },
      { key: 'capacity', label: 'Capacity (TEU)', kind: 'number', mono: true, col: true },
      { key: 'bonded', label: 'Customs bonded', kind: 'yesno', options: yesNo, defaultValue: 'no' },
      { key: 'free_days', label: 'Free storage days', kind: 'number', mono: true },
      { key: 'address', label: 'Address', kind: 'textarea', wide: true },
    ],
    get: fromM('storage_locations'),
    put: toM('storage_locations'),
    optionValue: (l) => s(l.name),
    optionLabel: (l) => s(l.name),
    usage: (db, l) => {
      const n = lc(l.name);
      return [
        ...count('container move', (db.cmoves || []).filter((m) => lc(m.loc) === n).length),
        ...count('container', fromM('containers')(db).filter((c) => lc(c.location) === n).length),
      ];
    },
  },
  {
    key: 'dg_goods',
    label: 'Dangerous goods (IMDG list)',
    singular: 'dangerous good',
    group: 'Operations department',
    description: 'IMDG Code dangerous goods list entries used on B/Ls, SIs and the DG declaration.',
    unique: 'un_no',
    fields: [
      { key: 'un_no', label: 'UN no.', required: true, mono: true, col: true, placeholder: '1202' },
      { key: 'psn', label: 'Proper shipping name', required: true, upper: true, col: true, wide: true },
      { key: 'imo_class', label: 'Class', kind: 'select', required: true, options: opts(IMDG_CLASS_LIST), col: true },
      { key: 'sub_risk', label: 'Subsidiary risk', placeholder: 'e.g. 6.1' },
      { key: 'packing_group', label: 'Packing group', kind: 'select', options: opts(['I', 'II', 'III', 'N/A']), col: true },
      { key: 'flash_point', label: 'Flash point (°C)', mono: true },
      { key: 'marine_pollutant', label: 'Marine pollutant', kind: 'yesno', options: yesNo, defaultValue: 'no', col: true },
      { key: 'ems', label: 'EmS', mono: true, placeholder: 'F-E, S-E', col: true },
      { key: 'stowage', label: 'Stowage category', kind: 'select', options: opts(['A', 'B', 'C', 'D', 'E']) },
      { key: 'segregation', label: 'Segregation group', placeholder: 'e.g. SGG1 acids' },
      { key: 'limited_qty', label: 'Limited quantity', placeholder: 'e.g. 5 L' },
    ],
    get: fromM('dg_goods'),
    put: toM('dg_goods'),
    optionValue: (g) => s(g.un_no),
    optionLabel: (g) => `UN ${s(g.un_no)} ${s(g.psn)}`,
    validate: (d) => {
      const errors: Record<string, string> = {};
      if (s(d.un_no) && !isUnNumber(s(d.un_no))) errors.un_no = 'UN number is 4 digits, e.g. 1202.';
      return { errors, warnings: [] };
    },
    usage: (db, g) => {
      const un = s(g.un_no).replace(/^UN\s*/i, '');
      const eq = (v: unknown) => !!un && s(v).replace(/^UN\s*/i, '') === un;
      return [
        ...count('B/L', (db.bls || []).filter((b) => eq(b.un_no)).length),
        ...count('shipping instruction', (db.shipping_instructions || []).filter((x) => eq(x.un_no)).length),
      ];
    },
  },
  {
    key: 'ports',
    label: 'Ports',
    singular: 'port',
    group: 'Operations department',
    description: 'Ports and terminals by UN/LOCODE. Used for POL, POD, transhipment and final destination.',
    unique: 'locode',
    fields: [
      { key: 'locode', label: 'UN/LOCODE', required: true, upper: true, mono: true, col: true, placeholder: 'EGALY' },
      { key: 'name', label: 'Port name', required: true, col: true },
      { key: 'country', label: 'Country (ISO)', upper: true, mono: true, col: true, placeholder: 'EG' },
      {
        key: 'port_type',
        label: 'Type',
        kind: 'select',
        options: opts(['seaport', 'river port', 'dry port / ICD', 'canal / transit']),
        defaultValue: 'seaport',
      },
      { key: 'terminals', label: 'Terminals', wide: true, col: true, placeholder: 'e.g. ACT, Alexandria Int. Container Terminal (AICT)' },
      { key: 'customs_office', label: 'Customs office code', mono: true },
      { key: 'timezone', label: 'Time zone', placeholder: 'UTC+2' },
    ],
    get: fromM('ports'),
    put: toM('ports'),
    optionValue: portValue,
    optionLabel: portValue,
    validate: (d) => {
      const errors: Record<string, string> = {};
      const warnings: string[] = [];
      if (s(d.locode) && !isUnLocode(s(d.locode))) errors.locode = 'UN/LOCODE is 5 characters: country code + 3 letters, e.g. EGALY.';
      else if (s(d.country) && s(d.locode) && s(d.locode).slice(0, 2).toUpperCase() !== s(d.country).toUpperCase())
        warnings.push('The country code does not match the first two letters of the UN/LOCODE.');
      return { errors, warnings };
    },
    usage: (db, p) => {
      const hit = (...vals: unknown[]) => vals.some((v) => matchesPort(v, p));
      return [
        ...count('booking', (db.bookings || []).filter((b) => hit(b.pol, b.pod)).length),
        ...count('B/L', (db.bls || []).filter((b) => hit(b.pol, b.pod)).length),
        ...count('shipping instruction', (db.shipping_instructions || []).filter((x) => hit(x.pol, x.pod, x.transshipment_port)).length),
        ...count('tariff', fromM('tariffs')(db).filter((t) => hit(t.pol, t.pod)).length),
        ...count('storage location', fromM('storage_locations')(db).filter((l) => hit(l.port)).length),
      ];
    },
  },
  {
    key: 'vessels',
    label: 'Vessels',
    singular: 'vessel',
    group: 'Operations department',
    description: 'Fleet and partner vessels. IMO number is validated with its check digit.',
    unique: 'name',
    fields: [
      { key: 'name', label: 'Vessel name', required: true, col: true, placeholder: 'MV Nile Star' },
      { key: 'imo', label: 'IMO no.', required: true, mono: true, col: true, placeholder: '9074729' },
      { key: 'call_sign', label: 'Call sign', upper: true, mono: true, col: true },
      { key: 'mmsi', label: 'MMSI', mono: true },
      { key: 'flag', label: 'Flag (ISO)', upper: true, mono: true, col: true, placeholder: 'EG' },
      {
        key: 'vessel_type',
        label: 'Vessel type',
        kind: 'select',
        options: opts(['Container ship', 'General cargo / MPP', 'Bulk carrier', 'Tanker', 'Ro-Ro', 'Reefer', 'Feeder']),
        defaultValue: 'Container ship',
      },
      { key: 'teu', label: 'Capacity (TEU)', kind: 'number', mono: true, col: true },
      { key: 'reefer_plugs', label: 'Reefer plugs', kind: 'number', mono: true },
      { key: 'dwt', label: 'DWT (t)', kind: 'number', mono: true },
      { key: 'grt', label: 'GT', kind: 'number', mono: true },
      { key: 'nrt', label: 'NT', kind: 'number', mono: true },
      { key: 'loa', label: 'LOA (m)', kind: 'number', mono: true },
      { key: 'built', label: 'Year built', kind: 'number', mono: true },
      { key: 'class_society', label: 'Class society', placeholder: 'e.g. DNV, LR, BV' },
      {
        key: 'ownership',
        label: 'Operated as',
        kind: 'select',
        options: opts(['Owned', 'Time chartered-in', 'Voyage chartered', 'Slot charter / VSA', 'Third party']),
      },
      { key: 'owner', label: 'Registered owner / operator' },
      { key: 'service', label: 'Service / rotation', wide: true },
    ],
    get: fromM('vessels'),
    put: toM('vessels'),
    optionValue: (v) => s(v.name),
    optionLabel: (v) => s(v.name),
    validate: (d) => {
      const errors: Record<string, string> = {};
      const warnings: string[] = [];
      const r = checkImoNumber(s(d.imo));
      if (r === 'format') errors.imo = 'IMO number is 7 digits.';
      else if (r === 'check_digit') warnings.push('The IMO number check digit does not match. Check it against the ship certificate.');
      if (s(d.mmsi) && !/^\d{9}$/.test(s(d.mmsi))) errors.mmsi = 'MMSI is 9 digits.';
      return { errors, warnings };
    },
    usage: (db, v) => {
      const n = lc(v.name);
      const eq = (x: unknown) => !!n && lc(x) === n;
      return [
        ...count('booking', (db.bookings || []).filter((b) => eq(b.vessel)).length),
        ...count('B/L', (db.bls || []).filter((b) => eq(b.vessel)).length),
        ...count('shipping instruction', (db.shipping_instructions || []).filter((x) => eq(x.vessel)).length),
        ...count('charter party', fromM('charters')(db).filter((c) => eq(c.vessel)).length),
      ];
    },
  },
  {
    key: 'tariffs',
    label: 'Tariffs and charges',
    singular: 'tariff line',
    group: 'Operations department',
    description: 'Lane tariff: charge per port pair and equipment type, with validity dates.',
    fields: [
      { key: 'charge', label: 'Charge', kind: 'select', required: true, options: serviceItemOptions, col: true },
      { key: 'pol', label: 'POL', kind: 'select', options: portOptions, col: true },
      { key: 'pod', label: 'POD', kind: 'select', options: portOptions, col: true },
      { key: 'container_type', label: 'Equipment', kind: 'select', options: containerTypeOptions, col: true },
      {
        key: 'basis',
        label: 'Basis',
        kind: 'select',
        options: [
          { value: 'per_container', label: 'Per container' },
          { value: 'per_teu', label: 'Per TEU' },
          { value: 'per_bl', label: 'Per B/L' },
          { value: 'per_cbm', label: 'Per CBM (W/M)' },
          { value: 'per_ton', label: 'Per metric ton' },
          { value: 'lumpsum', label: 'Lump sum' },
        ],
        defaultValue: 'per_container',
        col: true,
      },
      { key: 'amount', label: 'Amount', kind: 'number', required: true, mono: true, col: true },
      { key: 'currency', label: 'Currency', kind: 'select', options: currencyOptions, defaultValue: 'USD', col: true },
      { key: 'valid_from', label: 'Valid from', kind: 'date' },
      { key: 'valid_to', label: 'Valid to', kind: 'date', col: true },
      { key: 'notes', label: 'Notes', wide: true },
    ],
    get: fromM('tariffs'),
    put: toM('tariffs'),
    optionValue: (t) => s(t.id),
    optionLabel: (t) => `${s(t.charge)} ${s(t.pol)}-${s(t.pod)}`,
    validate: (d) => {
      const errors: Record<string, string> = {};
      if (s(d.valid_from) && s(d.valid_to) && s(d.valid_to) < s(d.valid_from)) errors.valid_to = 'Valid to is before valid from.';
      if (s(d.amount) && Number(d.amount) < 0) errors.amount = 'Amount cannot be negative.';
      return { errors, warnings: [] };
    },
    usage: () => [],
  },
  {
    key: 'charters',
    label: 'Charter parties',
    singular: 'charter party',
    group: 'Operations department',
    description: 'Voyage and time charter parties with laycan, rates, laytime and demurrage terms.',
    unique: 'cp_no',
    fields: [
      { key: 'cp_no', label: 'C/P reference', required: true, upper: true, mono: true, col: true },
      {
        key: 'cp_type',
        label: 'Charter type',
        kind: 'select',
        options: [
          { value: 'voyage', label: 'Voyage charter' },
          { value: 'time', label: 'Time charter' },
          { value: 'trip_tc', label: 'Trip time charter' },
          { value: 'bareboat', label: 'Bareboat' },
          { value: 'coa', label: 'Contract of affreightment' },
        ],
        defaultValue: 'voyage',
        col: true,
      },
      { key: 'cp_form', label: 'C/P form', kind: 'select', options: opts(['GENCON 2022', 'NYPE 2015', 'BALTIME', 'SHELLVOY 6', 'ASBATANKVOY', 'BARECON 2017', 'Other']) },
      { key: 'cp_date', label: 'C/P date', kind: 'date' },
      { key: 'vessel', label: 'Vessel', kind: 'select', required: true, options: vesselOptions, col: true },
      { key: 'charterer', label: 'Charterer', kind: 'select', options: customerOptions, col: true },
      { key: 'owner', label: 'Owner / disponent owner' },
      { key: 'broker', label: 'Broker' },
      { key: 'laycan_from', label: 'Laycan from', kind: 'date', col: true },
      { key: 'laycan_to', label: 'Laycan to', kind: 'date' },
      { key: 'load_port', label: 'Load port / delivery', kind: 'select', options: portOptions },
      { key: 'disch_port', label: 'Discharge port / redelivery', kind: 'select', options: portOptions },
      { key: 'cargo', label: 'Cargo & quantity', wide: true },
      {
        key: 'rate_basis',
        label: 'Rate basis',
        kind: 'select',
        options: opts(['per MT', 'lump sum', 'per day (hire)', 'per TEU']),
      },
      { key: 'rate', label: 'Freight / hire rate', kind: 'number', mono: true, col: true },
      { key: 'currency', label: 'Currency', kind: 'select', options: currencyOptions, defaultValue: 'USD' },
      { key: 'laytime_hrs', label: 'Laytime (hours, SHINC/SHEX)', placeholder: '72 SHINC' },
      { key: 'demurrage', label: 'Demurrage / day', kind: 'number', mono: true },
      { key: 'despatch', label: 'Despatch / day', kind: 'number', mono: true },
      { key: 'commission', label: 'Address + brokerage (%)', kind: 'number', mono: true },
      {
        key: 'status',
        label: 'Status',
        kind: 'select',
        options: opts(['draft', 'fixed (subjects lifted)', 'on subjects', 'performing', 'completed', 'cancelled']),
        defaultValue: 'draft',
        col: true,
      },
    ],
    get: fromM('charters'),
    put: toM('charters'),
    optionValue: (c) => s(c.cp_no),
    optionLabel: (c) => `${s(c.cp_no)} ${s(c.vessel)}`,
    validate: (d) => {
      const errors: Record<string, string> = {};
      if (s(d.laycan_from) && s(d.laycan_to) && s(d.laycan_to) < s(d.laycan_from)) errors.laycan_to = 'Laycan end is before laycan start.';
      return { errors, warnings: [] };
    },
    usage: () => [],
  },


  {
    key: 'references',
    label: 'References (job files)',
    singular: 'reference',
    group: 'Operations department',
    description: 'Operational job files that group bookings, B/Ls, invoices and costs for profit reporting. The number is given automatically.',
    alsoManagedIn: 'References',
    fields: [
      { key: 'no', label: 'Reference no.', mono: true, col: true, hint: 'Leave blank: numbered automatically (REF-branch-year-00001).' },
      { key: 'name', label: 'Reference name', required: true, col: true, wide: true },
      { key: 'customer', label: 'Customer', kind: 'select', required: true, options: customerOptions, col: true },
      {
        key: 'type',
        label: 'Type',
        kind: 'select',
        options: [
          { value: 'liner', label: 'Liner' },
          { value: 'charter', label: 'Charter' },
          { value: 'nvocc', label: 'NVOCC' },
          { value: 'other', label: 'Other' },
        ],
        defaultValue: 'liner',
        col: true,
      },
      { key: 'status', label: 'File status', kind: 'select', options: opts(['open', 'closed']), defaultValue: 'open', col: true },
      { key: 'branch_id', label: 'Branch', kind: 'select', options: branchOptions },
      { key: 'notes', label: 'Notes', kind: 'textarea', wide: true },
    ],
    get: (db) => (db.refs || []) as unknown as MasterGenericItem[],
    put: (db, items) => ({ ...db, refs: items as any }),
    optionValue: (r) => s(r.id),
    optionLabel: (r) => `${s(r.no)} - ${s(r.name)}`,
    selectable: (r) => r.status !== 'closed',
    prepare: (db, item, existing) => {
      const branch = firstBranchId(db, item.branch_id);
      item.branch_id = branch;
      if (item.status === 'closed' && !item.closed_on) item.closed_on = today();
      if (existing?.no && !s(item.no)) item.no = existing.no;
      if (s(item.no)) return { db, item };
      const r = withSeq(db, 'REF', branch);
      return { db: r.db, item: { ...item, no: r.no } };
    },
    usage: (db, r) => [
      ...count('booking', (db.bookings || []).filter((b) => b.ref_id === r.id).length),
      ...count('invoice', (db.invoices || []).filter((i) => i.ref_id === r.id).length),
      ...count('vendor bill', (db.bills || []).filter((b) => b.ref_id === r.id).length),
      ...count('journal entry', (db.journals || []).filter((j) => j.ref_id === r.id).length),
    ],
  },

  /* ------------------------------------------------------------------ Import */
  {
    key: 'import_rates',
    label: 'Import rates (local charges, D&D, deposits)',
    singular: 'import rate',
    group: 'Import department',
    description: 'Import tariff: local charges per container or per B/L, demurrage and detention tiers, free days and container deposits. Import invoices, D&D and prints read these rates.',
    alsoManagedIn: 'Import › Import rates',
    unique: 'code',
    fields: [
      { key: 'code', label: 'Code', required: true, upper: true, mono: true, col: true, placeholder: 'DTHC' },
      { key: 'name', label: 'Description', required: true, col: true, wide: true },
      {
        key: 'kind',
        label: 'Type',
        kind: 'select',
        required: true,
        col: true,
        defaultValue: 'per_box',
        options: [
          { value: 'per_box', label: 'Local charge per container' },
          { value: 'per_bl', label: 'Local charge per B/L' },
          { value: 'demurrage', label: 'Demurrage tier (per box per day)' },
          { value: 'detention', label: 'Detention tier (per box per day)' },
          { value: 'free_days', label: 'Free days (demurrage / detention)' },
          { value: 'deposit', label: 'Container deposit per box' },
        ],
      },
      { key: 'r20', label: "20' dry", kind: 'number', mono: true, col: true, hint: 'Per B/L charges: enter the amount here.' },
      { key: 'r40', label: "40' dry / HC", kind: 'number', mono: true, col: true },
      { key: 'rf20', label: "20' reefer", kind: 'number', mono: true, col: true },
      { key: 'rf40', label: "40' reefer", kind: 'number', mono: true, col: true },
      { key: 'currency', label: 'Currency', kind: 'select', options: currencyOptions, defaultValue: 'USD', col: true },
      { key: 'taxable', label: 'VAT taxable', kind: 'yesno', options: yesNo, defaultValue: 'no', col: true },
      { key: 'tier_days', label: 'Tier length (days)', kind: 'number', mono: true, hint: 'D&D tiers only: days in this tier after free time; leave blank for the last, open-ended tier.' },
      { key: 'applies', label: 'Free days apply to', kind: 'select', options: opts(['demurrage', 'detention']), hint: 'Free days rows only.' },
      { key: 'sort', label: 'Order', kind: 'number', mono: true },
    ],
    validate: (d) => {
      const errors: Record<string, string> = {};
      const k = s(d.kind);
      if (k === 'per_bl' && !(Number(d.r20) > 0)) errors.r20 = 'Enter the per-B/L amount.';
      if (k !== 'per_bl' && ['r20', 'r40', 'rf20', 'rf40'].every((f) => d[f] === '' || d[f] == null)) errors.r20 = 'Enter at least one rate.';
      if (k === 'free_days' && !s(d.applies)) errors.applies = 'Choose demurrage or detention.';
      return { errors, warnings: [] };
    },
    get: fromM('import_rates'),
    put: toM('import_rates'),
    optionValue: (i) => s(i.code),
    optionLabel: (i) => `${s(i.code)} - ${s(i.name)}`,
    usage: (db, i) => count('import invoice', (db.invoices || []).filter((inv) => (inv.lines || []).some((l) => l.item === s(i.code))).length),
  },

  /* ---------------------------------------------------------------- Accounting */
  {
    key: 'service_items',
    label: 'Service items (invoices & bills)',
    singular: 'service item',
    group: 'Accounting department',
    description: 'Services sold on invoice lines and bought on vendor bills, with their revenue and cost accounts.',
    unique: 'name',
    fields: [
      { key: 'name', label: 'Service name', required: true, col: true, wide: true },
      { key: 'code', label: 'Code', upper: true, mono: true, col: true, placeholder: 'THC' },
      {
        key: 'category',
        label: 'Category',
        kind: 'select',
        options: opts(['Ocean freight', 'Origin charges', 'Destination charges', 'Documentation', 'Equipment (D&D)', 'Surcharge (BAF/CAF/PSS)', 'Inland / haulage', 'Customs', 'Other']),
        col: true,
      },
      {
        key: 'unit_basis',
        label: 'Unit',
        kind: 'select',
        options: opts(['per container', 'per TEU', 'per B/L', 'per CBM', 'per ton', 'per day', 'lump sum']),
      },
      { key: 'price', label: 'Default price (invoices)', kind: 'number', mono: true, col: true },
      { key: 'currency', label: 'Currency', kind: 'select', options: currencyOptions, defaultValue: 'USD', col: true },
      { key: 'taxable', label: 'VAT taxable', kind: 'yesno', options: yesNo, defaultValue: 'yes', col: true },
      { key: 'use', label: 'Used on', kind: 'select', options: [{ value: 'both', label: 'Invoices and bills' }, { value: 'sales', label: 'Invoices only (sales)' }, { value: 'purchases', label: 'Bills only (purchases)' }], defaultValue: 'both', col: true },
      { key: 'cost', label: 'Default cost (bills)', kind: 'number', mono: true },
      { key: 'gl_account', label: 'Revenue account (invoices)', kind: 'select', options: accountCodeOptions(['revenue']), accountTypes: ['revenue'], mono: true, wide: true, hint: 'Chart of accounts: revenue' },
      { key: 'cost_account', label: 'Cost account (bills)', kind: 'select', options: accountCodeOptions(['cogs', 'expenses']), accountTypes: ['cogs', 'expenses'], mono: true, wide: true, hint: 'Chart of accounts: cost of services or expenses' },
    ],
    validate: (d, db) => {
      const errors: Record<string, string> = {};
      const use = s(d.use) || 'both';
      const codes = (types: string[]) => new Set(accountCodeOptions(types)(db).map((o) => o.value));
      if (use !== 'purchases') {
        if (!s(d.gl_account)) errors.gl_account = 'Choose the revenue account invoices post to.';
        else if (!codes(['revenue']).has(s(d.gl_account))) errors.gl_account = 'Not a revenue account in the chart of accounts.';
      }
      if (use !== 'sales') {
        if (!s(d.cost_account)) errors.cost_account = 'Choose the cost account bills post to.';
        else if (!codes(['cogs', 'expenses']).has(s(d.cost_account))) errors.cost_account = 'Not a cost or expense account in the chart of accounts.';
      }
      return { errors, warnings: [] };
    },
    get: fromM('service_items'),
    put: toM('service_items'),
    optionValue: (i) => s(i.id),
    optionLabel: (i) => s(i.name),
    usage: (db, i) => [
      ...count('invoice', (db.invoices || []).filter((inv) => (inv.lines || []).some((l) => l.item === i.id)).length),
      ...count('bill', (db.bills || []).filter((b) => (b.lines || []).some((l) => l.item === i.id)).length),
      ...count('tariff', fromM('tariffs')(db).filter((t) => lc(t.charge) === lc(i.name)).length),
    ],
  },

  {
    key: 'gl_accounts',
    label: 'Chart of accounts',
    singular: 'ledger account',
    group: 'Accounting department',
    description: 'General ledger accounts. Leave the code blank to take the next free code in the type\'s range (e.g. expenses 6100-6199).',
    alsoManagedIn: 'Chart of accounts',
    unique: 'code',
    fields: [
      { key: 'code', label: 'Account code', mono: true, col: true, hint: 'Blank = next free code for the type.' },
      { key: 'name', label: 'Account name', required: true, col: true, wide: true },
      { key: 'type', label: 'Account type', kind: 'select', required: true, options: ACCOUNT_TYPES.map((t) => ({ value: t.value, label: t.label })), defaultValue: 'expenses', col: true },
      { key: 'parent_id', label: 'Parent group', kind: 'select', options: accountGroupOptions },
      { key: 'currency', label: 'Currency', kind: 'select', options: currencyOptions, defaultValue: 'EGP', col: true },
      { key: 'is_group', label: 'Group (header) account', kind: 'yesno', options: yesNo, defaultValue: 'no', bool: true, hint: 'Group accounts only total their sub-accounts; nothing posts to them.' },
      { key: 'opening', label: 'Opening balance', kind: 'number', mono: true, defaultValue: '0' },
      { key: 'description', label: 'Description', wide: true },
    ],
    get: (db) => (db.acct || []) as unknown as MasterGenericItem[],
    put: (db, items) => ({ ...db, acct: items as any }),
    optionValue: (a) => s(a.id),
    optionLabel: (a) => `${s(a.code)} ${s(a.name)}`.trim(),
    selectable: (a) => !a.is_group,
    validate: (d, db) => {
      const errors: Record<string, string> = {};
      if (s(d.code) && !/^[0-9A-Za-z.-]+$/.test(s(d.code))) errors.code = 'Use digits (and dots or dashes) only.';
      if (d.parent_id && d.parent_id === d.id) errors.parent_id = 'An account cannot be its own parent.';
      const cur = (db.acct || []).find((a) => a.id === d.id);
      if (cur?.sys && d.type && normalizeAccountType(cur.type, cur) !== d.type) errors.type = 'System control accounts keep their type.';
      return { errors, warnings: [] };
    },
    prepare: (db, item, existing) => {
      if (!s(item.code)) {
        const parent = (db.acct || []).find((a) => a.id === item.parent_id);
        let code = nextAccountCode(db, String(item.type));
        if (parent?.code && /^\d+$/.test(parent.code)) {
          const used = new Set((db.acct || []).map((a) => a.code));
          for (let c = Number(parent.code) + 1; c < Number(parent.code) + 100; c += 1) if (!used.has(String(c))) { code = String(c); break; }
        }
        item.code = code;
      }
      if (!item.parent_id) delete item.parent_id;
      const next = existing?.code && existing.code !== item.code ? relinkServiceItems(db, String(existing.code), String(item.code)) : db;
      return { db: next, item };
    },
    usage: (db, a) => accountDeleteBlockers(db, a as any),
  },
  {
    key: 'currencies',
    label: 'Currencies and exchange rates',
    singular: 'currency',
    group: 'Accounting department',
    description: 'Currencies offered on invoices, bills, payments and accounts. Rate = EGP per one unit; every change is kept in the rate history.',
    alsoManagedIn: 'Currencies & FX rates',
    unique: 'code',
    fields: [
      { key: 'code', label: 'ISO 4217 code', required: true, upper: true, mono: true, col: true, placeholder: 'USD' },
      { key: 'name', label: 'Currency name', required: true, col: true },
      { key: 'symbol', label: 'Symbol', col: true },
      { key: 'rate', label: 'Rate (EGP per 1 unit)', kind: 'number', required: true, mono: true, col: true },
      { key: 'date', label: 'Rate date', kind: 'date', col: true },
    ],
    get: (db) => (db.rates || []).map((r) => ({ ...r, id: r.code, created_at: '' })) as unknown as MasterGenericItem[],
    put: (db, items) => ({
      ...db,
      rates: items.map(({ id: _id, created_at: _c, created_by: _b, ...r }) => r) as any,
    }),
    optionValue: (r) => s(r.code),
    optionLabel: (r) => `${s(r.code)} ${s(r.name)}`.trim(),
    validate: (d, db) => {
      const errors: Record<string, string> = {};
      if (s(d.code) && !/^[A-Z]{3}$/.test(s(d.code).toUpperCase())) errors.code = 'Currency code is 3 letters (ISO 4217), e.g. USD.';
      if (s(d.rate) && !(Number(d.rate) > 0)) errors.rate = 'Rate must be above zero.';
      const cur = (db.rates || []).find((r) => r.code === d.id);
      if (cur?.is_base) {
        if (s(d.code).toUpperCase() !== cur.code) errors.code = 'The base currency code cannot change.';
        if (s(d.rate) && Number(d.rate) !== 1) errors.rate = 'The base currency rate is always 1.';
      } else if (cur && s(d.code).toUpperCase() !== cur.code) errors.code = 'Add a new currency instead of renaming the code.';
      return { errors, warnings: [] };
    },
    prepare: (db, item, existing) => {
      item.id = existing?.id || s(item.code);
      if (!s(item.date)) item.date = today();
      if (existing && s(existing.rate) === s(item.rate)) return { db, item };
      const hist = { id: newId(), code: s(item.code), date: s(item.date), rate: s(item.rate), note: existing ? 'Rate updated in All categories' : 'Currency added', updated_by: s(item.updated_by || item.created_by) };
      return { db: { ...db, rate_history: [...(db.rate_history || []), hist] }, item };
    },
    usage: (db, r) => {
      const c = s(r.code);
      return [
        ...(r.is_base ? ['the base currency'] : []),
        ...count('account', (db.acct || []).filter((a) => a.currency === c).length),
        ...count('invoice', (db.invoices || []).filter((i) => i.currency === c).length),
        ...count('vendor bill', (db.bills || []).filter((b) => b.currency === c).length),
      ];
    },
  },
  {
    key: 'tax_rates',
    label: 'Tax rates',
    singular: 'tax rate',
    group: 'Accounting department',
    description: 'VAT, withholding, stamp and income tax rates with the dates they apply (Egyptian VAT 14%, WHT 1/3/5%).',
    alsoManagedIn: 'Tax rates',
    fields: [
      { key: 'name', label: 'Name', required: true, col: true, wide: true, placeholder: 'VAT 14%' },
      { key: 'kind', label: 'Tax kind', kind: 'select', required: true, options: TAX_KINDS.map((k) => ({ value: k.value, label: k.label })), defaultValue: 'vat', col: true },
      { key: 'rate', label: 'Rate (%)', kind: 'number', required: true, mono: true, col: true },
      { key: 'from', label: 'Applies from', kind: 'date', required: true, col: true, defaultValue: '@today' },
      { key: 'to', label: 'Applies to', kind: 'date', col: true },
      { key: 'acct_code', label: 'Posts to account', kind: 'select', options: allAccountCodeOptions },
      { key: 'is_default', label: 'Default of its kind', kind: 'yesno', options: yesNo, defaultValue: 'no', bool: true },
      { key: 'notes', label: 'Notes', wide: true },
    ],
    get: (db) => (db.taxrates || []) as unknown as MasterGenericItem[],
    put: (db, items) => ({ ...db, taxrates: items as any }),
    optionValue: (t) => s(t.id),
    optionLabel: (t) => `${s(t.name)} (${s(t.rate)}%)`,
    validate: (d, db) => {
      const errors: Record<string, string> = {};
      if (s(d.rate) && (Number(d.rate) < 0 || Number(d.rate) > 100)) errors.rate = 'Rate must be between 0 and 100.';
      if (s(d.from) && s(d.to) && s(d.to) < s(d.from)) errors.to = 'End date is before the start date.';
      if (!Object.keys(errors).length && s(d.from) && s(d.rate)) {
        const msg = checkTaxRate(db, { ...(d as any), active: d.active !== 'no', is_default: d.is_default === 'yes' || d.is_default === true });
        if (msg) errors._form = msg;
      }
      return { errors, warnings: [] };
    },
    usage: () => [],
  },
  {
    key: 'bank_accounts',
    label: 'Bank accounts',
    singular: 'bank account',
    group: 'Accounting department',
    description: 'Bank accounts and cash boxes. These are the same records as "Banks" and "Cash boxes" in the chart of accounts.',
    alsoManagedIn: 'Chart of accounts',
    unique: 'name',
    fields: [
      { key: 'name', label: 'Account name', required: true, col: true, wide: true },
      {
        key: 'type',
        label: 'Kind',
        kind: 'select',
        required: true,
        options: [
          { value: 'bank', label: 'Bank account' },
          { value: 'cash', label: 'Cash box' },
        ],
        defaultValue: 'bank',
        col: true,
      },
      { key: 'code', label: 'GL code', mono: true, col: true },
      { key: 'bank_name', label: 'Bank', col: true },
      { key: 'currency', label: 'Currency', kind: 'select', required: true, options: currencyOptions, defaultValue: 'EGP', col: true },
      { key: 'iban', label: 'IBAN / account no.', upper: true, mono: true, col: true },
      { key: 'swift', label: 'SWIFT / BIC', upper: true, mono: true },
      { key: 'opening', label: 'Opening balance', kind: 'number', mono: true, defaultValue: '0' },
      { key: 'description', label: 'Description', wide: true },
    ],
    get: (db) => (db.acct || []).filter((a) => BANK_TYPES.includes(String(a.type))) as unknown as MasterGenericItem[],
    put: (db, items) => {
      // Keep chart-of-accounts order: replace in place, drop removed, append new.
      const byId = new Map(items.map((i) => [i.id, i]));
      const current = db.acct || [];
      const kept = current
        .filter((a) => !BANK_TYPES.includes(String(a.type)) || byId.has(a.id))
        .map((a) => (byId.get(a.id) as unknown as typeof a) || a);
      const added = items.filter((i) => !current.some((a) => a.id === i.id)) as unknown as typeof current;
      return { ...db, acct: [...kept, ...added] };
    },
    optionValue: (a) => s(a.id),
    optionLabel: (a) => `${s(a.code)} ${s(a.name)}`.trim(),
    validate: (d) => {
      const errors: Record<string, string> = {};
      if (s(d.swift) && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(s(d.swift).toUpperCase()))
        errors.swift = 'SWIFT/BIC is 8 or 11 characters.';
      return { errors, warnings: [] };
    },
    usage: (db, a) => [
      ...count('journal entry', (db.txns || []).filter((t) => t.acct === a.id).length +
        (db.journals || []).reduce((n, j) => n + j.lines.filter((l) => l.acct === a.id).length, 0)),
      ...count('vendor bill', (db.bills || []).filter((b) => b.account_id === a.id || b.paid_account_id === a.id).length),
    ],
  },

  /* --------------------------------------------------------------------- Admin */
  {
    key: 'customers',
    label: 'Customers',
    singular: 'customer',
    group: 'Admin department',
    description: 'Shippers, consignees and bill-to parties.',
    alsoManagedIn: 'Clients',
    unique: 'name',
    fields: [
      { key: 'name', label: 'Name', required: true, col: true },
      { key: 'legal', label: 'Legal name' },
      { key: 'tax_no', label: 'Tax number', mono: true, col: true },
      { key: 'importer_reg', label: 'Importer / exporter register no.', mono: true, hint: 'Needed for ACID (Nafeza) filings.' },
      { key: 'contact_person', label: 'Contact person' },
      { key: 'email', label: 'Email', kind: 'email', col: true },
      { key: 'acc_email', label: 'Accounts email', kind: 'email' },
      { key: 'phone', label: 'Phone', col: true },
      { key: 'country', label: 'Country' },
      { key: 'city', label: 'City' },
      { key: 'address', label: 'Address', kind: 'textarea', wide: true },
      { key: 'credit_type', label: 'Terms', kind: 'select', options: opts(['cash', 'credit']), defaultValue: 'cash' },
      { key: 'credit_days', label: 'Credit days', kind: 'number', mono: true },
      { key: 'credit_limit', label: 'Credit limit', kind: 'number', mono: true, col: true },
      { key: 'currency', label: 'Currency', kind: 'select', options: currencyOptions, defaultValue: 'USD' },
    ],
    get: fromM('customers'),
    put: toM('customers'),
    optionValue: (c) => s(c.name),
    optionLabel: (c) => s(c.name),
    usage: (db, c) => {
      const n = lc(c.name);
      const eq = (x: unknown) => !!n && lc(x) === n;
      return [
        ...count('booking', (db.bookings || []).filter((b) => eq(b.customer)).length),
        ...count('invoice', (db.invoices || []).filter((i) => eq(i.customer)).length),
        ...count('reference', (db.refs || []).filter((r) => eq(r.customer)).length),
        ...count('shipping instruction', (db.shipping_instructions || []).filter((x) => eq(x.customer)).length),
      ];
    },
  },
  {
    key: 'agents',
    label: 'Agents (client agents)',
    singular: 'agent',
    group: 'Admin department',
    description: 'Port and booking agents who earn commission on bookings.',
    alsoManagedIn: 'Clients',
    unique: 'name',
    fields: [
      { key: 'name', label: 'Name', required: true, col: true },
      { key: 'tax_no', label: 'Tax number', mono: true, col: true },
      { key: 'contact_person', label: 'Contact person' },
      { key: 'email', label: 'Email', kind: 'email', col: true },
      { key: 'phone', label: 'Phone', col: true },
      { key: 'country', label: 'Country' },
      { key: 'port', label: 'Port covered', kind: 'select', options: portOptions },
      { key: 'commission', label: 'Commission (%)', kind: 'number', mono: true, col: true, defaultValue: '5' },
      { key: 'credit_limit', label: 'Credit limit', kind: 'number', mono: true },
      { key: 'currency', label: 'Currency', kind: 'select', options: currencyOptions, defaultValue: 'USD' },
    ],
    get: fromM('agents'),
    put: toM('agents'),
    optionValue: (a) => s(a.id),
    optionLabel: (a) => s(a.name),
    validate: (d) => {
      const errors: Record<string, string> = {};
      const c = Number(d.commission);
      if (s(d.commission) && (c < 0 || c > 100)) errors.commission = 'Commission must be between 0 and 100.';
      return { errors, warnings: [] };
    },
    usage: (db, a) => [
      ...count('booking', (db.bookings || []).filter((b) => b.agent_id === a.id).length),
      ...count('invoice', (db.invoices || []).filter((i) => i.agent_id === a.id).length),
    ],
  },
  {
    key: 'vendors',
    label: 'Vendors',
    singular: 'vendor',
    group: 'Admin department',
    description: 'Suppliers: terminals, truckers, depots, lessors, brokers and other service providers.',
    alsoManagedIn: 'Vendors',
    unique: 'name',
    fields: [
      { key: 'name', label: 'Name', required: true, col: true },
      { key: 'type', label: 'Vendor type', kind: 'select', options: opts(VENDOR_TYPE_LIST), defaultValue: VENDOR_TYPE_LIST[0], col: true },
      { key: 'tax_no', label: 'Tax number', mono: true, col: true },
      { key: 'contact_person', label: 'Contact person' },
      { key: 'phone', label: 'Phone', col: true },
      { key: 'email', label: 'Email', kind: 'email' },
      { key: 'pay_type', label: 'Payment terms', kind: 'select', options: opts(['cash', 'credit']), defaultValue: 'credit' },
      { key: 'pay_days', label: 'Credit days', kind: 'number', mono: true },
      { key: 'currency', label: 'Currency', kind: 'select', options: currencyOptions, defaultValue: 'EGP', col: true },
      { key: 'bank_details', label: 'Bank details', kind: 'textarea', wide: true },
    ],
    get: fromM('vendors'),
    put: toM('vendors'),
    optionValue: (v) => s(v.id),
    optionLabel: (v) => s(v.name),
    usage: (db, v) => {
      const n = lc(v.name);
      return [
        ...count('vendor bill', (db.bills || []).filter((b) => b.vendor_id === v.id || (!!n && lc(b.vendor) === n)).length),
        ...count('cost record', (db.costs || []).filter((c) => !!n && lc(c.vendor) === n).length),
      ];
    },
  },
  {
    key: 'employees',
    label: 'Employees',
    singular: 'employee',
    group: 'Admin department',
    description: 'Staff file used for custodies, commissions, KPIs and the treasury day book. Full HR details stay in HR.',
    alsoManagedIn: 'HR',
    fields: [
      { key: 'no', label: 'Employee no.', mono: true, col: true, hint: 'Leave blank: numbered automatically.' },
      { key: 'name', label: 'Full name', required: true, col: true },
      { key: 'title', label: 'Job title', required: true, col: true },
      { key: 'dept', label: 'Department', kind: 'select', required: true, options: (db) => opts(departmentNames(db)), col: true },
      { key: 'branch_id', label: 'Branch', kind: 'select', options: branchOptions },
      { key: 'manager', label: 'Reports to', kind: 'select', options: employeeOptions },
      { key: 'mobile', label: 'Mobile', col: true },
      { key: 'email', label: 'Email', kind: 'email' },
      { key: 'national_id', label: 'National ID', mono: true },
      { key: 'hire_date', label: 'Hire date', kind: 'date', required: true, defaultValue: '@today' },
      { key: 'emp_type', label: 'Employment type', kind: 'select', options: opts(EMP_TYPES), defaultValue: EMP_TYPES[0] },
      { key: 'status', label: 'Employment status', kind: 'select', options: EMP_STATUS, defaultValue: 'active', col: true },
      { key: 'salary', label: 'Basic salary', kind: 'number', mono: true },
      { key: 'currency', label: 'Salary currency', kind: 'select', options: currencyOptions, defaultValue: 'EGP' },
    ],
    get: (db) => (db.emps || []) as unknown as MasterGenericItem[],
    put: (db, items) => ({ ...db, emps: items as any }),
    optionValue: (e) => s(e.id),
    optionLabel: (e) => s(e.name),
    selectable: (e) => e.status !== 'terminated',
    validate: (d, db) => {
      const errors: Record<string, string> = {};
      const nid = s(d.national_id);
      if (nid) {
        if ((db.emps || []).some((x) => x.id !== d.id && x.national_id === nid)) errors.national_id = 'Another employee has this national ID.';
        else if ((s(d.nationality) || 'Egyptian') === 'Egyptian' && !parseEgyptianNationalId(nid)) errors.national_id = 'Egyptian national ID must be 14 valid digits.';
      }
      if (d.manager && d.manager === d.id) errors.manager = 'An employee cannot report to themselves.';
      return { errors, warnings: [] };
    },
    prepare: (db, item, existing) => {
      const branch = firstBranchId(db, item.branch_id);
      item.branch_id = branch;
      if (existing?.no && !s(item.no)) item.no = existing.no;
      if (s(item.no)) return { db, item };
      const r = withSeq(db, 'EMP', branch);
      return { db: r.db, item: { ...item, no: r.no } };
    },
    usage: (db, e) => employeeDeleteBlockers(db, s(e.id)),
  },
  {
    key: 'departments',
    label: 'Departments',
    singular: 'department',
    group: 'Admin department',
    description: 'Departments offered for employees and KPIs.',
    unique: 'name',
    fields: [
      { key: 'name', label: 'Department name', required: true, col: true, wide: true },
      { key: 'code', label: 'Code', upper: true, mono: true, col: true },
      { key: 'head', label: 'Head of department', kind: 'select', options: employeeOptions, col: true },
      { key: 'notes', label: 'Notes', wide: true },
    ],
    get: getDepartments,
    put: toM('departments'),
    optionValue: (d) => s(d.name),
    optionLabel: (d) => s(d.name),
    usage: (db, d) => {
      const n = s(d.name);
      return [
        ...count('employee', (db.emps || []).filter((e) => e.dept === n).length),
        ...count('KPI', (db.kpis || []).filter((k) => k.dept === n).length),
      ];
    },
  },
];

export const getCategory = (key: string) => MASTER_CATEGORIES.find((c) => c.key === key);

export const MASTER_GROUPS: MasterGroup[] = ['Operations department', 'Import department', 'Accounting department', 'Admin department'];

/* ---------------------------------------------------------------- operations */

export const fieldOptions = (f: MasterField, db: ShipERPDatabase): MasterOption[] =>
  typeof f.options === 'function' ? f.options(db) : f.options || [];

/** Blank draft with defaults filled in. */
export function emptyDraft(cat: MasterCategory): MasterGenericItem {
  const d: MasterGenericItem = { id: '', created_at: '' };
  for (const f of cat.fields) d[f.key] = f.defaultValue === '@today' ? new Date().toISOString().slice(0, 10) : f.defaultValue ?? '';
  d.active = 'yes';
  return d;
}

/** Draft for editing an existing item: every field as a string. */
export function draftFrom(cat: MasterCategory, item: MasterGenericItem): MasterGenericItem {
  const d: MasterGenericItem = { ...item };
  for (const f of cat.fields) d[f.key] = f.bool ? (item[f.key] === true || item[f.key] === 'yes' ? 'yes' : 'no') : item[f.key] == null ? '' : String(item[f.key]);
  d.active = isActive(item) ? 'yes' : 'no';
  return d;
}

export function validateDraft(cat: MasterCategory, draft: MasterGenericItem, db: ShipERPDatabase): MasterValidation {
  const errors: Record<string, string> = {};
  for (const f of cat.fields) {
    const v = s(draft[f.key]);
    if (f.required && !v) errors[f.key] = `${f.label} is required.`;
    else if (v && f.kind === 'number' && !Number.isFinite(Number(v.replace(/,/g, '')))) errors[f.key] = 'Enter a number.';
    else if (v && f.kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) errors[f.key] = 'Enter a valid email.';
  }
  if (cat.unique) {
    const v = lc(draft[cat.unique]);
    if (v && cat.get(db).some((x) => x.id !== draft.id && lc(x[cat.unique!]) === v)) {
      const label = cat.fields.find((f) => f.key === cat.unique)?.label || cat.unique;
      errors[cat.unique] = `Another ${cat.singular} already has this ${label.toLowerCase()}.`;
    }
  }
  const extra = cat.validate ? cat.validate(draft, db) : { errors: {}, warnings: [] };
  return { errors: { ...extra.errors, ...errors }, warnings: extra.warnings };
}

/** Normalise a draft into a stored item (trim, upper-case codes, keep unknown fields). */
export function finaliseDraft(
  cat: MasterCategory,
  draft: MasterGenericItem,
  existing: MasterGenericItem | undefined,
  userEmail: string
): MasterGenericItem {
  const now = new Date().toISOString();
  const out: MasterGenericItem = {
    ...(existing || {}),
    ...draft,
    id: existing?.id || draft.id || newId(),
    created_at: existing?.created_at || now,
    created_by: existing?.created_by || userEmail,
  };
  for (const f of cat.fields) {
    let v = s(draft[f.key]);
    if (f.upper) v = v.toUpperCase();
    if (f.kind === 'number') v = v.replace(/,/g, '');
    if (cat.key === 'containers' && f.key === 'no') v = v.replace(/[\s-]/g, '');
    if (cat.key === 'dg_goods' && f.key === 'un_no') v = v.replace(/^UN\s*/i, '');
    out[f.key] = f.bool ? v === 'yes' : v;
  }
  out.active = draft.active !== 'no';
  if (existing) {
    out.updated_at = now;
    out.updated_by = userEmail;
  }
  Object.assign(out, cat.fixed || {});
  return out;
}

/** Finalise a draft, fill automatic values, store it and write the audit log. */
export function saveDraft(
  db: ShipERPDatabase,
  cat: MasterCategory,
  draft: MasterGenericItem,
  existing: MasterGenericItem | undefined,
  userEmail: string
): { db: ShipERPDatabase; item: MasterGenericItem } {
  let item = finaliseDraft(cat, draft, existing, userEmail);
  let base = db;
  if (cat.prepare) ({ db: base, item } = cat.prepare(db, item, existing));
  const next = upsertItem(base, cat, item);
  next.audit = [
    { at: new Date().toISOString(), user: userEmail, action: `masters.${cat.key}.${existing ? 'updated' : 'added'}`, detail: cat.optionLabel(item) },
    ...(next.audit || []),
  ].slice(0, 200);
  return { db: next, item };
}

/** Insert or replace an item and return the new database. */
export function upsertItem(db: ShipERPDatabase, cat: MasterCategory, item: MasterGenericItem): ShipERPDatabase {
  const list = cat.get(db);
  const exists = list.some((x) => x.id === item.id);
  const next = exists ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
  return cat.put(db, next);
}

export function removeItem(db: ShipERPDatabase, cat: MasterCategory, id: string): ShipERPDatabase {
  return cat.put(
    db,
    cat.get(db).filter((x) => x.id !== id)
  );
}

/** Dropdown options for a category: active items, plus the current value if it is missing. */
export function masterOptions(db: ShipERPDatabase, catKey: string, current?: string): MasterOption[] {
  const cat = getCategory(catKey);
  if (!cat) return [];
  const list = cat
    .get(db)
    .filter((x) => (isActive(x) && (!cat.selectable || cat.selectable(x))) || cat.optionValue(x) === current)
    .map((x) => ({ value: cat.optionValue(x), label: cat.optionLabel(x) }));
  const seen = new Set<string>();
  const unique = list.filter((o) => (seen.has(o.value) ? false : (seen.add(o.value), true)));
  if (current && !seen.has(current)) unique.unshift({ value: current, label: `${current} (not in list)` });
  return unique;
}
