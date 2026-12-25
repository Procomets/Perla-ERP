import {
  collection,
  doc,
  getDocs,
  updateDoc,
  deleteDoc,
  runTransaction
} from 'firebase/firestore';
import { db } from '../config/firebase';
import {
  MiscEntryRecord,
  MiscEntryType,
  CreateMiscEntryPayload,
  UpdateMiscEntryPayload,
  MiscFilterOptions
} from '../types/miscellaneous';
import { NumberingSeriesService } from './numberingSeriesService';
import { queryCache } from '../utils/queryCache';

const MISC_ENTRIES_CACHE_KEY = 'perla_miscellaneous_entries_v1';
const MISC_QUERY_CACHE_KEY = 'misc:entries';
const COLLECTION_NAME = 'miscellaneous_entries';

export class MiscellaneousService {
  /**
   * Safe document normalizer for Firestore / Cache records
   */
  static normalizeEntry(id: string, data: any): MiscEntryRecord {
    const entryType: MiscEntryType = data?.entryType === 'credit' ? 'credit' : 'expense';
    const amount = Math.max(0, Math.round((Number(data?.amount) || 0) * 100) / 100);
    const createdAt =
      typeof data?.createdAt?.toDate === 'function'
        ? data.createdAt.toDate().toISOString()
        : data?.createdAt || new Date().toISOString();
    const updatedAt =
      typeof data?.updatedAt?.toDate === 'function'
        ? data.updatedAt.toDate().toISOString()
        : data?.updatedAt || createdAt;

    return {
      id,
      entryNumber: data?.entryNumber || `MSC-${id.slice(0, 6).toUpperCase()}`,
      date: data?.date || createdAt.split('T')[0],
      description: String(data?.description || '').trim(),
      category: String(data?.category || 'General').trim() || 'General',
      entryType,
      amount,
      enteredByUid: data?.enteredByUid || data?.createdBy || 'unknown',
      enteredByName: data?.enteredByName || data?.createdByName || 'Authorized User',
      enteredByEmail: data?.enteredByEmail || '',
      createdAt,
      updatedByUid: data?.updatedByUid,
      updatedByName: data?.updatedByName,
      updatedAt
    };
  }

  private static getCache(): MiscEntryRecord[] {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = localStorage.getItem(MISC_ENTRIES_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return parsed.map((item) =>
              this.normalizeEntry(item.id || `cache_${Date.now()}`, item)
            );
          }
        }
      }
    } catch (e) {
      console.warn('Failed to read miscellaneous entries cache', e);
    }
    return [];
  }

  private static syncCache(records: MiscEntryRecord[]): void {
    queryCache.scheduleStorageWrite(MISC_ENTRIES_CACHE_KEY, records);
  }

  private static setCache(records: MiscEntryRecord[]): void {
    queryCache.invalidate('misc:');
    queryCache.scheduleStorageWrite(MISC_ENTRIES_CACHE_KEY, records);
  }

  /**
   * Fetch all Miscellaneous Spending & Credit entries
   */
  static async getEntries(
    filters?: MiscFilterOptions,
    isDemo: boolean = false
  ): Promise<MiscEntryRecord[]> {
    let entries: MiscEntryRecord[] = [];

    if (!isDemo) {
      try {
        entries = await queryCache.getOrFetch(
          MISC_QUERY_CACHE_KEY,
          async () => {
            const snap = await getDocs(collection(db, COLLECTION_NAME));
            if (!snap.empty) {
              const list = snap.docs.map((d) => this.normalizeEntry(d.id, d.data()));
              list.sort(
                (a, b) =>
                  (b.date || '').localeCompare(a.date || '') ||
                  (b.createdAt || '').localeCompare(a.createdAt || '')
              );
              this.syncCache(list);
              return list;
            }
            this.syncCache([]);
            return [];
          },
          { ttlMs: 45_000 }
        );
      } catch (err) {
        console.warn('Firestore fetch failed for miscellaneous_entries, reading from cache:', err);
        entries = this.getCache();
      }
    } else {
      entries = this.getCache();
    }

    if (filters) {
      const { search, entryType, startDate, endDate } = filters;
      if (entryType && entryType !== 'all') {
        entries = entries.filter((e) => e.entryType === entryType);
      }
      if (startDate) {
        entries = entries.filter((e) => e.date >= startDate);
      }
      if (endDate) {
        entries = entries.filter((e) => e.date <= endDate);
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        entries = entries.filter(
          (e) =>
            (e.entryNumber || '').toLowerCase().includes(q) ||
            (e.date || '').toLowerCase().includes(q) ||
            (e.description || '').toLowerCase().includes(q) ||
            (e.entryType || '').toLowerCase().includes(q) ||
            (e.enteredByName || '').toLowerCase().includes(q) ||
            String(e.amount).includes(q)
        );
      }
    }

    return entries;
  }

  /**
   * Create a new Expense or Credit entry with backend user + timestamp audit metadata
   */
  static async createEntry(
    payload: CreateMiscEntryPayload,
    user: { uid?: string; displayName?: string; email?: string },
    isDemo: boolean = false
  ): Promise<MiscEntryRecord> {
    const description = (payload.description || '').trim();
    if (!description) {
      throw new Error('Description is required.');
    }

    const amount = Math.round((Number(payload.amount) || 0) * 100) / 100;
    if (amount <= 0) {
      throw new Error('Amount must be greater than zero.');
    }

    const entryType: MiscEntryType = payload.entryType === 'credit' ? 'credit' : 'expense';
    const category = (payload.category || 'General').trim() || 'General';
    const date = payload.date || new Date().toISOString().split('T')[0];
    const year = new Date(date).getFullYear() || new Date().getFullYear();
    const now = new Date().toISOString();

    const enteredByUid = user?.uid || 'unknown';
    const enteredByName = user?.displayName || user?.email || 'Authorized User';
    const enteredByEmail = user?.email || '';

    const docRef = doc(collection(db, COLLECTION_NAME));
    const counterDocRef = doc(db, 'misc_counters', `entry_seq_${year}`);
    const miscCfg = await NumberingSeriesService.getConfig('misc_entry', isDemo);

    let entryNumber = NumberingSeriesService.formatNumber(miscCfg, 1, { year });
    let createdRecord: MiscEntryRecord;

    if (!isDemo) {
      try {
        entryNumber = await runTransaction(db, async (txn) => {
          const counterSnap = await txn.get(counterDocRef);
          let nextSeq = 1;
          if (counterSnap.exists()) {
            nextSeq = (counterSnap.data()?.currentSeq || 0) + 1;
          }

          const generatedNumber = NumberingSeriesService.formatNumber(miscCfg, nextSeq, { year });
          txn.set(counterDocRef, { currentSeq: nextSeq, updatedAt: now }, { merge: true });

          const record: MiscEntryRecord = {
            id: docRef.id,
            entryNumber: generatedNumber,
            date,
            description,
            category,
            entryType,
            amount,
            enteredByUid,
            enteredByName,
            enteredByEmail,
            createdAt: now,
            updatedAt: now
          };

          txn.set(docRef, record);
          return generatedNumber;
        });

        createdRecord = {
          id: docRef.id,
          entryNumber,
          date,
          description,
          category,
          entryType,
          amount,
          enteredByUid,
          enteredByName,
          enteredByEmail,
          createdAt: now,
          updatedAt: now
        };
      } catch (txnErr) {
        console.warn('Firestore transaction failed, saving to local cache fallback:', txnErr);
        const cached = this.getCache();
        const yearCount = cached.filter((e) => e.date?.startsWith(String(year))).length;
        entryNumber = NumberingSeriesService.formatNumber(miscCfg, yearCount + 1, { year });
        createdRecord = {
          id: docRef.id,
          entryNumber,
          date,
          description,
          category,
          entryType,
          amount,
          enteredByUid,
          enteredByName,
          enteredByEmail,
          createdAt: now,
          updatedAt: now
        };
      }
    } else {
      const cached = this.getCache();
      const yearCount = cached.filter((e) => e.date?.startsWith(String(year))).length;
      entryNumber = NumberingSeriesService.formatNumber(miscCfg, yearCount + 1, { year });
      createdRecord = {
        id: `demo_msc_${Date.now()}`,
        entryNumber,
        date,
        description,
        category,
        entryType,
        amount,
        enteredByUid,
        enteredByName,
        enteredByEmail,
        createdAt: now,
        updatedAt: now
      };
    }

    const updatedCache = [createdRecord, ...this.getCache().filter((e) => e.id !== createdRecord.id)];
    this.setCache(updatedCache);
    return createdRecord;
  }

  /**
   * Update an existing entry and record updater audit metadata
   */
  static async updateEntry(
    id: string,
    payload: UpdateMiscEntryPayload,
    user: { uid?: string; displayName?: string; email?: string },
    isDemo: boolean = false
  ): Promise<MiscEntryRecord> {
    const existingList = this.getCache();
    const existing = existingList.find((e) => e.id === id);

    const date = payload.date ?? existing?.date ?? new Date().toISOString().split('T')[0];
    const description =
      payload.description !== undefined ? payload.description.trim() : existing?.description || '';
    if (!description) {
      throw new Error('Description is required.');
    }

    const entryType: MiscEntryType = payload.entryType ?? existing?.entryType ?? 'expense';
    const category =
      payload.category !== undefined
        ? payload.category.trim() || 'General'
        : existing?.category || 'General';
    const amount =
      payload.amount !== undefined
        ? Math.round((Number(payload.amount) || 0) * 100) / 100
        : existing?.amount || 0;
    if (amount <= 0) {
      throw new Error('Amount must be greater than zero.');
    }

    const now = new Date().toISOString();
    const updatedByUid = user?.uid || 'unknown';
    const updatedByName = user?.displayName || user?.email || 'Authorized User';

    const updates = {
      date,
      description,
      category,
      entryType,
      amount,
      updatedByUid,
      updatedByName,
      updatedAt: now
    };

    if (!isDemo) {
      try {
        await updateDoc(doc(db, COLLECTION_NAME, id), updates);
      } catch (err) {
        console.warn('Firestore update failed for miscellaneous entry, updating cache:', err);
      }
    }

    const updatedRecord: MiscEntryRecord = this.normalizeEntry(id, {
      ...(existing || {}),
      ...updates
    });

    const nextCache = existingList.some((e) => e.id === id)
      ? existingList.map((e) => (e.id === id ? updatedRecord : e))
      : [updatedRecord, ...existingList];
    this.setCache(nextCache);

    return updatedRecord;
  }

  /**
   * Delete a miscellaneous entry
   */
  static async deleteEntry(id: string, isDemo: boolean = false): Promise<void> {
    if (!isDemo) {
      try {
        await deleteDoc(doc(db, COLLECTION_NAME, id));
      } catch (err: any) {
        if (err?.code === 'permission-denied') {
          throw new Error('Firebase permission denied while deleting entry. Ensure updated firestore.rules are deployed.');
        }
        throw err;
      }
    }
    const nextCache = this.getCache().filter((e) => e.id !== id);
    this.setCache(nextCache);
  }
}
