import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  Timestamp
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { PoItemMasterEntry } from '../types/poItemMaster';

export const GENERAL_SETTINGS_COLLECTION = 'generalSettings';
export const PO_ITEM_MASTER_DOC_ID = 'po_item_master';
const PO_ITEM_STORAGE_KEY = 'perla_po_item_master_cache';

const DEFAULT_PO_ITEM_SEEDS: PoItemMasterEntry[] = [
  {
    id: 'po_item_seed_mens_shirt',
    name: "Men's Shirt",
    description: 'Standard men’s woven/denim shirt',
    isActive: true,
    createdAt: { seconds: 1700000000, nanoseconds: 0 },
    createdBy: 'system'
  },
  {
    id: 'po_item_seed_ladies_top',
    name: 'Ladies Top',
    description: 'Ladies top / blouse garment',
    isActive: true,
    createdAt: { seconds: 1700000001, nanoseconds: 0 },
    createdBy: 'system'
  },
  {
    id: 'po_item_seed_denim_jeans',
    name: 'Denim Jeans',
    description: 'Denim trousers / jeans',
    isActive: true,
    createdAt: { seconds: 1700000002, nanoseconds: 0 },
    createdBy: 'system'
  },
  {
    id: 'po_item_seed_tshirt',
    name: 'T-Shirt',
    description: 'Knitted T-shirt garment',
    isActive: true,
    createdAt: { seconds: 1700000003, nanoseconds: 0 },
    createdBy: 'system'
  },
  {
    id: 'po_item_seed_trousers',
    name: 'Trousers / Pants',
    description: 'Casual / formal trousers',
    isActive: true,
    createdAt: { seconds: 1700000004, nanoseconds: 0 },
    createdBy: 'system'
  },
  {
    id: 'po_item_seed_jacket',
    name: 'Jacket',
    description: 'Denim or woven jacket',
    isActive: true,
    createdAt: { seconds: 1700000005, nanoseconds: 0 },
    createdBy: 'system'
  },
  {
    id: 'po_item_seed_woven_fabric',
    name: 'Woven Fabric',
    description: 'Woven fabric yardage / rolls',
    isActive: true,
    createdAt: { seconds: 1700000006, nanoseconds: 0 },
    createdBy: 'system'
  }
];

export const generatePoItemId = (): string => {
  const timestamp = Date.now();
  const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `po_item_${timestamp}_${randomHex}`;
};

function getLocalPoItemCache(): PoItemMasterEntry[] {
  try {
    const raw = localStorage.getItem(PO_ITEM_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Failed to read PO Item Master local cache:', e);
  }
  return DEFAULT_PO_ITEM_SEEDS;
}

function saveLocalPoItemCache(items: PoItemMasterEntry[]): void {
  try {
    localStorage.setItem(PO_ITEM_STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Failed to save PO Item Master local cache:', e);
  }
}

export class PoItemMasterService {
  private static getDocRef() {
    return doc(db, GENERAL_SETTINGS_COLLECTION, PO_ITEM_MASTER_DOC_ID);
  }

  /**
   * Fetch all PO items from generalSettings -> po_item_master
   */
  static async getPoItems(): Promise<PoItemMasterEntry[]> {
    try {
      const docSnap = await getDoc(this.getDocRef());
      if (docSnap.exists()) {
        const data = docSnap.data();
        const items = Array.isArray(data?.items) ? data.items : [];
        if (items.length > 0) {
          const sorted = [...items].sort((a, b) =>
            (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' })
          );
          saveLocalPoItemCache(sorted);
          return sorted;
        }
      }
      const seeded = [...DEFAULT_PO_ITEM_SEEDS].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' })
      );
      try {
        await setDoc(this.getDocRef(), { items: seeded }, { merge: true });
      } catch (err) {
        console.warn('Could not auto-seed PO Item master in Firestore:', err);
      }
      saveLocalPoItemCache(seeded);
      return seeded;
    } catch (error) {
      console.warn('Error fetching PO Item master, falling back to local cache:', error);
      return getLocalPoItemCache();
    }
  }

  /**
   * Listen to real-time changes to the po_item_master document
   */
  static subscribePoItems(
    callback: (items: PoItemMasterEntry[]) => void,
    onError?: (error: Error) => void
  ): () => void {
    const cached = getLocalPoItemCache();
    if (cached.length > 0) {
      callback(cached);
    }

    return onSnapshot(
      this.getDocRef(),
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          const items = Array.isArray(data?.items) ? data.items : [];
          if (items.length > 0) {
            const sorted = [...items].sort((a, b) =>
              (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' })
            );
            saveLocalPoItemCache(sorted);
            callback(sorted);
            return;
          }
        }
        callback(DEFAULT_PO_ITEM_SEEDS);
      },
      (error) => {
        console.warn('PO Item master subscription error, keeping cached data:', error);
        if (onError) onError(error);
      }
    );
  }

  /**
   * Add a new PO item to po_item_master
   */
  static async addPoItem(
    name: string,
    description: string = '',
    userId: string = 'system'
  ): Promise<PoItemMasterEntry> {
    const trimmedName = name.trim();
    const trimmedDesc = description.trim();

    if (!trimmedName) {
      throw new Error('Item Name cannot be empty.');
    }

    const existingItems = await this.getPoItems();
    const duplicate = existingItems.find(
      (item) => item.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );

    if (duplicate) {
      throw new Error(`Item "${duplicate.name}" already exists in Item for PO.`);
    }

    const newItem: PoItemMasterEntry = {
      id: generatePoItemId(),
      name: trimmedName,
      description: trimmedDesc,
      isActive: true,
      createdAt: Timestamp.now(),
      createdBy: userId || 'system'
    };

    const updatedList = [...existingItems, newItem];
    saveLocalPoItemCache(updatedList);

    try {
      await setDoc(this.getDocRef(), { items: updatedList }, { merge: true });
    } catch (err) {
      console.warn('Error setting Firestore PO Item master, stored locally:', err);
    }

    return newItem;
  }

  /**
   * Update an existing PO item
   */
  static async updatePoItem(
    id: string,
    updates: { name?: string; description?: string; isActive?: boolean },
    userId: string = 'system'
  ): Promise<void> {
    const existingItems = await this.getPoItems();
    const index = existingItems.findIndex((item) => item.id === id);

    if (index === -1) {
      throw new Error(`PO Item with ID "${id}" not found.`);
    }

    let updatedName = existingItems[index].name;
    let updatedDesc = existingItems[index].description || '';

    if (updates.name !== undefined) {
      const trimmed = updates.name.trim();
      if (!trimmed) throw new Error('Item Name cannot be empty.');
      const isDuplicate = existingItems.some(
        (item) => item.id !== id && item.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (isDuplicate) throw new Error(`Item "${trimmed}" already exists.`);
      updatedName = trimmed;
    }

    if (updates.description !== undefined) {
      updatedDesc = updates.description.trim();
    }

    const updatedItem: PoItemMasterEntry = {
      ...existingItems[index],
      name: updatedName,
      description: updatedDesc,
      isActive: updates.isActive !== undefined ? updates.isActive : existingItems[index].isActive,
      updatedAt: Timestamp.now(),
      updatedBy: userId || 'system'
    };

    const updatedList = [...existingItems];
    updatedList[index] = updatedItem;
    saveLocalPoItemCache(updatedList);

    try {
      await setDoc(this.getDocRef(), { items: updatedList }, { merge: true });
    } catch (err) {
      console.warn('Error updating Firestore PO Item master, saved locally:', err);
    }
  }

  /**
   * Delete a PO item from po_item_master
   */
  static async deletePoItem(id: string): Promise<void> {
    const existingItems = await this.getPoItems();
    const filtered = existingItems.filter((item) => item.id !== id);
    saveLocalPoItemCache(filtered);

    try {
      await setDoc(this.getDocRef(), { items: filtered }, { merge: true });
    } catch (err) {
      console.warn('Error deleting from Firestore PO Item master, updated locally:', err);
    }
  }
}
