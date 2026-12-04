import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MASTER_CATEGORIES,
  checkImoNumber,
  isUnLocode,
  isUnNumber,
  getCategory,
  emptyDraft,
  draftFrom,
  validateDraft,
  finaliseDraft,
  upsertItem,
  removeItem,
  masterOptions,
  getContainerTypes,
  saveDraft,
  departmentNames,
} from './masterData.ts';
import type { ShipERPDatabase } from '../types/erp';

const baseDb = (): ShipERPDatabase =>
  ({
    schema_version: 1,
    seq: {},
    branches: [],
    users: [],
    bookings: [
      { id: 'b1', no: 'BKG1', pol: 'EGALY Alexandria', pod: 'ITGOA Genoa', vessel: 'MV Nile Star', customer: 'Acme', agent_id: 'a1', container_type: '40HC' },
    ],
    bls: [],
    invoices: [{ id: 'i1', customer: 'Acme', lines: [{ item: 's1', desc: 'THC', qty: 1, unit: 1 }] }],
    acct: [
      { id: 'ar', name: 'Receivables', type: 'accounts_receivable', currency: 'EGP', opening: '0', created_at: '' },
      { id: 'bk', name: 'CIB USD', type: 'bank_boxes', currency: 'USD', opening: '0', created_at: '' },
    ],
    txns: [],
    m: {
      ports: [
        { id: 'p1', locode: 'EGALY', name: 'Alexandria', country: 'EG', created_at: '' },
        { id: 'p2', locode: 'ITGOA', name: 'Genoa', country: 'IT', created_at: '' },
        { id: 'p3', locode: 'DEHAM', name: 'Hamburg', country: 'DE', created_at: '', active: false },
      ],
      vessels: [{ id: 'v1', name: 'MV Nile Star', imo: '9074729', created_at: '' }],
      customers: [
        { id: 'c1', name: 'Acme', created_at: '' },
        { id: 'c2', name: 'Unused Co', created_at: '' },
      ],
      agents: [{ id: 'a1', name: 'Agent One', created_at: '' }],
      service_items: [{ id: 's1', name: 'THC', created_at: '' }],
    },
    audit: [],
  }) as unknown as ShipERPDatabase;

test('every category has fields, a unique key that exists, and list columns', () => {
  for (const c of MASTER_CATEGORIES) {
    assert.ok(c.fields.length > 0, c.key);
    assert.ok(c.fields.some((f) => f.col), `${c.key} has table columns`);
    if (c.unique) assert.ok(c.fields.some((f) => f.key === c.unique), `${c.key} unique key`);
  }
});

test('IMO number check digit', () => {
  assert.equal(checkImoNumber('9074729'), 'ok');
  assert.equal(checkImoNumber('IMO 9074729'), 'ok');
  assert.equal(checkImoNumber('9074720'), 'check_digit');
  assert.equal(checkImoNumber('12345'), 'format');
});

test('UN/LOCODE and UN number formats', () => {
  assert.ok(isUnLocode('EGALY'));
  assert.ok(isUnLocode('egpsd'));
  assert.ok(!isUnLocode('EGAL'));
  assert.ok(isUnNumber('1202'));
  assert.ok(isUnNumber('UN 1993'));
  assert.ok(!isUnNumber('12'));
});

test('validation: required, unique and category rules', () => {
  const db = baseDb();
  const ports = getCategory('ports')!;
  const d = { ...emptyDraft(ports), locode: 'EGALY', name: '' };
  const v = validateDraft(ports, d, db);
  assert.ok(v.errors.name, 'name required');
  assert.ok(v.errors.locode, 'duplicate locode');
  const bad = validateDraft(ports, { ...emptyDraft(ports), locode: 'XX', name: 'X' }, db);
  assert.ok(bad.errors.locode, 'bad locode');
  // editing an item does not clash with itself
  const self = validateDraft(ports, draftFrom(ports, db.m.ports[0]), db);
  assert.equal(Object.keys(self.errors).length, 0);

  const containers = getCategory('containers')!;
  const cv = validateDraft(containers, { ...emptyDraft(containers), no: 'CSQU3054383', type: '40HC' }, db);
  assert.equal(Object.keys(cv.errors).length, 0);
  assert.equal(cv.warnings.length, 0);
  const cw = validateDraft(containers, { ...emptyDraft(containers), no: 'CSQU3054384', type: '40HC' }, db);
  assert.equal(cw.warnings.length, 1, 'bad check digit is a warning');
});

test('add then edit keeps id, created_at and unknown fields', () => {
  let db = baseDb();
  const vessels = getCategory('vessels')!;
  const added = finaliseDraft(vessels, { ...emptyDraft(vessels), name: 'MV Pharos', imo: '9074729', call_sign: 'suab' }, undefined, 'u@x');
  assert.equal(added.call_sign, 'SUAB', 'upper-cased');
  assert.equal(added.active, true);
  db = upsertItem(db, vessels, added);
  assert.equal(db.m.vessels.length, 2);

  const existing = { ...db.m.vessels[0], legacy: 'keep me' };
  db = upsertItem(db, vessels, existing);
  const edited = finaliseDraft(vessels, { ...draftFrom(vessels, existing), teu: '1,700', active: 'no' }, existing, 'u@x');
  db = upsertItem(db, vessels, edited);
  const v = db.m.vessels.find((x) => x.id === existing.id)!;
  assert.equal(v.teu, '1700');
  assert.equal(v.legacy, 'keep me');
  assert.equal(v.active, false);
  assert.ok(v.updated_at);
  assert.equal(db.m.vessels.length, 2);
});

test('usage blocks delete of referenced items', () => {
  const db = baseDb();
  assert.deepEqual(getCategory('ports')!.usage(db, db.m.ports[0]), ['1 booking']);
  assert.deepEqual(getCategory('ports')!.usage(db, db.m.ports[2]), []);
  assert.deepEqual(getCategory('customers')!.usage(db, db.m.customers[0]), ['1 booking', '1 invoice']);
  assert.deepEqual(getCategory('customers')!.usage(db, db.m.customers[1]), []);
  assert.deepEqual(getCategory('agents')!.usage(db, db.m.agents[0]), ['1 booking']);
  assert.deepEqual(getCategory('service_items')!.usage(db, db.m.service_items[0]), ['1 invoice']);
  assert.deepEqual(getCategory('vessels')!.usage(db, db.m.vessels[0]), ['1 booking']);
  const types = getCategory('container_types')!;
  assert.deepEqual(types.usage(db, getContainerTypes(db).find((t) => t.code === '40HC')!), ['1 booking']);
});

test('dropdown options hide inactive items but keep the current value', () => {
  const db = baseDb();
  const opts = masterOptions(db, 'ports').map((o) => o.value);
  assert.deepEqual(opts, ['EGALY Alexandria', 'ITGOA Genoa']);
  const withCurrent = masterOptions(db, 'ports', 'DEHAM Hamburg').map((o) => o.value);
  assert.ok(withCurrent.includes('DEHAM Hamburg'));
  const legacy = masterOptions(db, 'ports', 'XXABC Nowhere');
  assert.equal(legacy[0].label, 'XXABC Nowhere (not in list)');
});

test('container types fall back to ISO 6346 defaults until saved', () => {
  let db = baseDb();
  const types = getCategory('container_types')!;
  assert.equal(getContainerTypes(db).find((t) => t.code === '40HC')!.iso, '45G1');
  const t = finaliseDraft(types, { ...emptyDraft(types), code: '20HC', iso: '25G1', size: '20', teu: '1' }, undefined, 'u');
  db = upsertItem(db, types, t);
  assert.equal(db.m.container_types.length, 12);
});

test('bank accounts edit the chart of accounts in place', () => {
  let db = baseDb();
  const banks = getCategory('bank_accounts')!;
  assert.equal(banks.get(db).length, 1);
  const edited = finaliseDraft(banks, { ...draftFrom(banks, banks.get(db)[0]), iban: 'eg380019000500000000263180002' }, banks.get(db)[0], 'u');
  db = upsertItem(db, banks, edited);
  assert.equal(db.acct!.length, 2);
  assert.equal(db.acct![0].id, 'ar', 'order kept');
  assert.equal((db.acct![1] as any).iban, 'EG380019000500000000263180002');
  db = removeItem(db, banks, 'bk');
  assert.deepEqual(db.acct!.map((a) => a.id), ['ar']);
});

const dbWithBranch = () => {
  const db = baseDb();
  db.branches = [{ id: 'br1', code: 'ALY', name: 'Alexandria', city: 'Alexandria', currency: 'EGP', active: true, created_at: '' }] as any;
  db.rates = [
    { code: 'EGP', name: 'Egyptian pound', rate: '1', is_base: true },
    { code: 'USD', name: 'US dollar', rate: '48.50' },
  ];
  return db;
};

test('new references and employees get automatic numbers without mutating the input db', () => {
  const db = dbWithBranch();
  const refs = getCategory('references')!;
  const r = saveDraft(db, refs, { ...emptyDraft(refs), name: 'Acme export', customer: 'Acme' }, undefined, 'u');
  assert.match(String(r.item.no), /^REF-ALY-\d{4}-00001$/);
  assert.equal(r.item.status, 'open');
  assert.equal(r.db.refs!.length, 1);
  assert.deepEqual(db.seq, {}, 'original seq untouched');
  const emps = getCategory('employees')!;
  const e = saveDraft(r.db, emps, { ...emptyDraft(emps), name: 'Mona Adel', title: 'Clerk', dept: 'Operations', hire_date: '2026-01-05' }, undefined, 'u');
  assert.match(String(e.item.no), /^EMP-ALY-/);
  assert.equal(e.db.emps!.length, 1);
  assert.ok(e.db.audit[0].action === 'masters.employees.added');
});

test('ledger accounts take the next free code for their type', () => {
  const db = dbWithBranch();
  const gl = getCategory('gl_accounts')!;
  const r = saveDraft(db, gl, { ...emptyDraft(gl), name: 'Trucking costs', type: 'expenses' }, undefined, 'u');
  assert.equal(r.item.code, '6100');
  assert.equal(r.item.is_group, false);
  assert.ok(r.db.acct!.some((a) => a.name === 'Trucking costs'));
  assert.ok(masterOptions(r.db, 'gl_accounts').some((o) => o.value === r.item.id));
});

test('currencies: new rate is logged in the rate history, base currency is protected', () => {
  const db = dbWithBranch();
  const cur = getCategory('currencies')!;
  const r = saveDraft(db, cur, { ...emptyDraft(cur), code: 'aed', name: 'UAE dirham', rate: '13.20' }, undefined, 'u');
  assert.equal(r.db.rates!.find((x) => x.code === 'AED')!.rate, '13.20');
  assert.equal((r.db.rates![2] as any).id, undefined, 'no id stored on rates');
  assert.equal(r.db.rate_history!.at(-1)!.code, 'AED');
  const egp = cur.get(db).find((x) => x.code === 'EGP')!;
  const v = validateDraft(cur, { ...draftFrom(cur, egp), rate: '2' }, db);
  assert.ok(v.errors.rate);
  assert.deepEqual(cur.usage(db, egp).slice(0, 1), ['the base currency']);
});

test('departments default to the standard list and can be extended', () => {
  const db = dbWithBranch();
  assert.ok(departmentNames(db).includes('Operations'));
  const dep = getCategory('departments')!;
  const r = saveDraft(db, dep, { ...emptyDraft(dep), name: 'Chartering' }, undefined, 'u');
  assert.ok(departmentNames(r.db).includes('Chartering'));
  assert.ok(departmentNames(r.db).includes('Operations'));
});
