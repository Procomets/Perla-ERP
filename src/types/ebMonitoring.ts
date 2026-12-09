export interface EBReadingRecord {
  id: string;
  readingNumber: string; // e.g. "EB-2026-0001"
  date: string; // YYYY-MM-DD
  unitType?: 'NTP' | 'PTP'; // Unit / Plant selection
  openingReading: number; // in kWh
  openingTime: string; // e.g. "06:00"
  closingReading: number; // in kWh
  closingTime: string; // e.g. "22:00"
  mf?: number; // Multiplying Factor used for totalUnits
  totalUnits: number; // (closingReading - openingReading) * mf in kWh
  spendingAmountPerUnit: number; // Spending amount per unit in ₹
  totalCost: number; // totalUnits * spendingAmountPerUnit in ₹
  readingTakenBy: string; // Person name
  remarks?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateEBReadingPayload {
  date: string;
  unitType?: 'NTP' | 'PTP';
  openingReading: number;
  openingTime: string;
  closingReading: number;
  closingTime: string;
  mf?: number;
  spendingAmountPerUnit: number;
  readingTakenBy: string;
  remarks?: string;
}

export interface UpdateEBReadingPayload extends Partial<CreateEBReadingPayload> {}

export interface EBReadingFilterOptions {
  search?: string;
  startDate?: string;
  endDate?: string;
  unitType?: 'NTP' | 'PTP';
}

export interface EBSettings {
  unitPrice: number; // Spending amount per unit in ₹ / kWh
  mf?: number; // Multiplying Factor (Admin Only, stored in General Settings)
  updatedAt?: string;
  updatedBy?: string;
  updatedByName?: string;
}
