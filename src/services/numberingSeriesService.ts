import { doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';
import { db } from '../config/firebase';

export type IDSeriesKey =
  | 'invoice_gst'
  | 'invoice_domestic'
  | 'po'
  | 'inward'
  | 'outward'
  | 'our_dc'
  | 'vendor'
  | 'employee'
  | 'sample_inward'
  | 'sample_outward'
  | 'chemical_entry'
  | 'wood_entry'
  | 'stock_tx'
  | 'chemical_recipe'
  | 'purchase'
  | 'eb_reading'
  | 'misc_entry'
  | 'vehicle_log';

export type IDSeriesCategory =
  | 'Billing & Orders'
  | 'Masters'
  | 'Sample Process'
  | 'Operations & Stock'
  | 'Utilities & Logs';

export type CounterPeriodType = 'fy' | 'year' | 'global';

export interface IDSeriesDefinition {
  key: IDSeriesKey;
  label: string;
  category: IDSeriesCategory;
  description: string;
  defaultPrefix: string;
  defaultSuffix: string;
  defaultPadDigits: number;
  periodType: CounterPeriodType;
  firestoreCollection: string | null; // null = stored inside generalSettings/id_numbering_settings
  getFirestoreDocId: (fy: string, year: number) => string;
  firestoreSeqField: string;
  localCounterKey?: (fy: string, year: number) => string;
}

export interface IDSeriesConfig {
  key: IDSeriesKey;
  prefix: string;
  suffix: string;
  padDigits: number;
  currentCounter: number;
  updatedAt?: string;
}

export interface IDSeriesViewItem extends IDSeriesDefinition, IDSeriesConfig {
  nextPreview: string;
  firestoreDocPath: string;
}

const GENERAL_SETTINGS_COLLECTION = 'generalSettings';
const NUMBERING_DOC_ID = 'id_numbering_settings';
const STORAGE_KEY = 'perla_id_numbering_settings_v1';

export function getIndianFinancialYear(dateInput?: string | Date): string {
  const d = dateInput instanceof Date ? dateInput : dateInput ? new Date(dateInput) : new Date();
  const valid = isNaN(d.getTime()) ? new Date() : d;
  const month = valid.getMonth() + 1;
  const year = valid.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  const fyEnd = (fyStart + 1) % 100;
  return `${fyStart}-${String(fyEnd).padStart(2, '0')}`;
}

export function getCalendarYear(dateInput?: string | Date): number {
  const d = dateInput instanceof Date ? dateInput : dateInput ? new Date(dateInput) : new Date();
  const valid = isNaN(d.getTime()) ? new Date() : d;
  return valid.getFullYear();
}

export const ID_SERIES_DEFINITIONS: IDSeriesDefinition[] = [
  {
    key: 'invoice_gst',
    label: 'Tax Invoice (With GST)',
    category: 'Billing & Orders',
    description: 'Main GST Tax Invoice & Sample Invoice number series',
    defaultPrefix: 'PTP/{FY}/',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'fy',
    firestoreCollection: 'invoice_counters',
    getFirestoreDocId: (fy) => `invoice_${fy}`,
    firestoreSeqField: 'currentSequence',
    localCounterKey: (fy) => `perla_inv_counter_${fy}`
  },
  {
    key: 'invoice_domestic',
    label: 'Domestic Invoice (Without GST)',
    category: 'Billing & Orders',
    description: 'Non-GST / Domestic billing number series',
    defaultPrefix: 'DOM/{FY}/',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'fy',
    firestoreCollection: 'invoice_counters',
    getFirestoreDocId: (fy) => `invoice_domestic_${fy}`,
    firestoreSeqField: 'currentSequence',
    localCounterKey: (fy) => `perla_inv_domestic_counter_${fy}`
  },
  {
    key: 'po',
    label: 'Purchase Order (PO)',
    category: 'Billing & Orders',
    description: 'Customer Purchase Order numbering',
    defaultPrefix: 'PO/{FY}/',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'fy',
    firestoreCollection: 'po_counters',
    getFirestoreDocId: (fy) => fy,
    firestoreSeqField: 'lastSequence'
  },
  {
    key: 'inward',
    label: 'Inward Receipt Entry',
    category: 'Billing & Orders',
    description: 'Fabric inward receipt voucher numbering',
    defaultPrefix: 'INW/{FY}/',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'fy',
    firestoreCollection: 'inward_counters',
    getFirestoreDocId: (fy) => `inward_${fy}`,
    firestoreSeqField: 'currentValue'
  },
  {
    key: 'outward',
    label: 'Outward Dispatch Entry',
    category: 'Billing & Orders',
    description: 'Finished goods outward dispatch numbering',
    defaultPrefix: 'OUT/{FY}/',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'fy',
    firestoreCollection: 'outward_counters',
    getFirestoreDocId: (fy) => `outward_${fy}`,
    firestoreSeqField: 'currentValue'
  },
  {
    key: 'our_dc',
    label: 'Internal Delivery Challan (DC No)',
    category: 'Billing & Orders',
    description: 'Outward internal DC challan number',
    defaultPrefix: 'DC-PERLA-',
    defaultSuffix: '',
    defaultPadDigits: 0,
    periodType: 'global',
    firestoreCollection: 'outward_counters',
    getFirestoreDocId: () => 'our_dc_number',
    firestoreSeqField: 'currentValue'
  },
  {
    key: 'vendor',
    label: 'Vendor / Customer Code',
    category: 'Masters',
    description: 'Vendor directory master code',
    defaultPrefix: 'VND-',
    defaultSuffix: '',
    defaultPadDigits: 6,
    periodType: 'global',
    firestoreCollection: 'vendor_counters',
    getFirestoreDocId: () => 'vendor_code',
    firestoreSeqField: 'currentValue'
  },
  {
    key: 'employee',
    label: 'Employee ID',
    category: 'Masters',
    description: 'Employee Master ID code',
    defaultPrefix: 'EMP',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'global',
    firestoreCollection: null,
    getFirestoreDocId: () => 'employee_id',
    firestoreSeqField: 'currentCounter'
  },
  {
    key: 'sample_inward',
    label: 'Sample PO / Inward',
    category: 'Sample Process',
    description: 'Sample inward processing batch number',
    defaultPrefix: 'SMP-INW-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'year',
    firestoreCollection: 'sample_counters',
    getFirestoreDocId: (_fy, year) => `smp_inw_${year}`,
    firestoreSeqField: 'currentSeq'
  },
  {
    key: 'sample_outward',
    label: 'Sample Outward',
    category: 'Sample Process',
    description: 'Sample outward dispatch number',
    defaultPrefix: 'SMP-DSP-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'year',
    firestoreCollection: 'sample_counters',
    getFirestoreDocId: (_fy, year) => `smp_dsp_${year}`,
    firestoreSeqField: 'currentSeq'
  },
  {
    key: 'chemical_entry',
    label: 'Chemical Entry',
    category: 'Operations & Stock',
    description: 'Chemical consumption & entry number',
    defaultPrefix: 'CHM-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'year',
    firestoreCollection: 'chemical_counters',
    getFirestoreDocId: (_fy, year) => `entry_seq_${year}`,
    firestoreSeqField: 'currentSeq'
  },
  {
    key: 'wood_entry',
    label: 'Raw Wood Usage',
    category: 'Operations & Stock',
    description: 'Boiler raw wood / firewood usage entry number',
    defaultPrefix: 'WD-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'year',
    firestoreCollection: 'wood_counters',
    getFirestoreDocId: (_fy, year) => `entry_seq_${year}`,
    firestoreSeqField: 'currentSeq'
  },
  {
    key: 'stock_tx',
    label: 'Stock Transaction',
    category: 'Operations & Stock',
    description: 'Warehouse stock movement transaction ID',
    defaultPrefix: 'TX-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'global',
    firestoreCollection: 'stock_counters',
    getFirestoreDocId: () => 'transaction_seq',
    firestoreSeqField: 'currentSeq'
  },
  {
    key: 'chemical_recipe',
    label: 'Chemical Recipe',
    category: 'Operations & Stock',
    description: 'Process recipe identifier',
    defaultPrefix: 'RCP-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'year',
    firestoreCollection: 'chemical_recipe_counters',
    getFirestoreDocId: (_fy, year) => `recipe_seq_${year}`,
    firestoreSeqField: 'currentSeq'
  },
  {
    key: 'purchase',
    label: 'Raw Material Purchase',
    category: 'Operations & Stock',
    description: 'Raw material purchase voucher number',
    defaultPrefix: 'PUR-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'year',
    firestoreCollection: 'purchase_counters',
    getFirestoreDocId: (_fy, year) => `pur_${year}`,
    firestoreSeqField: 'currentValue'
  },
  {
    key: 'eb_reading',
    label: 'EB Monitoring Reading',
    category: 'Utilities & Logs',
    description: 'Electricity meter reading log ID',
    defaultPrefix: 'EB-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'year',
    firestoreCollection: 'eb_counters',
    getFirestoreDocId: (_fy, year) => `reading_seq_${year}`,
    firestoreSeqField: 'currentSeq'
  },
  {
    key: 'misc_entry',
    label: 'Miscellaneous Entry',
    category: 'Utilities & Logs',
    description: 'Misc spending & credit entry number',
    defaultPrefix: 'MSC-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'year',
    firestoreCollection: 'misc_counters',
    getFirestoreDocId: (_fy, year) => `entry_seq_${year}`,
    firestoreSeqField: 'currentSeq'
  },
  {
    key: 'vehicle_log',
    label: 'Vehicle Daily Log',
    category: 'Utilities & Logs',
    description: 'Transportation daily trip entry ID',
    defaultPrefix: 'VLOG-{YYYY}-',
    defaultSuffix: '',
    defaultPadDigits: 4,
    periodType: 'year',
    firestoreCollection: 'vehicle_counters',
    getFirestoreDocId: (_fy, year) => `vehicle_daily_${year}`,
    firestoreSeqField: 'currentSeq'
  }
];

const DEFINITION_MAP = new Map<IDSeriesKey, IDSeriesDefinition>(
  ID_SERIES_DEFINITIONS.map((d) => [d.key, d])
);

let memoryConfigs: Record<string, IDSeriesConfig> | null = null;
let loadedFromFirestore = false;

function buildDefaultConfig(def: IDSeriesDefinition): IDSeriesConfig {
  return {
    key: def.key,
    prefix: def.defaultPrefix,
    suffix: def.defaultSuffix,
    padDigits: def.defaultPadDigits,
    currentCounter: 0
  };
}

function readLocalConfigs(): Record<string, IDSeriesConfig> {
  if (memoryConfigs) return memoryConfigs;
  const defaults: Record<string, IDSeriesConfig> = {};
  ID_SERIES_DEFINITIONS.forEach((d) => {
    defaults[d.key] = buildDefaultConfig(d);
  });

  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          ID_SERIES_DEFINITIONS.forEach((d) => {
            if (parsed[d.key]) {
              defaults[d.key] = {
                ...defaults[d.key],
                ...parsed[d.key],
                key: d.key
              };
            }
          });
        }
      }
    } catch {}
  }

  memoryConfigs = defaults;
  return defaults;
}

function writeLocalConfigs(map: Record<string, IDSeriesConfig>) {
  memoryConfigs = map;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch {}
  }
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class NumberingSeriesService {
  static getDefinition(key: IDSeriesKey): IDSeriesDefinition {
    return DEFINITION_MAP.get(key)!;
  }

  static resolveTokens(template: string, opts?: { fy?: string; year?: number }): string {
    const fy = opts?.fy || getIndianFinancialYear();
    const year = opts?.year || getCalendarYear();
    return (template || '')
      .replace(/\{FY\}/gi, fy)
      .replace(/\{YYYY\}/gi, String(year))
      .replace(/\{YY\}/gi, String(year).slice(-2));
  }

  static formatNumber(
    config: Pick<IDSeriesConfig, 'prefix' | 'suffix' | 'padDigits'>,
    seq: number,
    opts?: { fy?: string; year?: number }
  ): string {
    const pre = this.resolveTokens(config.prefix, opts);
    const suf = this.resolveTokens(config.suffix, opts);
    const digits = Math.max(0, Number(config.padDigits) || 0);
    const numStr = digits > 0 ? String(seq).padStart(digits, '0') : String(seq);
    return `${pre}${numStr}${suf}`;
  }

  static buildMatchRegex(
    config: Pick<IDSeriesConfig, 'prefix' | 'suffix'>,
    opts?: { fy?: string; year?: number }
  ): RegExp {
    const pre = escapeRegex(this.resolveTokens(config.prefix, opts));
    const suf = escapeRegex(this.resolveTokens(config.suffix, opts));
    return new RegExp(`^${pre}(\\d+)${suf}$`, 'i');
  }

  static getConfigSync(key: IDSeriesKey): IDSeriesConfig {
    const map = readLocalConfigs();
    return map[key] || buildDefaultConfig(this.getDefinition(key));
  }

  static async getConfig(key: IDSeriesKey, isDemo: boolean = false): Promise<IDSeriesConfig> {
    if (!loadedFromFirestore && !isDemo) {
      await this.ensureLoaded(isDemo);
    }
    return this.getConfigSync(key);
  }

  static async ensureLoaded(isDemo: boolean = false): Promise<Record<string, IDSeriesConfig>> {
    const localMap = readLocalConfigs();
    if (isDemo) return localMap;

    try {
      const snap = await getDoc(doc(db, GENERAL_SETTINGS_COLLECTION, NUMBERING_DOC_ID));
      if (snap.exists()) {
        const data = snap.data()?.series || {};
        const merged: Record<string, IDSeriesConfig> = { ...localMap };
        ID_SERIES_DEFINITIONS.forEach((def) => {
          if (data[def.key]) {
            merged[def.key] = {
              key: def.key,
              prefix: data[def.key].prefix ?? def.defaultPrefix,
              suffix: data[def.key].suffix ?? def.defaultSuffix,
              padDigits:
                data[def.key].padDigits !== undefined
                  ? Number(data[def.key].padDigits)
                  : def.defaultPadDigits,
              currentCounter: Number(data[def.key].currentCounter ?? merged[def.key].currentCounter ?? 0),
              updatedAt: data[def.key].updatedAt || ''
            };
          }
        });
        writeLocalConfigs(merged);
        loadedFromFirestore = true;
        return merged;
      }
      loadedFromFirestore = true;
    } catch (err) {
      console.warn('Could not load numbering settings from Firestore:', err);
    }
    return localMap;
  }

  /**
   * Loads all 18 series definitions merged with saved prefix/suffix/digits AND real-time live counters
   * read directly from every Firestore counter document.
   */
  static async loadAllWithLiveCounters(isDemo: boolean = false): Promise<IDSeriesViewItem[]> {
    const configMap = await this.ensureLoaded(isDemo);
    const fy = getIndianFinancialYear();
    const year = getCalendarYear();

    const items = await Promise.all(
      ID_SERIES_DEFINITIONS.map(async (def) => {
        const cfg = configMap[def.key] || buildDefaultConfig(def);
        let liveCounter = Number(cfg.currentCounter || 0);
        const docId = def.getFirestoreDocId(fy, year);

        if (!isDemo && def.firestoreCollection) {
          try {
            const snap = await getDoc(doc(db, def.firestoreCollection, docId));
            if (snap.exists()) {
              const data = snap.data();
              const rawVal =
                data?.[def.firestoreSeqField] ??
                data?.currentSequence ??
                data?.lastSequence ??
                data?.currentValue ??
                data?.currentSeq;
              if (rawVal !== undefined && !isNaN(Number(rawVal))) {
                liveCounter = Number(rawVal);
              }
            }
          } catch (err) {
            console.warn(`Failed reading counter ${def.firestoreCollection}/${docId}:`, err);
          }
        } else if (def.key === 'employee') {
          try {
            const rawEmp = localStorage.getItem('perla_employee_master_cache');
            if (rawEmp) {
              const emps = JSON.parse(rawEmp);
              if (Array.isArray(emps)) {
                const rx = this.buildMatchRegex(cfg, { fy, year });
                let maxEmp = 0;
                emps.forEach((e: any) => {
                  const m = (e?.employeeId || '').trim().match(rx);
                  if (m) maxEmp = Math.max(maxEmp, parseInt(m[1], 10) || 0);
                });
                if (liveCounter === 0 && maxEmp > 0) liveCounter = maxEmp;
              }
            }
          } catch {}
        }

        const mergedCfg: IDSeriesConfig = {
          ...cfg,
          currentCounter: liveCounter
        };

        return {
          ...def,
          ...mergedCfg,
          nextPreview: this.formatNumber(mergedCfg, liveCounter + 1, { fy, year }),
          firestoreDocPath: def.firestoreCollection
            ? `${def.firestoreCollection}/${docId}`
            : `${GENERAL_SETTINGS_COLLECTION}/${NUMBERING_DOC_ID}`
        };
      })
    );

    return items;
  }

  /**
   * Saves updated prefix, suffix, digits, and current counter for one or all series directly into
   * Firestore (`generalSettings/id_numbering_settings` + every individual counter document + local cache).
   */
  static async saveAllSeries(
    items: Array<Pick<IDSeriesConfig, 'key' | 'prefix' | 'suffix' | 'padDigits' | 'currentCounter'>>,
    userId: string = 'admin',
    isDemo: boolean = false
  ): Promise<void> {
    const fy = getIndianFinancialYear();
    const year = getCalendarYear();
    const nowIso = new Date().toISOString();
    const existingMap = { ...readLocalConfigs() };

    const seriesPayload: Record<string, IDSeriesConfig> = {};

    for (const item of items) {
      const def = this.getDefinition(item.key);
      if (!def) continue;

      const cleanCounter = Math.max(0, Math.floor(Number(item.currentCounter) || 0));
      const cleanDigits = Math.max(0, Math.min(10, Math.floor(Number(item.padDigits) || 0)));

      const cleanCfg: IDSeriesConfig = {
        key: item.key,
        prefix: item.prefix ?? def.defaultPrefix,
        suffix: item.suffix ?? '',
        padDigits: cleanDigits,
        currentCounter: cleanCounter,
        updatedAt: nowIso
      };

      existingMap[item.key] = cleanCfg;
      seriesPayload[item.key] = cleanCfg;

      // Sync local counter keys if applicable
      if (def.localCounterKey && typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(def.localCounterKey(fy, year), String(cleanCounter));
        } catch {}
      }
    }

    writeLocalConfigs(existingMap);

    if (isDemo) return;

    // 1. Save master numbering settings doc in Firestore
    await setDoc(
      doc(db, GENERAL_SETTINGS_COLLECTION, NUMBERING_DOC_ID),
      {
        series: seriesPayload,
        updatedAt: nowIso,
        updatedBy: userId
      },
      { merge: true }
    );

    // 2. Update every live Firestore counter document directly so DB sequence matches immediately
    await Promise.all(
      items.map(async (item) => {
        const def = this.getDefinition(item.key);
        if (!def || !def.firestoreCollection) return;

        const cleanCounter = Math.max(0, Math.floor(Number(item.currentCounter) || 0));
        const docId = def.getFirestoreDocId(fy, year);
        const counterRef = doc(db, def.firestoreCollection, docId);
        const resolvedPrefix = this.resolveTokens(item.prefix ?? def.defaultPrefix, { fy, year });

        const docUpdate: Record<string, any> = {
          [def.firestoreSeqField]: cleanCounter,
          updatedAt: Timestamp.now()
        };

        if (def.key === 'invoice_gst' || def.key === 'invoice_domestic') {
          docUpdate.financialYear = fy;
          docUpdate.series = resolvedPrefix.replace(/\/+$/, '');
        } else if (def.key === 'po') {
          docUpdate.financialYear = fy;
          docUpdate.prefix = resolvedPrefix.replace(/\/+$/, '');
        } else if (def.key === 'inward' || def.key === 'outward' || def.key === 'our_dc' || def.key === 'vendor') {
          docUpdate.counterKey = docId;
          if (def.periodType === 'fy') docUpdate.financialYear = fy;
        } else if (def.periodType === 'year') {
          docUpdate.year = year;
        }

        await setDoc(counterRef, docUpdate, { merge: true });
      })
    );
  }

  /**
   * Advances stored employee counter when a new employee is created
   */
  static async bumpEmployeeCounter(newSeq: number, isDemo: boolean = false): Promise<void> {
    const cfg = this.getConfigSync('employee');
    if (newSeq <= cfg.currentCounter) return;
    const updated: IDSeriesConfig = { ...cfg, currentCounter: newSeq, updatedAt: new Date().toISOString() };
    const map = { ...readLocalConfigs(), employee: updated };
    writeLocalConfigs(map);
    if (!isDemo) {
      try {
        await setDoc(
          doc(db, GENERAL_SETTINGS_COLLECTION, NUMBERING_DOC_ID),
          { series: { employee: updated }, updatedAt: updated.updatedAt },
          { merge: true }
        );
      } catch {}
    }
  }
}
