import React from 'react';
import type { DocBrand } from './docHeaders';

/**
 * Company letterhead for reports, statements and other React-rendered prints: the logo,
 * name and details chosen for that document in Admin > Appearance > Document headers
 * (pass docBrand(db, key)), with the document title and its own details on the right.
 */
export const Letterhead: React.FC<{ brand: DocBrand; title: React.ReactNode; children?: React.ReactNode; className?: string }> = ({ brand, title, children, className = '' }) => {
  const showLogo = !!brand.logo && brand.show_doc_logo !== false;
  return (
    <div className={`flex justify-between items-start gap-6 border-b-2 border-black pb-3 mb-4 ${className}`}>
      <div className="flex items-center gap-3 min-w-0">
        {showLogo && <img src={brand.logo} alt="" style={{ maxHeight: brand.logo_h || 44, maxWidth: 180, objectFit: 'contain' }} />}
        <div className="min-w-0">
          <div className="text-lg font-extrabold leading-tight">{brand.name || 'ShipERP'}</div>
          <div className="text-[10px] leading-snug text-gray-700">
            {(brand.lines || [brand.address, brand.tax_no ? `Tax ID ${brand.tax_no}` : ''].filter(Boolean)).map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        </div>
      </div>
      <div className="text-right shrink-0">
        <div className="text-lg font-black uppercase leading-tight">{title}</div>
        {children}
      </div>
    </div>
  );
};
