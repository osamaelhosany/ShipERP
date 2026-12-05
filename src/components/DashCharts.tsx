import React, { useState } from 'react';
import { Table2, BarChart3, AlertTriangle, AlertOctagon, CheckCircle2, Info } from 'lucide-react';

/**
 * Small dashboard chart kit (plain HTML/CSS, no chart library).
 * Colours come from the --viz-* tokens in index.css (validated categorical slots and ordinal ramp, per theme).
 * Every chart card can flip to a table view; values and labels use text inks, never the series colour.
 */

export const nf0 = (n: number) => Math.round(n).toLocaleString('en-US');
const tick1 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
/** Minor units -> "1,234,567" (whole units) or compact "1.2M". */
export const money = (minor: number, compact = false) => {
  const v = minor / 100;
  if (compact) {
    const a = Math.abs(v);
    if (a >= 1e6) return `${(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
    if (a >= 1e4) return `${(v / 1e3).toFixed(0)}K`;
  }
  return Math.round(v).toLocaleString('en-US');
};

export const card = 'p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm';

export type Tone = 'good' | 'warning' | 'serious' | 'critical' | 'info';
const TONE: Record<Tone, { color: string; icon: React.ReactNode; label: string }> = {
  good: { color: 'var(--viz-good)', icon: <CheckCircle2 className="w-3.5 h-3.5" />, label: 'On track' },
  warning: { color: 'var(--viz-warn)', icon: <AlertTriangle className="w-3.5 h-3.5" />, label: 'Attention' },
  serious: { color: 'var(--viz-serious)', icon: <AlertTriangle className="w-3.5 h-3.5" />, label: 'Due soon' },
  critical: { color: 'var(--viz-crit)', icon: <AlertOctagon className="w-3.5 h-3.5" />, label: 'Overdue' },
  info: { color: 'var(--mut)', icon: <Info className="w-3.5 h-3.5" />, label: '' },
};

/** Status chip: icon + label, the colour never carries the meaning alone. */
export const StatusChip: React.FC<{ tone: Tone; label?: string }> = ({ tone, label }) => (
  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full border text-[var(--ink)] whitespace-nowrap" style={{ borderColor: TONE[tone].color }}>
    <span style={{ color: TONE[tone].color }}>{TONE[tone].icon}</span>
    {label ?? TONE[tone].label}
  </span>
);

export const StatTile: React.FC<{
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: Tone;
  toneLabel?: string;
  onClick?: () => void;
}> = ({ label, value, sub, tone, toneLabel, onClick }) => (
  <div
    onClick={onClick}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    onKeyDown={(e) => onClick && (e.key === 'Enter' || e.key === ' ') && onClick()}
    className={`p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm ${onClick ? 'cursor-pointer hover:border-[var(--ac)] transition-colors' : ''}`}
  >
    <div className="text-xs text-[var(--mut)] font-medium">{label}</div>
    <div className="text-2xl font-semibold text-[var(--ink)] leading-tight mt-1 whitespace-nowrap">{value}</div>
    {sub && <div className="text-[11px] text-[var(--mut)] mt-1">{sub}</div>}
    {tone && tone !== 'info' && (
      <div className="mt-2">
        <StatusChip tone={tone} label={toneLabel} />
      </div>
    )}
  </div>
);

/** Card with a title and a chart / table toggle. */
export const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  table?: { head: string[]; rows: Array<Array<React.ReactNode>>; align?: Array<'l' | 'r'> };
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, table, action, children, className = '' }) => {
  const [asTable, setAsTable] = useState(false);
  return (
    <div className={`${card} ${className}`}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--ink)] m-0">{title}</h3>
          {subtitle && <p className="text-[11px] text-[var(--mut)] m-0 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {action}
          {table && (
            <button
              type="button"
              onClick={() => setAsTable((v) => !v)}
              title={asTable ? 'Show chart' : 'Show as table'}
              aria-label={asTable ? 'Show chart' : 'Show as table'}
              className="p-1.5 rounded-lg border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--bg)]"
            >
              {asTable ? <BarChart3 className="w-3.5 h-3.5" /> : <Table2 className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>
      {asTable && table ? <DataTable {...table} /> : children}
    </div>
  );
};

export const DataTable: React.FC<{ head: string[]; rows: Array<Array<React.ReactNode>>; align?: Array<'l' | 'r'>; empty?: string }> = ({ head, rows, align = [], empty = 'Nothing to show.' }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-xs border-collapse">
      <thead>
        <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
          {head.map((h, i) => (
            <th key={i} className={`py-1.5 px-2 font-semibold ${align[i] === 'r' ? 'text-right' : 'text-left'}`}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--ln)]">
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j} className={`py-1.5 px-2 text-[var(--ink)] ${align[j] === 'r' ? 'text-right tabular-nums' : ''}`}>{c}</td>
            ))}
          </tr>
        ))}
        {rows.length === 0 && (
          <tr>
            <td colSpan={head.length} className="py-4 text-center text-[var(--mut)] italic">{empty}</td>
          </tr>
        )}
      </tbody>
    </table>
  </div>
);

const Tip: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <div className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-full z-20 px-2 py-1 rounded-md bg-[var(--ink)] text-[var(--bg)] text-[11px] font-medium whitespace-nowrap shadow">
      {text}
    </div>
  ) : null;

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};

/** Single-series column chart (one colour), value labelled on the latest column only; hover for the rest. */
export const ColumnChart: React.FC<{
  data: Array<{ label: string; value: number; tip: string; short?: string }>;
  height?: number;
  tick?: (v: number) => string;
}> = ({ data, height = 150, tick = tick1 }) => {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const ticks = [max, max / 2, 0];
  return (
    <div className="flex gap-2">
      <div className="flex flex-col justify-between text-[10px] text-[var(--mut)] tabular-nums text-right pb-5" style={{ height: height + 20 }}>
        {ticks.map((t, i) => (
          <span key={i} className="leading-none">{tick(t)}</span>
        ))}
      </div>
      <div className="flex-1 min-w-0">
        <div className="relative" style={{ height }}>
          {ticks.map((t, i) => (
            <div key={i} className="absolute left-0 right-0 h-px" style={{ top: `${(1 - t / max) * 100}%`, background: i === ticks.length - 1 ? 'var(--viz-axis)' : 'var(--viz-grid)' }} />
          ))}
          <div className="absolute inset-0 flex items-end justify-around">
            {data.map((d, i) => {
              const h = Math.max(d.value > 0 ? 2 : 0, (d.value / max) * height);
              const last = i === data.length - 1;
              return (
                <div
                  key={d.label}
                  className="relative flex-1 h-full flex items-end justify-center cursor-default"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                >
                  {hover === i && <Tip text={d.tip} />}
                  {last && d.value > 0 && hover !== i && (
                    <span className="absolute text-[10px] font-semibold text-[var(--ink)] tabular-nums" style={{ bottom: h + 3 }}>{d.short ?? tick(d.value)}</span>
                  )}
                  <div
                    className="w-full max-w-[24px] rounded-t-[4px] transition-opacity"
                    style={{ height: h, background: 'var(--viz-1)', opacity: hover === null || hover === i ? 1 : 0.55 }}
                  />
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex justify-around mt-1.5">
          {data.map((d) => (
            <span key={d.label} className="flex-1 text-center text-[10px] text-[var(--mut)]">{d.label}</span>
          ))}
        </div>
      </div>
    </div>
  );
};

/** Horizontal bars, value at the tip. color: a CSS colour per row (ordinal ramp) or the single series colour. */
export const BarList: React.FC<{
  rows: Array<{ label: string; value: number; display?: string; tip?: string; color?: string }>;
  empty?: string;
}> = ({ rows, empty = 'No data yet.' }) => {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(0, ...rows.map((r) => r.value)) || 1;
  if (!rows.length || rows.every((r) => r.value === 0)) return <div className="text-xs text-[var(--mut)] italic py-4 text-center">{empty}</div>;
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={r.label} className="grid grid-cols-[minmax(80px,38%)_1fr] items-center gap-2" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
          <span className="text-[11px] text-[var(--ink)] truncate" title={r.label}>{r.label}</span>
          <div className="relative flex items-center gap-1.5 h-5">
            {hover === i && r.tip && <Tip text={r.tip} />}
            <div
              className="h-4 rounded-r-[4px] transition-opacity"
              style={{ width: `${Math.max(r.value > 0 ? 1.5 : 0, (r.value / max) * 82)}%`, background: r.color || 'var(--viz-1)', opacity: hover === null || hover === i ? 1 : 0.6 }}
            />
            <span className="text-[11px] font-semibold text-[var(--ink)] tabular-nums whitespace-nowrap">{r.display ?? nf0(r.value)}</span>
          </div>
        </div>
      ))}
    </div>
  );
};

/** Part-to-whole: one segmented bar with 2px gaps and a legend carrying every count. */
export const SegmentedBar: React.FC<{ segments: Array<{ label: string; value: number; color: string }>; unit?: string }> = ({ segments, unit = '' }) => {
  const [hover, setHover] = useState<number | null>(null);
  const total = segments.reduce((n, s) => n + s.value, 0);
  return (
    <div>
      <div className="relative flex h-6 gap-[2px] rounded-[4px] overflow-visible bg-[var(--bg)]">
        {total === 0 && <div className="flex-1 rounded-[4px]" />}
        {segments.map((s, i) =>
          s.value > 0 ? (
            <div
              key={s.label}
              className="relative h-full first:rounded-l-[4px] last:rounded-r-[4px]"
              style={{ flexGrow: s.value, flexBasis: 0, background: s.color, opacity: hover === null || hover === i ? 1 : 0.55, minWidth: 4 }}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              {hover === i && <Tip text={`${s.label}: ${nf0(s.value)}${unit} (${Math.round((s.value / total) * 100)}%)`} />}
            </div>
          ) : null,
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5">
        {segments.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ink)]">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />
            {s.label} <strong className="tabular-nums">{nf0(s.value)}</strong>
          </span>
        ))}
      </div>
    </div>
  );
};

export const SLOTS = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)', 'var(--viz-4)'];
export const ORDINAL = ['var(--viz-o1)', 'var(--viz-o2)', 'var(--viz-o3)', 'var(--viz-o4)', 'var(--viz-o5)'];
