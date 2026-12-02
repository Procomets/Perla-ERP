export type MiscEntryType = 'expense' | 'credit';

export const MISC_EXPENSE_CATEGORIES = [
  'General',
  'Office & Admin',
  'Repairs & Upkeep',
  'Staff Welfare',
  'Consumables',
  'Factory Utilities',
  'Government & Statutory',
  'Other'
] as const;

export type MiscExpenseCategory = (typeof MISC_EXPENSE_CATEGORIES)[number] | string;

export interface MiscEntryRecord {
  id: string;
  entryNumber: string;
  date: string;
  description: string;
  category?: MiscExpenseCategory;
  entryType: MiscEntryType;
  amount: number;
  enteredByUid: string;
  enteredByName: string;
  enteredByEmail?: string;
  createdAt: string;
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt: string;
}

export interface CreateMiscEntryPayload {
  date: string;
  description: string;
  category?: MiscExpenseCategory;
  entryType: MiscEntryType;
  amount: number;
}

export interface UpdateMiscEntryPayload {
  date?: string;
  description?: string;
  category?: MiscExpenseCategory;
  entryType?: MiscEntryType;
  amount?: number;
}

export interface MiscFilterOptions {
  search?: string;
  entryType?: 'all' | MiscEntryType;
  category?: string;
  startDate?: string;
  endDate?: string;
}
