import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, Building2, Check, Copy, Database, Eye, EyeOff, Image as ImageIcon,
  Italic, Layers, Lock, Minus, Plus, Printer, RotateCcw, Save, Search, Square, Table, Tag, Trash2, Type, Undo2, Unlock, X,
} from 'lucide-react';
import { ShipERPDatabase, User } from '../types/erp';
import { logAudit } from '../services/db';
import {
  BlockType, CompanyPrintProfile, DesignBlock, FIELDS, FIELD_GROUPS, FIELD_MAP, ITEM_COLS, InvoiceDesign, InvoiceDesignStore,
  PAGE_H, PAGE_W, PRESETS, TOTAL_ROWS, blockId, buildCtx, designFromPreset, fieldValue, resolveDesignStore, sampleCtx,
} from '../components/documents/invoiceDesign';
import { DesignPage, InvoiceDesignDoc } from '../components/documents/InvoiceDesignDoc';

interface Props {
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (db: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onPrint?: (title: string, node: React.ReactNode) => void;
}

const inpBase = 'px-2 py-1 rounded-md border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] text-xs';
const inp = `w-full ${inpBase}`;
const btn = 'px-2.5 py-1.5 text-xs rounded-lg border border-[var(--ln)] hover:bg-[var(--bg)] cursor-pointer inline-flex items-center gap-1.5 text-[var(--ink)] disabled:opacity-40';
const btnP = 'px-3 py-1.5 text-xs rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 inline-flex items-center gap-1.5';
const lbl = 'block text-[10px] font-semibold uppercase tracking-wide text-[var(--mut)] mb-0.5';
const snap = (v: number) => Math.round(v * 2) / 2;

/** Elements the user can add from the palette. */
const ELEMENTS: Array<{ type: BlockType; name: string; icon: React.ReactNode; make: (accent: string) => Partial<DesignBlock> }> = [
  { type: 'text', name: 'Label / text', icon: <Type className="w-4 h-4" />, make: () => ({ w: 60, h: 8, text: 'New label', style: { size: 10 } }) },
  { type: 'text', name: 'Heading', icon: <Type className="w-4 h-4" />, make: (a) => ({ w: 100, h: 11, text: '{{invoice.title}}', style: { size: 18, bold: true, color: a } }) },
  { type: 'fields', name: 'Data group', icon: <Database className="w-4 h-4" />, make: () => ({ w: 80, h: 24, label: 'Details', showLabel: true, fields: ['invoice.no', 'invoice.date'], style: { size: 8.5, border: 1, borderColor: '#000', pad: 2 } }) },
  { type: 'table', name: 'Free table', icon: <Table className="w-4 h-4" />, make: () => ({ w: 90, h: 20, grid: true, rows: [['Label', 'Value'], ['Label', 'Value']], style: { size: 8 } }) },
  { type: 'items', name: 'Charges table', icon: <Table className="w-4 h-4" />, make: (a) => ({ w: 186, h: 70, cols: ['no', 'desc', 'qty', 'unit', 'amount'], header: true, headerBg: a, headerColor: '#ffffff', grid: true, style: { size: 8.5 } }) },
  { type: 'totals', name: 'Totals', icon: <Table className="w-4 h-4" />, make: () => ({ w: 80, h: 26, totals: ['subtotal', 'vat', 'total', 'egp'], grid: true, style: { size: 9 } }) },
  { type: 'logo', name: 'Logo', icon: <ImageIcon className="w-4 h-4" />, make: () => ({ w: 40, h: 22 }) },
  { type: 'banks', name: 'Bank accounts', icon: <Building2 className="w-4 h-4" />, make: () => ({ w: 90, h: 24, label: 'Bank details', style: { size: 7.5, border: 1, borderColor: '#000', pad: 2 } }) },
  { type: 'branches', name: 'Branches list', icon: <Building2 className="w-4 h-4" />, make: () => ({ w: 60, h: 40, label: 'Our branches', style: { size: 7 } }) },
  { type: 'stamp', name: 'Signature / stamp', icon: <Tag className="w-4 h-4" />, make: () => ({ w: 50, h: 24, text: 'Authorised signature', style: { size: 8 } }) },
  { type: 'line', name: 'Line', icon: <Minus className="w-4 h-4" />, make: (a) => ({ w: 186, h: 0.6, style: { bg: a } }) },
  { type: 'box', name: 'Box / band', icon: <Square className="w-4 h-4" />, make: (a) => ({ w: 80, h: 20, style: { bg: '#f1f5f9', border: 1, borderColor: a, radius: 4 } }) },
];

const TYPE_NAMES: Record<BlockType, string> = {
  text: 'Label / text', field: 'Data mark', fields: 'Data group', logo: 'Logo', items: 'Charges table', totals: 'Totals', table: 'Free table',
  line: 'Line', box: 'Box / band', banks: 'Bank accounts', branches: 'Branches', stamp: 'Signature / stamp',
};

/** Data marks a block prints. */
const usedKeys = (b: DesignBlock): string[] => {
  const out: string[] = [];
  if (b.field) out.push(b.field);
  if (b.fields) out.push(...b.fields);
  const scan = (t?: string) => (t || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => (out.push(k), ''));
  scan(b.text);
  (b.rows || []).forEach((r) => r.forEach(scan));
  return out;
};

export const InvoiceDesignerView: React.FC<Props> = ({ db, user, onSaveDb, onNotify, onPrint }) => {
  const [store, setStore] = useState<InvoiceDesignStore>(() => resolveDesignStore(db));
  const [designId, setDesignId] = useState<string>(() => store.active || store.items[0].id);
  const [sel, setSel] = useState<string | null>(null);
  const [marks, setMarks] = useState(true);
  const [zoom, setZoom] = useState(0.8);
  const [tab, setTab] = useState<'data' | 'elements' | 'company' | 'page' | 'layers'>('data');
  const [q, setQ] = useState('');
  const [invId, setInvId] = useState<string>('sample');
  const [dirty, setDirty] = useState(false);
  const [cellFocus, setCellFocus] = useState<[number, number] | null>(null);
  const hist = useRef<InvoiceDesignStore[]>([]);
  const pageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<null | { id: string; mode: 'move' | 'resize'; sx: number; sy: number; ox: number; oy: number; ow: number; oh: number; moved: boolean }>(null);

  const design = store.items.find((d) => d.id === designId) || store.items[0];
  const company = store.company!;
  const block = design.blocks.find((b) => b.id === sel) || null;

  const ctx = useMemo(() => {
    const base = invId === 'sample' ? sampleCtx(db) : buildCtx(db, db.invoices.find((i) => i.id === invId)!);
    return { ...base, company };
  }, [db, invId, company]);

  const used = useMemo(() => new Set(design.blocks.flatMap(usedKeys)), [design]);

  /* ---------------- mutations ---------------- */
  const commit = (next: InvoiceDesignStore, record = true) => {
    if (record) hist.current = [...hist.current.slice(-49), store];
    setStore(next);
    setDirty(true);
  };
  const setDesign = (fn: (d: InvoiceDesign) => InvoiceDesign, record = true) =>
    commit({ ...store, items: store.items.map((d) => (d.id === design.id ? { ...fn(d), updated_at: new Date().toISOString() } : d)) }, record);
  const patchBlock = (id: string, p: Partial<DesignBlock>, record = true) =>
    setDesign((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? { ...b, ...p, style: p.style ? { ...b.style, ...p.style } : b.style } : b)) }), record);
  const addBlock = (b: Partial<DesignBlock> & { type: BlockType }, at?: { x: number; y: number }) => {
    const nb: DesignBlock = { id: blockId(), x: 12, y: 12, w: 60, h: 8, style: {}, ...b } as DesignBlock;
    if (at) {
      nb.x = snap(Math.min(Math.max(0, at.x), PAGE_W - nb.w));
      nb.y = snap(Math.min(Math.max(0, at.y), PAGE_H - nb.h));
    }
    setDesign((d) => ({ ...d, blocks: [...d.blocks, nb] }));
    setSel(nb.id);
  };
  const removeBlock = (id: string) => {
    setDesign((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== id) }));
    setSel(null);
  };
  const undo = () => {
    const prev = hist.current.pop();
    if (prev) {
      setStore(prev);
      setDirty(true);
    }
  };
  const setCompany = (p: Partial<CompanyPrintProfile>) => commit({ ...store, company: { ...company, ...p } });

  const addMark = (key: string, at?: { x: number; y: number }) =>
    addBlock({ type: 'field', field: key, showLabel: true, stacked: false, w: 70, h: 6, style: { size: 9 } }, at || { x: 14, y: 14 + (design.blocks.length % 30) * 2 });
  const toggleMark = (key: string) => {
    if (!used.has(key)) return addMark(key);
    setDesign((d) => ({
      ...d,
      blocks: d.blocks
        .filter((b) => !(b.type === 'field' && b.field === key))
        .map((b) => (b.fields?.includes(key) ? { ...b, fields: b.fields.filter((k) => k !== key) } : b)),
    }));
  };

  /* ---------------- canvas pointer handling ---------------- */
  const mmPerPx = () => PAGE_W / (pageRef.current?.getBoundingClientRect().width || 1);
  const onBlockDown = (e: React.PointerEvent, b: DesignBlock, mode: 'move' | 'resize') => {
    e.stopPropagation();
    setSel(b.id);
    if (b.locked) return;
    drag.current = { id: b.id, mode, sx: e.clientX, sy: e.clientY, ox: b.x, oy: b.y, ow: b.w, oh: b.h, moved: false };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const g = drag.current;
      if (!g) return;
      const k = mmPerPx();
      const dx = (e.clientX - g.sx) * k;
      const dy = (e.clientY - g.sy) * k;
      if (!g.moved && Math.abs(dx) + Math.abs(dy) < 0.5) return;
      const first = !g.moved;
      g.moved = true;
      const p =
        g.mode === 'move'
          ? { x: snap(Math.min(Math.max(-5, g.ox + dx), PAGE_W - 2)), y: snap(Math.min(Math.max(-5, g.oy + dy), PAGE_H - 2)) }
          : { w: Math.max(2, snap(g.ow + dx)), h: Math.max(0.3, snap(g.oh + dy)) };
      patchBlock(g.id, p, first);
    };
    const up = () => (drag.current = null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') return e.preventDefault(), undo();
      if (!block) return;
      if (e.key === 'Delete' || e.key === 'Backspace') return e.preventDefault(), removeBlock(block.id);
      const step = e.shiftKey ? 5 : 0.5;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d && !block.locked) {
        e.preventDefault();
        patchBlock(block.id, { x: block.x + d[0], y: block.y + d[1] });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const r = pageRef.current!.getBoundingClientRect();
    const at = { x: (e.clientX - r.left) * mmPerPx(), y: (e.clientY - r.top) * mmPerPx() };
    const mark = e.dataTransfer.getData('text/x-mark');
    const el = e.dataTransfer.getData('text/x-el');
    if (mark) addMark(mark, at);
    else if (el) {
      const def = ELEMENTS[parseInt(el, 10)];
      addBlock({ type: def.type, ...def.make(design.accent) } as any, at);
    }
  };

  /* ---------------- design-level actions ---------------- */
  const save = () => {
    const next = { ...db, inv_designs: store };
    logAudit(next, 'invoice.design_saved', `Saved invoice designs (active: ${store.items.find((d) => d.id === store.active)?.name})`, user.email);
    onSaveDb(next);
    setDirty(false);
    onNotify?.('Invoice designs saved');
  };
  const newFromPreset = (key: string) => {
    const d = designFromPreset(key, `${PRESETS.find((p) => p.key === key)?.name} (copy)`);
    commit({ ...store, items: [...store.items, d] });
    setDesignId(d.id);
    setSel(null);
  };
  const duplicate = () => {
    const d: InvoiceDesign = JSON.parse(JSON.stringify(design));
    d.id = blockId();
    d.name = `${design.name} (copy)`;
    d.blocks = d.blocks.map((b) => ({ ...b, id: blockId() }));
    commit({ ...store, items: [...store.items, d] });
    setDesignId(d.id);
  };
  const removeDesign = () => {
    if (store.items.length < 2) return onNotify?.('Keep at least one design');
    const items = store.items.filter((d) => d.id !== design.id);
    commit({ ...store, items, active: store.active === design.id ? items[0].id : store.active });
    setDesignId(items[0].id);
  };
  const resetDesign = () => setDesign((d) => ({ ...d, blocks: designFromPreset(d.preset).blocks.map((b) => recolor(b, d.accent)) }));
  const recolor = (b: DesignBlock, accent: string) => {
    const old = PRESETS.find((p) => p.key === design.preset)?.accent;
    const sw = (c?: string) => (c && old && c.toLowerCase() === old.toLowerCase() ? accent : c);
    return { ...b, headerBg: sw(b.headerBg), headerColor: sw(b.headerColor), style: { ...b.style, bg: sw(b.style.bg), color: sw(b.style.color), borderColor: sw(b.style.borderColor) } };
  };
  const setAccent = (accent: string) => {
    const prev = design.accent.toLowerCase();
    const sw = (c?: string) => (c && c.toLowerCase() === prev ? accent : c);
    setDesign((d) => ({
      ...d,
      accent,
      blocks: d.blocks.map((b) => ({ ...b, headerBg: sw(b.headerBg), headerColor: sw(b.headerColor), style: { ...b.style, bg: sw(b.style.bg), color: sw(b.style.color), borderColor: sw(b.style.borderColor) } })),
    }));
  };
  const printPreview = () => {
    const node = <InvoiceDesignDoc design={design} ctx={ctx} />;
    if (onPrint) onPrint(`Invoice design — ${design.name}`, node);
  };

  /* ---------------- render helpers ---------------- */
  const Seg: React.FC<{ id: typeof tab; children: React.ReactNode }> = ({ id, children }) => (
    <button onClick={() => setTab(id)} className={`flex-1 px-1 py-1.5 text-[11px] font-semibold rounded-md cursor-pointer ${tab === id ? 'bg-[var(--ac)] text-[var(--onac)]' : 'text-[var(--mut)] hover:text-[var(--ink)]'}`}>
      {children}
    </button>
  );
  const ListEditor: React.FC<{ title: string; items: string[]; onChange: (v: string[]) => void; ph: string }> = ({ title, items, onChange, ph }) => (
    <div>
      <span className={lbl}>{title}</span>
      {items.map((v, i) => (
        <div key={i} className="flex gap-1 mb-1">
          <input className={inp} value={v} placeholder={ph} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
          <button className={btn} onClick={() => onChange(items.filter((_, j) => j !== i))} title="Remove"><X className="w-3 h-3" /></button>
        </div>
      ))}
      <button className={`${btn} mt-0.5`} onClick={() => onChange([...items, ''])}><Plus className="w-3 h-3" /> Add</button>
    </div>
  );

  const markOptions = (
    <>
      <option value="">Insert data mark…</option>
      {FIELD_GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {FIELDS.filter((f) => f.group === g).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </optgroup>
      ))}
    </>
  );

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="p-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm flex flex-wrap items-center gap-2">
        <Layers className="w-5 h-5 text-[var(--ac)]" />
        <select className={`${inpBase} w-48`} value={design.id} onChange={(e) => (setDesignId(e.target.value), setSel(null))}>
          {store.items.map((d) => <option key={d.id} value={d.id}>{d.name}{d.id === store.active ? '  (in use)' : ''}</option>)}
        </select>
        <input className={`${inpBase} w-44`} value={design.name} onChange={(e) => setDesign((d) => ({ ...d, name: e.target.value }), false)} aria-label="Design name" />
        {store.active === design.id ? (
          <span className="text-[11px] font-bold text-[var(--ac)] inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Prints on invoices</span>
        ) : (
          <button className={btn} onClick={() => commit({ ...store, active: design.id })}><Check className="w-3.5 h-3.5" /> Use for invoices</button>
        )}
        <select className={`${inpBase} w-40`} value="" onChange={(e) => e.target.value && newFromPreset(e.target.value)}>
          <option value="">+ New from design…</option>
          {PRESETS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
        </select>
        <button className={btn} onClick={duplicate} title="Duplicate design"><Copy className="w-3.5 h-3.5" /></button>
        <button className={btn} onClick={removeDesign} title="Delete design"><Trash2 className="w-3.5 h-3.5" /></button>
        <span className="flex-1" />
        <button className={btn} onClick={() => setMarks(!marks)} title="Show data marks or real values">
          {marks ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />} {marks ? 'Showing marks' : 'Showing data'}
        </button>
        <select className={`${inpBase} w-44`} value={invId} onChange={(e) => setInvId(e.target.value)} title="Fill the design with">
          <option value="sample">Sample invoice</option>
          {db.invoices.slice(0, 50).map((i) => <option key={i.id} value={i.id}>{i.no} · {i.customer}</option>)}
        </select>
        <select className={`${inpBase} w-20`} value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))}>
          {[0.5, 0.65, 0.8, 1, 1.25].map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}
        </select>
        <button className={btn} onClick={undo} disabled={!hist.current.length} title="Undo (Ctrl+Z)"><Undo2 className="w-3.5 h-3.5" /></button>
        <button className={btn} onClick={resetDesign} title="Reset to the original layout"><RotateCcw className="w-3.5 h-3.5" /></button>
        <button className={btn} onClick={printPreview}><Printer className="w-3.5 h-3.5" /> Preview</button>
        <button className={btnP} onClick={save}><Save className="w-3.5 h-3.5" /> {dirty ? 'Save changes' : 'Saved'}</button>
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: '300px minmax(0,1fr) 290px' }}>
        {/* Left panel */}
        <div className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm p-2.5 flex flex-col gap-2 max-h-[calc(100vh-180px)] overflow-hidden">
          <div className="flex gap-1 p-0.5 rounded-lg bg-[var(--bg)]">
            <Seg id="data">Data</Seg>
            <Seg id="elements">Elements</Seg>
            <Seg id="company">Company</Seg>
            <Seg id="page">Page</Seg>
            <Seg id="layers">Layers</Seg>
          </div>
          <div className="overflow-y-auto pr-1 space-y-3 text-xs text-[var(--ink)]">
            {tab === 'data' && (
              <>
                <p className="text-[11px] text-[var(--mut)] m-0">Tick the data to print, or drag a mark onto the page. Ticked marks are already on this design.</p>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2 top-1.5 text-[var(--mut)]" />
                  <input className={`${inp} pl-7`} placeholder="Search data" value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
                {FIELD_GROUPS.map((g) => {
                  const list = FIELDS.filter((f) => f.group === g && (!q || f.label.toLowerCase().includes(q.toLowerCase())));
                  if (!list.length) return null;
                  return (
                    <div key={g}>
                      <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--mut)] mb-1">{g}</div>
                      {list.map((f) => {
                        const v = fieldValue(f.key, ctx);
                        return (
                          <label
                            key={f.key}
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData('text/x-mark', f.key)}
                            className="flex items-start gap-2 px-1.5 py-1 rounded-md hover:bg-[var(--bg)] cursor-grab"
                          >
                            <input type="checkbox" className="mt-0.5" checked={used.has(f.key)} onChange={() => toggleMark(f.key)} />
                            <span className="min-w-0">
                              <span className="block font-semibold">{f.label}</span>
                              <span className={`block truncate text-[10px] ${v ? 'text-[var(--mut)]' : 'text-[var(--mut)] italic opacity-60'}`}>{v || 'empty for this invoice'}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  );
                })}
              </>
            )}

            {tab === 'elements' && (
              <>
                <p className="text-[11px] text-[var(--mut)] m-0">Click to add, or drag onto the page.</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {ELEMENTS.map((el, i) => (
                    <button
                      key={i}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/x-el', String(i))}
                      onClick={() => addBlock({ type: el.type, ...el.make(design.accent) } as any, { x: 20, y: 20 })}
                      className="p-2 rounded-lg border border-[var(--ln)] hover:border-[var(--ac)] text-left cursor-grab flex items-center gap-1.5"
                    >
                      <span className="text-[var(--ac)]">{el.icon}</span>
                      <span className="text-[11px] font-semibold">{el.name}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {tab === 'company' && (
              <>
                <p className="text-[11px] text-[var(--mut)] m-0">Typed by hand and printed on every design. Shown in the Data tab under Company.</p>
                <div>
                  <span className={lbl}>Logo</span>
                  <div className="flex items-center gap-2">
                    {company.logo ? <img src={company.logo} alt="" className="h-10 max-w-[100px] object-contain border border-[var(--ln)] rounded" /> : <span className="text-[var(--mut)]">No logo</span>}
                    <label className={btn}>
                      Upload
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const r = new FileReader();
                        r.onload = () => setCompany({ logo: String(r.result) });
                        r.readAsDataURL(f);
                      }} />
                    </label>
                    {db.brand?.logo && <button className={btn} onClick={() => setCompany({ logo: db.brand!.logo })}>From profile</button>}
                    {company.logo && <button className={btn} onClick={() => setCompany({ logo: '' })}><X className="w-3 h-3" /></button>}
                  </div>
                </div>
                {([
                  ['name', 'Company name'], ['legal_name', 'Legal name'], ['tagline', 'Tagline'], ['address', 'Address'], ['city', 'City'], ['country', 'Country'],
                  ['po_box', 'P.O. Box'], ['website', 'Website'], ['tax_no', 'Tax registration no.'], ['cr_no', 'Commercial register no.'],
                  ['chamber_no', 'Chamber of commerce no.'], ['customs_code', 'Customs / agent code'],
                ] as Array<[keyof CompanyPrintProfile, string]>).map(([k, t]) => (
                  <div key={k}>
                    <span className={lbl}>{t}</span>
                    <input className={inp} value={(company[k] as string) || ''} onChange={(e) => setCompany({ [k]: e.target.value } as any)} />
                  </div>
                ))}
                <ListEditor title="Telephones" items={company.phones} ph="+20 3 …" onChange={(v) => setCompany({ phones: v })} />
                <ListEditor title="Mobiles" items={company.mobiles} ph="+20 1…" onChange={(v) => setCompany({ mobiles: v })} />
                <ListEditor title="Fax" items={company.faxes} ph="+20 3 …" onChange={(v) => setCompany({ faxes: v })} />
                <ListEditor title="Emails" items={company.emails} ph="finance@…" onChange={(v) => setCompany({ emails: v })} />
                <div>
                  <div className="flex items-center justify-between">
                    <span className={lbl}>Branches</span>
                    <button className={btn} onClick={() => setCompany({ branches: db.branches.filter((b) => b.active !== false).map((b) => ({ name: b.name, address: b.city })) })}>Import</button>
                  </div>
                  {company.branches.map((r, i) => (
                    <div key={i} className="border border-[var(--ln)] rounded-md p-1.5 mb-1 space-y-1">
                      {(['name', 'address', 'phone', 'email'] as const).map((k) => (
                        <input key={k} className={inp} placeholder={k} value={r[k] || ''} onChange={(e) => setCompany({ branches: company.branches.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} />
                      ))}
                      <button className={btn} onClick={() => setCompany({ branches: company.branches.filter((_, j) => j !== i) })}><Trash2 className="w-3 h-3" /> Remove</button>
                    </div>
                  ))}
                  <button className={btn} onClick={() => setCompany({ branches: [...company.branches, { name: '' }] })}><Plus className="w-3 h-3" /> Add branch</button>
                </div>
                <div>
                  <span className={lbl}>Bank accounts</span>
                  {company.banks.map((r, i) => (
                    <div key={i} className="border border-[var(--ln)] rounded-md p-1.5 mb-1 space-y-1">
                      {(['bank', 'account_name', 'account_no', 'iban', 'swift', 'currency'] as const).map((k) => (
                        <input key={k} className={inp} placeholder={k.replace('_', ' ')} value={r[k] || ''} onChange={(e) => setCompany({ banks: company.banks.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} />
                      ))}
                      <button className={btn} onClick={() => setCompany({ banks: company.banks.filter((_, j) => j !== i) })}><Trash2 className="w-3 h-3" /> Remove</button>
                    </div>
                  ))}
                  <button className={btn} onClick={() => setCompany({ banks: [...company.banks, { bank: '' }] })}><Plus className="w-3 h-3" /> Add account</button>
                </div>
                <div>
                  <span className={lbl}>Terms and conditions</span>
                  <textarea rows={3} className={inp} value={company.terms || ''} onChange={(e) => setCompany({ terms: e.target.value })} />
                </div>
                <div>
                  <span className={lbl}>Footer text</span>
                  <input className={inp} value={company.footer || ''} onChange={(e) => setCompany({ footer: e.target.value })} />
                </div>
              </>
            )}

            {tab === 'page' && (
              <>
                <div>
                  <span className={lbl}>Accent colour</span>
                  <div className="flex gap-2 items-center">
                    <input type="color" value={design.accent} onChange={(e) => setAccent(e.target.value)} />
                    <input className={inp} value={design.accent} onChange={(e) => setAccent(e.target.value)} />
                  </div>
                </div>
                <div>
                  <span className={lbl}>Font</span>
                  <select className={inp} value={design.font} onChange={(e) => setDesign((d) => ({ ...d, font: e.target.value as any }))}>
                    <option value="sans">Sans serif</option>
                    <option value="serif">Serif</option>
                    <option value="mono">Monospace</option>
                  </select>
                </div>
                <div>
                  <span className={lbl}>Base text size (pt)</span>
                  <input type="number" step={0.5} min={6} max={14} className={inp} value={design.base} onChange={(e) => setDesign((d) => ({ ...d, base: parseFloat(e.target.value) || 9 }))} />
                </div>
                <p className="text-[11px] text-[var(--mut)]">Paper: A4 portrait (210 × 297 mm). Positions snap to 0.5 mm. Arrow keys move the selected element; Shift moves 5 mm; Delete removes it.</p>
              </>
            )}

            {tab === 'layers' && (
              <div className="space-y-0.5">
                {[...design.blocks].reverse().map((b) => (
                  <div key={b.id} onClick={() => setSel(b.id)} className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md cursor-pointer ${sel === b.id ? 'bg-[var(--ac)]/15' : 'hover:bg-[var(--bg)]'}`}>
                    <span className="flex-1 truncate">
                      <b>{TYPE_NAMES[b.type]}</b> <span className="text-[var(--mut)]">{b.type === 'field' ? FIELD_MAP[b.field!]?.label : b.label || (b.text || '').slice(0, 24)}</span>
                    </span>
                    <button className="cursor-pointer" onClick={(e) => (e.stopPropagation(), patchBlock(b.id, { hidden: !b.hidden }))}>{b.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}</button>
                    <button className="cursor-pointer" onClick={(e) => (e.stopPropagation(), patchBlock(b.id, { locked: !b.locked }))}>{b.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5 opacity-40" />}</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Canvas */}
        <div className="rounded-2xl border border-[var(--ln)] bg-[var(--bg)] overflow-auto max-h-[calc(100vh-180px)] p-6" onPointerDown={() => setSel(null)}>
          <div style={{ width: `calc(${PAGE_W}mm * ${zoom})`, height: `calc(${PAGE_H}mm * ${zoom})`, margin: '0 auto' }}>
            <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left', boxShadow: '0 10px 25px rgba(0,0,0,.2)' }} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
              <DesignPage
                design={design}
                ctx={ctx}
                marks={marks}
                pageRef={pageRef}
                renderBlock={(b, content, style) => (
                  <div
                    style={{ ...style, cursor: b.locked ? 'default' : 'move', outline: sel === b.id ? '1.5px solid #0f6cbd' : '1px dashed rgba(15,108,189,.25)', outlineOffset: 0, userSelect: 'none', overflow: 'visible' }}
                    onPointerDown={(e) => onBlockDown(e, b, 'move')}
                  >
                    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>{content}</div>
                    {sel === b.id && !b.locked && (
                      <span onPointerDown={(e) => onBlockDown(e, b, 'resize')} style={{ position: 'absolute', right: -4, bottom: -4, width: 9, height: 9, background: '#0f6cbd', border: '1.5px solid #fff', cursor: 'nwse-resize', borderRadius: 2 }} />
                    )}
                  </div>
                )}
              />
            </div>
          </div>
        </div>

        {/* Properties */}
        <div className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm p-3 text-xs text-[var(--ink)] space-y-3 max-h-[calc(100vh-180px)] overflow-y-auto">
          {!block ? (
            <div className="text-[var(--mut)] space-y-2">
              <h4 className="text-sm font-bold text-[var(--ink)] m-0">No element selected</h4>
              <p className="m-0">Click an element on the page to move, resize, restyle or delete it. Blue chips are data marks: switch to “Showing data” to see the values that will print.</p>
              <p className="m-0">{design.blocks.length} elements · {used.size} data marks used.</p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold m-0">{TYPE_NAMES[block.type]}</h4>
                <div className="flex gap-1">
                  <button className={btn} title="Bring forward" onClick={() => setDesign((d) => { const i = d.blocks.findIndex((x) => x.id === block.id); const a = [...d.blocks]; if (i < a.length - 1) [a[i], a[i + 1]] = [a[i + 1], a[i]]; return { ...d, blocks: a }; })}><ArrowUp className="w-3 h-3" /></button>
                  <button className={btn} title="Send backward" onClick={() => setDesign((d) => { const i = d.blocks.findIndex((x) => x.id === block.id); const a = [...d.blocks]; if (i > 0) [a[i], a[i - 1]] = [a[i - 1], a[i]]; return { ...d, blocks: a }; })}><ArrowDown className="w-3 h-3" /></button>
                  <button className={btn} title="Duplicate" onClick={() => addBlock({ ...JSON.parse(JSON.stringify(block)), id: undefined }, { x: block.x + 4, y: block.y + 4 })}><Copy className="w-3 h-3" /></button>
                  <button className={btn} title="Delete" onClick={() => removeBlock(block.id)}><Trash2 className="w-3 h-3 text-red-600" /></button>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(['x', 'y', 'w', 'h'] as const).map((k) => (
                  <div key={k}>
                    <span className={lbl}>{k.toUpperCase()} mm</span>
                    <input type="number" step={0.5} className={inp} value={block[k]} onChange={(e) => patchBlock(block.id, { [k]: parseFloat(e.target.value) || 0 } as any)} />
                  </div>
                ))}
              </div>

              {(block.type === 'text' || block.type === 'stamp') && (
                <div>
                  <span className={lbl}>Text</span>
                  <textarea rows={3} className={inp} value={block.text || ''} onChange={(e) => patchBlock(block.id, { text: e.target.value })} />
                  <select className={`${inp} mt-1`} value="" onChange={(e) => e.target.value && patchBlock(block.id, { text: `${block.text || ''}{{${e.target.value}}}` })}>{markOptions}</select>
                </div>
              )}

              {block.type === 'field' && (
                <>
                  <div>
                    <span className={lbl}>Data</span>
                    <select className={inp} value={block.field} onChange={(e) => patchBlock(block.id, { field: e.target.value })}>{markOptions}</select>
                  </div>
                  <div>
                    <span className={lbl}>Caption</span>
                    <input className={inp} placeholder={FIELD_MAP[block.field!]?.label} value={block.label || ''} onChange={(e) => patchBlock(block.id, { label: e.target.value })} />
                  </div>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!block.showLabel} onChange={(e) => patchBlock(block.id, { showLabel: e.target.checked })} /> Show caption</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!block.stacked} onChange={(e) => patchBlock(block.id, { stacked: e.target.checked })} /> Caption above the value</label>
                </>
              )}

              {(block.type === 'fields' || block.type === 'banks' || block.type === 'branches') && (
                <div>
                  <span className={lbl}>Title</span>
                  <input className={inp} value={block.label || ''} onChange={(e) => patchBlock(block.id, { label: e.target.value })} />
                </div>
              )}
              {block.type === 'fields' && (
                <>
                  <span className={lbl}>Data in this group</span>
                  {(block.fields || []).map((k, i) => (
                    <div key={k + i} className="flex items-center gap-1">
                      <span className="flex-1 truncate">{FIELD_MAP[k]?.label || k}</span>
                      <button className={btn} disabled={!i} onClick={() => { const a = [...block.fields!]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; patchBlock(block.id, { fields: a }); }}><ArrowUp className="w-3 h-3" /></button>
                      <button className={btn} onClick={() => patchBlock(block.id, { fields: block.fields!.filter((_, j) => j !== i) })}><X className="w-3 h-3" /></button>
                    </div>
                  ))}
                  <select className={inp} value="" onChange={(e) => e.target.value && patchBlock(block.id, { fields: [...(block.fields || []), e.target.value] })}>{markOptions}</select>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!block.showLabel} onChange={(e) => patchBlock(block.id, { showLabel: e.target.checked })} /> Show captions</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={block.stacked === false} onChange={(e) => patchBlock(block.id, { stacked: e.target.checked ? false : true })} /> Arrange in columns</label>
                </>
              )}

              {block.type === 'items' && (
                <>
                  <span className={lbl}>Columns (in order)</span>
                  {Object.keys(ITEM_COLS).map((c) => (
                    <label key={c} className="flex items-center gap-1.5">
                      <input type="checkbox" checked={(block.cols || []).includes(c)} onChange={(e) => patchBlock(block.id, { cols: e.target.checked ? Object.keys(ITEM_COLS).filter((k) => k === c || block.cols?.includes(k)) : block.cols!.filter((k) => k !== c) })} />
                      {ITEM_COLS[c].label === '#' ? 'Line no.' : ITEM_COLS[c].label}
                    </label>
                  ))}
                </>
              )}
              {block.type === 'totals' && (
                <>
                  <span className={lbl}>Rows</span>
                  {Object.keys(TOTAL_ROWS).map((k) => (
                    <label key={k} className="flex items-center gap-1.5">
                      <input type="checkbox" checked={(block.totals || []).includes(k)} onChange={(e) => patchBlock(block.id, { totals: e.target.checked ? Object.keys(TOTAL_ROWS).filter((x) => x === k || block.totals?.includes(x)) : block.totals!.filter((x) => x !== k) })} />
                      {TOTAL_ROWS[k]}
                    </label>
                  ))}
                </>
              )}

              {block.type === 'table' && (
                <>
                  <span className={lbl}>Cells (type text, or insert a data mark into the selected cell)</span>
                  <div className="space-y-1">
                    {(block.rows || []).map((r, ri) => (
                      <div key={ri} className="flex gap-1">
                        {r.map((c, ci) => (
                          <input
                            key={ci}
                            className={`${inp} ${cellFocus?.[0] === ri && cellFocus?.[1] === ci ? 'ring-1 ring-[var(--ac)]' : ''}`}
                            value={c}
                            onFocus={() => setCellFocus([ri, ci])}
                            onChange={(e) => patchBlock(block.id, { rows: block.rows!.map((row, i) => (i === ri ? row.map((x, j) => (j === ci ? e.target.value : x)) : row)) })}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                  <select className={inp} value="" onChange={(e) => {
                    const k = e.target.value;
                    if (!k) return;
                    const [ri, ci] = cellFocus || [0, 0];
                    patchBlock(block.id, { rows: block.rows!.map((row, i) => (i === ri ? row.map((x, j) => (j === ci ? `${x}{{${k}}}` : x)) : row)) });
                  }}>{markOptions}</select>
                  <div className="flex flex-wrap gap-1">
                    <button className={btn} onClick={() => patchBlock(block.id, { rows: [...block.rows!, block.rows![0].map(() => '')], h: block.h + 5 })}><Plus className="w-3 h-3" /> Row</button>
                    <button className={btn} onClick={() => patchBlock(block.id, { rows: block.rows!.map((r) => [...r, '']) })}><Plus className="w-3 h-3" /> Column</button>
                    <button className={btn} disabled={(block.rows || []).length < 2} onClick={() => patchBlock(block.id, { rows: block.rows!.slice(0, -1) })}><Minus className="w-3 h-3" /> Row</button>
                    <button className={btn} disabled={(block.rows?.[0] || []).length < 2} onClick={() => patchBlock(block.id, { rows: block.rows!.map((r) => r.slice(0, -1)) })}><Minus className="w-3 h-3" /> Column</button>
                  </div>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!block.header} onChange={(e) => patchBlock(block.id, { header: e.target.checked })} /> First row is a header</label>
                </>
              )}

              {['items', 'totals', 'table'].includes(block.type) && (
                <>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!block.grid} onChange={(e) => patchBlock(block.id, { grid: e.target.checked })} /> Grid lines</label>
                  {block.type !== 'totals' && <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!block.zebra} onChange={(e) => patchBlock(block.id, { zebra: e.target.checked })} /> Striped rows</label>}
                  {block.type !== 'totals' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <div><span className={lbl}>Header fill</span><input type="color" className="w-full h-7" value={block.headerBg && block.headerBg !== 'transparent' ? block.headerBg : '#ffffff'} onChange={(e) => patchBlock(block.id, { headerBg: e.target.value })} /></div>
                      <div><span className={lbl}>Header text</span><input type="color" className="w-full h-7" value={block.headerColor || '#000000'} onChange={(e) => patchBlock(block.id, { headerColor: e.target.value })} /></div>
                    </div>
                  )}
                </>
              )}

              {/* Style */}
              {block.type !== 'line' && block.type !== 'box' && (
                <div className="space-y-1.5">
                  <span className={lbl}>Text style</span>
                  <div className="flex gap-1 items-center">
                    <input type="number" step={0.5} className={`${inpBase} w-16`} value={block.style.size || design.base} onChange={(e) => patchBlock(block.id, { style: { size: parseFloat(e.target.value) || undefined } })} title="Size (pt)" />
                    <button className={`${btn} ${block.style.bold ? 'bg-[var(--ac)]/20' : ''}`} onClick={() => patchBlock(block.id, { style: { bold: !block.style.bold } })}><Bold className="w-3 h-3" /></button>
                    <button className={`${btn} ${block.style.italic ? 'bg-[var(--ac)]/20' : ''}`} onClick={() => patchBlock(block.id, { style: { italic: !block.style.italic } })}><Italic className="w-3 h-3" /></button>
                    <button className={`${btn} ${block.style.upper ? 'bg-[var(--ac)]/20' : ''}`} onClick={() => patchBlock(block.id, { style: { upper: !block.style.upper } })}>AA</button>
                  </div>
                  <div className="flex gap-1">
                    {(['left', 'center', 'right'] as const).map((a) => (
                      <button key={a} className={`${btn} ${(block.style.align || 'left') === a ? 'bg-[var(--ac)]/20' : ''}`} onClick={() => patchBlock(block.id, { style: { align: a } })}>
                        {a === 'left' ? <AlignLeft className="w-3 h-3" /> : a === 'center' ? <AlignCenter className="w-3 h-3" /> : <AlignRight className="w-3 h-3" />}
                      </button>
                    ))}
                    <select className={inp} value={block.style.font || ''} onChange={(e) => patchBlock(block.id, { style: { font: (e.target.value || undefined) as any } })}>
                      <option value="">Design font</option><option value="sans">Sans</option><option value="serif">Serif</option><option value="mono">Mono</option>
                    </select>
                  </div>
                  <div><span className={lbl}>Text colour</span><input type="color" className="w-full h-7" value={block.style.color || '#111111'} onChange={(e) => patchBlock(block.id, { style: { color: e.target.value } })} /></div>
                </div>
              )}
              <div className="space-y-1.5">
                <span className={lbl}>Fill and border</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <div><span className={lbl}>Fill</span><input type="color" className="w-full h-7" value={block.style.bg && block.style.bg !== 'transparent' ? block.style.bg : '#ffffff'} onChange={(e) => patchBlock(block.id, { style: { bg: e.target.value } })} /></div>
                  <div><span className={lbl}>Border colour</span><input type="color" className="w-full h-7" value={block.style.borderColor || '#000000'} onChange={(e) => patchBlock(block.id, { style: { borderColor: e.target.value } })} /></div>
                  <div><span className={lbl}>Border px</span><input type="number" min={0} max={6} className={inp} value={block.style.border || 0} onChange={(e) => patchBlock(block.id, { style: { border: parseFloat(e.target.value) || 0 } })} /></div>
                  <div><span className={lbl}>Corner px</span><input type="number" min={0} max={20} className={inp} value={block.style.radius || 0} onChange={(e) => patchBlock(block.id, { style: { radius: parseFloat(e.target.value) || 0 } })} /></div>
                  <div><span className={lbl}>Padding mm</span><input type="number" step={0.5} min={0} className={inp} value={block.style.pad || 0} onChange={(e) => patchBlock(block.id, { style: { pad: parseFloat(e.target.value) || 0 } })} /></div>
                  <div className="flex items-end"><button className={btn} onClick={() => patchBlock(block.id, { style: { bg: undefined } })}>No fill</button></div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
