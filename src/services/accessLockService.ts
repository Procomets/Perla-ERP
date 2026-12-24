import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';
import { ERP_MODULES } from '../utils/permissions';

export const GENERAL_SETTINGS_COLLECTION = 'generalSettings';
export const ACCESS_LOCK_DOC_ID = 'access_lock_settings';
export const ACCESS_LOCK_STORAGE_KEY = 'perla_access_lock_settings_v1';
export const ACCESS_LOCK_EVENT = 'perla_access_lock_updated';

export interface ModuleLockEntry {
  lockEdit: boolean;
  lockDelete: boolean;
}

export type ModuleLocksMap = Record<string, ModuleLockEntry>;

export const LOCKABLE_MODULES = ERP_MODULES.filter(
  (m) => m.id !== 'dashboard' && m.id !== 'module-dashboards'
);

export function createEmptyModuleLocks(
  defaultEdit: boolean = false,
  defaultDelete: boolean = false
): ModuleLocksMap {
  const map: ModuleLocksMap = {};
  for (const mod of LOCKABLE_MODULES) {
    map[mod.id] = {
      lockEdit: defaultEdit,
      lockDelete: defaultDelete
    };
  }
  return map;
}

export interface AccessLockSettings {
  moduleLocks: ModuleLocksMap;
  lockEdit: boolean;
  lockDelete: boolean;
  passwordHash: string;
  recoveryPassword: string;
  updatedAt: string;
  updatedBy: string;
  updatedByName: string;
}

export const DEFAULT_ACCESS_LOCK_SETTINGS: AccessLockSettings = {
  moduleLocks: createEmptyModuleLocks(false, false),
  lockEdit: false,
  lockDelete: false,
  passwordHash: '',
  recoveryPassword: '',
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
  updatedByName: 'System Default'
};

/**
 * Pure-JS SHA-256 fallback for non-HTTPS LAN origins where crypto.subtle may be unavailable.
 */
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash.pop();
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

/**
 * Hash password using SHA-256 (Web Crypto API with pure-JS fallback)
 */
export async function hashLockPassword(plainPassword: string): Promise<string> {
  const normalized = plainPassword;
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const msgBuffer = new TextEncoder().encode(normalized);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (err) {
    console.warn('Web Crypto subtle digest failed, using fallback:', err);
  }
  const utf8Bytes = unescape(encodeURIComponent(normalized));
  return sha256Fallback(utf8Bytes);
}

function normalizeTimestamp(val: any): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val?.toDate === 'function') {
    try {
      return val.toDate().toISOString();
    } catch {}
  }
  if (typeof val === 'object' && val !== null) {
    const sec =
      typeof val.seconds === 'number'
        ? val.seconds
        : typeof val._seconds === 'number'
          ? val._seconds
          : val.seconds
            ? Number(val.seconds)
            : null;
    if (sec !== null && !isNaN(sec)) {
      return new Date(sec * 1000).toISOString();
    }
  }
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function resolveModuleLockKey(moduleId: string): string {
  if (moduleId === 'invoice') return 'invoices';
  if (moduleId === 'sample') return 'sample-po';
  return moduleId;
}

function normalizeSettings(data: any): AccessLockSettings {
  const rawMap = data?.moduleLocks;
  const hasPerModuleMap = rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap);
  const legacyEdit = Boolean(data?.lockEdit);
  const legacyDelete = Boolean(data?.lockDelete);

  const moduleLocks: ModuleLocksMap = {};
  for (const mod of LOCKABLE_MODULES) {
    if (hasPerModuleMap && rawMap[mod.id] && typeof rawMap[mod.id] === 'object') {
      moduleLocks[mod.id] = {
        lockEdit: Boolean(rawMap[mod.id].lockEdit),
        lockDelete: Boolean(rawMap[mod.id].lockDelete)
      };
    } else if (hasPerModuleMap) {
      moduleLocks[mod.id] = { lockEdit: false, lockDelete: false };
    } else {
      moduleLocks[mod.id] = { lockEdit: legacyEdit, lockDelete: legacyDelete };
    }
  }

  if (hasPerModuleMap) {
    for (const [k, v] of Object.entries(rawMap)) {
      if (!moduleLocks[k] && v && typeof v === 'object') {
        moduleLocks[k] = {
          lockEdit: Boolean((v as any).lockEdit),
          lockDelete: Boolean((v as any).lockDelete)
        };
      }
    }
  }

  const anyEditLocked = Object.values(moduleLocks).some((m) => m.lockEdit);
  const anyDeleteLocked = Object.values(moduleLocks).some((m) => m.lockDelete);

  return {
    moduleLocks,
    lockEdit: anyEditLocked,
    lockDelete: anyDeleteLocked,
    passwordHash: typeof data?.passwordHash === 'string' ? data.passwordHash : '',
    recoveryPassword: typeof data?.recoveryPassword === 'string' ? data.recoveryPassword : '',
    updatedAt: normalizeTimestamp(data?.updatedAt),
    updatedBy: typeof data?.updatedBy === 'string' ? data.updatedBy : 'system',
    updatedByName: typeof data?.updatedByName === 'string' ? data.updatedByName : 'System'
  };
}

export class AccessLockService {
  private static getDocRef() {
    return doc(db, GENERAL_SETTINGS_COLLECTION, ACCESS_LOCK_DOC_ID);
  }

  static getCache(): AccessLockSettings {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = localStorage.getItem(ACCESS_LOCK_STORAGE_KEY);
        if (raw) {
          return normalizeSettings(JSON.parse(raw));
        }
      }
    } catch (e) {
      console.warn('Failed to read access lock cache', e);
    }
    return DEFAULT_ACCESS_LOCK_SETTINGS;
  }

  static setCache(settings: AccessLockSettings): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(ACCESS_LOCK_STORAGE_KEY, JSON.stringify(settings));
        window.dispatchEvent(new CustomEvent(ACCESS_LOCK_EVENT, { detail: settings }));
      }
    } catch (e) {
      console.warn('Failed to write access lock cache', e);
    }
  }

  static async getSettings(isDemo: boolean = false): Promise<AccessLockSettings> {
    const cached = this.getCache();
    if (isDemo) return cached;

    try {
      const snap = await getDoc(this.getDocRef());
      if (snap.exists()) {
        const normalized = normalizeSettings(snap.data());
        this.setCache(normalized);
        return normalized;
      }
    } catch (err) {
      console.warn('Failed to fetch access lock settings from Firestore:', err);
    }
    return cached;
  }

  /**
   * Set initial or reset password:
   * - Hashes the password with SHA-256 and stores in `passwordHash`
   * - Also stores normal text format in `recoveryPassword` inside `generalSettings/access_lock_settings`
   */
  static async savePassword(
    plainPassword: string,
    user: { uid?: string; displayName?: string; email?: string },
    isDemo: boolean = false
  ): Promise<AccessLockSettings> {
    if (!plainPassword || plainPassword.trim().length < 4) {
      throw new Error('Password must be at least 4 characters long.');
    }

    const current = await this.getSettings(isDemo);
    const passwordHash = await hashLockPassword(plainPassword);
    const now = new Date().toISOString();

    const updated: AccessLockSettings = {
      ...current,
      passwordHash,
      recoveryPassword: plainPassword,
      updatedAt: now,
      updatedBy: user?.uid || 'admin',
      updatedByName: user?.displayName || user?.email || 'Admin'
    };

    this.setCache(updated);
    if (!isDemo) {
      await setDoc(this.getDocRef(), updated, { merge: true });
    }
    return updated;
  }

  /**
   * Verify entered password against stored SHA-256 `passwordHash`
   */
  static async verifyPassword(
    plainPassword: string,
    isDemo: boolean = false
  ): Promise<boolean> {
    const settings = await this.getSettings(isDemo);
    if (!settings.passwordHash) return false;
    const candidateHash = await hashLockPassword(plainPassword);
    return candidateHash === settings.passwordHash;
  }

  /**
   * Forgot / Reset password:
   * Checks entered current/recovery password against stored `passwordHash`,
   * then hashes the new password and stores both `passwordHash` and `recoveryPassword`.
   */
  static async resetPassword(
    currentOrRecoveryPassword: string,
    newPassword: string,
    user: { uid?: string; displayName?: string; email?: string },
    isDemo: boolean = false
  ): Promise<AccessLockSettings> {
    const settings = await this.getSettings(isDemo);
    if (!settings.passwordHash) {
      throw new Error('No lock password has been configured yet.');
    }

    const enteredHash = await hashLockPassword(currentOrRecoveryPassword);
    if (enteredHash !== settings.passwordHash) {
      throw new Error('Entered password does not match the stored hashed password.');
    }

    if (!newPassword || newPassword.trim().length < 4) {
      throw new Error('New password must be at least 4 characters long.');
    }

    const newHash = await hashLockPassword(newPassword);
    const now = new Date().toISOString();

    const updated: AccessLockSettings = {
      ...settings,
      passwordHash: newHash,
      recoveryPassword: newPassword,
      updatedAt: now,
      updatedBy: user?.uid || 'admin',
      updatedByName: user?.displayName || user?.email || 'Admin'
    };

    this.setCache(updated);
    if (!isDemo) {
      await setDoc(this.getDocRef(), updated, { merge: true });
    }
    return updated;
  }

  static isModuleEditLocked(settings: AccessLockSettings | undefined, moduleId: string): boolean {
    if (!settings) return false;
    const key = resolveModuleLockKey(moduleId);
    const entry = settings.moduleLocks?.[key];
    if (entry !== undefined) return Boolean(entry.lockEdit);
    return Boolean(settings.lockEdit);
  }

  static isModuleDeleteLocked(settings: AccessLockSettings | undefined, moduleId: string): boolean {
    if (!settings) return false;
    const key = resolveModuleLockKey(moduleId);
    const entry = settings.moduleLocks?.[key];
    if (entry !== undefined) return Boolean(entry.lockDelete);
    return Boolean(settings.lockDelete);
  }

  static getLockedCounts(settings: AccessLockSettings | undefined): {
    editLockedCount: number;
    deleteLockedCount: number;
    totalLockedModules: number;
  } {
    if (!settings?.moduleLocks) {
      return { editLockedCount: 0, deleteLockedCount: 0, totalLockedModules: 0 };
    }
    let editLockedCount = 0;
    let deleteLockedCount = 0;
    let totalLockedModules = 0;
    for (const mod of LOCKABLE_MODULES) {
      const entry = settings.moduleLocks[mod.id];
      if (!entry) continue;
      if (entry.lockEdit) editLockedCount++;
      if (entry.lockDelete) deleteLockedCount++;
      if (entry.lockEdit || entry.lockDelete) totalLockedModules++;
    }
    return { editLockedCount, deleteLockedCount, totalLockedModules };
  }

  /**
   * Update per-module lock toggles in Firebase `generalSettings/access_lock_settings`
   */
  static async updateLocks(
    moduleLocksInput: ModuleLocksMap,
    user: { uid?: string; displayName?: string; email?: string },
    isDemo: boolean = false
  ): Promise<AccessLockSettings> {
    const current = await this.getSettings(isDemo);
    const now = new Date().toISOString();

    const normalizedMap: ModuleLocksMap = {};
    for (const mod of LOCKABLE_MODULES) {
      const entry = moduleLocksInput?.[mod.id];
      normalizedMap[mod.id] = {
        lockEdit: Boolean(entry?.lockEdit),
        lockDelete: Boolean(entry?.lockDelete)
      };
    }

    const updated: AccessLockSettings = {
      ...current,
      moduleLocks: normalizedMap,
      lockEdit: Object.values(normalizedMap).some((m) => m.lockEdit),
      lockDelete: Object.values(normalizedMap).some((m) => m.lockDelete),
      updatedAt: now,
      updatedBy: user?.uid || 'admin',
      updatedByName: user?.displayName || user?.email || 'Admin'
    };

    this.setCache(updated);
    if (!isDemo) {
      await setDoc(this.getDocRef(), updated, { merge: true });
    }
    return updated;
  }

  /**
   * Subscribe to real-time lock changes across tabs & Firestore
   */
  static subscribeSettings(
    callback: (settings: AccessLockSettings) => void,
    isDemo: boolean = false
  ): () => void {
    callback(this.getCache());

    const handleLocalEvent = (e: any) => {
      if (e?.detail) {
        callback(normalizeSettings(e.detail));
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(ACCESS_LOCK_EVENT, handleLocalEvent);
    }

    let unsubscribeFirestore = () => {};
    if (!isDemo) {
      try {
        unsubscribeFirestore = onSnapshot(
          this.getDocRef(),
          (snap) => {
            if (snap.exists()) {
              const normalized = normalizeSettings(snap.data());
              this.setCache(normalized);
              callback(normalized);
            }
          },
          (err) => {
            console.warn('Access lock Firestore listener warning:', err);
          }
        );
      } catch (e) {
        console.warn('Failed to attach access lock listener:', e);
      }
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(ACCESS_LOCK_EVENT, handleLocalEvent);
      }
      unsubscribeFirestore();
    };
  }
}
