import React from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { ShipERPDatabase } from '../../types/erp';
import type { CompanyPrintProfile } from './invoiceDesign';

const inp = 'w-full px-2 py-1 rounded-md border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] text-xs';
const btn = 'px-2.5 py-1.5 text-xs rounded-lg border border-[var(--ln)] hover:bg-[var(--bg)] cursor-pointer inline-flex items-center gap-1.5 text-[var(--ink)] disabled:opacity-40';
const lbl = 'block text-[10px] font-semibold uppercase tracking-wide text-[var(--mut)] mb-0.5';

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

/** The company details printed on documents, typed by hand (invoice designer and document headers). */
export const CompanyProfileEditor: React.FC<{
  db: ShipERPDatabase;
  company: CompanyPrintProfile;
  onChange: (p: Partial<CompanyPrintProfile>) => void;
}> = ({ db, company, onChange: setCompany }) => (
  <div className="space-y-3 text-xs text-[var(--ink)]">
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
  </div>
);
