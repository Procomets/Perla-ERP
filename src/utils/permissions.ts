import { ModuleId, ModulePermission, ModulePermissionsMap, UserProfile } from '../types/user';

export interface ModuleConfig {
  id: ModuleId;
  label: string;
  category: 'Overview' | 'Operations' | 'Sample Process' | 'Production' | 'Human Resources' | 'Expenses' | 'Masters & Settings';
  description: string;
}

export const ERP_MODULES: ModuleConfig[] = [
  { id: 'dashboard', label: 'Dashboard', category: 'Overview', description: 'Executive dashboard, KPI cards, and operational charts' },
  {
    id: 'module-dashboards',
    label: 'Module Dashboards / KPI Cards',
    category: 'Overview',
    description: 'Top summary KPI cards displayed inside ERP modules (PO, Inward, Outward, Stock, etc.)'
  },
  { id: 'po', label: 'Purchase Orders', category: 'Operations', description: 'PO creation, styles, colour lines, and customer orders' },
  { id: 'sample-po', label: 'Sample PO / Inward', category: 'Sample Process', description: 'Sample PO inward work orders, styles, wash types, and dispatch tracking' },
  { id: 'sample-outward', label: 'Sample Outward', category: 'Sample Process', description: 'Sample outward dispatches, challan tracking, and inward balance updates' },
  { id: 'sample-statement', label: 'Sample Statement', category: 'Sample Process', description: 'Sample PO inward vs outward reconciliation statement and balance tracking' },
  { id: 'sample-invoice', label: 'Sample Invoice', category: 'Sample Process', description: 'Reconcile sample inward/outward and generate sample tax invoices' },
  { id: 'inward', label: 'Inward Receipts', category: 'Operations', description: 'Incoming customer grey fabric batch tracking' },
  { id: 'outward', label: 'Outward Dispatches', category: 'Operations', description: 'Finished processed goods dispatch & delivery challans' },
  { id: 'statement', label: 'Statement & Approval', category: 'Operations', description: 'Inward vs outward fabric reconciliation ledger' },
  { id: 'invoices', label: 'Invoice Generation', category: 'Operations', description: 'GST tax invoices, billing, and official documents' },
  { id: 'chemical', label: 'Process Entry', category: 'Production', description: 'Shopfloor process stages, machine timings, and chemical consumptions' },
  { id: 'chemical-recipe', label: 'Chemical Recipe', category: 'Production', description: 'Create colour-wise chemical formulations normalized per 1 unit from batch measurements' },
  { id: 'raw-wood', label: 'Raw Wood Usage', category: 'Production', description: 'Boiler steam generation fuel tracking, drafts, and firewood consumption' },
  { id: 'warehouse', label: 'Warehouse & Stock', category: 'Production', description: 'Real-time stock ledger for chemicals, dyes, and firewood' },
  { id: 'purchases', label: 'Raw Material Purchase', category: 'Production', description: 'Supplier material deliveries and raw material purchases' },
  { id: 'employees', label: 'Employee Master', category: 'Human Resources', description: 'Worker directory, wage profiles, and documents' },
  { id: 'attendance', label: 'Attendance', category: 'Human Resources', description: 'Daily worker shifts and overtime hours tracker' },
  { id: 'salary', label: 'Salary Sheet', category: 'Human Resources', description: 'Payroll computation, advances, and payment payouts' },
  { id: 'eb', label: 'EB / Electricity Entry', category: 'Expenses', description: 'Factory utility meter logs and power cost tracking' },
  { id: 'transport', label: 'Transport Expenses', category: 'Expenses', description: 'Logistics freight expenses tied to dispatches' },
  { id: 'miscellaneous', label: 'Misc. Spending & Credits', category: 'Expenses', description: 'Miscellaneous expenses and credits with user & timestamp audit' },
  { id: 'vendors', label: 'Vendor Master', category: 'Masters & Settings', description: 'Directory of customers, mills, suppliers, and subcontractors' },
  { id: 'items', label: 'Item / Chemical Master', category: 'Masters & Settings', description: 'Chemicals, auxiliaries, dyes, and item master' },
  { id: 'users', label: 'User Management', category: 'Masters & Settings', description: 'System accessibility, designations, and permissions' },
  { id: 'settings', label: 'General Settings', category: 'Masters & Settings', description: 'Company tax settings, colours, and system defaults' }
];

export const COMMON_DESIGNATIONS = [
  'Admin',
  'Managing Director',
  'General Manager',
  'Production Manager',
  'Shift Supervisor',
  'Quality Inspector',
  'Accountant',
  'Store Keeper',
  'Data Entry Operator',
  'Other'
];

/**
 * Checks if the user is considered an Administrator (full access to everything)
 */
export const isUserAdmin = (user: UserProfile | null | undefined): boolean => {
  if (!user) return false;
  const roleLower = (user.role || '').toLowerCase();
  const designationLower = (user.designation || '').toLowerCase();
  
  if (roleLower === 'admin' || designationLower === 'admin' || designationLower === 'managing director') {
    return true;
  }
  
  if (Array.isArray(user.permittedModules) && user.permittedModules.includes('*')) {
    return true;
  }
  
  return false;
};

export const OPT_IN_ONLY_MODULES: readonly ModuleId[] = ['dashboard', 'module-dashboards'];

/**
 * Checks if user has a specific action permission for a module
 */
export const hasModulePermission = (
  user: UserProfile | null | undefined,
  moduleId: string,
  action: 'view' | 'edit' | 'delete' = 'view'
): boolean => {
  if (!user) return false;

  // If user is marked inactive, deny access
  if (user.active === false) {
    return false;
  }

  // Executive Dashboard & Module Dashboards are NEVER granted by default (even for Admin)
  if (OPT_IN_ONLY_MODULES.includes(moduleId as ModuleId)) {
    if (user.permissions && user.permissions[moduleId]) {
      const perm = user.permissions[moduleId];
      if (action === 'view') return Boolean(perm.view);
      if (action === 'edit') return Boolean(perm.edit);
      if (action === 'delete') return Boolean(perm.delete);
    }
    if (Array.isArray(user.permittedModules) && user.permittedModules.includes(moduleId)) {
      return action === 'view';
    }
    return false;
  }

  // Administrators have unrestricted access to all other modules and actions
  if (isUserAdmin(user)) {
    return true;
  }

  // Check granular permissions dictionary if present
  if (user.permissions && user.permissions[moduleId]) {
    const perm = user.permissions[moduleId];
    if (action === 'view') return Boolean(perm.view);
    if (action === 'edit') return Boolean(perm.edit);
    if (action === 'delete') return Boolean(perm.delete);
  }

  // Fallback for legacy user documents with permittedModules array
  if (Array.isArray(user.permittedModules)) {
    if (user.permittedModules.includes('*') || user.permittedModules.includes(moduleId)) {
      if (action === 'view') return true;
      // Legacy manager had edit access to operational modules
      if (action === 'edit' && user.role?.toLowerCase() === 'manager') return true;
      return false;
    }
  }

  return false;
};

/**
 * Finds the first accessible module for the given user (for redirect after login)
 */
export const getFirstAccessibleModule = (user: UserProfile | null | undefined): string => {
  if (!user) return 'po';

  for (const mod of ERP_MODULES) {
    if (mod.id === 'module-dashboards') continue;
    if (hasModulePermission(user, mod.id, 'view')) {
      return mod.id;
    }
  }

  return 'po';
};

/**
 * Creates preset permission sets for user onboarding / quick assignment
 */
export const createDefaultPermissions = (
  preset: 'admin' | 'manager' | 'supervisor' | 'accountant' | 'store_keeper' | 'view_only' | 'none'
): ModulePermissionsMap => {
  const map: ModulePermissionsMap = {};

  ERP_MODULES.forEach((mod) => {
    const isOptInOnly = OPT_IN_ONLY_MODULES.includes(mod.id);
    switch (preset) {
      case 'admin':
        map[mod.id] = isOptInOnly
          ? { view: false, edit: false, delete: false }
          : { view: true, edit: true, delete: true };
        break;

      case 'manager': {
        const isMaster = mod.id === 'users' || mod.id === 'settings';
        map[mod.id] = {
          view: !isOptInOnly,
          edit: !isMaster && !isOptInOnly,
          delete: !isMaster && (mod.id === 'po' || mod.id === 'inward' || mod.id === 'outward')
        };
        break;
      }

      case 'supervisor': {
        const isSupervisorModule = ['chemical', 'chemical-recipe', 'raw-wood', 'inward', 'outward', 'warehouse', 'attendance', 'eb'].includes(mod.id);
        map[mod.id] = {
          view: isSupervisorModule,
          edit: ['chemical', 'chemical-recipe', 'raw-wood', 'inward', 'outward', 'attendance', 'eb'].includes(mod.id),
          delete: false
        };
        break;
      }

      case 'accountant': {
        const isAccountantModule = ['statement', 'invoices', 'purchases', 'salary', 'eb', 'transport', 'miscellaneous', 'vendors'].includes(mod.id);
        map[mod.id] = {
          view: isAccountantModule,
          edit: ['statement', 'invoices', 'purchases', 'salary', 'eb', 'transport', 'miscellaneous'].includes(mod.id),
          delete: false
        };
        break;
      }

      case 'store_keeper': {
        const isStoreModule = ['warehouse', 'purchases', 'chemical', 'chemical-recipe', 'raw-wood', 'items'].includes(mod.id);
        map[mod.id] = {
          view: isStoreModule,
          edit: ['warehouse', 'purchases', 'chemical', 'chemical-recipe', 'raw-wood'].includes(mod.id),
          delete: false
        };
        break;
      }

      case 'view_only':
        map[mod.id] = {
          view: mod.id !== 'users' && mod.id !== 'settings' && !isOptInOnly,
          edit: false,
          delete: false
        };
        break;

      case 'none':
      default:
        map[mod.id] = { view: false, edit: false, delete: false };
        break;
    }
  });

  return map;
};
