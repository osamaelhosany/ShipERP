import React from 'react';
import {
  DesignBlock,
  FIELD_MAP,
  ITEM_COLS,
  InvoiceDesign,
  PAGE_H,
  PAGE_W,
  PrintCtx,
  TOTAL_ROWS,
  fieldValue,
  fillText,
  invoiceLines,
  itemCell,
  totalRow,
} from './invoiceDesign';

const FONTS: Record<string, string> = {
  sans: 'Inter, "Segoe UI", Roboto, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"IBM Plex Mono", Consolas, monospace',
};

/** A data mark shown in design view: the field's name on a tinted chip. */
const Mark: React.FC<{ k: string }> = ({ k }) => (
  <span style={{ background: 'rgba(15,108,189,.12)', color: '#0f6cbd', border: '1px dashed rgba(15,108,189,.5)', borderRadius: 3, padding: '0 3px', whiteSpace: 'nowrap' }}>
    {FIELD_MAP[k]?.label || (k.startsWith('line.') ? `Line ${ITEM_COLS[k.slice(5)]?.label || ''}` : k)}
  </span>
);

const val = (k: string, ctx: PrintCtx, marks: boolean) => (marks ? <Mark k={k} /> : fieldValue(k, ctx));

const boxStyle = (b: DesignBlock, d: InvoiceDesign): React.CSSProperties => {
  const s = b.style || {};
  return {
    position: 'absolute',
    left: `${b.x}mm`,
    top: `${b.y}mm`,
    width: `${b.w}mm`,
    height: `${b.h}mm`,
    boxSizing: 'border-box',
    overflow: 'hidden',
    fontSize: `${s.size || d.base}pt`,
    fontWeight: s.bold ? 700 : undefined,
    fontStyle: s.italic ? 'italic' : undefined,
    textTransform: s.upper ? 'uppercase' : undefined,
    textAlign: s.align || 'left',
    color: s.color || '#111',
    background: s.bg && s.bg !== 'transparent' ? s.bg : undefined,
    border: s.border ? `${s.border}px solid ${s.borderColor || '#000'}` : undefined,
    borderRadius: s.radius ? `${s.radius}px` : undefined,
    padding: s.pad ? `${s.pad}mm` : undefined,
    fontFamily: s.font ? FONTS[s.font] : undefined,
    lineHeight: 1.3,
  };
};

const Caption: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color }) => (
  <div style={{ fontSize: '0.78em', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', opacity: 0.75, color, marginBottom: '0.6mm' }}>{children}</div>
);

const cell = (grid?: boolean, extra: React.CSSProperties = {}): React.CSSProperties => ({
  border: grid ? '1px solid #000' : undefined,
  borderBottom: grid ? '1px solid #000' : '1px solid rgba(0,0,0,.12)',
  padding: '1mm 1.5mm',
  verticalAlign: 'top',
  ...extra,
});

export const BlockContent: React.FC<{ b: DesignBlock; d: InvoiceDesign; ctx: PrintCtx; marks: boolean }> = ({ b, d, ctx, marks }) => {
  const inv = ctx.invoice;
  switch (b.type) {
    case 'text':
      return <div style={{ whiteSpace: 'pre-wrap' }}>{fillText(b.text || '', ctx, marks)}</div>;
    case 'field':
      return (
        <div>
          {b.showLabel && (b.stacked ? <Caption>{b.label || FIELD_MAP[b.field!]?.label}</Caption> : <b>{b.label || FIELD_MAP[b.field!]?.label}: </b>)}
          <span style={{ whiteSpace: 'pre-wrap' }}>{val(b.field!, ctx, marks)}</span>
        </div>
      );
    case 'fields': {
      const keys = (b.fields || []).filter((k) => marks || fieldValue(k, ctx));
      return (
        <div>
          {b.label && <Caption color={d.accent}>{b.label}</Caption>}
          <div style={b.stacked === false ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(42mm, 1fr))', columnGap: '3mm' } : undefined}>
            {keys.map((k, i) => (
              <div key={k} style={{ fontWeight: !b.showLabel && i === 0 && b.fields![0].endsWith('name') ? 700 : undefined }}>
                {b.showLabel && <span style={{ opacity: 0.65 }}>{FIELD_MAP[k]?.label}: </span>}
                {val(k, ctx, marks)}
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'logo':
      return ctx.company.logo ? (
        <img src={ctx.company.logo} alt="logo" style={{ width: '100%', height: '100%', objectFit: 'contain', objectPosition: b.style?.align === 'right' ? 'right' : b.style?.align === 'center' ? 'center' : 'left' }} />
      ) : (
        <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', border: '1px dashed #94a3b8', color: d.accent, fontWeight: 800, fontSize: '11pt', textAlign: 'center' }}>
          {(ctx.company.name || 'LOGO').split(' ').slice(0, 2).join(' ')}
        </div>
      );
    case 'items': {
      const cols = b.cols?.length ? b.cols : ['desc', 'amount'];
      const lines = invoiceLines(inv);
      return (
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          {b.header !== false && (
            <thead>
              <tr style={{ background: b.headerBg && b.headerBg !== 'transparent' ? b.headerBg : undefined, color: b.headerColor || '#000' }}>
                {cols.map((c) => (
                  <th key={c} style={cell(b.grid, { textAlign: ITEM_COLS[c].align, width: ITEM_COLS[c].w, fontWeight: 700, borderBottom: '1.5px solid currentColor' })}>
                    {c === 'amount' ? `Amount (${marks ? 'CUR' : inv.currency})` : ITEM_COLS[c].label}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} style={{ background: b.zebra && i % 2 ? 'rgba(0,0,0,.04)' : undefined }}>
                {cols.map((c) => (
                  <td key={c} style={cell(b.grid, { textAlign: ITEM_COLS[c].align, fontFamily: ['unit', 'amount'].includes(c) ? FONTS.mono : undefined })}>
                    {marks && i === 0 ? <Mark k={`line.${c}`} /> : itemCell(c, l, i, inv)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    case 'totals': {
      const keys = (b.totals || []).filter((k) => marks || totalRow(k, inv));
      return (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <tbody>
            {keys.map((k) => {
              const strong = k === 'total';
              const label = k === 'vat' ? `VAT ${inv.taxable ? `(${inv.tax_rate || 14}%)` : ''}` : TOTAL_ROWS[k];
              return (
                <tr key={k} style={{ background: strong ? d.accent : undefined, color: strong ? '#fff' : undefined, fontWeight: strong ? 800 : undefined }}>
                  <td style={cell(b.grid, { textAlign: 'right' })}>{label}</td>
                  <td style={cell(b.grid, { textAlign: 'right', fontFamily: k === 'words' ? undefined : FONTS.mono, whiteSpace: k === 'words' ? 'normal' : 'nowrap' })}>
                    {marks ? <Mark k={k === 'egp' ? 'amount.egp' : k === 'words' ? 'amount.words' : `amount.${k === 'total' ? 'total' : k}`} /> : totalRow(k, inv)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      );
    }
    case 'table': {
      const rows = b.rows || [];
      return (
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri} style={{ background: b.header && ri === 0 ? b.headerBg || d.accent : b.zebra && ri % 2 ? 'rgba(0,0,0,.04)' : undefined, color: b.header && ri === 0 ? b.headerColor || '#fff' : undefined }}>
                {r.map((c, ci) => (
                  <td key={ci} style={cell(b.grid, { fontWeight: (b.header && ri === 0) || (!b.header && ci % 2 === 0 && r.length > 1) ? 700 : undefined })}>
                    {fillText(c, ctx, marks)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    case 'line':
      return <div style={{ width: '100%', height: '100%', background: b.style?.bg || '#000' }} />;
    case 'box':
      return null;
    case 'banks': {
      const banks = ctx.company.banks || [];
      return (
        <div>
          {b.label && <Caption color={d.accent}>{b.label}</Caption>}
          {banks.map((k, i) => (
            <div key={i} style={{ marginBottom: '1mm' }}>
              <b>{k.bank}</b>
              {k.currency ? ` (${k.currency})` : ''}
              {k.account_name && <div>Account name: {k.account_name}</div>}
              {k.account_no && <div>Account no.: {k.account_no}</div>}
              {k.iban && <div style={{ fontFamily: FONTS.mono }}>IBAN: {k.iban}</div>}
              {k.swift && <div>SWIFT: {k.swift}</div>}
            </div>
          ))}
          {!banks.length && <span style={{ opacity: 0.5 }}>Add bank accounts in Company data</span>}
        </div>
      );
    }
    case 'branches': {
      const list = ctx.company.branches || [];
      return (
        <div>
          {b.label && <Caption>{b.label}</Caption>}
          {list.map((r, i) => (
            <div key={i} style={{ marginBottom: '1.2mm' }}>
              <b>{r.name}</b>
              {r.address && <div>{r.address}</div>}
              {r.phone && <div>Tel {r.phone}</div>}
              {r.email && <div>{r.email}</div>}
            </div>
          ))}
        </div>
      );
    }
    case 'stamp':
      return (
        <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: '1mm' }}>
          {inv.status === 'paid' && !marks && (
            <div style={{ border: '2px solid #047857', color: '#047857', fontWeight: 900, padding: '0.5mm 3mm', transform: 'rotate(-6deg)', letterSpacing: '.08em' }}>PAID</div>
          )}
          <div style={{ borderTop: '1px solid currentColor', width: '100%', paddingTop: '1mm', textAlign: 'center' }}>{fillText(b.text || 'Signature', ctx, marks)}</div>
        </div>
      );
    default:
      return null;
  }
};

/** The design on an A4 page. Used for printing, the designer canvas and the Appearance thumbnails. */
export const DesignPage: React.FC<{
  design: InvoiceDesign;
  ctx: PrintCtx;
  marks?: boolean;
  renderBlock?: (b: DesignBlock, content: React.ReactNode, style: React.CSSProperties) => React.ReactNode;
  children?: React.ReactNode;
  pageRef?: React.Ref<HTMLDivElement>;
  className?: string;
}> = ({ design, ctx, marks = false, renderBlock, children, pageRef, className = '' }) => (
  <div
    ref={pageRef}
    className={className}
    style={{ position: 'relative', width: `${PAGE_W}mm`, height: `${PAGE_H}mm`, background: '#fff', color: '#111', overflow: 'hidden', fontFamily: FONTS[design.font] || FONTS.sans, fontSize: `${design.base}pt` }}
  >
    {design.blocks
      .filter((b) => !b.hidden)
      .map((b) => {
        const style = boxStyle(b, design);
        const content = <BlockContent b={b} d={design} ctx={ctx} marks={marks} />;
        return renderBlock ? (
          <React.Fragment key={b.id}>{renderBlock(b, content, style)}</React.Fragment>
        ) : (
          <div key={b.id} style={style}>
            {content}
          </div>
        );
      })}
    {children}
  </div>
);

/** Printable invoice from a design: one A4 sheet with no inner padding. */
export const InvoiceDesignDoc: React.FC<{ design: InvoiceDesign; ctx: PrintCtx }> = ({ design, ctx }) => (
  <div className="a4-sheet" style={{ padding: 0, height: '297mm', minHeight: '297mm', overflow: 'hidden' }}>
    <DesignPage design={design} ctx={ctx} />
  </div>
);

/** Scaled, non-interactive preview (Appearance gallery). */
export const DesignThumb: React.FC<{ design: InvoiceDesign; ctx: PrintCtx; width?: number }> = ({ design, ctx, width = 220 }) => {
  const scale = width / ((PAGE_W * 96) / 25.4);
  return (
    <div style={{ width, height: width * (PAGE_H / PAGE_W), overflow: 'hidden', position: 'relative', boxShadow: '0 1px 4px rgba(0,0,0,.2)', background: '#fff' }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', pointerEvents: 'none' }}>
        <DesignPage design={design} ctx={ctx} />
      </div>
    </div>
  );
};
