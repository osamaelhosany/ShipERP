import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Building2, Check, ChevronDown, ChevronUp, Save } from 'lucide-react';
import type { ShipERPDatabase, User } from '../../types/erp';
import { logAudit } from '../../services/db';
import { CompanyProfileEditor } from './CompanyProfileEditor';
import { DOC_HEADER_DOCS, DocHeaderCfg, DocHeaderKey, HEADER_FIELDS, docBrand, headerCfg } from './docHeaders';
import { CompanyPrintProfile, resolveDesignStore } from './invoiceDesign';

const btn = 'px-2.5 py-1.5 text-xs rounded-lg border border-[var(--ln)] hover:bg-[var(--bg)] cursor-pointer inline-flex items-center gap-1.5 text-[var(--ink)] disabled:opacity-40';
const btnP = 'px-3 py-1.5 text-xs rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 inline-flex items-center gap-1.5';

/** Admin > Appearance: company logo and details printed at the top of each operational document. */
export const DocHeadersPanel: React.FC<{
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (db: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}> = ({ db, user, onSaveDb, onNotify }) => {
  const [doc, setDoc] = useState<DocHeaderKey>('si');
  const [headers, setHeaders] = useState<NonNullable<ShipERPDatabase['doc_headers']>>(() => {
    const out: any = {};
    DOC_HEADER_DOCS.forEach((d) => (out[d.key] = headerCfg(db, d.key)));
    return out;
  });
  const [company, setCompanyState] = useState<CompanyPrintProfile>(() => resolveDesignStore(db).company!);
  const [showCompany, setShowCompany] = useState(false);
  const [dirty, setDirty] = useState(false);

  const cfg = headers[doc] as DocHeaderCfg;
  const setCfg = (p: Partial<DocHeaderCfg>) => {
    setHeaders({ ...headers, [doc]: { ...cfg, ...p } });
    setDirty(true);
  };
  const setCompany = (p: Partial<CompanyPrintProfile>) => {
    setCompanyState({ ...company, ...p });
    setDirty(true);
  };
  const preview = { ...db, doc_headers: headers, inv_designs: { ...resolveDesignStore(db), company } } as ShipERPDatabase;
  const brand = docBrand(preview, doc);

  const applyToAll = () => {
    const out: any = {};
    DOC_HEADER_DOCS.forEach((d) => (out[d.key] = { ...cfg, fields: [...cfg.fields] }));
    setHeaders(out);
    setDirty(true);
  };
  const save = () => {
    const next = { ...db, doc_headers: headers, inv_designs: { ...resolveDesignStore(db), ...(db.inv_designs || {}), company } } as ShipERPDatabase;
    logAudit(next, 'print.headers_saved', 'Updated document headers and company print details', user.email);
    onSaveDb(next);
    setDirty(false);
    onNotify?.('Document headers saved');
  };

  const ordered = [...cfg.fields, ...HEADER_FIELDS.map((f) => f.key).filter((k) => !cfg.fields.includes(k))];

  return (
    <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[var(--ac)]" /> Document headers
          </h3>
          <p className="text-xs text-[var(--mut)] mt-1 mb-0">
            Choose the company logo and details printed at the top of each document. The details are typed once under Company data and shared with the invoice designer, where tax invoices set their own logo and details.
          </p>
        </div>
        <button className={btnP} onClick={save}>
          <Save className="w-3.5 h-3.5" /> {dirty ? 'Save headers' : 'Saved'}
        </button>
      </div>

      {(['Operations', 'Finance'] as const).map((g) => (
        <div key={g} className="flex flex-wrap items-center gap-1.5">
          <span className="w-20 text-[10px] font-semibold uppercase tracking-wide text-[var(--mut)]">{g}</span>
          {DOC_HEADER_DOCS.filter((d) => d.group === g).map((d) => (
            <button
              key={d.key}
              onClick={() => setDoc(d.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border ${doc === d.key ? 'bg-[var(--ac)] text-[var(--onac)] border-[var(--ac)]' : 'border-[var(--ln)] text-[var(--ink)]'}`}
            >
              {d.name}
            </button>
          ))}
        </div>
      ))}
      <p className="text-[11px] text-[var(--mut)] m-0">{DOC_HEADER_DOCS.find((d) => d.key === doc)?.hint}</p>

      <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-4">
        <div className="space-y-3 text-xs text-[var(--ink)]">
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={cfg.show_logo} onChange={(e) => setCfg({ show_logo: e.target.checked })} /> Print the company logo
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--mut)]">Logo height: {cfg.logo_h}px</span>
            <input type="range" min={24} max={90} value={cfg.logo_h} onChange={(e) => setCfg({ logo_h: parseInt(e.target.value, 10) })} className="w-full" disabled={!cfg.show_logo} />
          </label>
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--mut)]">Company details to print</span>
            <div className="mt-1 space-y-0.5">
              {ordered.map((k) => {
                const f = HEADER_FIELDS.find((x) => x.key === k)!;
                const on = cfg.fields.includes(k);
                const i = cfg.fields.indexOf(k);
                const v = f.get(company);
                return (
                  <div key={k} className="flex items-center gap-2 px-1.5 py-1 rounded-md hover:bg-[var(--bg)]">
                    <input type="checkbox" checked={on} onChange={() => setCfg({ fields: on ? cfg.fields.filter((x) => x !== k) : [...cfg.fields, k] })} />
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold">{f.label}</span>
                      <span className={`block truncate text-[10px] text-[var(--mut)] ${v ? '' : 'italic opacity-60'}`}>{v || 'empty: add it under Company data'}</span>
                    </span>
                    {on && (
                      <>
                        <button className="cursor-pointer disabled:opacity-30" disabled={i === 0} onClick={() => { const a = [...cfg.fields]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setCfg({ fields: a }); }} title="Move up"><ArrowUp className="w-3.5 h-3.5" /></button>
                        <button className="cursor-pointer disabled:opacity-30" disabled={i === cfg.fields.length - 1} onClick={() => { const a = [...cfg.fields]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setCfg({ fields: a }); }} title="Move down"><ArrowDown className="w-3.5 h-3.5" /></button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <button className={btn} onClick={applyToAll}><Check className="w-3.5 h-3.5" /> Use these choices on all documents</button>
        </div>

        <div className="space-y-3">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--mut)]">Preview</span>
          <div className="bg-white text-black rounded-lg border border-[var(--ln)] p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-3">
              <div className="flex items-center gap-3">
                {cfg.show_logo && (brand.logo ? (
                  <img src={brand.logo} alt="" style={{ maxHeight: cfg.logo_h, maxWidth: 180, objectFit: 'contain' }} />
                ) : (
                  <span className="grid place-items-center rounded-lg bg-[#0e3a5b] text-white font-black text-[10px]" style={{ width: cfg.logo_h, height: cfg.logo_h }}>LOGO</span>
                ))}
                <div>
                  <div className="font-extrabold text-[15px]">{brand.name}</div>
                  <div className="text-[10px] leading-snug text-gray-600">
                    {(brand.lines || []).map((l, i) => <div key={i}>{l}</div>)}
                  </div>
                </div>
              </div>
              <div className="text-right font-black uppercase text-sm tracking-tight">{DOC_HEADER_DOCS.find((d) => d.key === doc)?.name}</div>
            </div>
            <div className="mt-3 space-y-1.5">
              {[80, 60, 70].map((w, i) => <div key={i} className="h-2 rounded bg-gray-100" style={{ width: `${w}%` }} />)}
            </div>
          </div>
          {!brand.logo && cfg.show_logo && <p className="text-[11px] text-[var(--mut)] m-0">No logo uploaded yet: the documents print the ShipERP mark. Upload one under Company data. PDF forms take PNG or JPEG logos.</p>}

          <button className={btn} onClick={() => setShowCompany(!showCompany)}>
            {showCompany ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />} Company data (logo, addresses, phones, emails, branches, banks)
          </button>
          {showCompany && (
            <div className="border border-[var(--ln)] rounded-xl p-3 max-w-xl">
              <CompanyProfileEditor db={db} company={company} onChange={setCompany} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
