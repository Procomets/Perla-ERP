import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  Timestamp
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { DriverMasterEntry } from '../types/driverMaster';

export const GENERAL_SETTINGS_COLLECTION = 'generalSettings';
export const DRIVER_MASTER_DOC_ID = 'driver_master';
const DRIVER_STORAGE_KEY = 'perla_driver_master_cache';
const DRIVER_MASTER_EVENT = 'perla_driver_master_updated';

export const generateDriverId = (): string => {
  const timestamp = Date.now();
  const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `drv_${timestamp}_${randomHex}`;
};

function sortDriversAlphabetically(drivers: DriverMasterEntry[]): DriverMasterEntry[] {
  return [...drivers].sort((a, b) =>
    (a.name || '').localeCompare(b.name || '', undefined, {
      numeric: true,
      sensitivity: 'base'
    })
  );
}

function normalizeDrivers(rawList: any): DriverMasterEntry[] {
  if (!Array.isArray(rawList)) return [];
  const mapped: DriverMasterEntry[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || '').trim();
    if (!name) continue;
    mapped.push({
      id: String(item.id || generateDriverId()),
      name,
      contactNo: String(item.contactNo || '').trim(),
      createdAt: item.createdAt,
      createdBy: item.createdBy,
      updatedAt: item.updatedAt,
      updatedBy: item.updatedBy
    });
  }
  return sortDriversAlphabetically(mapped);
}

function getLocalDriverCache(): DriverMasterEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = localStorage.getItem(DRIVER_STORAGE_KEY);
    if (!raw) return [];
    return normalizeDrivers(JSON.parse(raw));
  } catch (e) {
    console.warn('Failed to read Driver Master local cache:', e);
    return [];
  }
}

function saveLocalDriverCache(drivers: DriverMasterEntry[]): void {
  const sorted = sortDriversAlphabetically(drivers);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(DRIVER_STORAGE_KEY, JSON.stringify(sorted));
      window.dispatchEvent(new CustomEvent(DRIVER_MASTER_EVENT, { detail: sorted }));
    }
  } catch (e) {
    console.warn('Failed to save Driver Master local cache:', e);
  }
}

export class DriverMasterService {
  private static getDocRef() {
    return doc(db, GENERAL_SETTINGS_COLLECTION, DRIVER_MASTER_DOC_ID);
  }

  static getCache(): DriverMasterEntry[] {
    return getLocalDriverCache();
  }

  /**
   * Fetch all drivers from generalSettings -> driver_master sorted alphabetically
   */
  static async getDrivers(): Promise<DriverMasterEntry[]> {
    try {
      const snap = await getDoc(this.getDocRef());
      if (snap.exists()) {
        const data = snap.data();
        const normalized = normalizeDrivers(data?.drivers);
        saveLocalDriverCache(normalized);
        return normalized;
      }
      return getLocalDriverCache();
    } catch (error) {
      console.warn('Error fetching Driver Master, falling back to cache:', error);
      return getLocalDriverCache();
    }
  }

  /**
   * Real-time subscription to generalSettings -> driver_master (plus same-tab updates)
   */
  static subscribeDrivers(
    callback: (drivers: DriverMasterEntry[]) => void,
    onError?: (error: Error) => void
  ): () => void {
    callback(getLocalDriverCache());

    const handleLocalEvent = (e: any) => {
      if (Array.isArray(e?.detail)) {
        callback(e.detail);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(DRIVER_MASTER_EVENT, handleLocalEvent);
    }

    let unsubscribeFirestore = () => {};
    try {
      unsubscribeFirestore = onSnapshot(
        this.getDocRef(),
        (snapshot) => {
          if (snapshot.exists()) {
            const normalized = normalizeDrivers(snapshot.data()?.drivers);
            saveLocalDriverCache(normalized);
            callback(normalized);
          } else {
            callback(getLocalDriverCache());
          }
        },
        (error) => {
          console.warn('Driver Master subscription warning, keeping cache:', error);
          if (onError) onError(error);
        }
      );
    } catch (err) {
      console.warn('Could not subscribe to Driver Master:', err);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(DRIVER_MASTER_EVENT, handleLocalEvent);
      }
      unsubscribeFirestore();
    };
  }

  /**
   * Add a new driver (stores only Driver Name & Contact No.) in generalSettings/driver_master
   */
  static async addDriver(
    name: string,
    contactNo: string = '',
    userId: string = 'system'
  ): Promise<DriverMasterEntry> {
    const trimmedName = name.trim();
    const trimmedContact = contactNo.trim();

    if (!trimmedName) {
      throw new Error('Driver Name cannot be empty.');
    }

    const existing = await this.getDrivers();
    const duplicate = existing.find(
      (d) => d.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      throw new Error(`Driver "${duplicate.name}" already exists in Driver Master.`);
    }

    const newEntry: DriverMasterEntry = {
      id: generateDriverId(),
      name: trimmedName,
      contactNo: trimmedContact,
      createdAt: Timestamp.now(),
      createdBy: userId || 'system'
    };

    const updatedList = sortDriversAlphabetically([...existing, newEntry]);
    saveLocalDriverCache(updatedList);

    try {
      await setDoc(this.getDocRef(), { drivers: updatedList }, { merge: true });
    } catch (err) {
      console.warn('Error saving Driver Master to Firestore, stored locally:', err);
    }

    return newEntry;
  }

  /**
   * Update an existing driver's name or contact number
   */
  static async updateDriver(
    id: string,
    updates: { name?: string; contactNo?: string },
    userId: string = 'system'
  ): Promise<DriverMasterEntry> {
    const existing = await this.getDrivers();
    const idx = existing.findIndex((d) => d.id === id);
    if (idx === -1) {
      throw new Error('Driver record not found.');
    }

    let nextName = existing[idx].name;
    let nextContact = existing[idx].contactNo;

    if (updates.name !== undefined) {
      const trimmed = updates.name.trim();
      if (!trimmed) throw new Error('Driver Name cannot be empty.');
      const duplicate = existing.some(
        (d) => d.id !== id && d.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) {
        throw new Error(`Driver "${trimmed}" already exists in Driver Master.`);
      }
      nextName = trimmed;
    }

    if (updates.contactNo !== undefined) {
      nextContact = updates.contactNo.trim();
    }

    const updatedEntry: DriverMasterEntry = {
      ...existing[idx],
      name: nextName,
      contactNo: nextContact,
      updatedAt: Timestamp.now(),
      updatedBy: userId || 'system'
    };

    const nextList = sortDriversAlphabetically(
      existing.map((d) => (d.id === id ? updatedEntry : d))
    );
    saveLocalDriverCache(nextList);

    try {
      await setDoc(this.getDocRef(), { drivers: nextList }, { merge: true });
    } catch (err) {
      console.warn('Error updating Driver Master in Firestore, stored locally:', err);
    }

    return updatedEntry;
  }

  /**
   * Delete a driver from generalSettings/driver_master
   */
  static async deleteDriver(id: string): Promise<void> {
    const existing = await this.getDrivers();
    const filtered = sortDriversAlphabetically(existing.filter((d) => d.id !== id));
    saveLocalDriverCache(filtered);

    try {
      await setDoc(this.getDocRef(), { drivers: filtered }, { merge: true });
    } catch (err) {
      console.warn('Error deleting driver from Firestore, updated cache:', err);
    }
  }
}
