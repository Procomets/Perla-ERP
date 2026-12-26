import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  Timestamp
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { DestinationMasterEntry } from '../types/destinationMaster';
import { queryCache } from '../utils/queryCache';

export const GENERAL_SETTINGS_COLLECTION = 'generalSettings';
export const DESTINATION_MASTER_DOC_ID = 'dispatch_destination_master';
const DESTINATION_STORAGE_KEY = 'perla_dispatch_destination_master_cache';
const DESTINATION_MASTER_EVENT = 'perla_dispatch_destination_master_updated';

let memoryCache: DestinationMasterEntry[] | null = null;

export const generateDestinationId = (): string => {
  const timestamp = Date.now();
  const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `dst_${timestamp}_${randomHex}`;
};

function sortDestinationsAlphabetically(
  destinations: DestinationMasterEntry[]
): DestinationMasterEntry[] {
  return [...destinations].sort((a, b) =>
    (a.name || '').localeCompare(b.name || '', undefined, {
      numeric: true,
      sensitivity: 'base'
    })
  );
}

function normalizeDestinations(rawList: any): DestinationMasterEntry[] {
  if (!Array.isArray(rawList)) return [];
  const mapped: DestinationMasterEntry[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || '').trim();
    if (!name) continue;
    mapped.push({
      id: String(item.id || generateDestinationId()),
      name,
      address: String(item.address || '').trim(),
      createdAt: item.createdAt,
      createdBy: item.createdBy,
      updatedAt: item.updatedAt,
      updatedBy: item.updatedBy
    });
  }
  return sortDestinationsAlphabetically(mapped);
}

function getLocalDestinationCache(): DestinationMasterEntry[] {
  if (memoryCache !== null) return memoryCache;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = localStorage.getItem(DESTINATION_STORAGE_KEY);
    if (!raw) return [];
    const parsed = normalizeDestinations(JSON.parse(raw));
    memoryCache = parsed;
    return parsed;
  } catch (e) {
    console.warn('Failed to read Dispatch Destination Master local cache:', e);
    return [];
  }
}

function saveLocalDestinationCache(destinations: DestinationMasterEntry[]): void {
  const sorted = sortDestinationsAlphabetically(destinations);
  memoryCache = sorted;
  queryCache.scheduleStorageWrite(DESTINATION_STORAGE_KEY, sorted);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DESTINATION_MASTER_EVENT, { detail: sorted }));
  }
}

export class DestinationMasterService {
  private static getDocRef() {
    return doc(db, GENERAL_SETTINGS_COLLECTION, DESTINATION_MASTER_DOC_ID);
  }

  static getCache(): DestinationMasterEntry[] {
    return getLocalDestinationCache();
  }

  /**
   * Fetch all dispatch destinations from generalSettings -> dispatch_destination_master
   */
  static async getDestinations(): Promise<DestinationMasterEntry[]> {
    try {
      const snap = await getDoc(this.getDocRef());
      if (snap.exists()) {
        const data = snap.data();
        const normalized = normalizeDestinations(data?.destinations);
        saveLocalDestinationCache(normalized);
        return normalized;
      }
      return getLocalDestinationCache();
    } catch (error) {
      console.warn('Error fetching Dispatch Destination Master, falling back to cache:', error);
      return getLocalDestinationCache();
    }
  }

  /**
   * Real-time subscription to generalSettings -> dispatch_destination_master (plus same-tab updates)
   */
  static subscribeDestinations(
    callback: (destinations: DestinationMasterEntry[]) => void,
    onError?: (error: Error) => void
  ): () => void {
    callback(getLocalDestinationCache());

    const handleLocalEvent = (e: any) => {
      if (Array.isArray(e?.detail)) {
        callback(e.detail);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(DESTINATION_MASTER_EVENT, handleLocalEvent);
    }

    let unsubscribeFirestore = () => {};
    try {
      unsubscribeFirestore = onSnapshot(
        this.getDocRef(),
        (snapshot) => {
          if (snapshot.exists()) {
            const normalized = normalizeDestinations(snapshot.data()?.destinations);
            saveLocalDestinationCache(normalized);
            callback(normalized);
          } else {
            callback(getLocalDestinationCache());
          }
        },
        (error) => {
          console.warn('Dispatch Destination Master subscription warning, keeping cache:', error);
          if (onError) onError(error);
        }
      );
    } catch (err) {
      console.warn('Could not subscribe to Dispatch Destination Master:', err);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(DESTINATION_MASTER_EVENT, handleLocalEvent);
      }
      unsubscribeFirestore();
    };
  }

  /**
   * Add a new dispatch destination in generalSettings/dispatch_destination_master
   */
  static async addDestination(
    name: string,
    address: string = '',
    userId: string = 'system'
  ): Promise<DestinationMasterEntry> {
    const trimmedName = name.trim();
    const trimmedAddress = address.trim();

    if (!trimmedName) {
      throw new Error('Destination / Place Name cannot be empty.');
    }

    const existing = await this.getDestinations();
    const duplicate = existing.find(
      (d) => d.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      throw new Error(`"${duplicate.name}" already exists in Dispatch Destinations.`);
    }

    const newEntry: DestinationMasterEntry = {
      id: generateDestinationId(),
      name: trimmedName,
      address: trimmedAddress,
      createdAt: Timestamp.now(),
      createdBy: userId || 'system'
    };

    const updatedList = sortDestinationsAlphabetically([...existing, newEntry]);
    saveLocalDestinationCache(updatedList);

    try {
      await setDoc(this.getDocRef(), { destinations: updatedList }, { merge: true });
    } catch (err) {
      console.warn('Error saving Dispatch Destination Master to Firestore, stored locally:', err);
    }

    return newEntry;
  }

  /**
   * Update an existing dispatch destination's name or address notes
   */
  static async updateDestination(
    id: string,
    updates: { name?: string; address?: string },
    userId: string = 'system'
  ): Promise<DestinationMasterEntry> {
    const existing = await this.getDestinations();
    const idx = existing.findIndex((d) => d.id === id);
    if (idx === -1) {
      throw new Error('Destination record not found.');
    }

    let nextName = existing[idx].name;
    let nextAddress = existing[idx].address || '';

    if (updates.name !== undefined) {
      const trimmed = updates.name.trim();
      if (!trimmed) throw new Error('Destination / Place Name cannot be empty.');
      const duplicate = existing.some(
        (d) => d.id !== id && d.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) {
        throw new Error(`"${trimmed}" already exists in Dispatch Destinations.`);
      }
      nextName = trimmed;
    }

    if (updates.address !== undefined) {
      nextAddress = updates.address.trim();
    }

    const updatedEntry: DestinationMasterEntry = {
      ...existing[idx],
      name: nextName,
      address: nextAddress,
      updatedAt: Timestamp.now(),
      updatedBy: userId || 'system'
    };

    const nextList = sortDestinationsAlphabetically(
      existing.map((d) => (d.id === id ? updatedEntry : d))
    );
    saveLocalDestinationCache(nextList);

    try {
      await setDoc(this.getDocRef(), { destinations: nextList }, { merge: true });
    } catch (err) {
      console.warn('Error updating Dispatch Destination Master in Firestore, stored locally:', err);
    }

    return updatedEntry;
  }

  /**
   * Delete a dispatch destination from generalSettings/dispatch_destination_master
   */
  static async deleteDestination(id: string): Promise<void> {
    const existing = await this.getDestinations();
    const filtered = sortDestinationsAlphabetically(existing.filter((d) => d.id !== id));
    saveLocalDestinationCache(filtered);

    try {
      await setDoc(this.getDocRef(), { destinations: filtered }, { merge: true });
    } catch (err) {
      console.warn('Error deleting destination from Firestore, updated cache:', err);
    }
  }
}
