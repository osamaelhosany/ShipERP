import React, { useMemo, useState } from 'react';
import { ShipERPDatabase, User } from '../types/erp';
import { BarChart3, Printer, Download, Lock, FileSpreadsheet } from 'lucide-react';
import {
  manifestBls,
  manifestMeta,
  manifestVoyageKeys,
  mergeBreakdown,
  summariseManifest,
  ManifestBreakdownRow,
  ManifestSummary,
} from '../utils/manifest';
import { DateInput } from '../components/DateInput';
import { fmtDate, fmtDateOr } from '../utils/dates';

interface ManifestReportsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onPrintReport?: (docElement: React.ReactNode) => void;
  onOpenManifest?: () => void;
}

interface VoyageRow {
  key: string;
  status: 'draft' | 'final';
  date: string;
  by: string;
  manifestNo: string;
  sum: ManifestSummary;
}

const t = (kg: number) => (kg / 1000).toFixed(2);
const r2 = (n: number) => String(Math.round(n * 100) / 100);

export const ManifestReportsView: React.FC<ManifestReportsViewProps> = ({
  db,
  user,
  selectedBranch,
  onPrintReport,
  onOpenManifest,
}) => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [includeDrafts, setIncludeDrafts] = useState(false);
  const [vesselQ, setVesselQ] = useState('');

  const branchOk = (branchId?: string) => {
    if (selectedBranch === 'all') {
      return user.role === 'admin' || !branchId || user.branches.includes(branchId);
    }
    return !branchId || branchId === selectedBranch;
  };

  const rows: VoyageRow[] = useMemo(() => {
    return manifestVoyageKeys(db)
      .map((k) => {
        const meta = manifestMeta(db, k);
        const status: 'draft' | 'final' = meta.status === 'final' ? 'final' : 'draft';
        const bls = manifestBls(db, k).filter((b) => branchOk(b.branch_id));
        return {
          key: k,
          status,
          date: String(status === 'final' ? meta.finalised_at || '' : meta.date_dep || '').slice(0, 10),
          by: meta.finalised_by || '',
          manifestNo: meta.manifest_no || '',
          sum: summariseManifest(bls, db.bookings),
        };
      })
      .filter((r) => r.sum.bls > 0)
      .filter((r) => includeDrafts || r.status === 'final')
      .filter((r) => !vesselQ || r.key.toLowerCase().includes(vesselQ.toLowerCase()))
      .filter((r) => (!fromDate || (r.date && r.date >= fromDate)) && (!toDate || (r.date && r.date <= toDate)))
      .sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, selectedBranch, includeDrafts, vesselQ, fromDate, toDate]);

  const total = rows.reduce(
    (s, r) => {
      (['bls', 'containers', 'teu', 'gross_kg', 'net_kg', 'cbm', 'prepaid', 'collect', 'dg', 'reefer'] as const).forEach(
        (k) => ((s as any)[k] += r.sum[k])
      );
      return s;
    },
    { bls: 0, containers: 0, teu: 0, gross_kg: 0, net_kg: 0, cbm: 0, prepaid: 0, collect: 0, dg: 0, reefer: 0 }
  );
  const byType = mergeBreakdown(rows.map((r) => r.sum.byType));
  const byLane = mergeBreakdown(rows.map((r) => r.sum.byLane));
  const byCustomer = mergeBreakdown(rows.map((r) => r.sum.byCustomer));
  const finalCount = rows.filter((r) => r.status === 'final').length;

  const exportCsv = () => {
    const head = ['Vessel / Voyage', 'Status', 'Date', 'Manifest no', 'B/Ls', 'Containers', 'TEU', 'Gross t', 'Net t', 'CBM', 'Prepaid', 'Collect', 'DG', 'Reefer'];
    const lines = rows.map((r) => [
      r.key, r.status, fmtDate(r.date), r.manifestNo, r.sum.bls, r.sum.containers, r2(r.sum.teu), t(r.sum.gross_kg), t(r.sum.net_kg),
      r.sum.cbm.toFixed(2), r.sum.prepaid, r.sum.collect, r.sum.dg, r.sum.reefer,
    ]);
    const csv = [head, ...lines]
      .map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `manifest-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const breakdownTable = (title: string, keyLabel: string, list: ManifestBreakdownRow[], limit = 10, printable = false) => {
    const cell = printable ? 'border border-black p-1' : 'px-2 py-1.5';
    return (
      <div className={printable ? 'mb-4' : 'rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4'}>
        <h4 className={printable ? 'font-bold uppercase text-xs mb-1' : 'text-xs font-bold text-[var(--ink)] mb-2 m-0'}>{title}</h4>
        <table className={`w-full text-[11px] ${printable ? 'border-collapse border border-black' : ''}`}>
          <thead>
            <tr className={printable ? 'bg-gray-100' : 'text-left text-[var(--mut)] border-b border-[var(--ln)] whitespace-nowrap'}>
              <th className={`${cell} text-left`}>{keyLabel}</th>
              <th className={`${cell} text-right`}>B/Ls</th>
              <th className={`${cell} text-right`}>Cntrs</th>
              <th className={`${cell} text-right`}>TEU</th>
              <th className={`${cell} text-right`}>Gross t</th>
              {!printable && <th className={`${cell} w-24`}></th>}
            </tr>
          </thead>
          <tbody>
            {list.slice(0, limit).map((r) => (
              <tr key={r.key} className={printable ? '' : 'border-b border-[var(--ln)] last:border-0'}>
                <td className={`${cell} font-mono truncate max-w-[200px]`}>{r.key}</td>
                <td className={`${cell} text-right font-mono`}>{r.bls}</td>
                <td className={`${cell} text-right font-mono`}>{r.containers}</td>
                <td className={`${cell} text-right font-mono`}>{r2(r.teu)}</td>
                <td className={`${cell} text-right font-mono`}>{t(r.gross_kg)}</td>
                {!printable && (
                  <td className={cell}>
                    <div className="h-1.5 rounded-full bg-[var(--ln)]">
                      <div
                        className="h-1.5 rounded-full bg-[var(--ac)]"
                        style={{ width: `${total.teu ? Math.min(100, (r.teu / total.teu) * 100) : total.bls ? (r.bls / total.bls) * 100 : 0}%` }}
                      />
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {list.length === 0 && (
              <tr><td colSpan={6} className={`${cell} text-center text-[var(--mut)]`}>No data</td></tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

  const printableDoc = (
    <div className="bl max-w-[920px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs">
      <h2 className="text-lg font-black uppercase m-0 mb-1">{db.brand?.name || 'ShipERP'} — Manifest Cargo Report</h2>
      <p className="text-[11px] text-gray-600 mb-4">
        Period: {fmtDate(fromDate) || 'Inception'} to {fmtDate(toDate) || 'Present'} | {includeDrafts ? 'Final and draft manifests' : 'Final manifests only'}
        {vesselQ ? ` | Vessel filter: ${vesselQ}` : ''}
      </p>
      <table className="w-full border-collapse border border-black mb-4 text-[11px]">
        <thead>
          <tr className="bg-gray-100">
            {['Vessel / Voyage', 'Status', 'Date', 'B/Ls', 'Cntrs', 'TEU', 'Gross t', 'CBM', 'PP / CC', 'DG', 'RF'].map((h) => (
              <th key={h} className="border border-black p-1 text-left">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="border border-black p-1">{r.key}</td>
              <td className="border border-black p-1 uppercase">{r.status}</td>
              <td className="border border-black p-1">{fmtDate(r.date)}</td>
              <td className="border border-black p-1 text-right">{r.sum.bls}</td>
              <td className="border border-black p-1 text-right">{r.sum.containers}</td>
              <td className="border border-black p-1 text-right">{r2(r.sum.teu)}</td>
              <td className="border border-black p-1 text-right">{t(r.sum.gross_kg)}</td>
              <td className="border border-black p-1 text-right">{r.sum.cbm.toFixed(2)}</td>
              <td className="border border-black p-1 text-right">{r.sum.prepaid} / {r.sum.collect}</td>
              <td className="border border-black p-1 text-right">{r.sum.dg}</td>
              <td className="border border-black p-1 text-right">{r.sum.reefer}</td>
            </tr>
          ))}
          <tr className="bg-gray-100 font-bold">
            <td className="border border-black p-1" colSpan={3}>TOTAL ({rows.length} voyages)</td>
            <td className="border border-black p-1 text-right">{total.bls}</td>
            <td className="border border-black p-1 text-right">{total.containers}</td>
            <td className="border border-black p-1 text-right">{r2(total.teu)}</td>
            <td className="border border-black p-1 text-right">{t(total.gross_kg)}</td>
            <td className="border border-black p-1 text-right">{total.cbm.toFixed(2)}</td>
            <td className="border border-black p-1 text-right">{total.prepaid} / {total.collect}</td>
            <td className="border border-black p-1 text-right">{total.dg}</td>
            <td className="border border-black p-1 text-right">{total.reefer}</td>
          </tr>
        </tbody>
      </table>
      {breakdownTable('Volume by container type', 'Type', byType, 20, true)}
      {breakdownTable('Volume by POL → POD', 'Lane', byLane, 20, true)}
      {breakdownTable('Volume by customer', 'Customer', byCustomer, 20, true)}
    </div>
  );

  const inputCls = 'px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)] text-xs';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
        <div className="text-xs text-[var(--mut)] max-w-xl">
          <strong className="text-[var(--ink)]">Manifest reports:</strong> cargo analysis of manifests marked as done on the
          Manifest screen. Dates are the finalised date (departure date for drafts).
        </div>
        <div className="flex flex-wrap items-end gap-2 text-xs">
          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--mut)] font-semibold">
            From
            <DateInput value={fromDate} onChange={(e) => setFromDate(e.target.value)} className={inputCls} />
          </label>
          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--mut)] font-semibold">
            To
            <DateInput value={toDate} onChange={(e) => setToDate(e.target.value)} className={inputCls} />
          </label>
          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--mut)] font-semibold">
            Vessel / voyage
            <input value={vesselQ} onChange={(e) => setVesselQ(e.target.value)} placeholder="Search" className={`${inputCls} w-36`} />
          </label>
          <label className="flex items-center gap-1.5 px-2 py-1.5 text-[var(--ink)] cursor-pointer">
            <input type="checkbox" checked={includeDrafts} onChange={(e) => setIncludeDrafts(e.target.checked)} className="accent-[var(--ac)]" />
            Include drafts
          </label>
          <button
            onClick={exportCsv}
            disabled={rows.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ln)] font-semibold text-[var(--ink)] disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          {onPrintReport && (
            <button
              onClick={() => onPrintReport(printableDoc)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold bg-[var(--ac)] text-[var(--onac)] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print report
            </button>
          )}
        </div>
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          ['Voyages', `${rows.length}`, `${finalCount} final`],
          ['B/Ls', `${total.bls}`, `${total.prepaid} PP · ${total.collect} CC`],
          ['Containers', `${total.containers}`, ''],
          ['TEU', r2(total.teu), ''],
          ['Gross weight', `${t(total.gross_kg)} t`, `net ${t(total.net_kg)} t`],
          ['Volume', `${total.cbm.toFixed(1)} m³`, ''],
          ['Dangerous goods', `${total.dg}`, 'B/Ls (IMDG)'],
          ['Reefer', `${total.reefer}`, 'B/Ls'],
        ].map(([label, val, sub]) => (
          <div key={label} className="p-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
            <div className="text-[10px] uppercase tracking-wide font-semibold text-[var(--mut)]">{label}</div>
            <div className="text-lg font-black font-mono text-[var(--ink)]">{val}</div>
            {sub && <div className="text-[10px] text-[var(--mut)]">{sub}</div>}
          </div>
        ))}
      </div>

      {/* Per-voyage table */}
      <div className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[var(--mut)] border-b border-[var(--ln)] bg-[var(--bg)]">
              {['Vessel / Voyage', 'Status', 'Date', 'Manifest no.', 'B/Ls', 'Cntrs', 'TEU', 'Gross t', 'CBM', 'PP / CC', 'DG', 'Reefer'].map((h, i) => (
                <th key={h} className={`px-3 py-2 ${i >= 4 ? 'text-right' : ''}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-[var(--ln)] last:border-0">
                <td className="px-3 py-2 font-semibold text-[var(--ink)]">
                  <button onClick={onOpenManifest} className="hover:underline cursor-pointer text-left">{r.key}</button>
                </td>
                <td className="px-3 py-2">
                  {r.status === 'final' ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600" title={r.by}>
                      <Lock className="w-3 h-3" /> FINAL
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-600">DRAFT</span>
                  )}
                </td>
                <td className="px-3 py-2 font-mono">{fmtDateOr(r.date, '—')}</td>
                <td className="px-3 py-2 font-mono">{r.manifestNo || '—'}</td>
                <td className="px-3 py-2 text-right font-mono">{r.sum.bls}</td>
                <td className="px-3 py-2 text-right font-mono">{r.sum.containers}</td>
                <td className="px-3 py-2 text-right font-mono">{r2(r.sum.teu)}</td>
                <td className="px-3 py-2 text-right font-mono">{t(r.sum.gross_kg)}</td>
                <td className="px-3 py-2 text-right font-mono">{r.sum.cbm.toFixed(2)}</td>
                <td className="px-3 py-2 text-right font-mono">{r.sum.prepaid} / {r.sum.collect}</td>
                <td className={`px-3 py-2 text-right font-mono ${r.sum.dg ? 'text-red-500 font-bold' : ''}`}>{r.sum.dg}</td>
                <td className="px-3 py-2 text-right font-mono">{r.sum.reefer}</td>
              </tr>
            ))}
            {rows.length > 0 && (
              <tr className="font-bold bg-[var(--bg)]">
                <td className="px-3 py-2" colSpan={4}>Total</td>
                <td className="px-3 py-2 text-right font-mono">{total.bls}</td>
                <td className="px-3 py-2 text-right font-mono">{total.containers}</td>
                <td className="px-3 py-2 text-right font-mono">{r2(total.teu)}</td>
                <td className="px-3 py-2 text-right font-mono">{t(total.gross_kg)}</td>
                <td className="px-3 py-2 text-right font-mono">{total.cbm.toFixed(2)}</td>
                <td className="px-3 py-2 text-right font-mono">{total.prepaid} / {total.collect}</td>
                <td className="px-3 py-2 text-right font-mono">{total.dg}</td>
                <td className="px-3 py-2 text-right font-mono">{total.reefer}</td>
              </tr>
            )}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="p-10 text-center text-xs text-[var(--mut)] space-y-2">
            <FileSpreadsheet className="w-8 h-8 mx-auto opacity-60" />
            <p className="font-semibold text-sm text-[var(--ink)]">No manifests to analyse yet</p>
            <p>
              Open the <button onClick={onOpenManifest} className="text-[var(--ac)] font-semibold cursor-pointer">Manifest</button> screen,
              choose the shipments for a voyage and press <strong>Mark as done</strong>
              {includeDrafts ? '' : ', or tick Include drafts'}.
            </p>
          </div>
        )}
      </div>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {breakdownTable('Volume by container type', 'Type', byType)}
        {breakdownTable('Volume by POL → POD', 'Lane', byLane)}
        {breakdownTable('Volume by customer', 'Customer', byCustomer)}
      </div>

      <div className="flex items-center gap-1.5 text-[10px] text-[var(--mut)]">
        <BarChart3 className="w-3 h-3" />
        TEU: 20' = 1, 40' = 2, 45' = 2.25 (ISO 6346 size code). Reefer = ISO type group R or booking reefer units. LCL B/Ls count no containers.
      </div>
    </div>
  );
};
