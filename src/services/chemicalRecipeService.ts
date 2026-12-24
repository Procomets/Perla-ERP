import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  runTransaction
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { ChemicalRecipe, SaveChemicalRecipePayload } from '../types/chemicalRecipe';
import { NumberingSeriesService } from './numberingSeriesService';

const RECIPES_CACHE_KEY = 'perla_chemical_recipes_cache_v1';
const RECIPES_COLLECTION = 'chemical_recipes';
const FALLBACK_RECIPES_COLLECTION = 'chemical_details';

function safeGetStorage(key: string): string | null {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return null;
}

function safeSetStorage(key: string, value: string): void {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignore storage errors
    }
  }
}

function isPermissionDenied(err: any): boolean {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return code.includes('permission-denied') || msg.includes('insufficient permissions');
}

function round6(value: number): number {
  const num = Number(value) || 0;
  const rounded = Math.round(num * 1000000) / 1000000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function stripUndefinedDeep<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (obj && typeof obj === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        clean[k] = stripUndefinedDeep(v);
      }
    }
    return clean as T;
  }
  return obj;
}

export class ChemicalRecipeService {
  static getCache(): ChemicalRecipe[] {
    const raw = safeGetStorage(RECIPES_CACHE_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private static setCache(list: ChemicalRecipe[]): void {
    safeSetStorage(RECIPES_CACHE_KEY, JSON.stringify(list));
  }

  private static getNextLocalRecipeNumber(existing: ChemicalRecipe[]): string {
    const year = new Date().getFullYear();
    const cfg = NumberingSeriesService.getConfigSync('chemical_recipe');
    const regex = NumberingSeriesService.buildMatchRegex(cfg, { year });
    let maxSeq = 0;
    existing.forEach((r) => {
      const match = (r.recipeNumber || '').match(regex);
      if (match) {
        maxSeq = Math.max(maxSeq, parseInt(match[1], 10) || 0);
      }
    });
    return NumberingSeriesService.formatNumber(cfg, maxSeq + 1, { year });
  }

  private static async allocateRecipeNumber(existing: ChemicalRecipe[]): Promise<string> {
    const year = new Date().getFullYear();
    const cfg = await NumberingSeriesService.getConfig('chemical_recipe');
    try {
      const counterRef = doc(db, 'chemical_recipe_counters', `recipe_seq_${year}`);
      const nextSeq = await runTransaction(db, async (txn) => {
        const snap = await txn.get(counterRef);
        const current = snap.exists() ? Number(snap.data()?.currentSeq || 0) : 0;
        const next = current + 1;
        txn.set(counterRef, { currentSeq: next, updatedAt: new Date().toISOString() }, { merge: true });
        return next;
      });
      return NumberingSeriesService.formatNumber(cfg, nextSeq, { year });
    } catch {
      return this.getNextLocalRecipeNumber(existing);
    }
  }

  /**
   * Fetch all chemical recipes from Firestore (with fallback to chemical_details if rules are pending deploy).
   */
  static async getRecipes(isDemo: boolean = false): Promise<ChemicalRecipe[]> {
    const cached = this.getCache();
    if (isDemo) return cached;

    try {
      const merged = new Map<string, ChemicalRecipe>();

      const [primarySnap, fallbackSnap] = await Promise.all([
        getDocs(collection(db, RECIPES_COLLECTION)).catch(() => null),
        getDocs(query(collection(db, FALLBACK_RECIPES_COLLECTION), where('docType', '==', 'chemical_recipe'))).catch(
          () => null
        )
      ]);

      if (fallbackSnap && !fallbackSnap.empty) {
        fallbackSnap.docs.forEach((d) => {
          const data = d.data() as ChemicalRecipe;
          merged.set(data.id || d.id, { ...data, id: data.id || d.id });
        });
      }

      if (primarySnap && !primarySnap.empty) {
        primarySnap.docs.forEach((d) => {
          const data = d.data() as ChemicalRecipe;
          merged.set(data.id || d.id, { ...data, id: data.id || d.id });
        });
      }

      if (!primarySnap && !fallbackSnap) {
        return cached;
      }

      const list = Array.from(merged.values()).sort((a, b) =>
        (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
      );
      this.setCache(list);
      return list;
    } catch (err) {
      console.warn('Could not load chemical recipes from Firestore, using cache:', err);
      return cached;
    }
  }

  /**
   * Create or update a Chemical Recipe for a specific PO colour line.
   */
  static async saveRecipe(
    payload: SaveChemicalRecipePayload,
    user: { uid: string; displayName?: string },
    isDemo: boolean = false
  ): Promise<ChemicalRecipe> {
    if (!payload.poId || !payload.poLineId) {
      throw new Error('PO and Colour line selection are required.');
    }
    const knownQty = round6(Number(payload.knownQuantity));
    if (!knownQty || knownQty <= 0) {
      throw new Error('Known Quantity must be greater than zero.');
    }
    if (!Array.isArray(payload.chemicals) || payload.chemicals.length === 0) {
      throw new Error('Please add at least one Textile Processing Chemical.');
    }

    const now = new Date().toISOString();
    const existingList = this.getCache();
    const existingMatch = payload.id
      ? existingList.find((r) => r.id === payload.id)
      : existingList.find((r) => r.poId === payload.poId && r.poLineId === payload.poLineId);

    const recipeId =
      payload.id ||
      existingMatch?.id ||
      `rcp_${payload.poId}_${payload.poLineId}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_');

    const recipeNumber =
      existingMatch?.recipeNumber ||
      (isDemo ? this.getNextLocalRecipeNumber(existingList) : await this.allocateRecipeNumber(existingList));

    const cleanChemicals = payload.chemicals.map((chem) => {
      const reqQty = round6(Number(chem.requiredQty) || 0);
      const qtyBase = round6(Number(chem.qtyInBaseUnit) || 0);
      const perOneQty = round6(reqQty / knownQty);
      const perOneBaseQty = round6(qtyBase / knownQty);
      const rate = Number(chem.rate || 0);
      const perOneCost = round6(perOneBaseQty * rate);

      return {
        ...chem,
        requiredQty: reqQty,
        qtyInBaseUnit: qtyBase,
        perOneQty,
        perOneBaseQty,
        rate,
        perOneCost
      };
    });

    const cleanWaterEntries = (payload.waterEntries || []).map((w) => {
      const reqQty = round6(Number(w.requiredQty) || 0);
      const qtyInLitres = round6(Number(w.qtyInLitres) || 0);
      return {
        ...w,
        stage: (w.stage || '').trim() || 'Process Water',
        requiredQty: reqQty,
        qtyInLitres,
        perOneQty: round6(reqQty / knownQty),
        perOneLitres: round6(qtyInLitres / knownQty)
      };
    });
    const totalWaterLitres = round6(cleanWaterEntries.reduce((s, w) => s + w.qtyInLitres, 0));
    const perOneWaterLitres = round6(totalWaterLitres / knownQty);

    const record: ChemicalRecipe = stripUndefinedDeep({
      id: recipeId,
      recipeNumber,
      companyId: payload.companyId,
      companyName: payload.companyName,
      poId: payload.poId,
      poNumber: payload.poNumber,
      customerPoNumber: payload.customerPoNumber || null,
      styleNo: payload.styleNo || 'N/A',
      itemName: payload.itemName || 'Garments',
      poLineId: payload.poLineId,
      colourName: payload.colourName,
      colourCode: payload.colourCode || null,
      processType: payload.processType || 'Processing',
      poUnit: payload.poUnit || 'piece',
      orderedQty: Number(payload.orderedQty) || 0,
      inwardQty: Number(payload.inwardQty) || 0,
      outwardQty: Number(payload.outwardQty) || 0,
      knownQuantity: knownQty,
      waterEntries: cleanWaterEntries,
      totalWaterLitres,
      perOneWaterLitres,
      chemicals: cleanChemicals,
      notes: payload.notes?.trim() || '',
      docType: 'chemical_recipe',
      createdBy: existingMatch?.createdBy || user.uid,
      createdByName: existingMatch?.createdByName || user.displayName || 'Authorized User',
      createdAt: existingMatch?.createdAt || now,
      updatedAt: now
    });

    if (!isDemo) {
      try {
        await setDoc(doc(db, RECIPES_COLLECTION, recipeId), record, { merge: true });
      } catch (err) {
        if (isPermissionDenied(err)) {
          await setDoc(doc(db, FALLBACK_RECIPES_COLLECTION, `recipe_${recipeId}`), record, { merge: true });
        } else {
          throw err;
        }
      }
    }

    const updatedCache = [record, ...existingList.filter((r) => r.id !== recipeId)];
    this.setCache(updatedCache);
    return record;
  }

  /**
   * Delete a saved chemical recipe.
   */
  static async deleteRecipe(recipeId: string, isDemo: boolean = false): Promise<void> {
    if (!recipeId) return;
    if (!isDemo) {
      await Promise.all([
        deleteDoc(doc(db, RECIPES_COLLECTION, recipeId)).catch(() => {}),
        deleteDoc(doc(db, FALLBACK_RECIPES_COLLECTION, `recipe_${recipeId}`)).catch(() => {}),
        deleteDoc(doc(db, FALLBACK_RECIPES_COLLECTION, recipeId)).catch(() => {})
      ]);
    }
    const updated = this.getCache().filter((r) => r.id !== recipeId);
    this.setCache(updated);
  }
}
