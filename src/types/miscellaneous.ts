export type MiscEntryType = 'expense' | 'credit';

export interface MiscEntryRecord {
  id: string;
  entryNumber: string;
  date: string;
  description: string;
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
  entryType: MiscEntryType;
  amount: number;
}

export interface UpdateMiscEntryPayload {
  date?: string;
  description?: string;
  entryType?: MiscEntryType;
  amount?: number;
}

export interface MiscFilterOptions {
  search?: string;
  entryType?: 'all' | MiscEntryType;
  startDate?: string;
  endDate?: string;
}
