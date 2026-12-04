import React, { useEffect } from 'react';
import { X, Printer } from 'lucide-react';

interface PrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}

export const PrintModal: React.FC<PrintModalProps> = ({
  isOpen,
  onClose,
  title = 'Document Preview',
  children,
}) => {
  // A4 finance documents print at true scale: A4 paper, no browser margins (the sheet has its own).
  useEffect(() => {
    if (!isOpen) return;
    let style: HTMLStyleElement | null = null;
    const before = () => {
      if (!document.querySelector('.print-dialog .a4-sheet')) return;
      style = document.createElement('style');
      style.textContent = '@page { size: A4 portrait; margin: 0; }';
      document.head.appendChild(style);
    };
    const after = () => {
      style?.remove();
      style = null;
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      after();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="print-host fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto">
      <div className="print-host-box relative w-full max-w-5xl bg-[var(--sf)] border border-[var(--ln)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--ln)] bg-[var(--sf)] shrink-0 noprint">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              {title}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 transition-all shadow-sm cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save PDF</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--ln)]/30 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Document Content Viewport */}
        <div className="flex-1 overflow-y-auto p-6 bg-gray-100 dark:bg-zinc-900 print-dialog">
          {children}
        </div>
      </div>
    </div>
  );
};
