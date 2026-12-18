import React from 'react';
import type { AccountItem, ShipERPDatabase } from '../types/erp';
import { accountBalance, fmtMoney, isMoneyAccount } from '../utils/ledger';
import { toMinor } from '../utils/calculations';

/**
 * What the paying account holds, under a payout form's amount. Warns when the amount is more,
 * unless the account allows an overdraft.
 */
export const AvailableBalance: React.FC<{ db: ShipERPDatabase; acct?: AccountItem; amount?: string | number }> = ({ db, acct, amount }) => {
  if (!acct || !isMoneyAccount(acct)) return null;
  const available = accountBalance(db, acct).closingFc;
  const over = toMinor(amount || 0) > available;
  return (
    <div className="text-[10px] mt-1">
      <span className="text-[var(--mut)]">Available: </span>
      <span className={`font-mono font-bold ${available < 0 ? 'text-[var(--rd)]' : 'text-[var(--ink)]'}`}>{acct.currency} {fmtMoney(available)}</span>
      {over &&
        (acct.allow_overdraft ? (
          <div className="text-amber-500 font-semibold">More than the balance: this account allows an overdraft.</div>
        ) : (
          <div className="text-[var(--rd)] font-semibold">The amount is more than this account holds.</div>
        ))}
    </div>
  );
};
