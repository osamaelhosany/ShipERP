import { docBrand } from './components/documents/docHeaders';
import { InvoiceDesignerView } from './views/InvoiceDesignerView';
import { InvoiceDesignDoc } from './components/documents/InvoiceDesignDoc';
import { activeDesign, buildCtx } from './components/documents/invoiceDesign';
import React, { useState, useEffect } from 'react';
import { ProblemReportsView } from './views/ProblemReportsView';
import {
  ShipERPDatabase,
  User,
  Booking,
  BillOfLading,
  Invoice,
  VendorBill,
  ShippingInstructionDoc,
} from './types/erp';
import { loadDatabase, saveDatabase, subscribeToDb } from './services/db';
import { linkImportsToLedger } from './utils/importLedger';
import { applyFont } from './utils/appearance';
import { BookingLayoutDoc, BlLayoutDoc, ManifestLayoutDoc, layoutsFor } from './components/documents/PrintLayoutDocs';

// Navigation & Layout
import { Header } from './components/Header';
import { Sidebar, ViewKey } from './components/Sidebar';
import { LoginScreen } from './components/LoginScreen';
import { PrintModal } from './components/PrintModal';

// Document Print Components
import { BillOfLadingDoc, InvoiceDoc } from './components/documents/MaritimeDocuments';
import {
  BookingConfirmationDoc,
  ManifestDoc,
  VgmCertificateDoc,
} from './components/documents/AdditionalDocs';

// Views
import { DashboardView } from './views/DashboardView';
import { setRoleRegistry, canSeeView } from './utils/roles';
import { ShippingInstructionView } from './views/ShippingInstructionView';
import { BookingsView } from './views/BookingsView';
import { BlsView } from './views/BlsView';
import { ManifestView } from './views/ManifestView';
import { ManifestReportsView } from './views/ManifestReportsView';
import { manifestBls } from './utils/manifest';
import { AcidView } from './views/AcidView';
import { pendingGateCount } from './utils/nafeza';
import { InvoicesView } from './views/InvoicesView';
import { BillsView } from './views/BillsView';
import { StatementsView } from './views/StatementsView';
import { ReceivablesView, ArReportsView } from './views/ReceivablesView';
import { syncInvoices } from './utils/receivables';
import { lockedDocumentChanges, lockedMessage } from './utils/periodLock';
import { syncBills } from './utils/payables';
import { ApReportsView } from './views/PayablesView';
import { CustodyView, TreasuryView } from './views/TreasuryViews';
import { BankingView, BankTab } from './views/BankingView';
import { AccountingView } from './views/AccountingView';
import { TaxRatesView } from './views/TaxRatesView';
import { TaxesReportView, FinancialReportsView } from './views/FinancialReportsView';
import { 
  ReferencesView, RefReportView, StorageView, FeesView 
} from './views/OperationsViews';
import { UcrView } from './views/UcrView';
import { ImportView } from './views/ImportView';
import { applyImportRates } from './utils/imports';
import { ucrDisplay } from './utils/ucr';
import { 
  CostsView, RatesView 
} from './views/FinanceExtraViews';
import { 
  ClientsView, VendorsView, HrView 
} from './views/EntityViews';
import { MastersView } from './views/MastersView';
import { CommissionsPanel } from './views/HrView';
import { 
  CompanyView, BranchesView, UsersView, RolesView, AuditView, AppearanceView 
} from './views/AdminViews';
import { fmtDate, fmtDateOr } from './utils/dates';

const VIEW_TITLES: Record<ViewKey, string> = {
  dashboard: 'DASHBOARD',
  shipping_inst: 'SHIPPING INSTRUCTIONS & DECLARATIONS',
  bookings: 'BOOKINGS',
  bls: 'BILLS OF LADING',
  manifest: 'SEA CARGO MANIFEST',
  manifestreports: 'MANIFEST REPORTS — VOYAGE CARGO ANALYSIS',
  acid: 'NAFEZA ACID',
  ucr: 'UCR TRACKING',
  refs: 'OPERATIONAL REFERENCES',
  storage: 'CONTAINER STORAGE',
  fees: 'AMEND & CANCEL FEES',
  imp_files: 'IMPORT — IMPORT FILES',
  imp_do: 'IMPORT — DELIVERY ORDERS & RELEASE',
  imp_dnd: 'IMPORT — DEMURRAGE & DETENTION',
  imp_reports: 'IMPORT — DASHBOARD',
  imp_rates: 'IMPORT — IMPORT RATES',
  vendors: 'ACCOUNTING — VENDORS',
  clients: 'ACCOUNTING — CLIENTS & AGENTS',
  accounting: 'ACCOUNTING — CHART OF ACCOUNTS & GENERAL LEDGER',
  invoices: 'ACCOUNTING — INVOICES',
  receipts: 'ACCOUNTING — RECEIPTS, DEBIT & CREDIT NOTES',
  arreports: 'ACCOUNTING — CLIENT & AGENT REPORTS',
  apreports: 'ACCOUNTING — VENDOR REPORTS',
  custody: 'ACCOUNTING — EMPLOYEE CUSTODIES',
  treasury: 'ACCOUNTING — TREASURY GENERAL LEDGER',
  banks: 'ACCOUNTING — BANKS',
  bankrec: 'ACCOUNTING — BANK RECONCILIATION',
  cheques: 'ACCOUNTING — CHEQUES',
  banktx: 'ACCOUNTING — DEPOSITS & WITHDRAWALS',
  bankstmt: 'ACCOUNTING — BANK STATEMENTS',
  bills: 'ACCOUNTING — BILLS & PAYMENTS',
  rates: 'ACCOUNTING — CURRENCIES & EXCHANGE RATES',
  taxreports: 'ACCOUNTING — TAX REPORTS',
  taxrates: 'ACCOUNTING — TAX RATES',
  finreports: 'ACCOUNTING — FINANCIAL REPORTS',
  invlayout: 'INVOICE LAYOUT CUSTOMIZER',
  stmt: 'ACCOUNTING — CLIENT STATEMENTS',
  agstmt: 'ACCOUNTING — AGENT STATEMENTS',
  costs: 'DIRECT COSTS',
  refreport: 'REFERENCE PROFITABILITY REPORT',
  hr: 'HUMAN RESOURCES, KPI & COMMISSIONS',
  commissions: 'ACCOUNTING — EMPLOYEE COMMISSIONS',
  masters: 'MASTER DATA CATALOGS',
  company: 'COMPANY PROFILE',
  branches: 'BRANCHES',
  users: 'USERS & RBAC',
  roles: 'ROLES & PERMISSIONS',
  problems: 'PROBLEM REPORTS',
  audit: 'AUDIT LOG',
  appearance: 'APPEARANCE & THEME',
};

export default function App() {
  const [db, setDb] = useState<ShipERPDatabase | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentView, setCurrentView] = useState<ViewKey>('dashboard');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [currentTheme, setCurrentTheme] = useState<string>('ocean');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [prefillSi, setPrefillSi] = useState<Partial<ShippingInstructionDoc> | null>(null);
  const [feePrefill, setFeePrefill] = useState<{ type: 'booking' | 'bl' | 'manifest' | 'cancel'; id: string } | null>(null);

  // Print modal state
  const [printDoc, setPrintDoc] = useState<{
    title: string;
    content: React.ReactNode;
  } | null>(null);

  // Load database on mount
  useEffect(() => {
    let isMounted = true;
    loadDatabase().then((loaded) => {
      if (isMounted) {
        let initialDb = loaded;
        try {
          const linked = linkImportsToLedger(loaded);
          if (linked.changed) { initialDb = linked.db; saveDatabase(initialDb); }
        } catch (e) { console.warn('Import ledger link skipped', e); }
        setDb(initialDb);
        const rawTheme = localStorage.getItem('shiperp.theme') || initialDb.users[0]?.prefs?.theme || 'ocean';
        const savedTheme = rawTheme === 'harbor' ? 'harbor' : 'ocean';
        setCurrentTheme(savedTheme);
        localStorage.setItem('shiperp.theme', savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);
        const savedFont = localStorage.getItem('shiperp.font') || initialDb.users[0]?.prefs?.font;
        if (savedFont) applyFont(savedFont);
      }
    });

    const unsub = subscribeToDb(() => {
      loadDatabase().then((updated) => {
        if (isMounted) setDb({ ...updated });
      });
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, []);

  const notify = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  };

  const handleSaveDb = (newDb: ShipERPDatabase) => {
    applyImportRates(newDb);
    // Keep the general ledger in step with invoices (post / re-post / reverse, paid status).
    const who = currentUser?.email || 'system';
    // Period lock: invoices and bills dated in a closed period cannot be added, edited or deleted.
    if (db) {
      const locked = lockedDocumentChanges(db, newDb);
      if (locked.length) {
        notify(lockedMessage(newDb, locked));
        return;
      }
    }
    const inv = syncInvoices(newDb, who);
    const bills = syncBills(inv.db, who);
    const errors = [...inv.errors, ...bills.errors];
    if (errors.length) notify(`Not posted to the ledger: ${errors.join('; ')}`);
    setDb(bills.db);
    saveDatabase(bills.db);
  };

  const handleThemeChange = (themeKey: string) => {
    const nextTheme = themeKey === 'harbor' ? 'harbor' : 'ocean';
    setCurrentTheme(nextTheme);
    localStorage.setItem('shiperp.theme', nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
  };

  // Custom roles and edited role permissions drive screen access.
  if (db) setRoleRegistry(db.roles);

  // Department access: a screen outside the user's department falls back to the dashboard.
  useEffect(() => {
    if (currentUser && !canSeeView(currentUser.role, currentView)) setCurrentView('dashboard');
  }, [currentUser, currentView]);

  const handleSignOut = () => {
    setCurrentUser(null);
    setCurrentView('dashboard');
    //notify('Signed out successfully.');
  };

  const handleNavigateToFee = (type: 'booking' | 'bl' | 'manifest' | 'cancel', id: string) => {
    setFeePrefill({ type, id });
    setCurrentView('fees');
   // notify(`Navigated to fee management for ${type.toUpperCase()}: ${id}`);
  };

  // Print Document Handlers
  const handlePrintBooking = (booking: Booking) => {
    if (!db) return;
    const branch = db.branches.find((b) => b.id === booking.branch_id);
    const bl = db.bls.find((b) => b.booking_id === booking.id);
    setPrintDoc({
      title: `Booking Confirmation Advice — ${booking.no}`,
      content: (
        <BookingLayoutDoc
          layout={layoutsFor(db).booking}
          booking={booking}
          bl={bl}
          brand={docBrand(db, 'booking')}
          branch={branch}
        />
      ),
    });
  };

  const handlePrintBl = (bl: BillOfLading, mode?: 'copy' | 'normal', copyNo?: number) => {
    if (!db) return;
    const branch = db.branches.find((b) => b.id === bl.branch_id);
    const ucr = ucrDisplay(db.ucrs?.find((u) => u.id === bl.ucr_id));
    setPrintDoc({
      title: `Bill of Lading — ${bl.no} ${mode === 'copy' ? `(Copy #${copyNo || 1})` : ''}`,
      content: (
        <BlLayoutDoc
          layout={layoutsFor(db).bl}
          bl={bl}
          booking={db.bookings.find((b) => b.id === bl.booking_id)}
          brand={docBrand(db, 'bl')}
          branch={branch}
          ucrNo={ucr}
          mode={mode}
          copyNumber={copyNo}
          acids={db.acids}
        />
      ),
    });
  };

  const handlePrintInvoice = (inv: Invoice) => {
    if (!db) return;
    const booking = db.bookings.find((b) => b.id === inv.booking_id);
    setPrintDoc({
      title: `${inv.doc_title === 'statement' ? 'Statement' : 'Commercial Tax Invoice'} — ${inv.no}`,
      content: activeDesign(db) ? (
        <InvoiceDesignDoc
          design={activeDesign(db)!}
          ctx={buildCtx(db, inv, ucrDisplay(db.ucrs?.find((u) => u.id === (inv.ucr_id || booking?.ucr_id))))}
        />
      ) : (
        <InvoiceDoc
          invoice={inv}
          booking={booking}
          brand={db.brand}
          tpl={db.tpl}
          ucrNo={ucrDisplay(db.ucrs?.find((u) => u.id === (inv.ucr_id || booking?.ucr_id)))}
        />
      ),
    });
  };

  const handlePrintManifest = (voyageKey: string, isDg: boolean) => {
    if (!db) return;
    // Only the shipments selected on (or frozen into) this voyage's manifest
    const voyageBls = manifestBls(db, voyageKey);
    const pol = voyageBls[0]?.pol || 'EGALY Alexandria';
    const pod = voyageBls[0]?.pod || 'ITGOA Genoa';

    setPrintDoc({
      title: `${isDg ? 'Dangerous Goods' : 'Sea Cargo'} Manifest — ${voyageKey}`,
      content: (
        isDg ? (
          <ManifestDoc
            voyageKey={voyageKey}
            bls={voyageBls}
            isDgOnly
            voyData={db.voy?.[voyageKey]}
            brand={docBrand(db, 'manifest')}
          />
        ) : (
          <ManifestLayoutDoc
            layout={layoutsFor(db).manifest}
            voyageKey={voyageKey}
            bls={voyageBls}
            bookings={db.bookings}
            acids={db.acids}
            invoices={db.invoices}
            voyData={db.voy?.[voyageKey]}
            brand={docBrand(db, 'manifest')}
            branch={db.branches.find((b) => b.id === voyageBls[0]?.branch_id)}
          />
        )
      ),
    });
  };

  const handlePrintStatement = (docElement: React.ReactNode) => {
    setPrintDoc({
      title: 'Statement & Report Preview',
      content: docElement,
    });
  };

  const handlePrintVgm = (booking: Booking) => {
    if (!db || !booking.vgm) return;
    setPrintDoc({
      title: `SOLAS VGM Declaration — ${booking.no}`,
      content: <VgmCertificateDoc booking={booking} brand={db.brand} />,
    });
  };

  const handlePrintBill = (bill: VendorBill) => {
    if (!db) return;
    setPrintDoc({
      title: `Vendor Bill — ${bill.no}`,
      content: (
        <div className="bl max-w-[820px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs">
          <div className="flex justify-between items-start border-b-2 border-black pb-3 mb-4">
            <div>
              <h2 className="text-lg font-black uppercase m-0">{db.brand?.name || 'ShipERP'}</h2>
              <div className="text-[11px] text-gray-600">{db.brand?.address || ''}</div>
            </div>
            <div className="text-right">
              <div className="text-base font-black uppercase">VENDOR BILL / PAYABLE</div>
              <div className="font-mono font-bold text-sm">{bill.no}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 border border-black p-3 mb-4 text-[11px]">
            <div>
              <div><strong>Vendor:</strong> {bill.vendor}</div>
              <div><strong>Status:</strong> {bill.status.toUpperCase()}</div>
            </div>
            <div className="text-right">
              <div><strong>Bill Date:</strong> {fmtDate(bill.bill_date)}</div>
              <div><strong>Due Date:</strong> {fmtDateOr(bill.due_date)}</div>
              <div><strong>Currency:</strong> {bill.currency} (FX {bill.rate || '1'})</div>
            </div>
          </div>
          <table className="w-full border-collapse border border-black mb-4 text-[11px]">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black p-1.5 text-left">Category</th>
                <th className="border border-black p-1.5 text-left">Description</th>
                <th className="border border-black p-1.5 text-right">Qty</th>
                <th className="border border-black p-1.5 text-right">Unit Cost</th>
                <th className="border border-black p-1.5 text-center">VAT</th>
              </tr>
            </thead>
            <tbody>
              {bill.lines.map((line, idx) => (
                <tr key={idx}>
                  <td className="border border-black p-1.5">{line.category || '-'}</td>
                  <td className="border border-black p-1.5">{line.desc}</td>
                  <td className="border border-black p-1.5 text-right font-mono">{line.qty}</td>
                  <td className="border border-black p-1.5 text-right font-mono">{line.unit}</td>
                  <td className="border border-black p-1.5 text-center">{line.tx ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-right space-y-1 font-mono text-xs">
            <div>Subtotal: {bill.currency} {bill.subtotal}</div>
            <div>Input VAT ({bill.taxable ? `${bill.tax_rate || 14}%` : '0%'}): {bill.currency} {bill.tax}</div>
            <div className="text-sm font-black">Total Payable: {bill.currency} {bill.amount}</div>
          </div>
          {bill.notes && <div className="mt-3 text-[11px] text-gray-700"><strong>Notes:</strong> {bill.notes}</div>}
        </div>
      ),
    });
  };

  // Loading state
  if (!db) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-[var(--ink)]">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-[var(--ac)] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="font-mono text-sm tracking-widest text-[var(--ac)]">LOADING SHIPERP SUITE...</p>
        </div>
      </div>
    );
  }

  // Workstation authentication screen
  if (!currentUser) {
    return (
      <LoginScreen
        users={db.users}
        brand={db.brand}
        onLoginSuccess={(user) => {
          setCurrentUser(user);
         //notify(`Welcome back, ${user.name}!`);
        }}
        onUpdateUserPassword={(userId, newHash) => {
          const nextUsers = db.users.map((u) => {
            if (u.id === userId) {
              return { ...u, pass: newHash, must_change: false };
            }
            return u;
          });
          handleSaveDb({ ...db, users: nextUsers });
        }}
      />
    );
  }

  // Calculate sidebar badge counters
  const badgeCounts = {
    bookings: db.bookings.filter((b) => b.status === 'requested').length,
    bls: db.bls.filter((b) => b.status !== 'released').length,
    invoices: db.invoices.filter((i) => i.status === 'unpaid').length,
    // Egypt-bound B/Ls not yet loaded whose ACID is missing or fails the ACI checks
    acids: pendingGateCount(db.bls, db.acids),
  };

  return (
    <div className="h-dvh flex flex-col md:flex-row overflow-hidden bg-[var(--bg)] text-[var(--ink)]">
      {/* Toast banner */}
      {toastMessage && (
        <div
          id="toast"
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(16px+env(safe-area-inset-bottom,0px))] z-50 max-w-[90vw] px-4 py-2.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-sm font-medium shadow-lg border border-[var(--ln)]"
        >
          {toastMessage}
        </div>
      )}

      {/* Collapsible Sidebar Navigation */}
      <Sidebar
        currentView={currentView}
        onSelectView={setCurrentView}
        user={currentUser}
        brand={db.brand}
        badgeCounts={badgeCounts}
      />

      {/* Main Viewport */}
      <main className="flex-1 min-w-0 min-h-0 p-4 md:p-6 overflow-auto overscroll-contain">
        {/* Header Bar */}
        <Header
          title={VIEW_TITLES[currentView] || currentView.toUpperCase()}
          user={currentUser}
          onSignOut={handleSignOut}
        />

        {/* View Router */}
        {canSeeView(currentUser.role, currentView) && (
        <div>
          {currentView === 'dashboard' && (
            <DashboardView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onNavigate={setCurrentView}
            />
          )}

          {currentView === 'shipping_inst' && (
            <ShippingInstructionView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onUseForBooking={(si) => {
                setPrefillSi(si);
                setCurrentView('bookings');
              }}
            />
          )}

          {currentView === 'bookings' && (
            <BookingsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onPrintBooking={handlePrintBooking}
              onPrintVgm={handlePrintVgm}
              onNavigateToFee={handleNavigateToFee}
              prefillSi={prefillSi}
              onClearPrefillSi={() => setPrefillSi(null)}
              onNotify={notify}
            />
          )}

          {currentView === 'bls' && (
            <BlsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onPrintBl={handlePrintBl}
              onNavigateToFee={handleNavigateToFee}
            />
          )}

          {currentView === 'manifest' && (
            <ManifestView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onPrintManifest={handlePrintManifest}
              onNavigateToFee={handleNavigateToFee}
              onOpenReports={() => setCurrentView('manifestreports')}
            />
          )}

          {currentView === 'manifestreports' && (
            <ManifestReportsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onPrintReport={handlePrintStatement}
              onOpenManifest={() => setCurrentView('manifest')}
            />
          )}

          {currentView === 'acid' && (
            <AcidView
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
            />
          )}

          {currentView === 'invoices' && (
            <InvoicesView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onPrintInvoice={handlePrintInvoice}
              onNotify={notify}
            />
          )}

          {currentView === 'receipts' && (
            <ReceivablesView db={db} user={currentUser} selectedBranch={selectedBranch} onSaveDb={handleSaveDb} onNotify={notify} onPrint={handlePrintStatement} />
          )}

          {(['banks', 'bankrec', 'cheques', 'banktx', 'bankstmt'] as ViewKey[]).includes(currentView) && (
            <BankingView
              key={currentView}
              initialTab={({ banks: 'banks', bankrec: 'reconciliation', cheques: 'cheques', banktx: 'transactions', bankstmt: 'statements' } as Record<string, BankTab>)[currentView]}
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onPrint={handlePrintStatement}
            />
          )}

          {currentView === 'custody' && (
            <CustodyView db={db} user={currentUser} selectedBranch={selectedBranch} onSaveDb={handleSaveDb} onNotify={notify} />
          )}

          {currentView === 'treasury' && (
            <TreasuryView db={db} user={currentUser} selectedBranch={selectedBranch} onSaveDb={handleSaveDb} onNotify={notify} onPrint={handlePrintStatement} />
          )}

          {currentView === 'apreports' && (
            <ApReportsView db={db} user={currentUser} selectedBranch={selectedBranch} onSaveDb={handleSaveDb} onNotify={notify} onPrint={handlePrintStatement} />
          )}

          {currentView === 'arreports' && (
            <ArReportsView db={db} user={currentUser} selectedBranch={selectedBranch} onSaveDb={handleSaveDb} onNotify={notify} onPrint={handlePrintStatement} />
          )}

          {currentView === 'bills' && (
            <BillsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onPrintBill={handlePrintBill}
            />
          )}

          {currentView === 'stmt' && (
            <StatementsView
              db={db}
              user={currentUser}
              kind="client"
              onPrintStatement={handlePrintStatement}
            />
          )}

          {currentView === 'agstmt' && (
            <StatementsView
              db={db}
              user={currentUser}
              kind="agent"
              onPrintStatement={handlePrintStatement}
            />
          )}

          {currentView === 'refs' && (
            <ReferencesView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onNavigate={setCurrentView}
            />
          )}

          {currentView === 'refreport' && (
            <RefReportView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onPrintReport={handlePrintStatement}
            />
          )}

          {currentView === 'accounting' && (
            <AccountingView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'taxrates' && (
            <TaxRatesView db={db} user={currentUser} selectedBranch={selectedBranch} onSaveDb={handleSaveDb} onNotify={notify} />
          )}

          {currentView === 'taxreports' && (
            <TaxesReportView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onPrintReport={handlePrintStatement}
            />
          )}

          {currentView === 'finreports' && (
            <FinancialReportsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onPrintReport={handlePrintStatement}
            />
          )}

          {currentView === 'ucr' && (
            <UcrView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onNavigate={setCurrentView}
            />
          )}

          {currentView === 'imp_rates' && (
            <MastersView db={db} user={currentUser} selectedBranch={selectedBranch} onSaveDb={handleSaveDb} onNotify={notify} only="import_rates" />
          )}

          {currentView.startsWith('imp_') && currentView !== 'imp_rates' && (
            <ImportView
              tab={currentView as 'imp_files' | 'imp_do' | 'imp_dnd' | 'imp_reports'}
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onNavigate={setCurrentView}
              onPrint={(title, content) => setPrintDoc({ title, content })}
              onPrintInvoice={handlePrintInvoice}
            />
          )}

          {currentView === 'storage' && (
            <StorageView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'fees' && (
            <FeesView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onNavigate={setCurrentView}
              prefill={feePrefill}
              onClearPrefill={() => setFeePrefill(null)}
            />
          )}

          {currentView === 'costs' && (
            <CostsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'rates' && (
            <RatesView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'invlayout' && (
            <InvoiceDesignerView
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onPrint={(title, content) => setPrintDoc({ title, content })}
            />
          )}

          {currentView === 'clients' && (
            <ClientsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onPrintStatement={handlePrintStatement}
            />
          )}

          {currentView === 'vendors' && (
            <VendorsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onPrintStatement={handlePrintStatement}
            />
          )}

          {currentView === 'commissions' && (
            <CommissionsPanel
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'hr' && (
            <HrView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'masters' && (
            <MastersView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'company' && (
            <CompanyView
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'branches' && (
            <BranchesView
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'users' && (
            <UsersView
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'problems' && (
            <ProblemReportsView db={db} user={currentUser} onSaveDb={handleSaveDb} onNotify={notify} />
          )}

          {currentView === 'roles' && (
            <RolesView
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'audit' && (
            <AuditView
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'appearance' && (
            <AppearanceView
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
              onNotify={notify}
              onThemeChange={handleThemeChange}
              onOpenInvoiceDesigner={() => setCurrentView('invlayout')}
            />
          )}
        </div>
        )}
      </main>

      {/* Maritime Document Print Preview Modal */}
      <PrintModal
        isOpen={!!printDoc}
        onClose={() => setPrintDoc(null)}
        title={printDoc?.title || 'Document Preview'}
      >
        {printDoc?.content}
      </PrintModal>
    </div>
  );
}
