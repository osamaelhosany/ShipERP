import React, { useState } from 'react';
import { ShipERPDatabase, User, BillOfLading } from '../types/erp';
import { seq, getBranchCode, logAudit, uid, nowIso } from '../services/db';
import { BlForm } from '../components/BlForm';
import { blLinesOf } from '../utils/blLines';
import { releaseCheck, canOverrideRelease } from '../utils/release';
import { Printer, Edit3, Trash2, Check, ArrowRight, Copy, AlertTriangle } from 'lucide-react';

interface BlsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onPrintBl: (bl: BillOfLading, mode?: 'copy' | 'normal', copyNo?: number) => void;
  onNavigateToFee: (type: 'bl', id: string) => void;
}

export const BlsView: React.FC<BlsViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onPrintBl,
  onNavigateToFee,
}) => {
  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const canWrite = user.role === 'admin' || user.role === 'ops';

  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteArmId, setDeleteArmId] = useState<string | null>(null);

  // Quick inputs per BL row
  const [docKindSelect, setDocKindSelect] = useState<Record<string, 'draft' | 'proforma'>>({});
  const [overrideFor, setOverrideFor] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [issueTypeSelect, setIssueTypeSelect] = useState<Record<string, 'original' | 'telex_release' | 'seaway_bill'>>({});

  const editingBl = editingId ? db.bls.find((b) => b.id === editingId) || null : null;
  const resetForm = () => setEditingId(null);
  const handleEditClick = (b: BillOfLading) => {
    setEditingId(b.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFormSubmit = (values: Partial<BillOfLading>) => {
    const newDb = { ...db, bls: [...db.bls] };
    const branchId = values.branch_id || allowedBranches[0]?.id || '';
    const bCode = getBranchCode(newDb, branchId);

    if (editingId) {
      const idx = newDb.bls.findIndex((b) => b.id === editingId);
      if (idx !== -1) {
        newDb.bls[idx] = { ...newDb.bls[idx], ...values, id: newDb.bls[idx].id, no: newDb.bls[idx].no, status: newDb.bls[idx].status };
        logAudit(newDb, 'bl.edited', newDb.bls[idx].no, user.email);
      }
    } else {
      const newNo = seq(newDb, 'BL', bCode);
      const newBl: BillOfLading = {
        shipper: '',
        consignee: '',
        pol: '',
        pod: '',
        vessel: '',
        voyage_no: '',
        cargo: '',
        freight_terms: 'prepaid',
        ...values,
        id: uid(),
        no: newNo,
        booking_id: values.booking_id || null,
        status: 'draft',
        bl_type: null,
        doc_kind: 'draft',
        carrier_name: db.brand?.name || 'ShipERP Lines Ltd.',
        branch_id: branchId,
        created_at: nowIso(),
        created_by: user.email,
      };
      newDb.bls.unshift(newBl);
      logAudit(newDb, 'bl.created', newNo, user.email);
    }

    onSaveDb(newDb);
    resetForm();
  };

  const handleClientConfirm = (bl: BillOfLading) => {
    // Confirmation party is taken from the B/L's client automatically (booking customer, else shipper/consignee).
    const booking = bl.booking_id ? db.bookings.find((b) => b.id === bl.booking_id) : undefined;
    const confirmer = (booking?.customer || bl.shipper || bl.consignee || '').trim();
    const kind = docKindSelect[bl.id] || bl.doc_kind || 'draft';
    const newDb = { ...db };
    const target = newDb.bls.find((b) => b.id === bl.id);
    if (!target) return;

    target.status = 'approved';
    target.doc_kind = kind;
    if (confirmer) target.confirmed_by = confirmer;
    target.confirmed_on = nowIso().slice(0, 10);
    logAudit(newDb, 'bl.client_confirmed', target.no, user.email);
    onSaveDb(newDb);
  };

  const handleIssueBl = (bl: BillOfLading) => {
    const issueType = issueTypeSelect[bl.id] || bl.release_type || 'original';
    const newDb = { ...db };
    const target = newDb.bls.find((b) => b.id === bl.id);
    if (!target) return;

    target.status = 'issued';
    target.bl_type = issueType;
    target.release_type = issueType;
    if (issueType === 'original') target.originals = target.originals && target.originals !== '0' ? target.originals : '3';
    else target.originals = '0';
    if (!target.issue_date) target.issue_date = nowIso().slice(0, 10);
    logAudit(newDb, 'bl.issued', `${target.no} (${issueType})`, user.email);
    onSaveDb(newDb);
  };

  const handleReleaseCargo = (bl: BillOfLading, override?: string) => {
    // Every invoice and debit note on the booking / B/L must be settled, and at least one invoice raised.
    const check = releaseCheck(db, bl);
    if (!check.ok && !(override && override.trim() && canOverrideRelease(user.role))) return;

    const newDb = { ...db, bls: db.bls.map((b) => (b.id === bl.id ? { ...b } : b)) };
    const target = newDb.bls.find((b) => b.id === bl.id);
    if (!target) return;

    target.status = 'released';
    if (!check.ok && override) {
      target.release_override = { by: user.email, at: nowIso(), reason: override.trim(), blockers: check.blockers };
      logAudit(newDb, 'bl.released_override', `${target.no}: ${override.trim()} [${check.blockers.join(' ')}]`, user.email);
    } else {
      logAudit(newDb, 'bl.released', target.no, user.email);
    }
    setOverrideFor(null);
    setOverrideReason('');
    onSaveDb(newDb);
  };

  const handleIssueCopy = (bl: BillOfLading) => {
    const newDb = { ...db };
    const target = newDb.bls.find((b) => b.id === bl.id);
    if (!target) return;

    target.copies = target.copies || [];
    const copyNo = target.copies.length + 1;
    target.copies.push({
      no: copyNo,
      at: nowIso(),
      by: user.email,
    });

    logAudit(newDb, 'bl.copy_issued', `${target.no} Copy #${copyNo}`, user.email);
    onSaveDb(newDb);
    onPrintBl(target, 'copy', copyNo);
  };

  const handleDeleteBl = (blId: string) => {
    if (deleteArmId !== blId) {
      setDeleteArmId(blId);
      setTimeout(() => setDeleteArmId(null), 3000);
      return;
    }

    const newDb = { ...db };
    const bl = newDb.bls.find((b) => b.id === blId);
    newDb.bls = newDb.bls.filter((b) => b.id !== blId);
    logAudit(newDb, 'bl.deleted', bl?.no || blId, user.email);
    setDeleteArmId(null);
    onSaveDb(newDb);
  };

  const filteredBls = db.bls.filter((b) => {
    if (selectedBranch === 'all') {
      return allowedBranches.some((br) => br.id === b.branch_id);
    }
    return b.branch_id === selectedBranch;
  });

  return (
    <div className="space-y-6">
      {/* Creation / Edit Form */}
      {canWrite && (
        <BlForm
          db={db}
          user={user}
          onSaveDb={onSaveDb}
          allowedBranches={allowedBranches}
          editing={editingBl}
          onCancel={resetForm}
          onSubmit={handleFormSubmit}
        />
      )}

      {/* BL Table */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              Bills of Lading Registry ({filteredBls.length})
            </h3>
            <p className="text-xs text-[var(--mut)] mt-0.5">
              Strict 3-step maritime chain of custody: <strong>Draft / Proforma &rarr; Approved &rarr; Issued &rarr; Released</strong>.
              Release is held until every invoice and debit note on the booking or B/L is paid (and at least one invoice is raised).
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">B/L Number</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Shipper / Consignee</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Cargo & Particulars</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Issuance Type</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Lifecycle Stage</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-center">Freight Paid?</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-right">Workflow & Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {filteredBls.map((bl) => {
                const release = releaseCheck(db, bl);
                const isPaid = release.ok;

                return (
                  <tr key={bl.id} className="hover:bg-[var(--ln)]/15 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-[var(--ink)] align-top">
                      <div>{bl.no}</div>
                      {bl.booking_no && (
                        <div className="text-[10px] font-normal text-[var(--mut)]">
                          Bkg: {bl.booking_no}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top">
                      <div className="font-semibold text-[var(--ink)]">{bl.shipper}</div>
                      <div className="text-[10px] text-[var(--mut)]">&rarr; {bl.consignee}</div>
                      <div className="text-[10px] text-[var(--mut)]">
                        {bl.pol.slice(0, 5)} &rarr; {bl.pod.slice(0, 5)}
                      </div>
                    </td>

                    <td className="py-3 px-3 align-top max-w-[320px]">
                      <div className="font-semibold text-[var(--ink)] line-clamp-2 whitespace-pre-line" title={bl.cargo}>{bl.cargo}</div>
                      <div className="text-[10px] text-[var(--mut)]">
                        {bl.packages ? `${bl.packages} • ` : ''}GW: {bl.gross_weight || '-'} kg &bull; NW: {bl.net_weight || '-'} kg &bull; {bl.cbm || '-'} CBM
                      </div>
                      {(() => {
                        const ls = blLinesOf(bl).filter((c) => c.container_no);
                        if (!ls.length) return null;
                        return (
                          <div className="text-[10px] font-mono text-[var(--mut)]">
                            {ls.length} ctr: {ls.slice(0, 3).map((c) => `${c.container_no}${c.seal_no ? ` (${c.seal_no})` : ''}`).join(', ')}
                            {ls.length > 3 ? ` +${ls.length - 3} more` : ''}
                          </div>
                        );
                      })()}
                    </td>

                    <td className="py-3 px-3 align-top">
                      <span className="font-semibold uppercase text-[11px] text-[var(--ink)]">
                        {bl.bl_type ? bl.bl_type.replace('_', ' ') : `Not yet issued${bl.release_type ? ` (${bl.release_type.replace('_', ' ')} requested)` : ''}`}
                      </span>
                      {bl.copies && bl.copies.length > 0 && (
                        <div className="text-[10px] text-[var(--mut)]">
                          {bl.copies.length} non-negotiable copy(ies)
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top">
                      {bl.status === 'cancelled' ? (
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/15 text-red-500">Cancelled with its booking</span>
                      ) : (
                      <div className="space-y-1">
                        {/* Step 1 badge */}
                        <div
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            bl.status !== 'draft'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-amber-500/15 text-amber-500'
                          }`}
                        >
                          <span>1 {bl.doc_kind === 'proforma' ? 'Proforma' : 'Draft'}</span>
                          {bl.status !== 'draft' ? (
                            <span>(Confirmed)</span>
                          ) : (
                            <span>(Awaiting client)</span>
                          )}
                        </div>

                        {/* Step 2 badge */}
                        <div
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            bl.status === 'issued' || bl.status === 'released'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-zinc-500/15 text-zinc-400'
                          }`}
                        >
                          <span>2 Issue ({bl.bl_type?.replace('_', ' ') || 'Pending'})</span>
                        </div>

                        {/* Step 3 badge */}
                        <div
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            bl.status === 'released'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-zinc-500/15 text-zinc-400'
                          }`}
                        >
                          <span>3 Release Cargo</span>
                        </div>
                      </div>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top text-center">
                      {release.invoices.length ? (
                        <span
                          title={release.invoices.map((i) => i.no).join(', ')}
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            isPaid
                              ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                          }`}
                        >
                          {isPaid ? 'paid' : `${release.open.length} open`}
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-500 font-semibold">No invoice</span>
                      )}
                      {release.invoices.length > 1 && (
                        <div className="text-[10px] text-[var(--mut)] mt-0.5">{release.invoices.length} invoices</div>
                      )}
                      {bl.release_override && (
                        <div className="text-[10px] text-red-400 mt-0.5" title={`${bl.release_override.reason} (${bl.release_override.by})`}>
                          Released by override
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top text-right">
                      <div className="flex flex-col items-end gap-1.5">
                        {/* Step 1: Draft -> Approve */}
                        {canWrite && bl.status === 'draft' && (
                          <div className="flex items-center gap-1 flex-wrap justify-end">
                            <select
                              value={docKindSelect[bl.id] || bl.doc_kind || 'draft'}
                              onChange={(e) =>
                                setDocKindSelect({ ...docKindSelect, [bl.id]: e.target.value as any })
                              }
                              className="px-2 py-1 text-[11px] rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                            >
                              <option value="draft">Draft BL</option>
                              <option value="proforma">Proforma BL</option>
                            </select>

                            <button
                              onClick={() => handleClientConfirm(bl)}
                              className="flex items-center gap-1 px-2 py-1 rounded bg-[var(--ac)] text-[var(--onac)] font-bold text-[11px] shadow-sm hover:brightness-105"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Client confirmed</span>
                            </button>
                          </div>
                        )}

                        {/* Step 2: Approved -> Issue */}
                        {canWrite && bl.status === 'approved' && (
                          <div className="flex items-center gap-1 flex-wrap justify-end">
                            <select
                              value={issueTypeSelect[bl.id] || bl.release_type || 'original'}
                              onChange={(e) =>
                                setIssueTypeSelect({ ...issueTypeSelect, [bl.id]: e.target.value as any })
                              }
                              className="px-2 py-1 text-[11px] rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
                            >
                              <option value="original">Original (3/3)</option>
                              <option value="telex_release">Telex Release</option>
                              <option value="seaway_bill">Sea Waybill</option>
                            </select>

                            <button
                              onClick={() => handleIssueBl(bl)}
                              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--ac)] text-[var(--onac)] font-bold text-[11px] shadow-sm hover:brightness-105"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                              <span>Issue B/L</span>
                            </button>
                          </div>
                        )}

                        {/* Step 3: Issued -> Release Cargo */}
                        {canWrite && bl.status === 'issued' && (
                          <div className="flex items-center gap-1">
                            {isPaid ? (
                              <button
                                onClick={() => handleReleaseCargo(bl)}
                                className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold text-[11px] shadow hover:bg-emerald-500"
                              >
                                {bl.bl_type === 'original'
                                  ? 'Surrender and Release'
                                  : bl.bl_type === 'telex_release'
                                  ? 'Execute Telex Release'
                                  : 'Release Cargo'}
                              </button>
                            ) : (
                              <div className="space-y-1 max-w-[260px]">
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500/20 text-amber-500 border border-amber-500/40 text-[10px] font-bold">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Hold: {release.invoices.length ? 'charges unpaid' : 'not invoiced'}</span>
                                </span>
                                <ul className="m-0 pl-4 list-disc text-[10px] text-amber-500">
                                  {release.blockers.map((b) => <li key={b}>{b}</li>)}
                                </ul>
                                {canOverrideRelease(user.role) && (
                                  overrideFor === bl.id ? (
                                    <div className="flex items-center gap-1">
                                      <input
                                        value={overrideReason}
                                        onChange={(e) => setOverrideReason(e.target.value)}
                                        placeholder="Reason (credit terms, bank guarantee, LOI)"
                                        className="flex-1 min-w-0 px-2 py-0.5 rounded border border-[var(--ln)] bg-[var(--bg)] text-[10px] text-[var(--ink)]"
                                      />
                                      <button
                                        disabled={!overrideReason.trim()}
                                        onClick={() => handleReleaseCargo(bl, overrideReason)}
                                        className="px-2 py-0.5 rounded bg-red-600 text-white font-bold text-[10px] disabled:opacity-50"
                                      >
                                        Release
                                      </button>
                                      <button onClick={() => { setOverrideFor(null); setOverrideReason(''); }} className="px-1.5 py-0.5 rounded border border-[var(--ln)] text-[10px] text-[var(--mut)]">
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      onClick={() => { setOverrideFor(bl.id); setOverrideReason(''); }}
                                      className="px-2 py-0.5 rounded border border-red-500/40 text-red-400 text-[10px] font-semibold hover:bg-red-500/10"
                                    >
                                      Override and release…
                                    </button>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Document Print & Copy buttons */}
                        <div className="flex items-center gap-1 pt-1">
                          <button
                            onClick={() => onPrintBl(bl)}
                            className="flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] font-semibold text-[var(--ink)]"
                          >
                            <Printer className="w-3 h-3" />
                            <span>
                              {bl.status === 'draft' || bl.status === 'approved'
                                ? `Print ${bl.doc_kind === 'proforma' ? 'Proforma' : 'Draft'}`
                                : 'Print B/L'}
                            </span>
                          </button>

                          {(bl.status === 'issued' || bl.status === 'released') && canWrite && (
                            <button
                              onClick={() => handleIssueCopy(bl)}
                              className="flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] font-semibold text-[var(--ink)]"
                              title="Issue non-negotiable copy"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy ({bl.copies?.length || 0})</span>
                            </button>
                          )}

                          {bl.copies && bl.copies.length > 0 && (
                            <button
                              onClick={() => onPrintBl(bl, 'copy', bl.copies?.length)}
                              className="px-2 py-0.5 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] text-[var(--mut)]"
                              title="Reprint last copy"
                            >
                              Reprint Copy
                            </button>
                          )}

                          {canWrite && bl.status !== 'released' && bl.status !== 'cancelled' && (
                            <button
                              onClick={() => onNavigateToFee('bl', bl.id)}
                              className="px-2 py-0.5 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[10px] text-[var(--mut)]"
                            >
                              Amend fee
                            </button>
                          )}

                          {canWrite && (
                            <>
                              <button
                                onClick={() => handleEditClick(bl)}
                                className="p-1 rounded border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[var(--mut)] hover:text-[var(--ink)]"
                                title="Edit BL"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                onClick={() => handleDeleteBl(bl.id)}
                                className={`p-1 rounded border text-[10px] font-bold ${
                                  deleteArmId === bl.id
                                    ? 'bg-red-500 text-white border-red-500 px-1.5'
                                    : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'
                                }`}
                                title="Delete BL"
                              >
                                {deleteArmId === bl.id ? 'Confirm?' : <Trash2 className="w-3 h-3" />}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredBls.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-xs text-[var(--mut)] italic">
                    Bills of lading are generated automatically when bookings are confirmed, or can be created manually using the form above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
