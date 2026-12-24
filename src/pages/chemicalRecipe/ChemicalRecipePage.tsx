import React, { useState, useEffect, useMemo, useCallback } from 'react';
import ExcelJS from 'exceljs';
import {
  Beaker,
  Plus,
  Search,
  RefreshCw,
  SlidersHorizontal,
  X,
  RotateCcw,
  Eye,
  Edit,
  Trash2,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  Building2,
  Layers,
  FlaskConical,
  Droplets,
  Download
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { ValidationToast } from '../../components/ui/ValidationToast';
import {
  TableMaximizeWrapper,
  TableTotalsFooter
} from '../../components/ui/TableMaximizeWrapper';
import { SearchableSelect, SelectOption, SelectOptionGroup } from '../inward/components/SearchableSelect';
import {
  ChemicalRecipe,
  ChemicalRecipeIngredient,
  ChemicalRecipeWaterEntry
} from '../../types/chemicalRecipe';
import { MasterItem } from '../../types/item';
import { Vendor } from '../../types/vendor';
import { PurchaseOrder, POColourLine } from '../../types/po';
import { InwardEntry } from '../../types/inward';
import { OutwardEntry } from '../../types/outward';
import { Invoice } from '../../types/invoice';
import { ChemicalRecipeService } from '../../services/chemicalRecipeService';
import { ChemicalRecipePdfService } from '../../services/chemicalRecipePdfService';
import { ItemService } from '../../services/itemService';
import { WarehouseService } from '../../services/warehouseService';
import { VendorService } from '../../services/vendorService';
import { POService } from '../../services/poService';
import { InwardService } from '../../services/inwardService';
import { OutwardService } from '../../services/outwardService';
import { InvoiceService } from '../../services/invoiceService';
import { convertQuantity, getCompatibleUnits, normalizeUnit } from '../../utils/unitConversion';
import { formatDate, formatQty2, round2 } from '../../utils/formatters';

interface EligibleColourLineInfo {
  lineId: string;
  colourName: string;
  colourCode?: string | null;
  processType: string;
  unit: string;
  orderedQty: number;
  inwardQty: number;
  outwardQty: number;
  balanceQty: number;
  line: POColourLine;
}

interface RecipeChemicalDraftRow {
  rowKey: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  companyName?: string;
  baseUnit: string;
  requiredQty: string;
  unit: string;
  rate: number;
}

interface RecipeWaterDraftRow {
  rowKey: string;
  stage: string;
  requiredQty: string;
  unit: string;
}

interface ColourRecipeBlock {
  blockKey: string;
  poLineId: string;
  knownQuantity: string;
  waterRows: RecipeWaterDraftRow[];
  chemicalRows: RecipeChemicalDraftRow[];
  notes: string;
}

function formatDose(val: number): string {
  const num = Number(val) || 0;
  if (num === 0) return '0';
  const rounded = Math.round(num * 1000000) / 1000000;
  return String(rounded);
}

function formatSubUnitHint(qty: number, unit: string): string | null {
  const norm = normalizeUnit(unit);
  if (norm === 'kg' && qty > 0 && qty < 1) {
    return `${formatDose(qty * 1000)} g`;
  }
  if (norm === 'l' && qty > 0 && qty < 1) {
    return `${formatDose(qty * 1000)} ml`;
  }
  return null;
}

function getEntryInwardQty(inw: InwardEntry): number {
  return (
    Number(inw.totalQuantity) ||
    (inw.lines || []).reduce((s, l) => s + (Number(l.receivedQty) || 0), 0)
  );
}

function getEntryOutwardQty(outw: OutwardEntry): number {
  return (
    Number(outw.totalQuantity) ||
    (outw.lines || []).reduce((s, l) => s + (Number(l.dispatchQty) || 0), 0)
  );
}

function doesEntryMatchPo(entry: { poId?: string; poNumberSnapshot?: string; poNumber?: string }, po: PurchaseOrder): boolean {
  const poKeyId = po.id || po.poId;
  const poNumLower = (po.poNumber || '').trim().toLowerCase();
  if (entry.poId && poKeyId && entry.poId === poKeyId) return true;
  if (entry.poId && po.poId && entry.poId === po.poId) return true;
  const snapLower = (entry.poNumberSnapshot || entry.poNumber || '').trim().toLowerCase();
  return Boolean(poNumLower && snapLower && snapLower === poNumLower);
}

export const ChemicalRecipePage: React.FC = () => {
  const { user, isDemoMode, canView, isModuleEditLocked, isModuleDeleteLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('chemical-recipe');
  const isDeleteLocked = isModuleDeleteLocked('chemical-recipe');

  // Core data states
  const [recipes, setRecipes] = useState<ChemicalRecipe[]>(() => ChemicalRecipeService.getCache());
  const [chemicalItems, setChemicalItems] = useState<MasterItem[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [inwardEntries, setInwardEntries] = useState<InwardEntry[]>([]);
  const [outwardEntries, setOutwardEntries] = useState<OutwardEntry[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Table search, column filters, sort
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchColumn, setSearchColumn] = useState<string>('ALL');
  const [showColumnFilters, setShowColumnFilters] = useState<boolean>(false);
  const [columnFilters, setColumnFilters] = useState<{
    recipeNumber: string;
    companyName: string;
    poNumber: string;
    colourName: string;
    knownQuantity: string;
    chemicals: string;
  }>({
    recipeNumber: '',
    companyName: '',
    poNumber: '',
    colourName: '',
    knownQuantity: '',
    chemicals: ''
  });
  const [sortField, setSortField] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc' | 'normal'>('normal');

  // Modals & notifications
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingRecipe, setEditingRecipe] = useState<ChemicalRecipe | null>(null);
  const [viewRecipe, setViewRecipe] = useState<ChemicalRecipe | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChemicalRecipe | null>(null);

  useEffect(() => {
    if (!isFormOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !saving) {
        setIsFormOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFormOpen, saving]);

  // Recipe Builder Form States
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [selectedCompanyName, setSelectedCompanyName] = useState<string>('');
  const [selectedPoId, setSelectedPoId] = useState<string>('');
  const [colourBlocks, setColourBlocks] = useState<ColourRecipeBlock[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  };

  const makeEmptyChemRow = (): RecipeChemicalDraftRow => ({
    rowKey: `chem_row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    itemId: '',
    itemCode: '',
    itemName: '',
    companyName: '',
    baseUnit: 'kg',
    requiredQty: '',
    unit: 'kg',
    rate: 0
  });

  const makeEmptyWaterRow = (): RecipeWaterDraftRow => ({
    rowKey: `water_row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    stage: '',
    requiredQty: '',
    unit: 'l'
  });

  const makeEmptyColourBlock = (poLineId: string = ''): ColourRecipeBlock => ({
    blockKey: `clr_block_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    poLineId,
    knownQuantity: '',
    waterRows: [],
    chemicalRows: [makeEmptyChemRow()],
    notes: ''
  });

  // Load all required ERP datasets
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        fetchedRecipes,
        itemsRes,
        stockList,
        vendorsRes,
        poRes,
        inwardRes,
        outwardList,
        invoiceRes
      ] = await Promise.all([
        ChemicalRecipeService.getRecipes(isDemoMode),
        ItemService.getItems({ status: 'active' }, { page: 1, pageSize: 1000 }, isDemoMode),
        WarehouseService.getStockItems().catch(() => []),
        VendorService.getVendors({}, { page: 1, pageSize: 500 }, isDemoMode),
        POService.getPurchaseOrders({}, { page: 1, pageSize: 1000 }, isDemoMode),
        InwardService.getInwardEntries({}, { page: 1, pageSize: 1000 }, isDemoMode).catch(() => ({
          inwards: [] as InwardEntry[]
        })),
        OutwardService.getAllPostedOutwards(isDemoMode).catch(() => [] as OutwardEntry[]),
        InvoiceService.getInvoices({}, { page: 1, pageSize: 1000 }, isDemoMode).catch(() => ({
          invoices: [] as Invoice[]
        }))
      ]);

      const stockMap = new Map(stockList.map((s) => [s.itemId, s]));

      // Strictly keep active Textile Processing Chemicals from Item Master
      const textileChemicals = (itemsRes.items || [])
        .filter((it) => {
          const catLower = (it.categoryName || '').toLowerCase();
          const codeUpper = (it.itemCode || '').toUpperCase();
          const isFirewood =
            it.itemType === 'firewood' ||
            codeUpper.startsWith('RWD') ||
            catLower.includes('firewood') ||
            catLower.includes('wood');
          if (isFirewood) return false;

          return (
            it.itemType === 'chemical' ||
            codeUpper.startsWith('CHM') ||
            catLower.includes('textile processing chemical') ||
            catLower.includes('chem') ||
            Boolean(it.chemicalDetails)
          );
        })
        .map((it) => {
          const ws = stockMap.get(it.id) || stockMap.get(it.itemId);
          return ws
            ? {
                ...it,
                currentStock: ws.availableStock,
                defaultPurchaseRate: ws.averageRate ?? it.defaultPurchaseRate
              }
            : it;
        });

      setRecipes(fetchedRecipes || []);
      setChemicalItems(textileChemicals);
      setVendors(vendorsRes.vendors || []);
      setPurchaseOrders(poRes.pos || []);
      setInwardEntries(inwardRes.inwards || []);
      setOutwardEntries(outwardList || []);
      setInvoices(invoiceRes.invoices || []);
    } catch (err) {
      console.error('Error loading Chemical Recipe workspace:', err);
      showToast('error', 'Failed to load Chemical Recipe data.');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Build invoiced PO keys (exclude cancelled invoices)
  const invoicedPoKeys = useMemo(() => {
    const ids = new Set<string>();
    const nums = new Set<string>();
    invoices.forEach((inv) => {
      if ((inv.status || '').toLowerCase() === 'cancelled') return;
      (inv.purchaseOrderIds || []).forEach((id) => {
        if (id) ids.add(id);
      });
      if (inv.poNumber) nums.add(inv.poNumber.trim().toLowerCase());
      (inv.poNumbers || []).forEach((pn) => {
        if (pn) nums.add(pn.trim().toLowerCase());
      });
      (inv.lines || []).forEach((line) => {
        if (line.purchaseOrderId) ids.add(line.purchaseOrderId);
        if (line.poNumber) nums.add(line.poNumber.trim().toLowerCase());
      });
    });
    return { ids, nums };
  }, [invoices]);

  // Build vendor lookup map
  const vendorNameMap = useMemo(() => {
    const map = new Map<string, string>();
    vendors.forEach((v) => {
      if (v.id) map.set(v.id, v.companyName);
      if (v.vendorId) map.set(v.vendorId, v.companyName);
    });
    return map;
  }, [vendors]);

  const resolvePoCompany = useCallback(
    (po: PurchaseOrder): { companyId: string; companyName: string } => {
      const cId = po.customerId || po.customerVendorId || '';
      const cName =
        (cId && vendorNameMap.get(cId)) ||
        po.customerName ||
        po.customerCompanyNameSnapshot ||
        'Customer';
      return { companyId: cId || cName.toLowerCase(), companyName: cName };
    },
    [vendorNameMap]
  );

  // Eligible POs: must have inward (> 0), NOT fully dispatched (outward < inward), and NOT invoiced
  const eligiblePos = useMemo(() => {
    return purchaseOrders
      .filter((po) => {
        if ((po.status || '').toLowerCase() === 'cancelled') return false;
        const poKeyId = po.id || po.poId;
        if (editingRecipe && (editingRecipe.poId === poKeyId || editingRecipe.poId === po.poId)) {
          return true;
        }

        const poNumLower = (po.poNumber || '').trim().toLowerCase();
        const isInvoiced =
          Boolean(po.id && invoicedPoKeys.ids.has(po.id)) ||
          Boolean(po.poId && invoicedPoKeys.ids.has(po.poId)) ||
          Boolean(poNumLower && invoicedPoKeys.nums.has(poNumLower));
        if (isInvoiced) return false;

        const poInwards = inwardEntries.filter((inw) => {
          const st = (inw.status || '').toLowerCase();
          return st !== 'cancelled' && st !== 'reversed' && st !== 'draft' && doesEntryMatchPo(inw, po);
        });
        const totalInw = round2(poInwards.reduce((sum, inw) => sum + getEntryInwardQty(inw), 0));
        if (totalInw <= 0) return false;

        const poOutwards = outwardEntries.filter(
          (outw) => (outw.status || '').toLowerCase() === 'posted' && doesEntryMatchPo(outw, po)
        );
        const totalOut = round2(poOutwards.reduce((sum, outw) => sum + getEntryOutwardQty(outw), 0));

        return totalOut < totalInw - 0.0001;
      })
      .sort((a, b) =>
        (a.poNumber || '').localeCompare(b.poNumber || '', undefined, { numeric: true, sensitivity: 'base' })
      );
  }, [purchaseOrders, inwardEntries, outwardEntries, invoicedPoKeys, editingRecipe]);

  // Company options derived from eligible POs
  const companySelectGroups = useMemo<SelectOptionGroup[]>(() => {
    const companyMap = new Map<string, { id: string; name: string; poCount: number }>();
    eligiblePos.forEach((po) => {
      const { companyId, companyName } = resolvePoCompany(po);
      const existing = companyMap.get(companyId);
      if (existing) {
        existing.poCount += 1;
      } else {
        companyMap.set(companyId, { id: companyId, name: companyName, poCount: 1 });
      }
    });

    const options: SelectOption[] = Array.from(companyMap.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({
        id: c.id,
        primaryText: c.name,
        badge: `${c.poCount} Eligible PO${c.poCount > 1 ? 's' : ''}`,
        badgeVariant: 'blue',
        meta: c
      }));

    return [{ title: 'Companies with Active Eligible POs', options }];
  }, [eligiblePos, resolvePoCompany]);

  // PO options: filtered to selected Company Name when chosen, or all eligible POs otherwise
  const poSelectGroups = useMemo<SelectOptionGroup[]>(() => {
    const hasCompanyFilter = Boolean(selectedCompanyId || selectedCompanyName);
    const matchingPos = hasCompanyFilter
      ? eligiblePos.filter((po) => {
          const { companyId, companyName } = resolvePoCompany(po);
          return (
            (selectedCompanyId && companyId === selectedCompanyId) ||
            (selectedCompanyName && companyName.toLowerCase() === selectedCompanyName.toLowerCase())
          );
        })
      : eligiblePos;

    const options: SelectOption[] = matchingPos.map((po) => {
      const { companyName } = resolvePoCompany(po);
      const poInwards = inwardEntries.filter((inw) => {
        const st = (inw.status || '').toLowerCase();
        return st !== 'cancelled' && st !== 'reversed' && st !== 'draft' && doesEntryMatchPo(inw, po);
      });
      const poOutwards = outwardEntries.filter(
        (outw) => (outw.status || '').toLowerCase() === 'posted' && doesEntryMatchPo(outw, po)
      );
      const totalInw = round2(poInwards.reduce((sum, inw) => sum + getEntryInwardQty(inw), 0));
      const totalOut = round2(poOutwards.reduce((sum, outw) => sum + getEntryOutwardQty(outw), 0));
      const bal = round2(totalInw - totalOut);

      const poId = po.id || po.poId;
      const poRecipes = recipes.filter(
        (r) => r.poId === poId || (po.poNumber && r.poNumber === po.poNumber)
      );
      const recipeCount = poRecipes.length;
      const totalColours = (po.colourLines || po.lines || []).length;
      const primaryLabel = `${po.poNumber} • Style: ${po.styleNo || po.styleNumber || 'N/A'}`;

      return {
        id: poId,
        primaryText: primaryLabel,
        primaryNode:
          recipeCount > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-slate-900 whitespace-nowrap">{primaryLabel}</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800 whitespace-nowrap">
                {recipeCount >= totalColours && totalColours > 0
                  ? `Recipe Created (${recipeCount}/${totalColours})`
                  : `Recipe: ${recipeCount}/${totalColours}`}
              </span>
            </div>
          ) : undefined,
        secondaryText: `${!hasCompanyFilter ? `${companyName} · ` : ''}${po.itemName || 'Garments'} | Inw: ${formatQty2(totalInw, true)} · Dispatched: ${formatQty2(totalOut, true)} · Bal: ${formatQty2(bal, true)}`,
        badge: `${totalColours} Colours`,
        badgeVariant: 'emerald',
        meta: { ...po, recipeCount, totalColours }
      };
    });

    return [
      {
        title: hasCompanyFilter
          ? `Eligible POs for ${selectedCompanyName || 'Selected Company'}`
          : 'All Eligible POs (Has Inward, Not Fully Dispatched, Not Invoiced)',
        options
      }
    ];
  }, [eligiblePos, selectedCompanyId, selectedCompanyName, resolvePoCompany, inwardEntries, outwardEntries, recipes]);

  const selectedPo = useMemo(() => {
    if (!selectedPoId) return undefined;
    return purchaseOrders.find((p) => p.id === selectedPoId || p.poId === selectedPoId);
  }, [purchaseOrders, selectedPoId]);

  // Compute colour lines for selected PO: ONLY show colour lines that have inward > 0
  const { inwardColourLines, totalPoColoursCount } = useMemo<{
    inwardColourLines: EligibleColourLineInfo[];
    totalPoColoursCount: number;
  }>(() => {
    if (!selectedPo) return { inwardColourLines: [], totalPoColoursCount: 0 };

    const rawLines = selectedPo.colourLines || selectedPo.lines || [];
    const poInwards = inwardEntries.filter((inw) => {
      const st = (inw.status || '').toLowerCase();
      return st !== 'cancelled' && st !== 'reversed' && st !== 'draft' && doesEntryMatchPo(inw, selectedPo);
    });
    const poOutwards = outwardEntries.filter(
      (outw) => (outw.status || '').toLowerCase() === 'posted' && doesEntryMatchPo(outw, selectedPo)
    );

    const eligibleLines: EligibleColourLineInfo[] = [];

    rawLines.forEach((line) => {
      const lineId = line.id || line.lineId;
      const colourName = line.colourName || (line as any).colour || 'Standard';
      const colourLower = colourName.trim().toLowerCase();

      let inwardQty = 0;
      poInwards.forEach((inw) => {
        if (inw.lines && inw.lines.length > 0) {
          inw.lines.forEach((il) => {
            const matchId = Boolean(il.poLineId && lineId && il.poLineId === lineId);
            const matchColour = (il.colourNameSnapshot || il.colour || '').trim().toLowerCase() === colourLower;
            if (matchId || matchColour) {
              inwardQty += Number(il.receivedQty) || 0;
            }
          });
        } else {
          inwardQty += getEntryInwardQty(inw);
        }
      });

      let outwardQty = 0;
      poOutwards.forEach((outw) => {
        if (outw.lines && outw.lines.length > 0) {
          outw.lines.forEach((ol) => {
            const matchId = Boolean(ol.poLineId && lineId && ol.poLineId === lineId);
            const matchColour = (ol.colourNameSnapshot || ol.colour || '').trim().toLowerCase() === colourLower;
            if (matchId || matchColour) {
              outwardQty += Number(ol.dispatchQty) || 0;
            }
          });
        } else {
          outwardQty += getEntryOutwardQty(outw);
        }
      });

      inwardQty = round2(inwardQty);
      outwardQty = round2(outwardQty);

      const isEditingThisLine = Boolean(
        editingRecipe && editingRecipe.poId === (selectedPo.id || selectedPo.poId) && editingRecipe.poLineId === lineId
      );

      // Show colour line ONLY if there is an inward in that colour line (or currently editing it)
      if (inwardQty > 0 || isEditingThisLine) {
        eligibleLines.push({
          lineId,
          colourName,
          colourCode: line.colourCode || null,
          processType: line.processType || selectedPo.processCategory || 'Processing',
          unit: line.unit || 'piece',
          orderedQty: round2(Number(line.quantity) || 0),
          inwardQty,
          outwardQty,
          balanceQty: round2(inwardQty - outwardQty),
          line
        });
      }
    });

    return { inwardColourLines: eligibleLines, totalPoColoursCount: rawLines.length };
  }, [selectedPo, inwardEntries, outwardEntries, editingRecipe]);

  // Chemical selector option groups (from Item Master textile processing chemicals)
  const chemicalSelectGroups = useMemo<SelectOptionGroup[]>(() => {
    const options: SelectOption[] = chemicalItems.map((it) => ({
      id: it.id || it.itemId,
      primaryText: it.itemName,
      secondaryText: `${it.itemCode}${it.companyName ? ` • ${it.companyName}` : ''} • Base: ${it.baseUnit}`,
      badge: `Stock: ${formatQty2(it.currentStock ?? 0, true)} ${it.baseUnit}`,
      badgeVariant: (it.currentStock || 0) <= (it.minimumStockLevel || 0) ? 'amber' : 'emerald',
      meta: it
    }));
    return [{ title: 'Textile Processing Chemicals (Item Master)', options }];
  }, [chemicalItems]);

  // Lookup existing saved recipes by poId + poLineId
  const existingRecipeByLine = useMemo(() => {
    const map = new Map<string, ChemicalRecipe>();
    recipes.forEach((r) => {
      map.set(`${r.poId}:::${r.poLineId}`, r);
    });
    return map;
  }, [recipes]);

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setEditingRecipe(null);
    setSelectedCompanyId('');
    setSelectedCompanyName('');
    setSelectedPoId('');
    setColourBlocks([]);
    setFormError(null);
    setIsFormOpen(true);
  };

  // Open Edit Modal for existing recipe
  const handleOpenEditModal = (recipe: ChemicalRecipe) => {
    setEditingRecipe(recipe);
    setSelectedCompanyId(recipe.companyId);
    setSelectedCompanyName(recipe.companyName);
    setSelectedPoId(recipe.poId);
    setColourBlocks([
      {
        blockKey: `clr_block_${recipe.id}`,
        poLineId: recipe.poLineId,
        knownQuantity: String(recipe.knownQuantity || ''),
        waterRows: (recipe.waterEntries || []).map((w) => ({
          rowKey: `water_row_${w.lineId || Math.random().toString(36).slice(2, 7)}`,
          stage: w.stage || '',
          requiredQty: String(w.requiredQty || ''),
          unit: normalizeUnit(w.unit || 'l') || 'l'
        })),
        chemicalRows:
          (recipe.chemicals || []).length > 0
            ? (recipe.chemicals || []).map((c) => ({
                rowKey: `chem_row_${c.lineId || Math.random().toString(36).slice(2, 7)}`,
                itemId: c.itemId,
                itemCode: c.itemCode,
                itemName: c.itemName,
                companyName: c.companyName || '',
                baseUnit: c.baseUnit || 'kg',
                requiredQty: String(c.requiredQty || ''),
                unit: c.unit || c.baseUnit || 'kg',
                rate: Number(c.rate || 0)
              }))
            : [makeEmptyChemRow()],
        notes: recipe.notes || ''
      }
    ]);
    setFormError(null);
    setIsFormOpen(true);
  };

  const updateColourBlock = (blockKey: string, updater: (prev: ColourRecipeBlock) => ColourRecipeBlock) => {
    setColourBlocks((prev) => prev.map((b) => (b.blockKey === blockKey ? updater(b) : b)));
  };

  const handleSelectColourForBlock = (blockKey: string, poLineId: string) => {
    const existing = selectedPo ? existingRecipeByLine.get(`${selectedPo.id || selectedPo.poId}:::${poLineId}`) : undefined;
    updateColourBlock(blockKey, (block) => {
      const hasEnteredData =
        Boolean(block.knownQuantity.trim()) ||
        block.waterRows.length > 0 ||
        block.chemicalRows.some((r) => Boolean(r.itemId) || Boolean(r.requiredQty.trim()));

      if (existing && !hasEnteredData) {
        return {
          ...block,
          poLineId,
          knownQuantity: String(existing.knownQuantity || ''),
          waterRows: (existing.waterEntries || []).map((w) => ({
            rowKey: `water_row_${w.lineId || Math.random().toString(36).slice(2, 7)}`,
            stage: w.stage || '',
            requiredQty: String(w.requiredQty || ''),
            unit: normalizeUnit(w.unit || 'l') || 'l'
          })),
          chemicalRows:
            (existing.chemicals || []).length > 0
              ? (existing.chemicals || []).map((c) => ({
                  rowKey: `chem_row_${c.lineId || Math.random().toString(36).slice(2, 7)}`,
                  itemId: c.itemId,
                  itemCode: c.itemCode,
                  itemName: c.itemName,
                  companyName: c.companyName || '',
                  baseUnit: c.baseUnit || 'kg',
                  requiredQty: String(c.requiredQty || ''),
                  unit: c.unit || c.baseUnit || 'kg',
                  rate: Number(c.rate || 0)
                }))
              : [makeEmptyChemRow()],
          notes: existing.notes || ''
        };
      }
      return { ...block, poLineId };
    });
  };

  const handleLoadExistingIntoBlock = (blockKey: string, existing: ChemicalRecipe) => {
    updateColourBlock(blockKey, (block) => ({
      ...block,
      knownQuantity: String(existing.knownQuantity || ''),
      waterRows: (existing.waterEntries || []).map((w) => ({
        rowKey: `water_row_${w.lineId || Math.random().toString(36).slice(2, 7)}`,
        stage: w.stage || '',
        requiredQty: String(w.requiredQty || ''),
        unit: normalizeUnit(w.unit || 'l') || 'l'
      })),
      chemicalRows:
        (existing.chemicals || []).length > 0
          ? (existing.chemicals || []).map((c) => ({
              rowKey: `chem_row_${c.lineId || Math.random().toString(36).slice(2, 7)}`,
              itemId: c.itemId,
              itemCode: c.itemCode,
              itemName: c.itemName,
              companyName: c.companyName || '',
              baseUnit: c.baseUnit || 'kg',
              requiredQty: String(c.requiredQty || ''),
              unit: c.unit || c.baseUnit || 'kg',
              rate: Number(c.rate || 0)
            }))
          : [makeEmptyChemRow()],
      notes: existing.notes || ''
    }));
    showToast('success', `Loaded existing recipe (${existing.recipeNumber}) for ${existing.colourName}.`);
  };

  const handleSelectChemicalForBlockRow = (blockKey: string, rowKey: string, item: MasterItem) => {
    updateColourBlock(blockKey, (block) => ({
      ...block,
      chemicalRows: block.chemicalRows.map((row) =>
        row.rowKey === rowKey
          ? {
              ...row,
              itemId: item.id || item.itemId,
              itemCode: item.itemCode || '',
              itemName: item.itemName || '',
              companyName: item.companyName || '',
              baseUnit: item.baseUnit || 'kg',
              unit: item.baseUnit || 'kg',
              rate: Number(item.defaultPurchaseRate || 0)
            }
          : row
      )
    }));
  };

  const handleSaveRecipes = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedCompanyName || !selectedPo) {
      setFormError('Please select Company Name and PO No.');
      return;
    }

    if (colourBlocks.length === 0) {
      setFormError('Please add at least one Colour recipe.');
      return;
    }

    const seenLineIds = new Set<string>();
    const preparedPayloads: Array<{
      block: ColourRecipeBlock;
      colourLine: EligibleColourLineInfo;
      parsedKnownQty: number;
      waterEntries: ChemicalRecipeWaterEntry[];
      ingredients: ChemicalRecipeIngredient[];
    }> = [];

    for (let i = 0; i < colourBlocks.length; i++) {
      const block = colourBlocks[i];
      const blockLabel = `Colour #${i + 1}`;
      const colourLine = inwardColourLines.find((c) => c.lineId === block.poLineId);
      if (!colourLine) {
        setFormError(`${blockLabel}: Please select a Colour from the dropdown.`);
        return;
      }
      if (seenLineIds.has(colourLine.lineId)) {
        setFormError(`Duplicate colour selected (${colourLine.colourName}). Each colour line should appear only once.`);
        return;
      }
      seenLineIds.add(colourLine.lineId);

      const parsedKnownQty = Number(block.knownQuantity);
      if (!parsedKnownQty || isNaN(parsedKnownQty) || parsedKnownQty <= 0) {
        setFormError(`${colourLine.colourName}: Please enter a valid Known Batch Quantity greater than zero.`);
        return;
      }

      const incompleteWater = block.waterRows.find(
        (w) => (w.stage.trim() && !(Number(w.requiredQty) > 0)) || (w.requiredQty.trim() !== '' && !(Number(w.requiredQty) > 0))
      );
      if (incompleteWater) {
        setFormError(`${colourLine.colourName}: Water quantity must be greater than zero.`);
        return;
      }

      const validWaterRows = block.waterRows.filter((w) => Number(w.requiredQty) > 0);
      const waterEntries: ChemicalRecipeWaterEntry[] = validWaterRows.map((w, wIdx) => {
        const reqQty = Number(w.requiredQty) || 0;
        const qtyInLitres = convertQuantity(reqQty, w.unit, 'l');
        return {
          lineId: `wat_${Date.now()}_${i}_${wIdx}`,
          stage: w.stage.trim() || 'Process Water',
          requiredQty: reqQty,
          unit: w.unit,
          qtyInLitres,
          perOneQty: Math.round((reqQty / parsedKnownQty) * 1000000) / 1000000,
          perOneLitres: Math.round((qtyInLitres / parsedKnownQty) * 1000000) / 1000000
        };
      });

      const incompleteChem = block.chemicalRows.find(
        (r) => (r.itemId && !(Number(r.requiredQty) > 0)) || (!r.itemId && Number(r.requiredQty) > 0)
      );
      if (incompleteChem) {
        setFormError(`${colourLine.colourName}: Every chemical row must have both a selected chemical and a positive required quantity.`);
        return;
      }

      const validChemRows = block.chemicalRows.filter((r) => r.itemId && Number(r.requiredQty) > 0);
      if (validChemRows.length === 0) {
        setFormError(`${colourLine.colourName}: Please add at least one Textile Processing Chemical and its required quantity.`);
        return;
      }

      const ingredients: ChemicalRecipeIngredient[] = validChemRows.map((row, cIdx) => {
        const reqQty = Number(row.requiredQty) || 0;
        const qtyInBaseUnit = convertQuantity(reqQty, row.unit, row.baseUnit);
        const perOneQty = Math.round((reqQty / parsedKnownQty) * 1000000) / 1000000;
        const perOneBaseQty = Math.round((qtyInBaseUnit / parsedKnownQty) * 1000000) / 1000000;
        return {
          lineId: `ing_${Date.now()}_${i}_${cIdx}`,
          itemId: row.itemId,
          itemCode: row.itemCode,
          itemName: row.itemName,
          companyName: row.companyName || '',
          baseUnit: row.baseUnit,
          requiredQty: reqQty,
          unit: row.unit,
          qtyInBaseUnit,
          perOneQty,
          perOneBaseQty,
          rate: row.rate,
          perOneCost: Math.round(perOneBaseQty * (row.rate || 0) * 1000000) / 1000000
        };
      });

      preparedPayloads.push({
        block,
        colourLine,
        parsedKnownQty,
        waterEntries,
        ingredients
      });
    }

    try {
      setSaving(true);
      const authUser = {
        uid: user?.uid || 'usr-authorized',
        displayName: user?.displayName || 'Authorized User'
      };

      const { companyId, companyName } = resolvePoCompany(selectedPo);
      const savedList: ChemicalRecipe[] = [];

      for (const item of preparedPayloads) {
        const existing = existingRecipeByLine.get(`${selectedPo.id || selectedPo.poId}:::${item.colourLine.lineId}`);
        const saved = await ChemicalRecipeService.saveRecipe(
          {
            id:
              editingRecipe && editingRecipe.poLineId === item.colourLine.lineId
                ? editingRecipe.id
                : existing?.id,
            companyId,
            companyName,
            poId: selectedPo.id || selectedPo.poId,
            poNumber: selectedPo.poNumber,
            customerPoNumber: selectedPo.customerPoNumber || null,
            styleNo: selectedPo.styleNo || selectedPo.styleNumber || 'N/A',
            itemName: selectedPo.itemName || 'Garments',
            poLineId: item.colourLine.lineId,
            colourName: item.colourLine.colourName,
            colourCode: item.colourLine.colourCode || null,
            processType: item.colourLine.processType,
            poUnit: item.colourLine.unit,
            orderedQty: item.colourLine.orderedQty,
            inwardQty: item.colourLine.inwardQty,
            outwardQty: item.colourLine.outwardQty,
            knownQuantity: item.parsedKnownQty,
            waterEntries: item.waterEntries,
            chemicals: item.ingredients,
            notes: item.block.notes
          },
          authUser,
          isDemoMode
        );
        savedList.push(saved);
      }

      setRecipes((prev) => {
        const savedIds = new Set(savedList.map((s) => s.id));
        return [...savedList, ...prev.filter((r) => !savedIds.has(r.id))];
      });

      showToast(
        'success',
        savedList.length === 1
          ? `Chemical Recipe saved for ${savedList[0].colourName} (${savedList[0].poNumber}).`
          : `Saved Chemical Recipes for ${savedList.length} colour lines of ${selectedPo.poNumber}.`
      );
      setIsFormOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save Chemical Recipe.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setSaving(true);
      await ChemicalRecipeService.deleteRecipe(deleteTarget.id, isDemoMode);
      setRecipes((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      showToast('success', `Deleted recipe ${deleteTarget.recipeNumber} (${deleteTarget.colourName}).`);
      setDeleteTarget(null);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to delete recipe.');
    } finally {
      setSaving(false);
    }
  };

  // Sorting & Filtering saved recipes table
  const handleSort = (field: string, isNumeric = false) => {
    const firstDir: 'asc' | 'desc' = isNumeric ? 'desc' : 'asc';
    const secondDir: 'asc' | 'desc' = isNumeric ? 'asc' : 'desc';
    if (sortField !== field || sortDirection === 'normal') {
      setSortField(field);
      setSortDirection(firstDir);
    } else if (sortDirection === firstDir) {
      setSortDirection(secondDir);
    } else {
      setSortField(null);
      setSortDirection('normal');
    }
  };

  const renderSortIcon = (field: string) => {
    const active = sortField === field && sortDirection !== 'normal';
    return (
      <span className={`inline-flex items-center ml-1 ${active ? 'text-[#1F4E79]' : 'text-slate-400 opacity-60'}`}>
        {active ? (
          sortDirection === 'asc' ? (
            <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3" />
        )}
      </span>
    );
  };

  const activeColumnFilterCount = useMemo(() => {
    return Object.values(columnFilters).filter((v) => v.trim() !== '').length;
  }, [columnFilters]);

  const hasAnyFilter =
    searchQuery.trim() !== '' ||
    searchColumn !== 'ALL' ||
    activeColumnFilterCount > 0 ||
    (sortField !== null && sortDirection !== 'normal');

  const handleResetFilters = () => {
    setSearchQuery('');
    setSearchColumn('ALL');
    setColumnFilters({
      recipeNumber: '',
      companyName: '',
      poNumber: '',
      colourName: '',
      knownQuantity: '',
      chemicals: ''
    });
    setSortField(null);
    setSortDirection('normal');
  };

  const filteredRecipes = useMemo(() => {
    let list = [...recipes];

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((r) => {
        const chemText = (r.chemicals || [])
          .map((c) => `${c.itemCode} ${c.itemName} ${c.companyName || ''}`)
          .join(' ')
          .toLowerCase();
        if (searchColumn === 'recipeNumber') return (r.recipeNumber || '').toLowerCase().includes(q);
        if (searchColumn === 'companyName') return (r.companyName || '').toLowerCase().includes(q);
        if (searchColumn === 'poNumber') return `${r.poNumber} ${r.styleNo}`.toLowerCase().includes(q);
        if (searchColumn === 'colourName') return `${r.colourName} ${r.processType}`.toLowerCase().includes(q);
        if (searchColumn === 'chemicals') return chemText.includes(q);
        return `${r.recipeNumber} ${r.companyName} ${r.poNumber} ${r.styleNo} ${r.itemName} ${r.colourName} ${r.processType} ${chemText}`
          .toLowerCase()
          .includes(q);
      });
    }

    if (columnFilters.recipeNumber.trim()) {
      const f = columnFilters.recipeNumber.trim().toLowerCase();
      list = list.filter((r) => (r.recipeNumber || '').toLowerCase().includes(f));
    }
    if (columnFilters.companyName.trim()) {
      const f = columnFilters.companyName.trim().toLowerCase();
      list = list.filter((r) => (r.companyName || '').toLowerCase().includes(f));
    }
    if (columnFilters.poNumber.trim()) {
      const f = columnFilters.poNumber.trim().toLowerCase();
      list = list.filter((r) => `${r.poNumber} ${r.styleNo}`.toLowerCase().includes(f));
    }
    if (columnFilters.colourName.trim()) {
      const f = columnFilters.colourName.trim().toLowerCase();
      list = list.filter((r) => `${r.colourName} ${r.processType}`.toLowerCase().includes(f));
    }
    if (columnFilters.knownQuantity.trim()) {
      const f = columnFilters.knownQuantity.trim().toLowerCase();
      list = list.filter((r) => `${r.knownQuantity} ${r.poUnit}`.toLowerCase().includes(f));
    }
    if (columnFilters.chemicals.trim()) {
      const f = columnFilters.chemicals.trim().toLowerCase();
      list = list.filter((r) =>
        (r.chemicals || []).some((c) => `${c.itemCode} ${c.itemName} ${c.companyName || ''}`.toLowerCase().includes(f))
      );
    }

    if (sortField && sortDirection !== 'normal') {
      list.sort((a, b) => {
        if (sortField === 'knownQuantity') {
          const na = Number(a.knownQuantity || 0);
          const nb = Number(b.knownQuantity || 0);
          return sortDirection === 'asc' ? na - nb : nb - na;
        }
        const sa = String((a as any)[sortField] || '').toLowerCase();
        const sb = String((b as any)[sortField] || '').toLowerCase();
        if (sa < sb) return sortDirection === 'asc' ? -1 : 1;
        if (sa > sb) return sortDirection === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return list;
  }, [recipes, searchQuery, searchColumn, columnFilters, sortField, sortDirection]);

  // Excel export (one row per chemical per colour recipe)
  const handleExportExcel = async () => {
    try {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Chemical Recipes');
      sheet.columns = [
        { header: 'Recipe No', key: 'recipeNumber', width: 16 },
        { header: 'Company Name', key: 'companyName', width: 28 },
        { header: 'PO Number', key: 'poNumber', width: 16 },
        { header: 'Style No', key: 'styleNo', width: 16 },
        { header: 'Colour', key: 'colourName', width: 18 },
        { header: 'Wash / Process', key: 'processType', width: 20 },
        { header: 'Known Batch Qty', key: 'knownQuantity', width: 15 },
        { header: 'PO Unit', key: 'poUnit', width: 10 },
        { header: 'Type', key: 'entryKind', width: 12 },
        { header: 'Item Code', key: 'chemCode', width: 14 },
        { header: 'Item / Stage Name', key: 'chemName', width: 28 },
        { header: 'Chemical Company', key: 'chemCompany', width: 22 },
        { header: 'Qty for Batch', key: 'requiredQty', width: 14 },
        { header: 'Unit', key: 'unit', width: 12 },
        { header: 'Qty for 1 Unit', key: 'perOneQty', width: 16 },
        { header: 'Base Unit', key: 'baseUnit', width: 12 },
        { header: 'Base Qty for 1 Unit', key: 'perOneBaseQty', width: 18 }
      ];

      sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF000000' }
      };

      filteredRecipes.forEach((r) => {
        (r.waterEntries || []).forEach((w) => {
          sheet.addRow({
            recipeNumber: r.recipeNumber,
            companyName: r.companyName,
            poNumber: r.poNumber,
            styleNo: r.styleNo,
            colourName: r.colourName,
            processType: r.processType,
            knownQuantity: r.knownQuantity,
            poUnit: r.poUnit,
            entryKind: 'Water',
            chemCode: 'WATER',
            chemName: w.stage || 'Process Water',
            chemCompany: '—',
            requiredQty: w.requiredQty,
            unit: w.unit,
            perOneQty: w.perOneQty,
            baseUnit: 'L',
            perOneBaseQty: w.perOneLitres
          });
        });

        (r.chemicals || []).forEach((c) => {
          sheet.addRow({
            recipeNumber: r.recipeNumber,
            companyName: r.companyName,
            poNumber: r.poNumber,
            styleNo: r.styleNo,
            colourName: r.colourName,
            processType: r.processType,
            knownQuantity: r.knownQuantity,
            poUnit: r.poUnit,
            entryKind: 'Chemical',
            chemCode: c.itemCode,
            chemName: c.itemName,
            chemCompany: c.companyName || '—',
            requiredQty: c.requiredQty,
            unit: c.unit,
            perOneQty: c.perOneQty,
            baseUnit: c.baseUnit,
            perOneBaseQty: c.perOneBaseQty
          });
        });
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Perla_Chemical_Recipes_${new Date().toISOString().split('T')[0]}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Excel export failed:', err);
      showToast('error', 'Failed to export Chemical Recipes to Excel.');
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-6 right-6 z-50 px-4 py-3 rounded-xl shadow-lg border flex items-center gap-2.5 text-xs font-bold ${
            toast.type === 'error'
              ? 'bg-rose-600 text-white border-rose-800'
              : 'bg-emerald-600 text-white border-emerald-700'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Chemical Recipe</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create per-colour textile chemical formulations for active POs (with inward, not fully dispatched, not invoiced) and normalize to 1 quantity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredRecipes.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-black hover:bg-neutral-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition cursor-pointer shadow-2xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>

          {!isEditLocked && (
            <Button
              size="sm"
              onClick={handleOpenCreateModal}
              icon={<Plus className="w-4 h-4" />}
              className="!bg-black hover:!bg-neutral-800 text-white font-bold text-xs py-2 px-4 rounded-xl shadow-xs cursor-pointer border-0"
            >
              Create Chemical Recipe
            </Button>
          )}
        </div>
      </div>

      {/* Summary KPI Cards */}
      {canView('module-dashboards') && (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold uppercase tracking-wider mb-1">
            <span>Saved Colour Recipes</span>
            <Beaker className="w-4 h-4 text-[#1F4E79]" />
          </div>
          <div className="text-2xl font-black text-slate-900">{recipes.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Per-colour normalized formulations</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold uppercase tracking-wider mb-1">
            <span>Eligible Active POs</span>
            <Layers className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{eligiblePos.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Has inward · Not fully dispatched · Not invoiced</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold uppercase tracking-wider mb-1">
            <span>Textile Processing Chemicals</span>
            <FlaskConical className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{chemicalItems.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Active chemicals fetched from Item Master</div>
        </div>
      </div>
      )}

      {/* Controls Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-xl">
          <div className="relative flex-1 flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recipes by recipe no, company, PO, colour, or chemical..."
              className="w-full pl-9 pr-8 py-2 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#1F4E79]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={searchColumn}
            onChange={(e) => setSearchColumn(e.target.value)}
            className="h-9 px-2.5 bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#1F4E79] cursor-pointer"
          >
            <option value="ALL">All Columns</option>
            <option value="recipeNumber">Recipe No</option>
            <option value="companyName">Company Name</option>
            <option value="poNumber">PO &amp; Style</option>
            <option value="colourName">Colour / Wash</option>
            <option value="chemicals">Chemical Name</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowColumnFilters((prev) => !prev)}
            className={`h-9 px-3 rounded-lg border text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              showColumnFilters || activeColumnFilterCount > 0
                ? 'bg-blue-50 border-blue-300 text-[#1F4E79]'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Column Filters</span>
            {activeColumnFilterCount > 0 && (
              <span className="bg-[#1F4E79] text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                {activeColumnFilterCount}
              </span>
            )}
          </button>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Saved Recipes Table */}
      <TableMaximizeWrapper
        title="Colour-Wise Chemical Recipes"
        badge={
          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-[#1F4E79]">
            {filteredRecipes.length} Recipes
          </span>
        }
      >
        {(isMaximized) => (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex-1 flex flex-col min-h-0">
            <div
              data-table-scroll="true"
              className={`overflow-auto relative ${isMaximized ? 'flex-1 max-h-none' : 'max-h-[600px]'}`}
            >
              <table className="w-full text-left border-collapse text-xs min-w-[1180px]">
                <thead className="sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] font-bold uppercase tracking-wider text-[11px] border-b-2 border-slate-300">
                  <tr>
                    <th className="py-3 px-3 w-12 text-center border-r border-slate-200">S.No</th>
                    <th
                      onClick={() => handleSort('recipeNumber')}
                      className="py-3 px-3 cursor-pointer hover:bg-[#DCE9F5] border-r border-slate-200 whitespace-nowrap"
                    >
                      <div className="flex items-center justify-between">
                        <span>Recipe No</span>
                        {renderSortIcon('recipeNumber')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('companyName')}
                      className="py-3 px-3 cursor-pointer hover:bg-[#DCE9F5] border-r border-slate-200 whitespace-nowrap"
                    >
                      <div className="flex items-center justify-between">
                        <span>Company Name</span>
                        {renderSortIcon('companyName')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('poNumber')}
                      className="py-3 px-3 cursor-pointer hover:bg-[#DCE9F5] border-r border-slate-200 whitespace-nowrap"
                    >
                      <div className="flex items-center justify-between">
                        <span>PO No &amp; Style</span>
                        {renderSortIcon('poNumber')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('colourName')}
                      className="py-3 px-3 cursor-pointer hover:bg-[#DCE9F5] border-r border-slate-200 whitespace-nowrap"
                    >
                      <div className="flex items-center justify-between">
                        <span>Colour &amp; Wash</span>
                        {renderSortIcon('colourName')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('knownQuantity', true)}
                      className="py-3 px-3 text-right cursor-pointer hover:bg-[#DCE9F5] border-r border-slate-200 whitespace-nowrap"
                    >
                      <div className="flex items-center justify-end">
                        <span>Known Batch Qty</span>
                        {renderSortIcon('knownQuantity')}
                      </div>
                    </th>
                    <th className="py-3 px-3 border-r border-slate-200 whitespace-nowrap">
                      Chemical / Water
                    </th>
                    <th className="py-3 px-3 border-r border-slate-200 text-right whitespace-nowrap">
                      Per 1 Qty
                    </th>
                    <th className="py-3 px-3 pr-12 text-left whitespace-nowrap">Actions</th>
                  </tr>

                  {showColumnFilters && (
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs">
                      <th className="p-1.5 border-r border-slate-200" />
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Filter recipe..."
                          value={columnFilters.recipeNumber}
                          onChange={(e) => setColumnFilters((p) => ({ ...p, recipeNumber: e.target.value }))}
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px]"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Filter company..."
                          value={columnFilters.companyName}
                          onChange={(e) => setColumnFilters((p) => ({ ...p, companyName: e.target.value }))}
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px]"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Filter PO / Style..."
                          value={columnFilters.poNumber}
                          onChange={(e) => setColumnFilters((p) => ({ ...p, poNumber: e.target.value }))}
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px]"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Filter colour..."
                          value={columnFilters.colourName}
                          onChange={(e) => setColumnFilters((p) => ({ ...p, colourName: e.target.value }))}
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px]"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Filter qty..."
                          value={columnFilters.knownQuantity}
                          onChange={(e) => setColumnFilters((p) => ({ ...p, knownQuantity: e.target.value }))}
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px] text-right"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Filter chemicals..."
                          value={columnFilters.chemicals}
                          onChange={(e) => setColumnFilters((p) => ({ ...p, chemicals: e.target.value }))}
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px]"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200" />
                      <th className="p-1.5 pr-12 text-center">
                        {activeColumnFilterCount > 0 && (
                          <button
                            type="button"
                            onClick={handleResetFilters}
                            className="text-[11px] text-rose-600 font-bold underline cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </th>
                    </tr>
                  )}
                </thead>

                <tbody className="divide-y divide-slate-200">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2" />
                        Loading Chemical Recipes...
                      </td>
                    </tr>
                  ) : filteredRecipes.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-500">
                        <div className="max-w-sm mx-auto space-y-2">
                          <Beaker className="w-8 h-8 text-slate-300 mx-auto" />
                          <p className="font-bold text-slate-700">No Chemical Recipes Found</p>
                          <p className="text-[11px] text-slate-400">
                            {hasAnyFilter
                              ? 'Try adjusting your search or column filters.'
                              : 'Click "Create Chemical Recipe" to define a colour-wise chemical recipe for an active PO.'}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredRecipes.map((recipe, idx) => {
                      const waterItems = (recipe.waterEntries || []).map((w, wIdx) => ({
                        kind: 'water' as const,
                        key: `${recipe.id}_w_${wIdx}`,
                        w
                      }));
                      const chemItems = (recipe.chemicals || []).map((c, cIdx) => ({
                        kind: 'chemical' as const,
                        key: `${recipe.id}_c_${cIdx}`,
                        c
                      }));
                      const allItems = [...waterItems, ...chemItems];
                      const rowCount = Math.max(1, allItems.length);

                      return (
                        <React.Fragment key={recipe.id}>
                          {(allItems.length > 0 ? allItems : [{ kind: 'empty' as const, key: `${recipe.id}_empty` }]).map(
                            (item, itemIdx) => {
                              const isFirst = itemIdx === 0;
                              const isLast = itemIdx === rowCount - 1;
                              return (
                                <tr
                                  key={item.key}
                                  className={`hover:bg-slate-50/80 transition-colors align-top ${
                                    isLast ? 'border-b border-slate-200' : 'border-b border-slate-100'
                                  }`}
                                >
                                  {isFirst && (
                                    <>
                                      <td
                                        rowSpan={rowCount}
                                        className="py-3 px-3 text-center font-mono text-slate-400 font-bold border-r border-slate-100 align-top"
                                      >
                                        {idx + 1}
                                      </td>
                                      <td
                                        rowSpan={rowCount}
                                        className="py-3 px-3 border-r border-slate-100 whitespace-nowrap align-top"
                                      >
                                        <span className="font-mono font-bold text-[#1F4E79] block">
                                          {recipe.recipeNumber}
                                        </span>
                                        <span className="text-[10px] text-slate-400 block mt-0.5">
                                          {formatDate(recipe.updatedAt || recipe.createdAt)}
                                        </span>
                                      </td>
                                      <td
                                        rowSpan={rowCount}
                                        className="py-3 px-3 border-r border-slate-100 font-semibold text-slate-900 align-top"
                                      >
                                        {recipe.companyName}
                                      </td>
                                      <td
                                        rowSpan={rowCount}
                                        className="py-3 px-3 border-r border-slate-100 whitespace-nowrap align-top"
                                      >
                                        <span className="font-mono font-bold text-slate-900 block">
                                          {recipe.poNumber}
                                        </span>
                                        <span className="text-[11px] text-slate-500 block">
                                          Style: {recipe.styleNo} · {recipe.itemName}
                                        </span>
                                      </td>
                                      <td
                                        rowSpan={rowCount}
                                        className="py-3 px-3 border-r border-slate-100 whitespace-nowrap align-top"
                                      >
                                        <span className="font-bold text-slate-900 block">{recipe.colourName}</span>
                                        <span className="inline-block mt-0.5 px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[10px] font-semibold uppercase">
                                          {recipe.processType}
                                        </span>
                                      </td>
                                      <td
                                        rowSpan={rowCount}
                                        className="py-3 px-3 text-right border-r border-slate-100 whitespace-nowrap font-mono align-top"
                                      >
                                        <span className="font-bold text-slate-900 block">
                                          {formatQty2(recipe.knownQuantity, true)} {recipe.poUnit}
                                        </span>
                                        <span className="text-[10px] text-slate-500 block">
                                          Inw: {formatQty2(recipe.inwardQty, true)} {recipe.poUnit}
                                        </span>
                                      </td>
                                    </>
                                  )}

                                  <td className="py-2 px-3 border-r border-slate-100 whitespace-nowrap">
                                    {item.kind === 'water' ? (
                                      <span className="font-semibold text-sky-900">
                                        {item.w.stage || 'Process Water'}
                                      </span>
                                    ) : item.kind === 'chemical' ? (
                                      <span className="text-slate-900">
                                        <strong className="font-extrabold text-slate-950">{item.c.itemName}</strong>
                                        {item.c.companyName ? (
                                          <span className="text-[10px] text-slate-500 font-medium ml-1">
                                            ({item.c.companyName})
                                          </span>
                                        ) : null}
                                        <span className="text-[10px] font-mono text-slate-400 font-normal ml-1.5">
                                          {item.c.itemCode}
                                        </span>
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 italic text-xs">No chemicals</span>
                                    )}
                                  </td>

                                  <td className="py-2 px-3 border-r border-slate-100 text-right font-mono whitespace-nowrap">
                                    {item.kind === 'water' ? (
                                      <span className="font-bold text-sky-800 text-[11px]">
                                        {formatDose(item.w.perOneQty)} {item.w.unit} / 1 {recipe.poUnit}
                                      </span>
                                    ) : item.kind === 'chemical' ? (
                                      <span className="font-bold text-emerald-700 text-[11px]">
                                        {formatDose(item.c.perOneQty)} {item.c.unit} / 1 {recipe.poUnit}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>

                                  {isFirst && (
                                    <td rowSpan={rowCount} className="py-3 px-3 pr-12 whitespace-nowrap align-top">
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => ChemicalRecipePdfService.downloadRecipePdf(recipe)}
                                          className="px-2.5 py-1 rounded bg-black text-white hover:bg-neutral-800 font-bold text-xs inline-flex items-center gap-1 cursor-pointer transition"
                                          title="Download Recipe as Black & White PDF"
                                        >
                                          <Download className="w-3 h-3" />
                                          PDF
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setViewRecipe(recipe)}
                                          className="px-2.5 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Eye className="w-3 h-3" />
                                          View
                                        </button>
                                        {!isEditLocked && (
                                          <button
                                            type="button"
                                            onClick={() => handleOpenEditModal(recipe)}
                                            className="px-2.5 py-1 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <Edit className="w-3 h-3" />
                                            Edit
                                          </button>
                                        )}
                                        {!isDeleteLocked && (
                                          <button
                                            type="button"
                                            onClick={() => setDeleteTarget(recipe)}
                                            className="px-2.5 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                            Delete
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                  )}
                                </tr>
                              );
                            }
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>

                <TableTotalsFooter
                  cells={[
                    { colSpan: 7, label: `Total (${filteredRecipes.length} Colour Recipes)`, isTotal: true },
                    { content: '—', align: 'center', className: 'pr-12' }
                  ]}
                />
              </table>
            </div>
          </div>
        )}
      </TableMaximizeWrapper>

      {/* Create / Edit Chemical Recipe Modal (overflow-visible so searchable dropdowns never clip) */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs transition-opacity"
            onClick={() => !saving && setIsFormOpen(false)}
          />
          <div className="flex min-h-full items-start justify-center p-3 pt-10 pb-28 sm:p-6 sm:pt-16">
            <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-visible">
              {/* Header */}
              <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50 rounded-t-2xl">
                <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate pr-2">
                  {editingRecipe ? `Edit Chemical Recipe • ${editingRecipe.recipeNumber}` : 'Create Chemical Recipe'}
                </h3>
                <button
                  type="button"
                  onClick={() => !saving && setIsFormOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-black hover:bg-slate-200/70 transition cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <form onSubmit={handleSaveRecipes} className="p-5 sm:p-6 space-y-5 overflow-visible">
          {formError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Step 1 & 2: Company Name & PO No */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 relative z-30">
            <SearchableSelect
              label="Company Name"
              required
              disabled={Boolean(editingRecipe)}
              value={selectedCompanyId}
              placeholder="-- Select Company Name --"
              searchPlaceholder="Search company name..."
              groups={companySelectGroups}
              onSelect={(opt) => {
                setSelectedCompanyId(opt.id);
                setSelectedCompanyName(opt.primaryText);
                setSelectedPoId('');
                setColourBlocks([]);
                setFormError(null);
              }}
              onClear={() => {
                setSelectedCompanyId('');
                setSelectedCompanyName('');
                setSelectedPoId('');
                setColourBlocks([]);
              }}
            />

            <SearchableSelect
              label="PO No."
              required
              disabled={Boolean(editingRecipe)}
              value={selectedPoId}
              placeholder="-- Select PO No. --"
              searchPlaceholder="Search PO number, style, or company..."
              groups={poSelectGroups}
              formatTriggerLabel={(opt) => {
                const recipeCount = Number(opt.meta?.recipeCount) || 0;
                const totalColours = Number(opt.meta?.totalColours) || 0;
                return (
                  <span className="flex items-center gap-2 truncate">
                    <span className="truncate">{opt.primaryText}</span>
                    {recipeCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800 shrink-0">
                        {recipeCount >= totalColours && totalColours > 0
                          ? `Recipe Created (${recipeCount}/${totalColours})`
                          : `Recipe: ${recipeCount}/${totalColours}`}
                      </span>
                    )}
                    {opt.badge && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 shrink-0">
                        {opt.badge}
                      </span>
                    )}
                  </span>
                );
              }}
              onSelect={(opt) => {
                const po = opt.meta as PurchaseOrder | undefined;
                if (po) {
                  const { companyId, companyName } = resolvePoCompany(po);
                  setSelectedCompanyId(companyId);
                  setSelectedCompanyName(companyName);
                }
                setSelectedPoId(opt.id);
                setColourBlocks([makeEmptyColourBlock()]);
                setFormError(null);
              }}
              onClear={() => {
                setSelectedPoId('');
                setColourBlocks([]);
              }}
            />
          </div>

          {/* Step 3+: Per-Colour Recipe Blocks (Colour Dropdown + Add Colour + Add Water + Chemicals) */}
          {selectedPo && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100/90 border border-slate-200 rounded-xl px-4 py-2.5">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Colour Recipes ({colourBlocks.length}) · {inwardColourLines.length} Inward Colour{inwardColourLines.length !== 1 ? 's' : ''} Available
                    {totalPoColoursCount > inwardColourLines.length ? ` (of ${totalPoColoursCount} PO colours)` : ''}
                  </span>
                </div>

                {!editingRecipe && inwardColourLines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setColourBlocks((prev) => [...prev, makeEmptyColourBlock()])}
                    disabled={colourBlocks.length >= inwardColourLines.length}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-black hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-2xs"
                    title={
                      colourBlocks.length >= inwardColourLines.length
                        ? 'All inward colour lines on this PO already have sections'
                        : 'Add another colour recipe section'
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Colour</span>
                  </button>
                )}
              </div>

              {inwardColourLines.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl">
                  No colour lines with inward quantity found on this PO.
                </div>
              ) : (
                <div className="space-y-5">
                  {colourBlocks.map((block, bIdx) => {
                    const chosenByOthers = new Set(
                      colourBlocks
                        .filter((other) => other.blockKey !== block.blockKey && other.poLineId)
                        .map((other) => other.poLineId)
                    );
                    const availableLinesForBlock = inwardColourLines.filter(
                      (cl) => !chosenByOthers.has(cl.lineId) || cl.lineId === block.poLineId
                    );
                    const colourOptions: SelectOption[] = availableLinesForBlock.map((cl) => {
                      const savedRec = existingRecipeByLine.get(`${selectedPo.id || selectedPo.poId}:::${cl.lineId}`);
                      return {
                        id: cl.lineId,
                        primaryText: `${cl.colourName}${cl.colourCode ? ` (${cl.colourCode})` : ''} • ${cl.processType}`,
                        secondaryText: `Inw: ${formatQty2(cl.inwardQty, true)} ${cl.unit} · Out: ${formatQty2(cl.outwardQty, true)} · Bal: ${formatQty2(cl.balanceQty, true)} ${cl.unit}`,
                        badge: savedRec ? `Saved: ${savedRec.recipeNumber}` : `${formatQty2(cl.balanceQty, true)} ${cl.unit}`,
                        badgeVariant: savedRec ? 'amber' : 'emerald',
                        meta: cl
                      };
                    });
                    const colourSelectGroups: SelectOptionGroup[] = [
                      { title: 'PO Colour Lines with Inward', options: colourOptions }
                    ];

                    const activeColour = inwardColourLines.find((c) => c.lineId === block.poLineId);
                    const unitLabel = activeColour?.unit || 'unit';
                    const existingRec = activeColour
                      ? existingRecipeByLine.get(`${selectedPo.id || selectedPo.poId}:::${activeColour.lineId}`)
                      : undefined;
                    const parsedKnown = Number(block.knownQuantity) || 0;

                    return (
                      <div
                        key={block.blockKey}
                        style={{ zIndex: Math.max(10, 50 - bIdx) }}
                        className="relative border-2 border-slate-200 rounded-2xl bg-white shadow-2xs overflow-visible"
                      >
                        {/* Block Header: Colour Dropdown + Quick Controls */}
                        <div className="p-4 bg-slate-50 border-b border-slate-200 rounded-t-2xl space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-black text-white text-[11px] font-bold tracking-wide">
                              Colour #{bIdx + 1}
                            </span>

                            <div className="flex flex-wrap items-center gap-2">
                              {existingRec && !editingRecipe && (
                                <button
                                  type="button"
                                  onClick={() => handleLoadExistingIntoBlock(block.blockKey, existingRec)}
                                  className="px-2.5 py-1 rounded-lg bg-black hover:bg-neutral-800 text-white text-[11px] font-bold cursor-pointer transition"
                                >
                                  Load {existingRec.recipeNumber}
                                </button>
                              )}

                              {!editingRecipe && colourBlocks.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setColourBlocks((prev) => prev.filter((other) => other.blockKey !== block.blockKey))
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  title="Remove this colour recipe"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Remove Colour
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end relative z-20">
                            <div className="md:col-span-7">
                              <SearchableSelect
                                label="Select Colour (With Inward)"
                                required
                                disabled={Boolean(editingRecipe)}
                                value={block.poLineId}
                                placeholder="-- Select Colour Line --"
                                searchPlaceholder="Search colour or wash type..."
                                groups={colourSelectGroups}
                                onSelect={(opt) => handleSelectColourForBlock(block.blockKey, opt.id)}
                                onClear={() =>
                                  updateColourBlock(block.blockKey, (b) => ({ ...b, poLineId: '' }))
                                }
                              />
                            </div>

                            <div className="md:col-span-5 space-y-1.5">
                              <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                                Known Batch Quantity ({unitLabel}) <span className="text-rose-500">*</span>
                              </label>
                              <div className="flex items-center">
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={block.knownQuantity}
                                  onChange={(e) =>
                                    updateColourBlock(block.blockKey, (b) => ({
                                      ...b,
                                      knownQuantity: e.target.value
                                    }))
                                  }
                                  placeholder="e.g. 100"
                                  required
                                  className="w-full h-10 bg-white border border-slate-300 rounded-l-xl px-3.5 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-black"
                                />
                                <span className="h-10 px-3 flex items-center bg-slate-100 border border-l-0 border-slate-300 rounded-r-xl text-xs font-bold uppercase text-slate-600 shrink-0">
                                  {unitLabel}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Colour Formulation Body */}
                        {activeColour && (
                          <div className="p-4 space-y-4 overflow-visible">

                            {/* Textile Processing Chemicals & Water Section */}
                            <div className="space-y-2.5 overflow-visible">
                              <div className="pb-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                                  Textile Processing Chemicals
                                </span>
                                <div className="flex flex-wrap items-center gap-2">
                                  {block.waterRows.length === 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateColourBlock(block.blockKey, (b) => ({
                                          ...b,
                                          waterRows: [...b.waterRows, makeEmptyWaterRow()]
                                        }))
                                      }
                                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-black hover:bg-neutral-800 text-white rounded-lg text-xs font-bold cursor-pointer transition"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>Add Water</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateColourBlock(block.blockKey, (b) => ({
                                        ...b,
                                        chemicalRows: [...b.chemicalRows, makeEmptyChemRow()]
                                      }))
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-black hover:bg-neutral-800 text-white rounded-lg text-xs font-bold cursor-pointer transition"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>Add Chemical</span>
                                  </button>
                                </div>
                              </div>

                              {/* Laptop & Tablet Table View */}
                              <div className="hidden md:block border border-slate-200 rounded-xl overflow-visible bg-white">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                                      <th className="py-2 px-2.5 w-9 text-center">#</th>
                                      <th className="py-2 px-2.5">Chemical / Water Stage</th>
                                      <th className="py-2 px-2.5 w-28">Batch Qty</th>
                                      <th className="py-2 px-2.5 w-36">Unit</th>
                                      <th className="py-2 px-2.5 w-32">For 1 {unitLabel}</th>
                                      <th className="py-2 px-2.5 w-11 text-center"></th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {block.waterRows.map((wRow, wIdx) => {
                                      const parsedWater = Number(wRow.requiredQty) || 0;
                                      const perOneWater = parsedKnown > 0 && parsedWater > 0 ? parsedWater / parsedKnown : 0;
                                      const waterHint = formatSubUnitHint(perOneWater, wRow.unit);

                                      return (
                                        <tr key={wRow.rowKey} className="bg-sky-50/30">
                                          <td className="py-2 px-2.5 text-center font-mono font-bold text-sky-700">
                                            W{wIdx + 1}
                                          </td>
                                          <td className="py-2 px-2.5">
                                            <input
                                              type="text"
                                              value={wRow.stage}
                                              onChange={(e) =>
                                                updateColourBlock(block.blockKey, (b) => ({
                                                  ...b,
                                                  waterRows: b.waterRows.map((w) =>
                                                    w.rowKey === wRow.rowKey ? { ...w, stage: e.target.value } : w
                                                  )
                                                }))
                                              }
                                              placeholder="Process Water (e.g. Soaking / Rinse)"
                                              className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-black"
                                            />
                                          </td>
                                          <td className="py-2 px-2.5">
                                            <input
                                              type="number"
                                              min="0"
                                              step="any"
                                              value={wRow.requiredQty}
                                              onChange={(e) =>
                                                updateColourBlock(block.blockKey, (b) => ({
                                                  ...b,
                                                  waterRows: b.waterRows.map((w) =>
                                                    w.rowKey === wRow.rowKey ? { ...w, requiredQty: e.target.value } : w
                                                  )
                                                }))
                                              }
                                              placeholder="0"
                                              className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-black"
                                            />
                                          </td>
                                          <td className="py-2 px-2.5">
                                            <select
                                              value={wRow.unit}
                                              onChange={(e) =>
                                                updateColourBlock(block.blockKey, (b) => ({
                                                  ...b,
                                                  waterRows: b.waterRows.map((w) =>
                                                    w.rowKey === wRow.rowKey ? { ...w, unit: e.target.value } : w
                                                  )
                                                }))
                                              }
                                              className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-black cursor-pointer"
                                            >
                                              <option value="l">L (Litres)</option>
                                              <option value="ml">ml (Millilitres)</option>
                                            </select>
                                          </td>
                                          <td className="py-2 px-2.5">
                                            <div className="h-9 px-2 bg-sky-50 border border-sky-200 rounded-lg flex flex-col justify-center font-mono">
                                              <span className="text-xs font-black text-sky-900 truncate">
                                                {perOneWater > 0 ? `${formatDose(perOneWater)} ${wRow.unit}` : '—'}
                                              </span>
                                              {waterHint && (
                                                <span className="text-[10px] text-sky-700 font-semibold leading-none">
                                                  = {waterHint}
                                                </span>
                                              )}
                                            </div>
                                          </td>
                                          <td className="py-2 px-2.5 text-center">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateColourBlock(block.blockKey, (b) => ({
                                                  ...b,
                                                  waterRows: b.waterRows.filter((w) => w.rowKey !== wRow.rowKey)
                                                }))
                                              }
                                              className="h-9 w-9 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer"
                                              title="Remove water row"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          </td>
                                        </tr>
                                      );
                                    })}

                                    {block.chemicalRows.map((row, idx) => {
                                      const parsedReq = Number(row.requiredQty) || 0;
                                      const perOne = parsedKnown > 0 && parsedReq > 0 ? parsedReq / parsedKnown : 0;
                                      const subUnitHint = formatSubUnitHint(perOne, row.unit);
                                      const compatUnits = getCompatibleUnits(row.baseUnit);

                                      return (
                                        <tr key={row.rowKey} className="hover:bg-slate-50/50">
                                          <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-400">
                                            {idx + 1}
                                          </td>
                                          <td className="py-2 px-2.5 relative" style={{ zIndex: Math.max(5, 35 - idx) }}>
                                            <SearchableSelect
                                              value={row.itemId}
                                              placeholder="-- Select Chemical from Item Master --"
                                              searchPlaceholder="Search chemical code, name, company..."
                                              groups={chemicalSelectGroups}
                                              dropdownWidth="wide"
                                              onSelect={(opt) => {
                                                const item = opt.meta as MasterItem;
                                                if (item) handleSelectChemicalForBlockRow(block.blockKey, row.rowKey, item);
                                              }}
                                            />
                                          </td>
                                          <td className="py-2 px-2.5">
                                            <input
                                              type="number"
                                              min="0"
                                              step="any"
                                              value={row.requiredQty}
                                              onChange={(e) =>
                                                updateColourBlock(block.blockKey, (b) => ({
                                                  ...b,
                                                  chemicalRows: b.chemicalRows.map((r) =>
                                                    r.rowKey === row.rowKey ? { ...r, requiredQty: e.target.value } : r
                                                  )
                                                }))
                                              }
                                              placeholder="0"
                                              className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-black"
                                            />
                                          </td>
                                          <td className="py-2 px-2.5">
                                            <select
                                              value={row.unit}
                                              onChange={(e) =>
                                                updateColourBlock(block.blockKey, (b) => ({
                                                  ...b,
                                                  chemicalRows: b.chemicalRows.map((r) =>
                                                    r.rowKey === row.rowKey ? { ...r, unit: e.target.value } : r
                                                  )
                                                }))
                                              }
                                              className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-black cursor-pointer"
                                            >
                                              {compatUnits.map((u) => (
                                                <option key={u.value} value={u.value}>
                                                  {u.label}
                                                </option>
                                              ))}
                                            </select>
                                          </td>
                                          <td className="py-2 px-2.5">
                                            <div className="h-9 px-2 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-col justify-center font-mono">
                                              <span className="text-xs font-black text-emerald-800 truncate">
                                                {perOne > 0 ? `${formatDose(perOne)} ${row.unit}` : '—'}
                                              </span>
                                              {subUnitHint && (
                                                <span className="text-[10px] text-emerald-700 font-semibold leading-none">
                                                  = {subUnitHint}
                                                </span>
                                              )}
                                            </div>
                                          </td>
                                          <td className="py-2 px-2.5 text-center">
                                            <button
                                              type="button"
                                              disabled={block.chemicalRows.length <= 1}
                                              onClick={() =>
                                                updateColourBlock(block.blockKey, (b) => ({
                                                  ...b,
                                                  chemicalRows: b.chemicalRows.filter((r) => r.rowKey !== row.rowKey)
                                                }))
                                              }
                                              className="h-9 w-9 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                                              title="Remove chemical row"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>

                              {/* Mobile View */}
                              <div className="md:hidden space-y-2.5 overflow-visible">

                              {block.waterRows.length > 0 && (
                                <div className="px-3 pt-3 space-y-2.5">
                                  {block.waterRows.map((wRow, wIdx) => {
                                    const parsedWater = Number(wRow.requiredQty) || 0;
                                    const perOneWater = parsedKnown > 0 && parsedWater > 0 ? parsedWater / parsedKnown : 0;
                                    const waterHint = formatSubUnitHint(perOneWater, wRow.unit);

                                    return (
                                      <div
                                        key={wRow.rowKey}
                                        className="p-3 rounded-xl border border-slate-200 bg-sky-50/30 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end"
                                      >
                                        <div className="lg:col-span-5 space-y-1">
                                          <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                                            Water Stage #{wIdx + 1} (Optional)
                                          </label>
                                          <input
                                            type="text"
                                            value={wRow.stage}
                                            onChange={(e) =>
                                              updateColourBlock(block.blockKey, (b) => ({
                                                ...b,
                                                waterRows: b.waterRows.map((w) =>
                                                  w.rowKey === wRow.rowKey ? { ...w, stage: e.target.value } : w
                                                )
                                              }))
                                            }
                                            placeholder="e.g. Soaking / Main Wash / Rinse"
                                            className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-black"
                                          />
                                        </div>

                                        <div className="lg:col-span-2 space-y-1">
                                          <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                                            Water Qty
                                          </label>
                                          <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={wRow.requiredQty}
                                            onChange={(e) =>
                                              updateColourBlock(block.blockKey, (b) => ({
                                                ...b,
                                                waterRows: b.waterRows.map((w) =>
                                                  w.rowKey === wRow.rowKey ? { ...w, requiredQty: e.target.value } : w
                                                )
                                              }))
                                            }
                                            placeholder="0"
                                            className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-black"
                                          />
                                        </div>

                                        <div className="lg:col-span-2 space-y-1">
                                          <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                                            Unit
                                          </label>
                                          <select
                                            value={wRow.unit}
                                            onChange={(e) =>
                                              updateColourBlock(block.blockKey, (b) => ({
                                                ...b,
                                                waterRows: b.waterRows.map((w) =>
                                                  w.rowKey === wRow.rowKey ? { ...w, unit: e.target.value } : w
                                                )
                                              }))
                                            }
                                            className="w-full h-10 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-black cursor-pointer"
                                          >
                                            <option value="l">L (Litres)</option>
                                            <option value="ml">ml (Millilitres)</option>
                                          </select>
                                        </div>

                                        <div className="lg:col-span-2 space-y-1">
                                          <label className="block text-[11px] font-bold text-sky-800 uppercase tracking-wider">
                                            For 1 {unitLabel}
                                          </label>
                                          <div className="h-10 px-2.5 bg-sky-50 border border-sky-200 rounded-lg flex flex-col justify-center font-mono">
                                            <span className="text-xs font-black text-sky-900 truncate">
                                              {perOneWater > 0 ? `${formatDose(perOneWater)} ${wRow.unit}` : '—'}
                                            </span>
                                            {waterHint && (
                                              <span className="text-[10px] text-sky-700 font-semibold leading-none">
                                                = {waterHint}
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        <div className="lg:col-span-1 flex justify-end">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateColourBlock(block.blockKey, (b) => ({
                                                ...b,
                                                waterRows: b.waterRows.filter((w) => w.rowKey !== wRow.rowKey)
                                              }))
                                            }
                                            className="h-10 w-10 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                                            title="Remove water row"
                                          >
                                            <Trash2 className="w-4 h-4" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="p-3 space-y-3 overflow-visible">
                                {block.chemicalRows.map((row, idx) => {
                                  const parsedReq = Number(row.requiredQty) || 0;
                                  const perOne = parsedKnown > 0 && parsedReq > 0 ? parsedReq / parsedKnown : 0;
                                  const subUnitHint = formatSubUnitHint(perOne, row.unit);
                                  const compatUnits = getCompatibleUnits(row.baseUnit);

                                  return (
                                    <div
                                      key={row.rowKey}
                                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end"
                                    >
                                      <div className="lg:col-span-5">
                                        <SearchableSelect
                                          label={`Chemical #${idx + 1} (Textile Processing)`}
                                          required
                                          value={row.itemId}
                                          placeholder="-- Select Chemical from Item Master --"
                                          searchPlaceholder="Search chemical code, name, company..."
                                          groups={chemicalSelectGroups}
                                          dropdownWidth="wide"
                                          onSelect={(opt) => {
                                            const item = opt.meta as MasterItem;
                                            if (item) handleSelectChemicalForBlockRow(block.blockKey, row.rowKey, item);
                                          }}
                                        />
                                      </div>

                                      <div className="lg:col-span-2 space-y-1">
                                        <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                                          Qty for Batch
                                        </label>
                                        <input
                                          type="number"
                                          min="0"
                                          step="any"
                                          value={row.requiredQty}
                                          onChange={(e) =>
                                            updateColourBlock(block.blockKey, (b) => ({
                                              ...b,
                                              chemicalRows: b.chemicalRows.map((r) =>
                                                r.rowKey === row.rowKey ? { ...r, requiredQty: e.target.value } : r
                                              )
                                            }))
                                          }
                                          placeholder="0"
                                          className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-black"
                                        />
                                      </div>

                                      <div className="lg:col-span-2 space-y-1">
                                        <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                                          Unit
                                        </label>
                                        <select
                                          value={row.unit}
                                          onChange={(e) =>
                                            updateColourBlock(block.blockKey, (b) => ({
                                              ...b,
                                              chemicalRows: b.chemicalRows.map((r) =>
                                                r.rowKey === row.rowKey ? { ...r, unit: e.target.value } : r
                                              )
                                            }))
                                          }
                                          className="w-full h-10 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-black cursor-pointer"
                                        >
                                          {compatUnits.map((u) => (
                                            <option key={u.value} value={u.value}>
                                              {u.label}
                                            </option>
                                          ))}
                                        </select>
                                      </div>

                                      <div className="lg:col-span-2 space-y-1">
                                        <label className="block text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                                          For 1 {unitLabel}
                                        </label>
                                        <div className="h-10 px-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-col justify-center font-mono">
                                          <span className="text-xs font-black text-emerald-800 truncate">
                                            {perOne > 0 ? `${formatDose(perOne)} ${row.unit}` : '—'}
                                          </span>
                                          {subUnitHint && (
                                            <span className="text-[10px] text-emerald-700 font-semibold leading-none">
                                              = {subUnitHint}
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      <div className="lg:col-span-1 flex justify-end">
                                        <button
                                          type="button"
                                          disabled={block.chemicalRows.length <= 1}
                                          onClick={() =>
                                            updateColourBlock(block.blockKey, (b) => ({
                                              ...b,
                                              chemicalRows: b.chemicalRows.filter((r) => r.rowKey !== row.rowKey)
                                            }))
                                          }
                                          className="h-10 w-10 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                                          title="Remove chemical row"
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                                </div>
                              </div>
                            </div>

                            {/* Notes */}
                            <div className="space-y-1">
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                                Recipe Notes / Instructions (Optional)
                              </label>
                              <textarea
                                rows={2}
                                value={block.notes}
                                onChange={(e) =>
                                  updateColourBlock(block.blockKey, (b) => ({ ...b, notes: e.target.value }))
                                }
                                placeholder="Temperature, liquor ratio, pH target, or special wash notes..."
                                className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-black"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap justify-between items-center gap-2.5 pt-3 border-t border-slate-200">
            <div>
              {selectedPo && !editingRecipe && inwardColourLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setColourBlocks((prev) => [...prev, makeEmptyColourBlock()])}
                  disabled={colourBlocks.length >= inwardColourLines.length}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-black hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Colour</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsFormOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={saving}
                loadingText="Saving Recipe..."
                className="!bg-black hover:!bg-neutral-800 text-white font-bold px-5 border-0"
              >
                {editingRecipe
                  ? 'Update Chemical Recipe'
                  : `Save Recipe${colourBlocks.length > 1 ? ` (${colourBlocks.length} Colours)` : ''}`}
              </Button>
            </div>
          </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* View Recipe Breakdown Modal */}
      <Modal
        isOpen={Boolean(viewRecipe)}
        onClose={() => setViewRecipe(null)}
        title={`Chemical Recipe Details • ${viewRecipe?.recipeNumber || ''}`}
        maxWidth="4xl"
      >
        {viewRecipe && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Company</span>
                <span className="font-bold text-slate-900 flex items-center gap-1 mt-0.5">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  {viewRecipe.companyName}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">PO &amp; Style</span>
                <span className="font-mono font-bold text-[#1F4E79] block mt-0.5">{viewRecipe.poNumber}</span>
                <span className="text-[11px] text-slate-600">Style: {viewRecipe.styleNo}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Colour &amp; Wash</span>
                <span className="font-bold text-slate-900 block mt-0.5">{viewRecipe.colourName}</span>
                <span className="text-[11px] text-slate-600">{viewRecipe.processType}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Known Batch / Inward</span>
                <span className="font-mono font-bold text-slate-900 block mt-0.5">
                  {formatQty2(viewRecipe.knownQuantity, true)} {viewRecipe.poUnit}
                </span>
                <span className="text-[11px] text-slate-600">
                  PO Inward: {formatQty2(viewRecipe.inwardQty, true)} {viewRecipe.poUnit}
                </span>
              </div>
            </div>

            {(viewRecipe.waterEntries || []).length > 0 && (
              <div className="border border-sky-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-sky-50 border-b border-sky-200 flex items-center gap-1.5 font-bold text-sky-900 uppercase text-[10.5px]">
                  <Droplets className="w-3.5 h-3.5 text-sky-600" />
                  <span>Water Requirements</span>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[10.5px] border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">S.No</th>
                      <th className="py-2 px-3">Water Stage</th>
                      <th className="py-2 px-3 text-right">
                        For {formatQty2(viewRecipe.knownQuantity, true)} {viewRecipe.poUnit}
                      </th>
                      <th className="py-2 px-3 text-right bg-sky-50 text-sky-900">
                        For 1 {viewRecipe.poUnit}
                      </th>
                      <th className="py-2 px-3 text-right">
                        For Inward ({formatQty2(viewRecipe.inwardQty, true)} {viewRecipe.poUnit})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(viewRecipe.waterEntries || []).map((w, idx) => {
                      const totalForInward = (w.perOneQty || 0) * (viewRecipe.inwardQty || 0);
                      const perOneHint = formatSubUnitHint(w.perOneQty, w.unit);
                      return (
                        <tr key={w.lineId || idx}>
                          <td className="py-2 px-3 font-mono text-slate-400 font-bold">{idx + 1}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900">{w.stage || 'Process Water'}</td>
                          <td className="py-2 px-3 text-right font-mono font-semibold text-slate-800">
                            {formatDose(w.requiredQty)} {w.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-black text-sky-900 bg-sky-50/50">
                            {formatDose(w.perOneQty)} {w.unit}
                            {perOneHint && (
                              <span className="block text-[10px] font-semibold text-sky-700">= {perOneHint}</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                            {formatDose(totalForInward)} {w.unit}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#EEF5FB] text-[#1F4E79] font-bold uppercase text-[10.5px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">S.No</th>
                    <th className="py-2.5 px-3">Chemical (Item Master)</th>
                    <th className="py-2.5 px-3 text-right">
                      For {formatQty2(viewRecipe.knownQuantity, true)} {viewRecipe.poUnit}
                    </th>
                    <th className="py-2.5 px-3 text-right bg-emerald-50 text-emerald-800">
                      For 1 {viewRecipe.poUnit}
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      For Inward ({formatQty2(viewRecipe.inwardQty, true)} {viewRecipe.poUnit})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(viewRecipe.chemicals || []).map((c, idx) => {
                    const totalForInward = (c.perOneQty || 0) * (viewRecipe.inwardQty || 0);
                    const perOneHint = formatSubUnitHint(c.perOneQty, c.unit);
                    return (
                      <tr key={c.lineId || idx}>
                        <td className="py-2.5 px-3 font-mono text-slate-400 font-bold">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <span className="font-extrabold text-slate-950">{c.itemName}</span>
                          <span className="text-[10px] font-mono text-slate-400 font-normal ml-1.5">{c.itemCode}</span>
                          {c.companyName && (
                            <span className="block text-[10px] text-slate-500">Company: {c.companyName}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">
                          {formatDose(c.requiredQty)} {c.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-800 bg-emerald-50/50">
                          {formatDose(c.perOneQty)} {c.unit}
                          {perOneHint && (
                            <span className="block text-[10px] font-semibold text-emerald-700">= {perOneHint}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          {formatDose(totalForInward)} {c.unit}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {viewRecipe.notes && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-700">
                <strong className="block text-slate-900 mb-0.5">Recipe Notes:</strong>
                {viewRecipe.notes}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={<Download className="w-3.5 h-3.5" />}
                onClick={() => ChemicalRecipePdfService.downloadRecipePdf(viewRecipe)}
              >
                Download PDF
              </Button>
              {!isEditLocked && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const target = viewRecipe;
                    setViewRecipe(null);
                    handleOpenEditModal(target);
                  }}
                >
                  Edit Recipe
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={() => setViewRecipe(null)}
                className="!bg-black hover:!bg-neutral-800 text-white border-0"
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !saving && setDeleteTarget(null)}
        title="Delete Chemical Recipe"
        maxWidth="md"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-700 leading-relaxed">
            Are you sure you want to delete recipe{' '}
            <strong className="font-mono text-slate-900">{deleteTarget?.recipeNumber}</strong> for colour{' '}
            <strong>{deleteTarget?.colourName}</strong> on PO{' '}
            <strong className="font-mono">{deleteTarget?.poNumber}</strong>?
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={saving}
              onClick={handleConfirmDelete}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              Delete Recipe
            </Button>
          </div>
        </div>
      </Modal>

      <ValidationToast
        isOpen={Boolean(formError)}
        onClose={() => setFormError(null)}
        title="Warning / Validation Notice"
        subtitle="Please review the following issue:"
        errors={formError ? [formError] : []}
      />
    </div>
  );
};
