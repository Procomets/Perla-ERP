/**
 * Route-chunk preloader for instant ERP sidebar navigation.
 * Pre-warms Vite lazy bundles on nav hover/focus and during browser idle time.
 */

const loadedModules = new Set<string>();

const moduleLoaders: Record<string, () => Promise<unknown>> = {
  dashboard: () => import('../pages/dashboard/DashboardPage'),
  po: () => import('../pages/purchaseOrders/PurchaseOrdersPage'),
  inward: () => import('../pages/inward/InwardPage'),
  outward: () => import('../pages/outward/OutwardPage'),
  statement: () => import('../pages/statement/StatementPage'),
  invoices: () => import('../pages/invoices/InvoicesPage'),
  'sample-po': () => import('../pages/sampleProcess/SamplePoPage'),
  'sample-outward': () => import('../pages/sampleProcess/SampleOutwardPage'),
  'sample-statement': () => import('../pages/sampleProcess/SampleStatementPage'),
  'sample-invoice': () => import('../pages/sampleProcess/SampleInvoicePage'),
  'chemical-recipe': () => import('../pages/chemicalRecipe/ChemicalRecipePage'),
  chemical: () => import('../pages/chemicalEntry/ChemicalEntryPage'),
  'raw-wood': () => import('../pages/rawWood/RawWoodUsagePage'),
  warehouse: () => import('../pages/warehouse/WarehousePage'),
  purchases: () => import('../pages/purchases/PurchasesPage'),
  employees: () => import('../pages/employees/EmployeeMasterPage'),
  attendance: () => import('../pages/attendance/AttendancePage'),
  salary: () => import('../pages/salary/SalarySheetPage'),
  eb: () => import('../pages/ebMonitoring/EBMonitoringPage'),
  transport: () => import('../pages/transportation/VehicleMasterPage'),
  miscellaneous: () => import('../pages/miscellaneous/MiscellaneousPage'),
  vendors: () => import('../pages/masters/VendorMasterPage'),
  items: () => import('../pages/masters/ItemMasterPage'),
  users: () => import('../pages/users/UsersPage'),
  settings: () => import('../pages/settings/GeneralSettingsPage')
};

export function preloadModuleChunk(moduleId: string): void {
  if (!moduleId || loadedModules.has(moduleId)) return;
  const loader = moduleLoaders[moduleId];
  if (!loader) return;
  loadedModules.add(moduleId);
  loader().catch(() => {
    loadedModules.delete(moduleId);
  });
}

let frequentPreloaded = false;

export function preloadFrequentErpChunks(): void {
  if (frequentPreloaded || typeof window === 'undefined') return;
  frequentPreloaded = true;

  const frequentIds = ['po', 'inward', 'outward', 'statement', 'invoices', 'vendors'];
  const schedule = (fn: () => void) => {
    if (typeof (window as any).requestIdleCallback === 'function') {
      (window as any).requestIdleCallback(fn, { timeout: 2500 });
    } else {
      window.setTimeout(fn, 800);
    }
  };

  schedule(() => {
    frequentIds.forEach((id) => preloadModuleChunk(id));
  });
}
