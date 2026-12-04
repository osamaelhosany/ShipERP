/**
 * Banks: bank movements (deposits, withdrawals, transfers, charges, interest), cheques and
 * reconciliation against bank statements. Everything posts through utils/ledger.ts.
 *
 * Cheque received   Dr Cheques under collection   Cr AR (via a receipt)   -> clear: Dr bank / Cr cheques under collection
 *                   bounce: the receipt is voided, the receivable is restored
 * Cheque issued     Dr AP (via a bill payment)    Cr Cheques payable      -> presented: Dr cheques payable / Cr bank
 *                   withdrawal: Dr cash box / Cr cheques payable; other payee: Dr chosen account / Cr cheques payable
 *                   cancel: the payment or issue entry is reversed, the serial stays in the register
 * Issued serials come from cheque books registered per bank account.
 */
import { Cheque, ChequeBook, PartyKind, ReconciliationHistory, ShipERPDatabase } from '../types/erp';
import { fromMinor, toMinor } from './calculations';
import { ArParty, openDocs, recordReceipt, voidReceipt } from './receivables';
import { openBills, recordBillPayment, voidBillPayment, Vendor } from './payables';
import { LedgerError, Posting, accountBalance, fxRate, newId, postEntry, postings, reverseEntry, sysAccount } from './ledger';
import { fmtDate } from './dates';

/* ------------------------------------------------------------------ bank movements */

export type BankTxKind = 'deposit' | 'withdrawal' | 'transfer' | 'charges' | 'interest';

export interface BankTxInput {
  kind: BankTxKind;
  date: string;
  /** Bank account. For a transfer this is the source. */
  acct: string;
  /** Counter account: cash box (deposit / withdrawal), destination bank (transfer), any account otherwise. */
  counter?: string;
  amount: string;
  /** Amount arriving in the destination account (transfers between currencies). */
  amount_to?: string;
  memo: string;
  bank_ref?: string;
  branch_id?: string;
}

export const BANK_TX_LABELS: Record<BankTxKind, string> = {
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  transfer: 'Transfer between accounts',
  charges: 'Bank charges',
  interest: 'Interest received',
};

export function postBankTx(db: ShipERPDatabase, t: BankTxInput, user: string) {
  const bank = (db.acct || []).find((a) => a.id === t.acct);
  if (!bank) throw new LedgerError('Choose the bank account.');
  if (toMinor(t.amount) <= 0) throw new LedgerError('Amount must be greater than zero.');
  const memo = `${BANK_TX_LABELS[t.kind]}: ${t.memo || ''}${t.bank_ref ? ` (ref ${t.bank_ref})` : ''}`.trim();
  const rate = fxRate(db, bank.currency, t.date);
  let counter = t.counter;
  if (t.kind === 'charges') counter = counter || sysAccount(db, 'bank_charges')?.id;
  if (t.kind === 'interest') counter = counter || sysAccount(db, 'fx')?.id;
  if (!counter) throw new LedgerError(t.kind === 'transfer' ? 'Choose the destination account.' : 'Choose the other account.');
  if (counter === bank.id) throw new LedgerError('The two accounts must be different.');
  const other = (db.acct || []).find((a) => a.id === counter)!;
  const inflow = t.kind === 'deposit' || t.kind === 'interest';
  const lines =
    t.kind === 'transfer'
      ? [
          { acct: bank.id, amount: t.amount, rate, side: 'credit' as const, memo },
          {
            acct: other.id,
            amount: other.currency === bank.currency ? t.amount : t.amount_to || fromMinor(Math.round((toMinor(t.amount) * rate) / (fxRate(db, other.currency, t.date) || 1))),
            side: 'debit' as const,
            memo,
          },
        ]
      : [
          { acct: bank.id, amount: t.amount, rate, side: inflow ? ('debit' as const) : ('credit' as const), memo },
          { acct: other.id, amount: t.amount, currency: bank.currency, rate, side: inflow ? ('credit' as const) : ('debit' as const), memo },
        ];
  return postEntry(db, { date: t.date, memo, source: 'bank', branch_id: t.branch_id, lines }, user);
}

/* ------------------------------------------------------------------ cheque books */

const pad = (n: number, w: number) => String(n).padStart(w, '0');

/** Registers a new cheque book (serial range) for one of the line's bank accounts. */
export function addChequeBook(db: ShipERPDatabase, input: { bank_acct: string; first: string; last: string; received_on?: string; notes?: string }, user: string): ShipERPDatabase {
  const bank = (db.acct || []).find((a) => a.id === input.bank_acct);
  if (!bank || bank.type !== 'bank') throw new LedgerError('Choose the bank account of the cheque book.');
  const first = parseInt(input.first, 10);
  const last = parseInt(input.last, 10);
  if (!/^\d+$/.test(input.first.trim()) || !/^\d+$/.test(input.last.trim())) throw new LedgerError('Serials must be numbers.');
  if (last < first) throw new LedgerError('The last serial must be after the first.');
  if (last - first > 999) throw new LedgerError('A cheque book holds at most 1,000 leaves.');
  const clash = (db.chequebooks || []).find((b) => b.bank_acct === bank.id && !(last < b.first || first > b.last));
  if (clash) throw new LedgerError(`Serials overlap an existing book (${pad(clash.first, clash.width)} to ${pad(clash.last, clash.width)}).`);
  const book: ChequeBook = {
    id: newId(),
    bank_acct: bank.id,
    first,
    last,
    next: first,
    width: Math.max(input.first.trim().length, String(last).length),
    received_on: input.received_on,
    active: true,
    notes: input.notes,
    created_at: new Date().toISOString(),
    created_by: user,
  };
  return { ...db, chequebooks: [...(db.chequebooks || []), book] };
}

/** The book (oldest active with leaves left) and serial the next cheque on a bank account takes. */
export function nextChequeSerial(db: ShipERPDatabase, bankAcct: string): { book: ChequeBook; serial: string } | null {
  const book = (db.chequebooks || []).filter((b) => b.bank_acct === bankAcct && b.active && b.next <= b.last).sort((a, b) => a.first - b.first)[0];
  return book ? { book, serial: pad(book.next, book.width) } : null;
}

export const leavesLeft = (b: ChequeBook) => Math.max(0, b.last - b.next + 1);

export function setChequeBookActive(db: ShipERPDatabase, id: string, active: boolean): ShipERPDatabase {
  return { ...db, chequebooks: (db.chequebooks || []).map((b) => (b.id === id ? { ...b, active } : b)) };
}

/* ------------------------------------------------------------------ cheques */

const hist = (c: Cheque, status: string, user: string, note?: string) => [...(c.hist || []), { at: new Date().toISOString(), user, status, note }];

function chequeNo(db: ShipERPDatabase, kind: Cheque['kind'], date: string) {
  db.seq = db.seq || {};
  const k = `CHQ${kind === 'received' ? 'R' : 'I'}-${date.slice(0, 4)}`;
  db.seq[k] = (db.seq[k] || 0) + 1;
  return `${k}-${String(db.seq[k]).padStart(5, '0')}`;
}

export const CHEQUE_STATUS_LABELS: Record<Cheque['status'], string> = {
  in_hand: 'In hand',
  deposited: 'Deposited',
  cleared: 'Collected',
  bounced: 'Bounced',
  issued: 'Issued',
  presented: 'Paid by bank',
  cancelled: 'Cancelled',
};

/** Oldest-first allocation of an amount over open items in the same currency. */
function fifo<T extends { id: string; open: number }>(items: T[], amount: string) {
  let left = toMinor(amount);
  const out: Array<{ item: T; amount: string }> = [];
  for (const it of items) {
    if (left <= 0) break;
    const a = Math.min(left, it.open);
    if (a > 0) out.push({ item: it, amount: fromMinor(a) });
    left -= a;
  }
  return out;
}

export interface ChequeInInput {
  party: ArParty;
  cheque_no: string;
  bank_name: string;
  currency: string;
  amount: string;
  issue_date: string;
  due_date: string;
  /** Explicit allocations; when omitted and auto_allocate is set, the oldest open items are settled. */
  allocations?: Array<{ doc_id: string; doc_kind: 'invoice' | 'debit_note'; amount: string }>;
  auto_allocate?: boolean;
  notes?: string;
  branch_id?: string;
}

/** Records a cheque received (post-dated or not) into cheques under collection. */
export function receiveCheque(db: ShipERPDatabase, input: ChequeInInput, user: string): { db: ShipERPDatabase; cheque: Cheque } {
  if (!input.cheque_no.trim()) throw new LedgerError('Enter the cheque number.');
  if (!input.bank_name.trim()) throw new LedgerError('Enter the drawee bank.');
  const holding = sysAccount(db, 'cheques_receivable');
  if (!holding) throw new LedgerError('Cheques under collection account is missing.');
  const allocations =
    input.allocations ||
    (input.auto_allocate
      ? fifo(openDocs(db, input.party).filter((d) => d.currency === input.currency), input.amount).map((x) => ({ doc_id: x.item.id, doc_kind: x.item.kind, amount: x.amount }))
      : []);
  const { db: next, receipt } = recordReceipt(
    db,
    { date: input.issue_date, party: input.party, acct: holding.id, currency: input.currency, amount: input.amount, method: 'cheque', allocations, notes: `Cheque ${input.cheque_no} ${input.bank_name}`, branch_id: input.branch_id },
    user
  );
  const out = { ...next, seq: { ...(next.seq || {}) } };
  const cheque: Cheque = {
    id: newId(),
    no: chequeNo(out, 'received', input.issue_date),
    kind: 'received',
    cheque_no: input.cheque_no.trim(),
    bank_name: input.bank_name.trim(),
    party_kind: input.party.kind,
    party_id: input.party.id,
    party_name: input.party.name,
    payee: input.party.name,
    currency: input.currency,
    amount: fromMinor(toMinor(input.amount)),
    issue_date: input.issue_date,
    due_date: input.due_date || input.issue_date,
    receipt_id: receipt.id,
    status: 'in_hand',
    notes: input.notes,
    branch_id: input.branch_id,
    created_at: new Date().toISOString(),
    created_by: user,
  };
  cheque.hist = hist(cheque, 'in_hand', user);
  out.receipts = (out.receipts || []).map((r) => (r.id === receipt.id ? { ...r, cheque_id: cheque.id } : r));
  return { db: { ...out, cheques: [cheque, ...(db.cheques || [])] }, cheque };
}

export interface ChequeOutInput {
  /** vendor: pays vendor bills; withdrawal: cash for the line's own cash box; other: any payee / account. */
  purpose?: 'vendor' | 'withdrawal' | 'other';
  bank_acct: string;
  /** Leave empty to take the next serial from the bank's cheque book. */
  cheque_no?: string;
  vendor?: Vendor;
  payee?: string;
  /** Withdrawal: cash box. Other: account charged. */
  counter_acct?: string;
  amount: string;
  issue_date: string;
  due_date: string;
  allocations?: Array<{ doc_id: string; amount: string }>;
  auto_allocate?: boolean;
  /** Mark the cheque paid by the bank on the issue date (typical for cash withdrawals). */
  cashed_now?: boolean;
  notes?: string;
  branch_id?: string;
}

/** Issues a cheque on one of the line's bank accounts. The liability sits in cheques payable until the bank pays it. */
export function issueCheque(db: ShipERPDatabase, input: ChequeOutInput, user: string): { db: ShipERPDatabase; cheque: Cheque } {
  const purpose = input.purpose || 'vendor';
  const bank = (db.acct || []).find((a) => a.id === input.bank_acct);
  if (!bank) throw new LedgerError('Choose the bank account the cheque is drawn on.');
  if (toMinor(input.amount) <= 0) throw new LedgerError('Amount must be greater than zero.');
  const holding = sysAccount(db, 'cheques_payable');
  if (!holding) throw new LedgerError('Cheques payable account is missing.');

  // Serial: typed, or the next leaf of the bank's cheque book.
  let serial = (input.cheque_no || '').trim();
  let book: ChequeBook | undefined;
  if (!serial) {
    const n = nextChequeSerial(db, bank.id);
    if (!n) throw new LedgerError(`No cheque book with leaves left for ${bank.name}. Add a cheque book or type the cheque number.`);
    serial = n.serial;
    book = n.book;
  }
  if ((db.cheques || []).some((c) => c.kind === 'issued' && c.bank_acct === bank.id && c.cheque_no === serial)) throw new LedgerError(`Cheque ${serial} on ${bank.name} is already in the register.`);

  let next: ShipERPDatabase;
  let payment_id: string | undefined;
  let issue_journal_id: string | undefined;
  let party_kind: Cheque['party_kind'];
  let party_id = '';
  let party_name: string;
  const memo = `Cheque ${serial} on ${bank.name}`;

  if (purpose === 'vendor') {
    if (!input.vendor) throw new LedgerError('Choose the vendor.');
    const allocations =
      input.allocations ||
      (input.auto_allocate ? fifo(openBills(db, input.vendor.id).filter((x) => x.bill.currency === bank.currency).map((x) => ({ id: x.bill.id, open: x.open })), input.amount).map((x) => ({ doc_id: x.item.id, amount: x.amount })) : []);
    const r = recordBillPayment(db, { date: input.issue_date, vendor: input.vendor, acct: holding.id, currency: bank.currency, amount: input.amount, method: 'cheque', allocations, notes: memo, branch_id: input.branch_id }, user);
    next = r.db;
    payment_id = r.payment.id;
    party_kind = 'vendor';
    party_id = input.vendor.id;
    party_name = input.payee?.trim() || input.vendor.name;
  } else {
    const counter = (db.acct || []).find((a) => a.id === input.counter_acct);
    if (!counter) throw new LedgerError(purpose === 'withdrawal' ? 'Choose the cash box receiving the cash.' : 'Choose the account charged.');
    if (counter.id === bank.id || counter.id === holding.id) throw new LedgerError('Choose a different account.');
    party_kind = purpose === 'withdrawal' ? 'self' : 'other';
    party_name = input.payee?.trim() || (purpose === 'withdrawal' ? 'Cash' : '');
    if (!party_name) throw new LedgerError('Enter the payee written on the cheque.');
    const rate = fxRate(db, bank.currency, input.issue_date);
    const r = postEntry(
      db,
      {
        date: input.issue_date,
        memo: `${purpose === 'withdrawal' ? 'Cash withdrawal by cheque' : `Cheque to ${party_name}`}: ${serial}`,
        source: 'cheque',
        branch_id: input.branch_id,
        lines: [
          { acct: counter.id, amount: counter.currency === bank.currency ? input.amount : fromMinor(Math.round((toMinor(input.amount) * rate) / (fxRate(db, counter.currency, input.issue_date) || 1))), side: 'debit', memo },
          { acct: holding.id, amount: input.amount, currency: bank.currency, rate, side: 'credit', memo },
        ],
      },
      user
    );
    next = r.db;
    issue_journal_id = r.entry.id;
  }

  const out = { ...next, seq: { ...(next.seq || {}) } };
  if (book) out.chequebooks = (out.chequebooks || []).map((b) => (b.id === book!.id ? { ...b, next: b.next + 1 } : b));
  const cheque: Cheque = {
    id: newId(),
    no: chequeNo(out, 'issued', input.issue_date),
    kind: 'issued',
    purpose,
    payee: party_name,
    book_id: book?.id,
    counter_acct: input.counter_acct,
    cheque_no: serial,
    bank_name: bank.name,
    bank_acct: bank.id,
    party_kind,
    party_id,
    party_name,
    currency: bank.currency,
    amount: fromMinor(toMinor(input.amount)),
    issue_date: input.issue_date,
    due_date: input.due_date || input.issue_date,
    payment_id,
    issue_journal_id,
    status: 'issued',
    notes: input.notes,
    branch_id: input.branch_id,
    created_at: new Date().toISOString(),
    created_by: user,
  };
  cheque.hist = hist(cheque, 'issued', user);
  if (payment_id) out.billpays = (out.billpays || []).map((p) => (p.id === payment_id ? { ...p, cheque_id: cheque.id } : p));
  let result: ShipERPDatabase = { ...out, cheques: [cheque, ...(db.cheques || [])] };
  if (input.cashed_now) result = clearCheque(result, cheque.id, input.issue_date, user);
  return { db: result, cheque: (result.cheques || []).find((c) => c.id === cheque.id)! };
}

const setCheque = (db: ShipERPDatabase, c: Cheque) => ({ ...db, cheques: (db.cheques || []).map((x) => (x.id === c.id ? c : x)) });

export function depositCheque(db: ShipERPDatabase, id: string, bankAcct: string, user: string): ShipERPDatabase {
  const c = (db.cheques || []).find((x) => x.id === id);
  if (!c || c.kind !== 'received' || c.status !== 'in_hand') throw new LedgerError('Only a cheque in hand can be deposited.');
  if (!(db.acct || []).some((a) => a.id === bankAcct)) throw new LedgerError('Choose the bank account.');
  return setCheque(db, { ...c, status: 'deposited', bank_acct: bankAcct, hist: hist(c, 'deposited', user) });
}

/** Received cheque collected into a bank, or issued cheque paid by our bank. */
export function clearCheque(db: ShipERPDatabase, id: string, date: string, user: string, bankAcct?: string): ShipERPDatabase {
  const c = (db.cheques || []).find((x) => x.id === id);
  if (!c) throw new LedgerError('Cheque not found.');
  if (c.kind === 'received') {
    if (!['in_hand', 'deposited'].includes(c.status)) throw new LedgerError('This cheque cannot be collected.');
    const bankId = bankAcct || c.bank_acct;
    const bank = (db.acct || []).find((a) => a.id === bankId);
    if (!bank) throw new LedgerError('Choose the bank account.');
    const holding = sysAccount(db, 'cheques_receivable')!;
    const r = (db.receipts || []).find((x) => x.id === c.receipt_id);
    const rate = parseFloat(r?.rate || '') || fxRate(db, c.currency, c.issue_date) || 1;
    const bankAmount = bank.currency === c.currency ? c.amount : fromMinor(Math.round((toMinor(c.amount) * fxRate(db, c.currency, date)) / (fxRate(db, bank.currency, date) || 1)));
    const pk = c.party_kind as PartyKind;
    const { db: next, entry } = postEntry(
      db,
      {
        date,
        memo: `Cheque ${c.cheque_no} from ${c.party_name} collected`,
        source: 'cheque',
        source_id: c.id,
        source_no: c.no,
        branch_id: c.branch_id,
        lines: [
          { acct: bank.id, amount: bankAmount, side: 'debit', memo: `Cheque ${c.cheque_no}` },
          { acct: holding.id, amount: c.amount, currency: c.currency, rate, side: 'credit', party_kind: pk, party_id: c.party_id, party_name: c.party_name, memo: `Cheque ${c.cheque_no}` },
        ],
      },
      user
    );
    return setCheque(next, { ...c, status: 'cleared', bank_acct: bank.id, cleared_on: date, clear_journal_id: entry.id, hist: hist(c, 'cleared', user) });
  }
  if (c.status !== 'issued') throw new LedgerError('This cheque cannot be marked paid.');
  const bank = (db.acct || []).find((a) => a.id === c.bank_acct);
  if (!bank) throw new LedgerError('Bank account not found.');
  const holding = sysAccount(db, 'cheques_payable')!;
  const p = (db.billpays || []).find((x) => x.id === c.payment_id);
  const rate = parseFloat(p?.rate || '') || fxRate(db, c.currency, c.issue_date) || 1;
  const party = c.party_kind === 'vendor' ? { party_kind: 'vendor' as const, party_id: c.party_id, party_name: c.party_name } : {};
  const { db: next, entry } = postEntry(
    db,
    {
      date,
      memo: `Cheque ${c.cheque_no} to ${c.party_name} paid by bank`,
      source: 'cheque',
      source_id: c.id,
      source_no: c.no,
      branch_id: c.branch_id,
      lines: [
        { acct: holding.id, amount: c.amount, currency: c.currency, rate, side: 'debit', ...party, memo: `Cheque ${c.cheque_no}` },
        { acct: bank.id, amount: c.amount, side: 'credit', memo: `Cheque ${c.cheque_no}` },
      ],
    },
    user
  );
  return setCheque(next, { ...c, status: 'presented', cleared_on: date, clear_journal_id: entry.id, hist: hist(c, 'presented', user) });
}

/** Received cheque returned unpaid: the receipt is voided so the client owes the money again. */
export function bounceCheque(db: ShipERPDatabase, id: string, reason: string, user: string): ShipERPDatabase {
  const c = (db.cheques || []).find((x) => x.id === id);
  if (!c || c.kind !== 'received') throw new LedgerError('Cheque not found.');
  let next = db;
  if (c.status === 'cleared' && c.clear_journal_id) next = reverseEntry(next, c.clear_journal_id, `Cheque ${c.cheque_no} bounced`, user).db;
  else if (!['in_hand', 'deposited'].includes(c.status)) throw new LedgerError('This cheque cannot be marked bounced.');
  if (c.receipt_id) next = voidReceipt(next, c.receipt_id, `Cheque ${c.cheque_no} bounced${reason ? `: ${reason}` : ''}`, user);
  return setCheque(next, { ...c, status: 'bounced', hist: hist(c, 'bounced', user, reason) });
}

/** Issued cheque cancelled before the bank paid it. The serial stays in the register as cancelled. */
export function cancelCheque(db: ShipERPDatabase, id: string, reason: string, user: string): ShipERPDatabase {
  const c = (db.cheques || []).find((x) => x.id === id);
  if (!c || c.kind !== 'issued' || c.status !== 'issued') throw new LedgerError('Only an issued, unpaid cheque can be cancelled.');
  let next = db;
  const why = `Cheque ${c.cheque_no} cancelled${reason ? `: ${reason}` : ''}`;
  if (c.payment_id) next = voidBillPayment(next, c.payment_id, why, user);
  if (c.issue_journal_id) next = reverseEntry(next, c.issue_journal_id, why, user).db;
  return setCheque(next, { ...c, status: 'cancelled', hist: hist(c, 'cancelled', user, reason) });
}

/** Records a spoiled / void leaf of a cheque book so the serial sequence has no gaps. */
export function spoilChequeLeaf(db: ShipERPDatabase, bankAcct: string, reason: string, user: string, date: string): ShipERPDatabase {
  const n = nextChequeSerial(db, bankAcct);
  if (!n) throw new LedgerError('No cheque book with leaves left.');
  const bank = (db.acct || []).find((a) => a.id === bankAcct)!;
  const out = { ...db, seq: { ...(db.seq || {}) } };
  const c: Cheque = {
    id: newId(),
    no: chequeNo(out, 'issued', date),
    kind: 'issued',
    purpose: 'other',
    book_id: n.book.id,
    cheque_no: n.serial,
    bank_name: bank.name,
    bank_acct: bank.id,
    party_kind: 'other',
    party_id: '',
    party_name: 'VOID',
    payee: 'VOID',
    currency: bank.currency,
    amount: '0.00',
    issue_date: date,
    due_date: date,
    status: 'cancelled',
    notes: reason || 'Spoiled leaf',
    created_at: new Date().toISOString(),
    created_by: user,
  };
  c.hist = hist(c, 'cancelled', user, reason || 'Spoiled leaf');
  return {
    ...out,
    chequebooks: (out.chequebooks || []).map((b) => (b.id === n.book.id ? { ...b, next: b.next + 1 } : b)),
    cheques: [c, ...(out.cheques || [])],
  };
}

/* ------------------------------------------------------------------ reconciliation */

/** Unreconciled and reconciled postings on a bank account up to a date. */
export function reconPostings(db: ShipERPDatabase, acct: string, to: string): Posting[] {
  return postings(db, { acct, to });
}

/** Marks a posting (journal line or legacy movement) as cleared / not cleared on the statement. */
export function toggleCleared(db: ShipERPDatabase, postingId: string): ShipERPDatabase {
  if ((db.txns || []).some((t) => t.id === postingId)) {
    return { ...db, txns: (db.txns || []).map((t) => (t.id === postingId && !t.rec ? { ...t, cleared: !t.cleared } : t)) };
  }
  return {
    ...db,
    journals: (db.journals || []).map((j) =>
      j.lines.some((l) => l.id === postingId) ? { ...j, lines: j.lines.map((l) => (l.id === postingId && !l.rec ? { ...l, cleared: !l.cleared } : l)) } : j
    ),
  };
}

/** Book balance counting only cleared / reconciled postings (account currency, natural sign). */
export function clearedBalance(db: ShipERPDatabase, acct: string, to: string): number {
  const acc = (db.acct || []).find((a) => a.id === acct);
  if (!acc) return 0;
  const opening = accountBalance(db, acc, { to: '0000-00-00' }).openingFc;
  return opening + reconPostings(db, acct, to).filter((p) => p.cleared || p.rec).reduce((s, p) => s + p.fc, 0);
}

/** Locks the cleared postings as one reconciliation when the cleared balance equals the statement. */
export function lockReconciliation(db: ShipERPDatabase, acct: string, date: string, statementBalance: string, user: string): ShipERPDatabase {
  const diff = toMinor(statementBalance) - clearedBalance(db, acct, date);
  if (diff !== 0) throw new LedgerError(`Difference of ${fromMinor(diff)} remains. The statement balance must equal the cleared book balance.`);
  const recId = newId();
  const cleared = reconPostings(db, acct, date).filter((p) => p.cleared && !p.rec);
  const ids = new Set(cleared.map((p) => p.id));
  const rec: ReconciliationHistory = { id: recId, acct, date, balance: fromMinor(toMinor(statementBalance)), at: new Date().toISOString(), n: cleared.length };
  const acc = (db.acct || []).find((a) => a.id === acct);
  return {
    ...db,
    recs: [...(db.recs || []), rec],
    txns: (db.txns || []).map((t) => (ids.has(t.id) ? { ...t, rec: recId, rec_on: date } : t)),
    journals: (db.journals || []).map((j) => (j.lines.some((l) => ids.has(l.id)) ? { ...j, lines: j.lines.map((l) => (ids.has(l.id) ? { ...l, rec: recId, rec_on: date } : l)) } : j)),
    acct: (db.acct || []).map((a) => (a.id === acct ? { ...a, stm_date: date, stm_bal: rec.balance } : a)),
    audit: [{ at: rec.at, user, action: 'bank.reconciled', detail: `${acc?.name || acct} at ${rec.balance} on ${fmtDate(date)} (${cleared.length} items)` }, ...(db.audit || [])].slice(0, 200),
  };
}

/** Undo the latest reconciliation of an account. */
export function undoReconciliation(db: ShipERPDatabase, acct: string, user: string): ShipERPDatabase {
  const recs = (db.recs || []).filter((r) => r.acct === acct);
  const last = recs[recs.length - 1];
  if (!last) throw new LedgerError('No reconciliation to undo.');
  const prev = recs[recs.length - 2];
  return {
    ...db,
    recs: (db.recs || []).filter((r) => r.id !== last.id),
    txns: (db.txns || []).map((t) => (t.rec === last.id ? { ...t, rec: undefined, rec_on: undefined } : t)),
    journals: (db.journals || []).map((j) => (j.lines.some((l) => l.rec === last.id) ? { ...j, lines: j.lines.map((l) => (l.rec === last.id ? { ...l, rec: undefined, rec_on: undefined } : l)) } : j)),
    acct: (db.acct || []).map((a) => (a.id === acct ? { ...a, stm_date: prev?.date, stm_bal: prev?.balance } : a)),
    audit: [{ at: new Date().toISOString(), user, action: 'bank.reconciliation_undone', detail: `${acct} ${fmtDate(last.date)}` }, ...(db.audit || [])].slice(0, 200),
  };
}
