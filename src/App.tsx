import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { LoadingOverlay } from './components/ui/LoadingOverlay';
import { Lock } from 'lucide-react';
import { getFirstAccessibleModule } from './utils/permissions';
import { useEnterNavigation } from './hooks/useEnterNavigation';
import { useGlobalEscBack } from './hooks/useEscBack';

// Public Pages (eagerly loaded for instant first paint)
import { LandingPage } from './pages/landing/LandingPage';
import { AboutPage } from './pages/landing/AboutPage';

// Lazy-loaded Auth & ERP Modules (split out of initial landing bundle)
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const PurchaseOrdersPage = lazy(() => import('./pages/purchaseOrders/PurchaseOrdersPage').then((m) => ({ default: m.PurchaseOrdersPage })));
const SamplePoPage = lazy(() => import('./pages/sampleProcess/SamplePoPage').then((m) => ({ default: m.SamplePoPage })));
const SampleOutwardPage = lazy(() => import('./pages/sampleProcess/SampleOutwardPage').then((m) => ({ default: m.SampleOutwardPage })));
const SampleStatementPage = lazy(() => import('./pages/sampleProcess/SampleStatementPage').then((m) => ({ default: m.SampleStatementPage })));
const SampleInvoicePage = lazy(() => import('./pages/sampleProcess/SampleInvoicePage').then((m) => ({ default: m.SampleInvoicePage })));
const InwardPage = lazy(() => import('./pages/inward/InwardPage').then((m) => ({ default: m.InwardPage })));
const OutwardPage = lazy(() => import('./pages/outward/OutwardPage').then((m) => ({ default: m.OutwardPage })));
const StatementPage = lazy(() => import('./pages/statement/StatementPage').then((m) => ({ default: m.StatementPage })));
const InvoicesPage = lazy(() => import('./pages/invoices/InvoicesPage').then((m) => ({ default: m.InvoicesPage })));
const ChemicalEntryPage = lazy(() => import('./pages/chemicalEntry/ChemicalEntryPage').then((m) => ({ default: m.ChemicalEntryPage })));
const ChemicalRecipePage = lazy(() => import('./pages/chemicalRecipe/ChemicalRecipePage').then((m) => ({ default: m.ChemicalRecipePage })));
const RawWoodUsagePage = lazy(() => import('./pages/rawWood/RawWoodUsagePage').then((m) => ({ default: m.RawWoodUsagePage })));
const WarehousePage = lazy(() => import('./pages/warehouse/WarehousePage').then((m) => ({ default: m.WarehousePage })));
const AttendancePage = lazy(() => import('./pages/attendance/AttendancePage').then((m) => ({ default: m.AttendancePage })));
const VendorMasterPage = lazy(() => import('./pages/masters/VendorMasterPage').then((m) => ({ default: m.VendorMasterPage })));
const ItemMasterPage = lazy(() => import('./pages/masters/ItemMasterPage').then((m) => ({ default: m.ItemMasterPage })));
const UsersPage = lazy(() => import('./pages/users/UsersPage').then((m) => ({ default: m.UsersPage })));
const EmployeeMasterPage = lazy(() => import('./pages/employees/EmployeeMasterPage').then((m) => ({ default: m.EmployeeMasterPage })));
const SalarySheetPage = lazy(() => import('./pages/salary/SalarySheetPage').then((m) => ({ default: m.SalarySheetPage })));
const EBMonitoringPage = lazy(() => import('./pages/ebMonitoring/EBMonitoringPage').then((m) => ({ default: m.EBMonitoringPage })));
const VehicleMasterPage = lazy(() => import('./pages/transportation/VehicleMasterPage').then((m) => ({ default: m.VehicleMasterPage })));
const MiscellaneousPage = lazy(() => import('./pages/miscellaneous/MiscellaneousPage').then((m) => ({ default: m.MiscellaneousPage })));
const GeneralSettingsPage = lazy(() => import('./pages/settings/GeneralSettingsPage').then((m) => ({ default: m.GeneralSettingsPage })));

// Initial Mock Data
import {
  INITIAL_POS,
  INITIAL_VENDORS,
  INITIAL_INWARDS,
  INITIAL_OUTWARDS,
  INITIAL_INVENTORY,
  INITIAL_CHEMICAL_ENTRIES,
  INITIAL_EMPLOYEES,
  INITIAL_EB_ENTRIES,
  INITIAL_TRANSPORT
} from './services/mockData';

import { PurchaseOrder } from './types/po';
import { InwardEntry, OutwardEntry } from './types/inwardOutward';
import { Invoice } from './types/invoice';
import { InventoryItem, ChemicalEntry } from './types/stock';
import { Vendor } from './types/vendor';
import { StatementService } from './services/statementService';
import { POService } from './services/poService';
import { VendorService } from './services/vendorService';
import { InwardService } from './services/inwardService';
import { OutwardService } from './services/outwardService';
import { InvoiceService } from './services/invoiceService';

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  dashboard: { title: 'Executive Dashboard', subtitle: 'Overview of operational trends, PO balances, and quick actions' },
  po: { title: 'Purchase Orders (PO)', subtitle: 'Customer work order creation & style/colour line specifications' },
  'sample-po': { title: 'Sample PO / Inward', subtitle: 'Sample process work orders, style specifications, wash types, and line items' },
  sample: { title: 'Sample PO / Inward', subtitle: 'Sample process work orders, style specifications, wash types, and line items' },
  'sample-outward': { title: 'Sample Outward', subtitle: 'Outbound sample dispatches, challan delivery tracking, and inward balance updates' },
  'sample-statement': { title: 'Sample Statement', subtitle: 'Sample PO / Inward vs Outward reconciliation ledger & balance summary' },
  'sample-invoice': { title: 'Sample Invoice', subtitle: 'Sample inward & outward reconciliation, GST billing, and tax invoice generation' },
  inward: { title: 'Inward Receipt Entry', subtitle: 'Record incoming customer fabric batches against POs' },
  outward: { title: 'Outward Dispatch Entry', subtitle: 'Record finished processed goods dispatched to customers' },
  statement: { title: 'Inward vs Outward Reconciliation Statement', subtitle: 'Colour-wise balance ledger & invoice approval' },
  invoices: { title: 'Tax Invoices', subtitle: 'GST invoice generation, billing, and PDF printouts' },
  chemical: { title: 'Process Entry', subtitle: 'Shopfloor chemical recipe consumption, washing & drying batches' },
  'chemical-recipe': { title: 'Chemical Recipe', subtitle: 'Define textile processing chemical recipes per PO colour line with automatic per-1-unit conversion' },
  'raw-wood': { title: 'Raw Wood Usage', subtitle: 'Boiler steam generation fuel tracking, drafts, and firewood consumption' },
  warehouse: { title: 'Warehouse Management', subtitle: 'Raw material inventory · Inward receipts · Stock monitoring' },
  purchases: { title: 'Raw Material Purchase', subtitle: 'Supplier deliveries and raw material purchases linked to warehouse inventory' },
  attendance: { title: 'Employee Attendance', subtitle: 'Shift attendance and overtime hours' },
  salary: { title: 'Employee Salary', subtitle: 'Salary calculation and payment status' },
  employees: { title: 'Employee Master', subtitle: 'Manage employee directory, wages, documents, and roles' },
  eb: { title: 'EB Monitoring', subtitle: 'Daily meter readings, unit consumption (kW), and power cost tracking' },
  transport: { title: 'Transportation', subtitle: 'Fleet vehicle master, trip dispatches, and freight management' },
  miscellaneous: { title: 'Misc. Spending & Credits', subtitle: 'Track miscellaneous expenses and credits with user & timestamp audit' },
  vendors: { title: 'Vendor Directory Master', subtitle: 'Directory of customers, suppliers, and subcontractors' },
  items: { title: 'Item & Chemical Master', subtitle: 'Catalog of chemicals, firewood, and packaging materials' },
  users: { title: 'User Management', subtitle: 'Manage system access, roles, and profiles' },
  settings: { title: 'General Settings', subtitle: 'Global configurations, colour master catalogue, and operational rules' }
};

interface ErpLayoutProps {
  pos: PurchaseOrder[];
  vendors: Vendor[];
  inwards: InwardEntry[];
  outwards: OutwardEntry[];
  invoices: Invoice[];
  inventory: InventoryItem[];
  chemicalEntries: ChemicalEntry[];
  employees: any[];
  ebEntries: any[];
  transportExpenses: any[];
  approvedPoLineIds: string[];
  invoicedPoLineIds: string[];
  onAddPo: (po: PurchaseOrder) => void;
  onUpdatePo?: (po: PurchaseOrder) => void;
  onAddInward: (inward: InwardEntry) => void;
  onUpdateInward?: (inward: InwardEntry) => void;
  onAddOutward: (outward: OutwardEntry) => void;
  onUpdateOutward?: (outward: OutwardEntry) => void;
  onApproveForInvoice: (id: string) => void;
  onAddInvoice: (inv: Invoice) => void;
  onUpdateInvoice?: (inv: Invoice) => void;
  onAddChemicalEntry: (entry: ChemicalEntry) => void;
  onAddVendor: (v: Vendor) => void;
  onAddItem: (item: InventoryItem) => void;
  onModuleActive?: (moduleId: string) => void;
}

const ErpLayout: React.FC<ErpLayoutProps> = (props) => {
  const { moduleId = 'dashboard' } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin, canView } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    setIsMobileMenuOpen(false);
    props.onModuleActive?.(moduleId);
  }, [moduleId, props.onModuleActive]);

  // If not logged in and trying to access ERP, redirect to login
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Check if current user has permission to view this module (Dashboard requires explicit access even for Admin)
  const hasAccess = moduleId === 'dashboard' ? canView('dashboard') : (isAdmin || canView(moduleId));

  if (!hasAccess) {
    const fallbackModule = getFirstAccessibleModule(user);
    if (fallbackModule && fallbackModule !== moduleId && canView(fallbackModule)) {
      return <Navigate to={`/erp/${fallbackModule}`} replace />;
    }
    return (
      <div className="flex h-screen bg-slate-50 font-sans items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Module Access Restricted</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Your account ({user.email}) does not have permission to access the <strong>{pageTitles[moduleId]?.title || moduleId}</strong> module.
          </p>
          <div className="pt-2">
            <button
              onClick={() => {
                const fallback = getFirstAccessibleModule(user);
                navigate(`/erp/${fallback}`);
              }}
              className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold hover:bg-slate-800 transition"
            >
              Go to Permitted Module
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeTitle = pageTitles[moduleId] || { title: 'Perla ERP', subtitle: 'Textiles Processing Platform' };

  return (
    <div className="flex h-[100dvh] bg-slate-50 font-sans overflow-hidden">
      <Sidebar
        activeTab={moduleId}
        onSelectTab={(tabId) => navigate(`/erp/${tabId}`)}
        onGoToLogin={() => navigate('/login')}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0 h-[100dvh]">
        <Header
          title={activeTitle.title}
          subtitle={activeTitle.subtitle}
          onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        />
        <main className="flex-1 overflow-y-auto bg-[#F8F9FA]">
          <div className="max-w-7xl mx-auto p-3 sm:p-4 md:p-6 lg:p-8">
            <Suspense fallback={<LoadingOverlay isOpen={true} title="Loading module..." />}>
              {moduleId === 'dashboard' && (
              <DashboardPage
                pos={props.pos}
                inventory={props.inventory}
                invoices={props.invoices}
                vendors={props.vendors}
                onUpdateInvoice={props.onUpdateInvoice}
                onNavigate={(tabId) => navigate(`/erp/${tabId}`)}
              />
            )}
            {moduleId === 'po' && <PurchaseOrdersPage pos={props.pos} vendors={props.vendors} inwards={props.inwards} outwards={props.outwards} onAddPo={props.onAddPo} onUpdatePo={props.onUpdatePo} />}
            {(moduleId === 'sample-po' || moduleId === 'sample') && <SamplePoPage vendors={props.vendors} />}
            {moduleId === 'sample-outward' && <SampleOutwardPage vendors={props.vendors} />}
            {moduleId === 'sample-statement' && <SampleStatementPage vendors={props.vendors} />}
            {moduleId === 'sample-invoice' && <SampleInvoicePage vendors={props.vendors} />}
            {moduleId === 'inward' && <InwardPage pos={props.pos} inwards={props.inwards} vendors={props.vendors} onAddInward={props.onAddInward} onUpdateInward={props.onUpdateInward} />}
            {moduleId === 'outward' && <OutwardPage pos={props.pos} inwards={props.inwards} outwards={props.outwards} vendors={props.vendors} onAddOutward={props.onAddOutward} onUpdateOutward={props.onUpdateOutward} />}
            {moduleId === 'statement' && (
              <StatementPage
                pos={props.pos}
                inwards={props.inwards}
                outwards={props.outwards}
                vendors={props.vendors}
                approvedPoLineIds={props.approvedPoLineIds}
                invoicedPoLineIds={props.invoicedPoLineIds}
                onApproveForInvoice={props.onApproveForInvoice}
              />
            )}
            {moduleId === 'invoices' && (
              <InvoicesPage
                invoices={props.invoices}
                pos={props.pos}
                vendors={props.vendors}
                approvedPoLineIds={props.approvedPoLineIds}
                onAddInvoice={props.onAddInvoice}
                onUpdateInvoice={props.onUpdateInvoice}
              />
            )}
            {moduleId === 'chemical' && <ChemicalEntryPage moduleMode="chemical" />}
            {moduleId === 'chemical-recipe' && <ChemicalRecipePage />}
            {moduleId === 'raw-wood' && <RawWoodUsagePage />}
            {moduleId === 'warehouse' && <WarehousePage initialTab="overview" />}
            {moduleId === 'purchases' && <WarehousePage initialTab="purchases" />}
            {moduleId === 'employees' && <EmployeeMasterPage />}
            {moduleId === 'attendance' && <AttendancePage employees={props.employees} />}
            {moduleId === 'salary' && <SalarySheetPage />}
            {moduleId === 'eb' && <EBMonitoringPage />}
            {moduleId === 'transport' && <VehicleMasterPage />}
            {moduleId === 'miscellaneous' && <MiscellaneousPage />}
            {moduleId === 'vendors' && <VendorMasterPage />}
            {moduleId === 'items' && <ItemMasterPage />}
            {moduleId === 'users' && <UsersPage />}
            {moduleId === 'settings' && <GeneralSettingsPage />}
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
};

function loadCache<T>(key: string): T[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch {}
  return [];
}

const AppContent: React.FC = () => {
  const { user, isDemoMode } = useAuth();
  const navigate = useNavigate();

  // Enable global Enter key navigation across all ERP forms
  useEnterNavigation();

  // Enable global Esc key navigation across all ERP back buttons
  useGlobalEscBack();
  
  // Application Operational Data State - Loads instantly from local cache on first frame, then syncs from Firestore
  const [pos, setPos] = useState<PurchaseOrder[]>(() => isDemoMode ? [] : loadCache<PurchaseOrder>('perla_erp_purchase_orders'));
  const [vendors, setVendors] = useState<Vendor[]>(() => isDemoMode ? [] : loadCache<Vendor>('perla_demo_vendors_v1'));
  const [inwards, setInwards] = useState<InwardEntry[]>(() => isDemoMode ? [] : loadCache<InwardEntry>('perla_inward_entries_data'));
  const [outwards, setOutwards] = useState<OutwardEntry[]>(() => isDemoMode ? [] : loadCache<OutwardEntry>('perla_outward_entries_data'));
  const [invoices, setInvoices] = useState<Invoice[]>(() => isDemoMode ? [] : loadCache<Invoice>('perla_invoices_data'));
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [chemicalEntries, setChemicalEntries] = useState<ChemicalEntry[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [ebEntries, setEbEntries] = useState<any[]>([]);
  const [transportExpenses, setTransportExpenses] = useState<any[]>([]);

  // Reconciliation approvals & invoice state tracker
  const [approvedPoLineIds, setApprovedPoLineIds] = useState<string[]>([]);
  const [invoicedPoLineIds, setInvoicedPoLineIds] = useState<string[]>([]);

  const loadedSlicesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    loadedSlicesRef.current.clear();
    if (!user) return;

    if (isDemoMode) {
      setPos(INITIAL_POS);
      setVendors(INITIAL_VENDORS);
      setInwards(INITIAL_INWARDS);
      setOutwards(INITIAL_OUTWARDS);
      setInventory(INITIAL_INVENTORY);
      setChemicalEntries(INITIAL_CHEMICAL_ENTRIES);
      setEmployees(INITIAL_EMPLOYEES);
      setEbEntries(INITIAL_EB_ENTRIES);
      setTransportExpenses(INITIAL_TRANSPORT);
      setApprovedPoLineIds(['pol-1']);
    }
  }, [user, isDemoMode]);

  const ensureSlicesForModule = useCallback(
    (moduleId: string) => {
      if (!user || isDemoMode) return;

      const moduleSliceMap: Record<string, string[]> = {
        po: ['pos', 'vendors', 'inwards', 'outwards'],
        inward: ['pos', 'inwards', 'vendors'],
        outward: ['pos', 'inwards', 'outwards', 'vendors'],
        statement: ['pos', 'inwards', 'outwards', 'vendors', 'approvals'],
        invoices: ['invoices', 'pos', 'vendors', 'approvals'],
        'sample-po': ['vendors'],
        sample: ['vendors'],
        'sample-outward': ['vendors'],
        'sample-statement': ['vendors'],
        'sample-invoice': ['vendors']
      };

      const needed = moduleSliceMap[moduleId] || [];
      const toFetch = needed.filter((slice) => !loadedSlicesRef.current.has(slice));
      if (toFetch.length === 0) return;

      toFetch.forEach((slice) => loadedSlicesRef.current.add(slice));

      const tasks: Promise<unknown>[] = [];
      if (toFetch.includes('pos')) {
        tasks.push(POService.getPurchaseOrders({}, { page: 1, pageSize: 500 }, false).then((res) => setPos(res.pos || [])));
      }
      if (toFetch.includes('vendors')) {
        tasks.push(VendorService.getVendors({}, { page: 1, pageSize: 500 }, false).then((res) => setVendors(res.vendors || [])));
      }
      if (toFetch.includes('inwards')) {
        tasks.push(InwardService.getInwardEntries({}, { page: 1, pageSize: 500 }, false).then((res) => setInwards(res.inwards || [])));
      }
      if (toFetch.includes('outwards')) {
        tasks.push(OutwardService.getOutwardEntries({}, { page: 1, pageSize: 500 }, false).then((res) => setOutwards(res.outwards || [])));
      }
      if (toFetch.includes('invoices')) {
        tasks.push(InvoiceService.getInvoices({}, { page: 1, pageSize: 500 }, false).then((res) => setInvoices(res.invoices || [])));
      }
      if (toFetch.includes('approvals')) {
        tasks.push(StatementService.getApprovedPoLineIds(false).then((ids) => setApprovedPoLineIds(ids || [])));
      }

      Promise.allSettled(tasks).catch((err) => {
        console.warn('On-demand module sync error:', err);
      });
    },
    [user, isDemoMode]
  );

  // Callbacks for operational data
  const handleAddPo = (newPo: PurchaseOrder) => setPos((prev) => [newPo, ...prev]);
  const handleUpdatePo = (updatedPo: PurchaseOrder) => {
    setPos((prev) => {
      const idx = prev.findIndex(
        (p) =>
          p.id === updatedPo.id ||
          p.poId === updatedPo.id ||
          (updatedPo.poNumber && p.poNumber === updatedPo.poNumber)
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updatedPo;
        return copy;
      }
      return [updatedPo, ...prev];
    });
  };

  const handleAddInward = (newInward: InwardEntry) => setInwards((prev) => [newInward, ...prev]);
  const handleUpdateInward = (updatedInward: InwardEntry) => {
    setInwards((prev) => {
      const idx = prev.findIndex(
        (i) =>
          i.id === updatedInward.id ||
          i.inwardId === updatedInward.id ||
          (updatedInward.inwardNo && i.inwardNo === updatedInward.inwardNo)
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updatedInward;
        return copy;
      }
      return [updatedInward, ...prev];
    });
  };

  const handleAddOutward = (newOutward: OutwardEntry) => setOutwards((prev) => [newOutward, ...prev]);
  const handleUpdateOutward = (updatedOutward: OutwardEntry) => {
    setOutwards((prev) => {
      const idx = prev.findIndex(
        (o) =>
          o.id === updatedOutward.id ||
          o.outwardId === updatedOutward.id ||
          (updatedOutward.outwardNo && o.outwardNo === updatedOutward.outwardNo)
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updatedOutward;
        return copy;
      }
      return [updatedOutward, ...prev];
    });
  };

  const handleApproveForInvoice = (poLineId: string) => {
    if (!approvedPoLineIds.includes(poLineId)) {
      setApprovedPoLineIds((prev) => [...prev, poLineId]);
    }
  };
  const handleAddInvoice = (newInvoice: Invoice) => {
    setInvoices((prev) => [
      newInvoice,
      ...prev.filter(
        (i) => i.id !== newInvoice.id && i.invoiceNo !== newInvoice.invoiceNo
      )
    ]);
    newInvoice.lines.forEach((l) => {
      if (!invoicedPoLineIds.includes(l.sourcePoLineId)) {
        setInvoicedPoLineIds((prev) => [...prev, l.sourcePoLineId]);
      }
      StatementService.markApprovalAsInvoiced(
        l.sourcePoLineId,
        newInvoice.id,
        newInvoice.invoiceNo,
        newInvoice.invoiceDate,
        isDemoMode
      ).catch((err) => console.error('Failed to mark approval as invoiced:', err));
    });
  };

  const handleUpdateInvoice = (updatedInvoice: Invoice) => {
    setInvoices((prev) =>
      prev.map((i) =>
        i.id === updatedInvoice.id || i.invoiceNo === updatedInvoice.invoiceNo
          ? updatedInvoice
          : i
      )
    );
  };
  const handleAddChemicalEntry = (entry: ChemicalEntry) => setChemicalEntries((prev) => [entry, ...prev]);
  const handleAddVendor = (v: Vendor) => setVendors((prev) => [v, ...prev]);
  const handleAddItem = (item: InventoryItem) => setInventory((prev) => [item, ...prev]);

  return (
    <Routes>
      <Route 
        path="/" 
        element={
          <LandingPage 
            isLoggedIn={!!user} 
            onNavigateErp={() => navigate(`/erp/${getFirstAccessibleModule(user)}`)} 
            onOpenLogin={() => navigate('/login')} 
          />
        } 
      />

      <Route 
        path="/about" 
        element={
          <AboutPage 
            isLoggedIn={!!user} 
            onNavigateErp={() => navigate(`/erp/${getFirstAccessibleModule(user)}`)} 
            onOpenLogin={() => navigate('/login')} 
          />
        } 
      />
      
      <Route 
        path="/login" 
        element={
          <Suspense fallback={<LoadingOverlay isOpen={true} title="Loading login..." />}>
            <LoginPage />
          </Suspense>
        } 
      />
      
      <Route path="/erp" element={<Navigate to={`/erp/${getFirstAccessibleModule(user)}`} replace />} />
      
      <Route 
        path="/erp/:moduleId" 
        element={
          <ErpLayout 
            pos={pos}
            vendors={vendors}
            inwards={inwards}
            outwards={outwards}
            invoices={invoices}
            inventory={inventory}
            chemicalEntries={chemicalEntries}
            employees={employees}
            ebEntries={ebEntries}
            transportExpenses={transportExpenses}
            approvedPoLineIds={approvedPoLineIds}
            invoicedPoLineIds={invoicedPoLineIds}
            onAddPo={handleAddPo}
            onUpdatePo={handleUpdatePo}
            onAddInward={handleAddInward}
            onUpdateInward={handleUpdateInward}
            onAddOutward={handleAddOutward}
            onUpdateOutward={handleUpdateOutward}
            onApproveForInvoice={handleApproveForInvoice}
            onAddInvoice={handleAddInvoice}
            onUpdateInvoice={handleUpdateInvoice}
            onAddChemicalEntry={handleAddChemicalEntry}
            onAddVendor={handleAddVendor}
            onAddItem={handleAddItem}
            onModuleActive={ensureSlicesForModule}
          />
        } 
      />
      
      {/* Fallback to home */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}
