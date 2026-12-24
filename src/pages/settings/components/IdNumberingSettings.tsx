import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Save,
  Search,
  RotateCcw,
  Hash,
  Database,
  Info,
  Lock
} from 'lucide-react';
import {
  IDSeriesCategory,
  IDSeriesConfig,
  IDSeriesKey,
  IDSeriesViewItem,
  NumberingSeriesService,
  getCalendarYear,
  getIndianFinancialYear
} from '../../../services/numberingSeriesService';
import { Button } from '../../../components/ui/Button';
import { useAuth } from '../../../context/AuthContext';

interface IdNumberingSettingsProps {
  currentUserId: string;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface EditableSeriesRow {
  prefix: string;
  suffix: string;
  padDigits: number;
  currentCounter: number;
}

const CATEGORY_TABS: Array<'All' | IDSeriesCategory> = [
  'All',
  'Billing & Orders',
  'Masters',
  'Sample Process',
  'Operations & Stock',
  'Utilities & Logs'
];

export const IdNumberingSettings: React.FC<IdNumberingSettingsProps> = ({
  currentUserId,
  onNotify
}) => {
  const { isDemoMode, isModuleEditLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('settings');

  const [items, setItems] = useState<IDSeriesViewItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, EditableSeriesRow>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [savingAll, setSavingAll] = useState<boolean>(false);
  const [savingRowKey, setSavingRowKey] = useState<IDSeriesKey | null>(null);
  const [search, setSearch] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | IDSeriesCategory>('All');
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const fy = getIndianFinancialYear();
  const calYear = getCalendarYear();

  const buildDraftMap = (list: IDSeriesViewItem[]): Record<string, EditableSeriesRow> => {
    const map: Record<string, EditableSeriesRow> = {};
    list.forEach((item) => {
      map[item.key] = {
        prefix: item.prefix,
        suffix: item.suffix,
        padDigits: item.padDigits,
        currentCounter: item.currentCounter
      };
    });
    return map;
  };

  const loadSeries = async (showToast = false) => {
    setLoading(true);
    try {
      const list = await NumberingSeriesService.loadAllWithLiveCounters(isDemoMode);
      setItems(list);
      setDrafts(buildDraftMap(list));
      if (showToast && onNotify) {
        onNotify('info', 'Refreshed live counters and ID formats from database.');
      }
    } catch (err) {
      console.error('Failed to load ID numbering settings:', err);
      setBanner({
        type: 'error',
        message: 'Could not load live counters from Firestore. Showing cached settings.'
      });
      if (onNotify) {
        onNotify('error', 'Failed to load ID numbering settings from database.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSeries(false);
  }, [isDemoMode]);

  const isRowDirty = (item: IDSeriesViewItem): boolean => {
    const d = drafts[item.key];
    if (!d) return false;
    return (
      d.prefix !== item.prefix ||
      d.suffix !== item.suffix ||
      Number(d.padDigits) !== Number(item.padDigits) ||
      Number(d.currentCounter) !== Number(item.currentCounter)
    );
  };

  const dirtyItems = useMemo(() => items.filter((item) => isRowDirty(item)), [items, drafts]);
  const hasAnyDirty = dirtyItems.length > 0;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const draft = drafts[item.key];
      return (
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.firestoreDocPath.toLowerCase().includes(q) ||
        (draft?.prefix || item.prefix).toLowerCase().includes(q) ||
        (draft?.suffix || item.suffix).toLowerCase().includes(q)
      );
    });
  }, [items, drafts, categoryFilter, search]);

  const updateDraftField = <K extends keyof EditableSeriesRow>(
    key: IDSeriesKey,
    field: K,
    value: EditableSeriesRow[K]
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value
      }
    }));
    setBanner(null);
  };

  const resetRow = (item: IDSeriesViewItem) => {
    setDrafts((prev) => ({
      ...prev,
      [item.key]: {
        prefix: item.prefix,
        suffix: item.suffix,
        padDigits: item.padDigits,
        currentCounter: item.currentCounter
      }
    }));
  };

  const resetAllDrafts = () => {
    setDrafts(buildDraftMap(items));
    setBanner({ type: 'info', message: 'Unsaved edits reverted.' });
    if (onNotify) onNotify('info', 'Reverted unsaved counter and prefix changes.');
  };

  const buildPayloadForItem = (
    item: IDSeriesViewItem
  ): Pick<IDSeriesConfig, 'key' | 'prefix' | 'suffix' | 'padDigits' | 'currentCounter'> => {
    const d = drafts[item.key] || {
      prefix: item.prefix,
      suffix: item.suffix,
      padDigits: item.padDigits,
      currentCounter: item.currentCounter
    };
    return {
      key: item.key,
      prefix: d.prefix,
      suffix: d.suffix,
      padDigits: Math.max(1, Math.min(10, Math.floor(Number(d.padDigits) || item.defaultPadDigits))),
      currentCounter: Math.max(0, Math.floor(Number(d.currentCounter) || 0))
    };
  };

  const handleSaveSingleRow = async (item: IDSeriesViewItem) => {
    if (isEditLocked) return;
    setSavingRowKey(item.key);
    setBanner(null);
    try {
      const payload = buildPayloadForItem(item);
      await NumberingSeriesService.saveAllSeries([payload], currentUserId, isDemoMode);
      const refreshed = await NumberingSeriesService.loadAllWithLiveCounters(isDemoMode);
      setItems(refreshed);
      setDrafts(buildDraftMap(refreshed));
      const msg = `Updated "${item.label}" prefix, suffix & database counter (${payload.currentCounter}).`;
      setBanner({ type: 'success', message: msg });
      if (onNotify) onNotify('success', msg);
    } catch (err: any) {
      console.error(`Failed to update ${item.key}:`, err);
      const msg = `Failed to update "${item.label}" in database: ${err?.message || 'Permission or network error'}`;
      setBanner({ type: 'error', message: msg });
      if (onNotify) onNotify('error', msg);
    } finally {
      setSavingRowKey(null);
    }
  };

  const handleSaveAll = async () => {
    if (isEditLocked) return;
    setSavingAll(true);
    setBanner(null);
    try {
      const targetItems = hasAnyDirty ? dirtyItems : items;
      const payloads = targetItems.map((item) => buildPayloadForItem(item));
      await NumberingSeriesService.saveAllSeries(payloads, currentUserId, isDemoMode);
      const refreshed = await NumberingSeriesService.loadAllWithLiveCounters(isDemoMode);
      setItems(refreshed);
      setDrafts(buildDraftMap(refreshed));
      const msg = `Updated ${payloads.length} ID series & counters in Firestore database.`;
      setBanner({ type: 'success', message: msg });
      if (onNotify) onNotify('success', msg);
    } catch (err: any) {
      console.error('Failed to save all ID numbering settings:', err);
      const msg = `Failed to update database counters: ${err?.message || 'Permission or network error'}`;
      setBanner({ type: 'error', message: msg });
      if (onNotify) onNotify('error', msg);
    } finally {
      setSavingAll(false);
    }
  };

  const getNextPreview = (item: IDSeriesViewItem): string => {
    const d = drafts[item.key];
    const prefix = d?.prefix ?? item.prefix;
    const suffix = d?.suffix ?? item.suffix;
    const padDigits = Math.max(1, Math.min(10, Number(d?.padDigits ?? item.padDigits) || item.defaultPadDigits));
    const currentCounter = Math.max(0, Math.floor(Number(d?.currentCounter ?? item.currentCounter) || 0));
    return NumberingSeriesService.formatNumber(
      { prefix, suffix, padDigits },
      currentCounter + 1,
      { fy, year: calYear }
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Hash className="w-5 h-5 text-[#1F4E79]" />
              <h2 className="text-lg font-bold text-[#1F4E79] tracking-tight">
                ID Numbering & Counters
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600">
                {items.length} Series
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Configure prefixes, suffixes, digit padding, and live database sequence counters for every ERP document.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => loadSeries(true)}
              disabled={loading || savingAll}
              icon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />}
            >
              Refresh Live
            </Button>

            {hasAnyDirty && (
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={resetAllDrafts}
                disabled={savingAll}
                icon={<RotateCcw className="w-4 h-4" />}
              >
                Discard ({dirtyItems.length})
              </Button>
            )}

            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={handleSaveAll}
              disabled={isEditLocked || loading || savingAll || !hasAnyDirty}
              icon={
                savingAll ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )
              }
            >
              {savingAll
                ? 'Updating DB...'
                : hasAnyDirty
                ? `Update (${dirtyItems.length})`
                : 'Update'}
            </Button>
          </div>
        </div>

        {/* Dynamic Token Guide */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
              <Info className="w-3.5 h-3.5 text-[#1F4E79]" />
              Supported dynamic placeholders:
            </span>
            <code className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-slate-800">
              {'{FY}'}
            </code>
            <span className="text-slate-400">({fy})</span>
            <code className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-slate-800">
              {'{YYYY}'}
            </code>
            <span className="text-slate-400">({calYear})</span>
            <code className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-slate-800">
              {'{YY}'}
            </code>
            <span className="text-slate-400">({String(calYear).slice(-2)})</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-500">
            <Database className="w-3.5 h-3.5 text-slate-400" />
            <span>
              Counter = last used seq (Next ID = Counter + 1)
            </span>
          </div>
        </div>
      </div>

      {/* Edit Lock / Save Feedback Banner */}
      {isEditLocked && (
        <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Access Lock is enabled for Settings. Unlock Settings from the top-right Access Lock button to update counters or formats.
          </span>
        </div>
      )}

      {banner && (
        <div
          className={`flex items-center gap-2.5 p-3.5 rounded-xl border text-xs font-semibold ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : banner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-sky-50 border-sky-200 text-sky-800'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : banner.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <Info className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Search & Category Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search module, prefix, suffix or Firestore counter path..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F4E79]/20 focus:border-[#1F4E79]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_TABS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Main Editable Table */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
            <RefreshCw className="w-6 h-6 animate-spin text-[#1F4E79]" />
            <span>Loading live ID counters and formats from database...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">
            No ID numbering series match your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 w-10">#</th>
                  <th className="py-3 px-3 min-w-[210px]">Document / Module</th>
                  <th className="py-3 px-2.5 min-w-[140px]">Prefix</th>
                  <th className="py-3 px-2.5 min-w-[100px]">Suffix</th>
                  <th className="py-3 px-2.5 w-20 text-center">Digits</th>
                  <th className="py-3 px-2.5 w-28">Counter</th>
                  <th className="py-3 px-3 min-w-[160px]">Next ID Preview</th>
                  <th className="py-3 px-4 w-28 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredItems.map((item, idx) => {
                  const draft = drafts[item.key] || {
                    prefix: item.prefix,
                    suffix: item.suffix,
                    padDigits: item.padDigits,
                    currentCounter: item.currentCounter
                  };
                  const dirty = isRowDirty(item);
                  const isRowSaving = savingRowKey === item.key;
                  const nextPreview = getNextPreview(item);

                  return (
                    <tr
                      key={item.key}
                      className={`transition ${dirty ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'}`}
                    >
                      <td className="py-3 px-4 text-slate-400 font-medium align-top pt-4">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <span>{item.label}</span>
                          {dirty && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold uppercase tracking-wide">
                              Edited
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          {item.description}
                        </p>
                        <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                          <Database className="w-2.5 h-2.5" />
                          <span>{item.firestoreDocPath}</span>
                        </div>
                      </td>

                      <td className="py-3 px-2.5 align-top">
                        <input
                          type="text"
                          value={draft.prefix}
                          disabled={isEditLocked || savingAll || isRowSaving}
                          onChange={(e) => updateDraftField(item.key, 'prefix', e.target.value)}
                          placeholder="Prefix"
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F4E79]/20 focus:border-[#1F4E79] disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>

                      <td className="py-3 px-2.5 align-top">
                        <input
                          type="text"
                          value={draft.suffix}
                          disabled={isEditLocked || savingAll || isRowSaving}
                          onChange={(e) => updateDraftField(item.key, 'suffix', e.target.value)}
                          placeholder="Optional"
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F4E79]/20 focus:border-[#1F4E79] disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>

                      <td className="py-3 px-2.5 align-top">
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={draft.padDigits}
                          disabled={isEditLocked || savingAll || isRowSaving}
                          onChange={(e) =>
                            updateDraftField(
                              item.key,
                              'padDigits',
                              Math.max(1, Math.min(10, parseInt(e.target.value || '1', 10) || 1))
                            )
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono text-center bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F4E79]/20 focus:border-[#1F4E79] disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>

                      <td className="py-3 px-2.5 align-top">
                        <input
                          type="number"
                          min={0}
                          value={draft.currentCounter}
                          disabled={isEditLocked || savingAll || isRowSaving}
                          onChange={(e) =>
                            updateDraftField(
                              item.key,
                              'currentCounter',
                              Math.max(0, parseInt(e.target.value || '0', 10) || 0)
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F4E79]/20 focus:border-[#1F4E79] disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>

                      <td className="py-3 px-3 align-top pt-3.5">
                        <code className="inline-block px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200/80 font-mono font-bold text-[11px] text-[#1F4E79] break-all">
                          {nextPreview}
                        </code>
                      </td>

                      <td className="py-3 px-4 align-top text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {dirty && (
                            <button
                              type="button"
                              onClick={() => resetRow(item)}
                              disabled={isRowSaving || savingAll}
                              title="Revert row"
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleSaveSingleRow(item)}
                            disabled={isEditLocked || !dirty || savingAll || isRowSaving}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed ${
                              dirty && !isEditLocked
                                ? 'bg-slate-900 text-white hover:bg-slate-800 shadow-2xs'
                                : 'bg-slate-100 text-slate-400 border border-slate-200'
                            }`}
                          >
                            {isRowSaving ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Save className="w-3.5 h-3.5" />
                            )}
                            <span>{isRowSaving ? 'Saving' : 'Update'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom Sticky-Friendly Action Bar when edits exist */}
      {hasAnyDirty && (
        <div className="bg-slate-900 text-white rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
          <div className="text-xs">
            <span className="font-bold">{dirtyItems.length}</span> unsaved change
            {dirtyItems.length === 1 ? '' : 's'} ready to write to Firestore & local counters.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAllDrafts}
              disabled={savingAll}
              className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Discard Changes
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={isEditLocked || savingAll}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {savingAll ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{savingAll ? 'Updating Database...' : 'Update Database'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
