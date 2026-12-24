export type UserRole = 'Admin' | 'Manager' | 'Supervisor' | string;

export type ModuleId =
  | 'dashboard'
  | 'module-dashboards'
  | 'po'
  | 'sample-po'
  | 'sample-outward'
  | 'sample-statement'
  | 'sample-invoice'
  | 'inward'
  | 'outward'
  | 'statement'
  | 'invoices'
  | 'chemical'
  | 'chemical-recipe'
  | 'raw-wood'
  | 'warehouse'
  | 'purchases'
  | 'employees'
  | 'attendance'
  | 'salary'
  | 'eb'
  | 'transport'
  | 'miscellaneous'
  | 'vendors'
  | 'items'
  | 'users'
  | 'settings';

export interface ModulePermission {
  view: boolean;
  edit: boolean;
  delete: boolean;
}

export type ModulePermissionsMap = Record<string, ModulePermission>;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  designation?: string;
  active: boolean;
  permittedModules: string[];
  permissions?: ModulePermissionsMap;
  createdAt: string;
}
