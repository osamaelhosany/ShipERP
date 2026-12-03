import React, { useState, useEffect } from 'react';
import { ShipERPDatabase, User, Booking, BillOfLading, Invoice } from './types/erp';
import { loadDatabase, saveDatabase, subscribeToDb } from './services/db';

// Navigation & Layout
import { Header } from './components/Header';
import { Sidebar, ViewKey } from './components/Sidebar';
import { LoginScreen } from './components/LoginScreen';
import { PrintModal } from './components/PrintModal';

// Document Print Components
import { BillOfLadingDoc, InvoiceDoc } from './components/documents/MaritimeDocuments';
import { BookingConfirmationDoc, ManifestDoc } from './components/documents/AdditionalDocs';

// Views
import { DashboardView } from './views/DashboardView';
import { BookingsView } from './views/BookingsView';
import { BlsView } from './views/BlsView';
import { ManifestView } from './views/ManifestView';
import { AcidView } from './views/AcidView';
import { InvoicesView } from './views/InvoicesView';
import { StatementsView } from './views/StatementsView';
import { AccountingView } from './views/AccountingView';
import { 
  ReferencesView, RefReportView, UcrView, StorageView, FeesView 
} from './views/OperationsViews';
import { 
  CostsView, RatesView, InvLayoutView 
} from './views/FinanceExtraViews';
import { 
  ClientsView, VendorsView, HrView, MastersView 
} from './views/EntityViews';
import { 
  CompanyView, BranchesView, UsersView, AuditView, AppearanceView 
} from './views/AdminViews';

export default function App() {
  const [db, setDb] = useState<ShipERPDatabase | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentView, setCurrentView] = useState<ViewKey>('dashboard');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [currentTheme, setCurrentTheme] = useState<string>('ocean');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Print modal state
  const [printDoc, setPrintDoc] = useState<{
    title: string;
    content: React.ReactNode;
  } | null>(null);

  // Load database on mount
  useEffect(() => {
    let isMounted = true;
    loadDatabase().then((initialDb) => {
      if (isMounted) {
        setDb(initialDb);
        const rawTheme = localStorage.getItem('shiperp.theme') || initialDb.users[0]?.prefs?.theme || 'ocean';
        const savedTheme = rawTheme === 'harbor' ? 'harbor' : 'ocean';
        setCurrentTheme(savedTheme);
        localStorage.setItem('shiperp.theme', savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);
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
    setDb(newDb);
    saveDatabase(newDb);
  };

  const handleThemeChange = (themeKey: string) => {
    const nextTheme = themeKey === 'harbor' ? 'harbor' : 'ocean';
    setCurrentTheme(nextTheme);
    localStorage.setItem('shiperp.theme', nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
  };

  const handleSignOut = () => {
    setCurrentUser(null);
    //notify('Signed out successfully.');
  };

  const handleNavigateToFee = (type: 'booking' | 'bl' | 'manifest' | 'cancel', id: string) => {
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
        <BookingConfirmationDoc
          booking={booking}
          bl={bl}
          brand={db.brand}
          branch={branch}
        />
      ),
    });
  };

  const handlePrintBl = (bl: BillOfLading, mode?: 'copy' | 'normal', copyNo?: number) => {
    if (!db) return;
    const branch = db.branches.find((b) => b.id === bl.branch_id);
    const ucr = db.ucrs?.find((u) => u.id === bl.ucr_id)?.no;
    setPrintDoc({
      title: `Bill of Lading — ${bl.no} ${mode === 'copy' ? `(Copy #${copyNo || 1})` : ''}`,
      content: (
        <BillOfLadingDoc
          bl={bl}
          brand={db.brand}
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
      title: `Commercial Tax Invoice — ${inv.no}`,
      content: (
        <InvoiceDoc
          invoice={inv}
          booking={booking}
          brand={db.brand}
          tpl={db.tpl}
        />
      ),
    });
  };

  const handlePrintManifest = (voyageKey: string, isDg: boolean) => {
    if (!db) return;
    const [vessel, voyNo] = voyageKey.split(' / ');
    const voyageBls = db.bls.filter(
      (b) =>
        b.vessel === vessel &&
        b.voyage_no === voyNo &&
        (b.status === 'issued' || b.status === 'released')
    );
    const pol = voyageBls[0]?.pol || 'EGALY Alexandria';
    const pod = voyageBls[0]?.pod || 'ITGOA Genoa';

    setPrintDoc({
      title: `${isDg ? 'Dangerous Goods' : 'Sea Cargo'} Manifest — ${voyageKey}`,
      content: (
        <ManifestDoc
          voyageKey={voyageKey}
          bls={voyageBls}
          isDgOnly={isDg}
          brand={db.brand}
        />
      ),
    });
  };

  const handlePrintStatement = (docElement: React.ReactNode) => {
    setPrintDoc({
      title: 'Statement of Account',
      content: docElement,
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
        currentTheme={currentTheme}
        onThemeChange={handleThemeChange}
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
    acids: (db.acids || []).filter((a) => a.status === 'requested' || a.status === 'issued').length,
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[var(--bg)] text-[var(--ink)]">
      {/* Toast banner */}
      {toastMessage && (
        <div id="toast" className="shadow-lg border border-[var(--ln)]">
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
      <main className="flex-1 min-w-0 p-4 md:p-6 overflow-y-auto max-h-screen">
        {/* Header Bar */}
        <Header
          title={currentView.toUpperCase()}
          user={currentUser}
          branches={db.branches}
          selectedBranch={selectedBranch}
          onBranchChange={setSelectedBranch}
          currentTheme={currentTheme}
          onThemeChange={handleThemeChange}
          onSignOut={handleSignOut}
        />

        {/* View Router */}
        <div>
          {currentView === 'dashboard' && (
            <DashboardView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onNavigate={setCurrentView}
            />
          )}

          {currentView === 'bookings' && (
            <BookingsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onPrintBooking={handlePrintBooking}
              onNavigateToFee={handleNavigateToFee}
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
            />
          )}

          {currentView === 'acid' && (
            <AcidView
              db={db}
              user={currentUser}
              onSaveDb={handleSaveDb}
              onShowDetailsSheet={(acid) => {
                //notify(`Viewing Nafeza customs details for ACID: ${acid.acid}`);
              }}
            />
          )}

          {currentView === 'invoices' && (
            <InvoicesView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onPrintInvoice={handlePrintInvoice}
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

          {currentView === 'ucr' && (
            <UcrView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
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
            <InvLayoutView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'clients' && (
            <ClientsView
              db={db}
              user={currentUser}
              selectedBranch={selectedBranch}
              onSaveDb={handleSaveDb}
              onNotify={notify}
            />
          )}

          {currentView === 'vendors' && (
            <VendorsView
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
            />
          )}
        </div>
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
