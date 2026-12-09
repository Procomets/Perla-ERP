import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  Timestamp
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { OperatorMasterEntry } from '../types/operatorMaster';

export const GENERAL_SETTINGS_COLLECTION = 'generalSettings';
export const OPERATOR_MASTER_DOC_ID = 'operator_master';
const OPERATOR_STORAGE_KEY = 'perla_operator_master_cache';
const OPERATOR_MASTER_EVENT = 'perla_operator_master_updated';

export const generateOperatorId = (): string => {
  const timestamp = Date.now();
  const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `opr_${timestamp}_${randomHex}`;
};

function sortOperatorsAlphabetically(operators: OperatorMasterEntry[]): OperatorMasterEntry[] {
  return [...operators].sort((a, b) =>
    (a.name || '').localeCompare(b.name || '', undefined, {
      numeric: true,
      sensitivity: 'base'
    })
  );
}

function normalizeOperators(rawList: any): OperatorMasterEntry[] {
  if (!Array.isArray(rawList)) return [];
  const mapped: OperatorMasterEntry[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || '').trim();
    if (!name) continue;
    mapped.push({
      id: String(item.id || generateOperatorId()),
      name,
      contactNo: String(item.contactNo || '').trim(),
      createdAt: item.createdAt,
      createdBy: item.createdBy,
      updatedAt: item.updatedAt,
      updatedBy: item.updatedBy
    });
  }
  return sortOperatorsAlphabetically(mapped);
}

function getLocalOperatorCache(): OperatorMasterEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = localStorage.getItem(OPERATOR_STORAGE_KEY);
    if (!raw) return [];
    return normalizeOperators(JSON.parse(raw));
  } catch (e) {
    console.warn('Failed to read Operator Master local cache:', e);
    return [];
  }
}

function saveLocalOperatorCache(operators: OperatorMasterEntry[]): void {
  const sorted = sortOperatorsAlphabetically(operators);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(OPERATOR_STORAGE_KEY, JSON.stringify(sorted));
      window.dispatchEvent(new CustomEvent(OPERATOR_MASTER_EVENT, { detail: sorted }));
    }
  } catch (e) {
    console.warn('Failed to save Operator Master local cache:', e);
  }
}

export class OperatorMasterService {
  private static getDocRef() {
    return doc(db, GENERAL_SETTINGS_COLLECTION, OPERATOR_MASTER_DOC_ID);
  }

  static getCache(): OperatorMasterEntry[] {
    return getLocalOperatorCache();
  }

  /**
   * Fetch all operators from generalSettings -> operator_master sorted alphabetically
   */
  static async getOperators(): Promise<OperatorMasterEntry[]> {
    try {
      const snap = await getDoc(this.getDocRef());
      if (snap.exists()) {
        const data = snap.data();
        const normalized = normalizeOperators(data?.operators);
        saveLocalOperatorCache(normalized);
        return normalized;
      }
      return getLocalOperatorCache();
    } catch (error) {
      console.warn('Error fetching Operator Master, falling back to cache:', error);
      return getLocalOperatorCache();
    }
  }

  /**
   * Real-time subscription to generalSettings -> operator_master (plus same-tab updates)
   */
  static subscribeOperators(
    callback: (operators: OperatorMasterEntry[]) => void,
    onError?: (error: Error) => void
  ): () => void {
    callback(getLocalOperatorCache());

    const handleLocalEvent = (e: any) => {
      if (Array.isArray(e?.detail)) {
        callback(e.detail);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(OPERATOR_MASTER_EVENT, handleLocalEvent);
    }

    let unsubscribeFirestore = () => {};
    try {
      unsubscribeFirestore = onSnapshot(
        this.getDocRef(),
        (snapshot) => {
          if (snapshot.exists()) {
            const normalized = normalizeOperators(snapshot.data()?.operators);
            saveLocalOperatorCache(normalized);
            callback(normalized);
          } else {
            callback(getLocalOperatorCache());
          }
        },
        (error) => {
          console.warn('Operator Master subscription warning, keeping cache:', error);
          if (onError) onError(error);
        }
      );
    } catch (err) {
      console.warn('Could not subscribe to Operator Master:', err);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(OPERATOR_MASTER_EVENT, handleLocalEvent);
      }
      unsubscribeFirestore();
    };
  }

  /**
   * Add a new operator in generalSettings/operator_master
   */
  static async addOperator(
    name: string,
    contactNo: string = '',
    userId: string = 'system'
  ): Promise<OperatorMasterEntry> {
    const trimmedName = name.trim();
    const trimmedContact = contactNo.trim();

    if (!trimmedName) {
      throw new Error('Operator Name cannot be empty.');
    }

    const existing = await this.getOperators();
    const duplicate = existing.find(
      (o) => o.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      throw new Error(`Operator "${duplicate.name}" already exists in Operator Master.`);
    }

    const newEntry: OperatorMasterEntry = {
      id: generateOperatorId(),
      name: trimmedName,
      contactNo: trimmedContact,
      createdAt: Timestamp.now(),
      createdBy: userId || 'system'
    };

    const updatedList = sortOperatorsAlphabetically([...existing, newEntry]);
    saveLocalOperatorCache(updatedList);

    try {
      await setDoc(this.getDocRef(), { operators: updatedList }, { merge: true });
    } catch (err) {
      console.warn('Error saving Operator Master to Firestore, stored locally:', err);
    }

    return newEntry;
  }

  /**
   * Update an existing operator's name or contact number
   */
  static async updateOperator(
    id: string,
    updates: { name?: string; contactNo?: string },
    userId: string = 'system'
  ): Promise<OperatorMasterEntry> {
    const existing = await this.getOperators();
    const idx = existing.findIndex((o) => o.id === id);
    if (idx === -1) {
      throw new Error('Operator record not found.');
    }

    let nextName = existing[idx].name;
    let nextContact = existing[idx].contactNo;

    if (updates.name !== undefined) {
      const trimmed = updates.name.trim();
      if (!trimmed) throw new Error('Operator Name cannot be empty.');
      const duplicate = existing.some(
        (o) => o.id !== id && o.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) {
        throw new Error(`Operator "${trimmed}" already exists in Operator Master.`);
      }
      nextName = trimmed;
    }

    if (updates.contactNo !== undefined) {
      nextContact = updates.contactNo.trim();
    }

    const updatedEntry: OperatorMasterEntry = {
      ...existing[idx],
      name: nextName,
      contactNo: nextContact,
      updatedAt: Timestamp.now(),
      updatedBy: userId || 'system'
    };

    const nextList = sortOperatorsAlphabetically(
      existing.map((o) => (o.id === id ? updatedEntry : o))
    );
    saveLocalOperatorCache(nextList);

    try {
      await setDoc(this.getDocRef(), { operators: nextList }, { merge: true });
    } catch (err) {
      console.warn('Error updating Operator Master in Firestore, stored locally:', err);
    }

    return updatedEntry;
  }

  /**
   * Delete an operator from generalSettings/operator_master
   */
  static async deleteOperator(id: string): Promise<void> {
    const existing = await this.getOperators();
    const filtered = sortOperatorsAlphabetically(existing.filter((o) => o.id !== id));
    saveLocalOperatorCache(filtered);

    try {
      await setDoc(this.getDocRef(), { operators: filtered }, { merge: true });
    } catch (err) {
      console.warn('Error deleting operator from Firestore, updated cache:', err);
    }
  }
}
