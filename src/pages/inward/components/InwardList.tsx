import React, { useState, useMemo } from 'react';
import { InwardEntry, InwardFilterOptions, InwardPagination } from '../../../types/inward';
import { Vendor } from '../../../types/vendor';
import { PurchaseOrder } from '../../../types/po';
import { Card } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { StatusChip } from '../../../components/ui/StatusChip';
import { Modal } from '../../../components/ui/Modal';
import { formatDate } from '../../../utils/formatters';
import { Search, Filter, Plus, ArrowUp, ArrowDown, ArrowUpDown, Lock, Zap, ChevronRight, Package, Table, ChevronDown, ChevronUp, X, SlidersHorizontal, RotateCcw } from 'lucide-react';
import { POLockStatus, POLockService } from '../../../services/poLockService';
import { TableMaximizeWrapper, TableTotalsFooter } from '../../../components/ui/TableMaximizeWrapper';
import { useAuth } from '../../../context/AuthContext';
import { useProgressiveSlice } from '../../../hooks/useProgressiveSlice';
import { SearchableSelect } from './SearchableSelect';

export type InwardSortField =
  | 'inwardNo'
  | 'inwardDate'
  | 'customerDcNo'
  | 'customerName'
  | 'poNumber'
  | 'orderedQty'
  | 'previousQty'
  | 'receivedQty'
  | 'balanceQty'
  | 'status';

export type SortDirection = 'asc' | 'desc' | null;

interface InwardListProps {
  inwards: InwardEntry[];
  vendors: Vendor[];
  pos?: PurchaseOrder[];
  pagination: InwardPagination;
  filters: InwardFilterOptions;
  onFilterChange: (filters: InwardFilterOptions) => void;
  onPageChange: (page: number) => void;
  onNewInward: () => void;
  onQuickInward?: () => void;
  onSelectPoForInward?: (po: PurchaseOrder) => void;
  onViewDetails: (inwardId: string) => void;
  onPrint?: (inwardId: string) => void;
  onEdit: (inwardId: string) => void;
  onDelete: (inwardId: string) => void;
  deletableInwardMap?: Record<string, boolean>;
  canManage: boolean;
  isAdmin: boolean;
  isLoading?: boolean;
  lockedPOMap?: Record<string, POLockStatus>;
}

export const InwardList: React.FC<InwardListProps> = ({
  inwards,
  vendors,
  pos = [],
  pagination,
  filters,
  onFilterChange,
  onPageChange,
  onNewInward,
  onQuickInward,
  onSelectPoForInward,
  onViewDetails,
  onPrint,
  onEdit,
  onDelete,
  deletableInwardMap,
  canManage,
  isAdmin,
  isLoading,
  lockedPOMap = {}
}) => {
  const { isModuleEditLocked, isModuleDeleteLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('inward');
  const isDeleteLocked = isModuleDeleteLocked('inward');
  const [showFilters, setShowFilters] = useState(false);
  const [showQuickInwardCards, setShowQuickInwardCards] = useState(false);
  const [deleteTargetInward, setDeleteTargetInward] = useState<InwardEntry | null>(null);

  // Column search & filter state
  const [searchColumn, setSearchColumn] = useState<string>('ALL');
  const [showColumnFilters, setShowColumnFilters] = useState<boolean>(false);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});

  // Floating hover popover state for Company and PO Number
  const [hoverCard, setHoverCard] = useState<{
    type: 'company' | 'po';
    row: InwardEntry;
    top?: number;
    bottom?: number;
    left: number;
  } | null>(null);

  // 3-State Column Sorting (asc -> desc -> unsort/desort)
  const [sortField, setSortField] = useState<InwardSortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);

  const INWARD_SEARCH_COLUMNS = [
    { value: 'ALL', label: 'All Columns' },
    { value: 'inwardNo', label: 'Inward Number' },
    { value: 'inwardDate', label: 'Receipt Date' },
    { value: 'customerDcNo', label: 'Customer DC' },
    { value: 'customerName', label: 'Customer' },
    { value: 'poNumber', label: 'PO Number' },
    { value: 'orderedQty', label: 'Order Qty' },
    { value: 'receivedQty', label: 'Received Qty' },
    { value: 'balanceQty', label: 'Balance Qty' },
    { value: 'status', label: 'Status' }
  ];

  const handleSort = (field: InwardSortField) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDirection('asc');
    } else if (sortDirection === 'asc') {
      setSortDirection('desc');
    } else if (sortDirection === 'desc') {
      setSortField(null);
      setSortDirection(null);
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleMouseEnter = (
    e: React.MouseEvent<HTMLElement>,
    type: 'company' | 'po',
    row: InwardEntry
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const popoverWidth = 320;
    const popoverEstimatedHeight = 260;
    const showAbove = rect.bottom + popoverEstimatedHeight > window.innerHeight;
    const left = Math.min(Math.max(16, rect.left), window.innerWidth - popoverWidth - 16);

    if (showAbove) {
      setHoverCard({
        type,
        row,
        bottom: window.innerHeight - rect.top + 6,
        left
      });
    } else {
      setHoverCard({
        type,
        row,
        top: rect.bottom + 6,
        left
      });
    }
  };

  const handleMouseLeave = () => {
    setHoverCard(null);
  };

  // List of active customers
  const customers = vendors.filter((v) => v.vendorType === 'customer' || v.vendorType === 'both');

  const handleSearchChange = (val: string) => {
    onFilterChange({ ...filters, searchQuery: val });
  };

  const handleStatusChange = (val: string) => {
    onFilterChange({ ...filters, status: val as any });
  };

  const handleCustomerChange = (val: string) => {
    onFilterChange({ ...filters, customerId: val === 'all' ? undefined : val });
  };

  const handleClearFilters = () => {
    setSearchColumn('ALL');
    setColumnFilters({});
    setSortField(null);
    setSortDirection(null);
    onFilterChange({
      searchQuery: '',
      status: 'all',
      customerId: undefined,
      startDate: undefined,
      endDate: undefined
    });
  };

  const hasActiveFilters =
    Boolean(filters.searchQuery) ||
    (filters.status && filters.status !== 'all') ||
    Boolean(filters.customerId) ||
    Boolean(filters.startDate) ||
    Boolean(filters.endDate) ||
    searchColumn !== 'ALL' ||
    Object.values(columnFilters).some((v) => (v || '').trim() !== '') ||
    Boolean(sortField);

  // Helper to summarize quantities by unit
  const getQuantitySummaries = (row: InwardEntry) => {
    const lines = row.lines || [];
    let pieceOrdered = 0;
    let piecePrev = 0;
    let pieceReceived = 0;
    let pieceBalance = 0;

    let kgOrdered = 0;
    let kgPrev = 0;
    let kgReceived = 0;
    let kgBalance = 0;

    let meterOrdered = 0;
    let meterPrev = 0;
    let meterReceived = 0;
    let meterBalance = 0;

    for (const l of lines) {
      const u = l.unit === 'kg' ? 'kg' : l.unit === 'meter' ? 'meter' : 'piece';
      const ord = Number(l.orderedQtySnapshot) || 0;
      const prev = Number(l.previouslyReceivedQtySnapshot) || 0;
      const rec = Number(l.receivedQty) || 0;
      const bal = Number(l.balanceAfterReceiptSnapshot) !== undefined ? Number(l.balanceAfterReceiptSnapshot) : Math.max(0, ord - (prev + rec));

      if (u === 'kg') {
        kgOrdered += ord;
        kgPrev += prev;
        kgReceived += rec;
        kgBalance += bal;
      } else if (u === 'meter') {
        meterOrdered += ord;
        meterPrev += prev;
        meterReceived += rec;
        meterBalance += bal;
      } else {
        pieceOrdered += ord;
        piecePrev += prev;
        pieceReceived += rec;
        pieceBalance += bal;
      }
    }

    // Fallback if header totals exist
    if (pieceReceived === 0 && row.totalQtyByUnit?.piece) {
      pieceReceived = row.totalQtyByUnit.piece;
    }
    if (kgReceived === 0 && row.totalQtyByUnit?.kg) {
      kgReceived = row.totalQtyByUnit.kg;
    }
    if (meterReceived === 0 && row.totalQtyByUnit?.meter) {
      meterReceived = row.totalQtyByUnit.meter;
    }

    return {
      ordered: { piece: pieceOrdered, kg: kgOrdered, meter: meterOrdered },
      prev: { piece: piecePrev, kg: kgPrev, meter: meterPrev },
      received: { piece: pieceReceived, kg: kgReceived, meter: meterReceived },
      balance: { piece: pieceBalance, kg: kgBalance, meter: meterBalance }
    };
  };

  const renderUnitQty = (values: { piece: number; kg: number; meter?: number }, highlightClass: string = 'text-slate-800') => {
    const parts: string[] = [];
    if (values.piece > 0) parts.push(`${values.piece.toLocaleString()} pcs`);
    if (values.kg > 0) parts.push(`${values.kg.toLocaleString()} kg`);
    if ((values.meter || 0) > 0) parts.push(`${values.meter!.toLocaleString()} mtr`);
    if (parts.length === 0) return <span className="text-slate-400">0</span>;

    return (
      <div className={`space-y-0.5 font-semibold ${highlightClass}`}>
        {parts.map((p, idx) => (
          <div key={idx}>{p}</div>
        ))}
      </div>
    );
  };

  // Client-side filtering for column selector & inline column filters
  const filteredInwards = useMemo(() => {
    return inwards.filter((row) => {
      const q = getQuantitySummaries(row);

      // 1. Column-specific search if searchColumn !== 'ALL'
      const query = (filters.searchQuery || '').trim().toLowerCase();
      if (query && searchColumn !== 'ALL') {
        let val = '';
        switch (searchColumn) {
          case 'inwardNo':
            val = row.inwardNo || row.entryId || '';
            break;
          case 'inwardDate':
            val = row.inwardDate || row.customerDate || '';
            break;
          case 'customerDcNo':
            val = row.customerDcNo || '';
            break;
          case 'customerName':
            val = row.customerCompanyNameSnapshot || row.customerName || '';
            break;
          case 'poNumber':
            val = row.poNumberSnapshot || row.poNumber || '';
            break;
          case 'orderedQty':
            val = `${q.ordered.piece} ${q.ordered.kg} ${q.ordered.meter}`;
            break;
          case 'receivedQty':
            val = `${q.received.piece} ${q.received.kg} ${q.received.meter} ${row.totalQuantity || ''}`;
            break;
          case 'balanceQty':
            val = `${q.balance.piece} ${q.balance.kg} ${q.balance.meter}`;
            break;
          case 'status':
            val = row.status || '';
            break;
        }
        if (!val.toLowerCase().includes(query)) return false;
      }

      // 2. Inline column filters
      for (const [colKey, rawVal] of Object.entries(columnFilters)) {
        const needle = (rawVal || '').trim().toLowerCase();
        if (!needle) continue;

        let haystack = '';
        switch (colKey) {
          case 'inwardNo':
            haystack = row.inwardNo || row.entryId || '';
            break;
          case 'inwardDate':
            haystack = row.inwardDate || row.customerDate || '';
            break;
          case 'customerDcNo':
            haystack = row.customerDcNo || '';
            break;
          case 'customerName':
            haystack = row.customerCompanyNameSnapshot || row.customerName || '';
            break;
          case 'poNumber':
            haystack = row.poNumberSnapshot || row.poNumber || '';
            break;
          case 'orderedQty':
            haystack = `${q.ordered.piece} ${q.ordered.kg} ${q.ordered.meter}`;
            break;
          case 'previousQty':
            haystack = `${q.prev.piece} ${q.prev.kg} ${q.prev.meter}`;
            break;
          case 'receivedQty':
            haystack = `${q.received.piece} ${q.received.kg} ${q.received.meter} ${row.totalQuantity || ''}`;
            break;
          case 'balanceQty':
            haystack = `${q.balance.piece} ${q.balance.kg} ${q.balance.meter}`;
            break;
          case 'status':
            haystack = row.status || '';
            break;
        }

        if (!haystack.toLowerCase().includes(needle)) {
          return false;
        }
      }

      return true;
    });
  }, [inwards, filters.searchQuery, searchColumn, columnFilters]);

  const sortedInwards = useMemo(() => {
    if (!sortField || !sortDirection) {
      // Default: Most recent entry first based on timestamp
      return [...filteredInwards].sort((a, b) => {
        const toMs = (v: any) =>
          !v ? 0 : typeof v?.toMillis === 'function' ? v.toMillis() : typeof v?.seconds === 'number' ? v.seconds * 1000 : (new Date(v).getTime() || 0);
        const timeA = toMs((a as any).inwardTime) || toMs(a.createdAt) || toMs(a.updatedAt) || toMs(a.inwardDate);
        const timeB = toMs((b as any).inwardTime) || toMs(b.createdAt) || toMs(b.updatedAt) || toMs(b.inwardDate);
        return timeB - timeA;
      });
    }

    const mult = sortDirection === 'desc' ? -1 : 1;
    return [...filteredInwards].sort((a, b) => {
      const qA = getQuantitySummaries(a);
      const qB = getQuantitySummaries(b);

      switch (sortField) {
        case 'inwardNo':
          return (
            (a.inwardNo || a.entryId || '').localeCompare(b.inwardNo || b.entryId || '', undefined, {
              numeric: true,
              sensitivity: 'base'
            }) * mult
          );
        case 'inwardDate': {
          const dateA = a.inwardDate || a.customerDate ? new Date(a.inwardDate || a.customerDate).getTime() : 0;
          const dateB = b.inwardDate || b.customerDate ? new Date(b.inwardDate || b.customerDate).getTime() : 0;
          return (dateA - dateB) * mult;
        }
        case 'customerDcNo':
          return (a.customerDcNo || '').localeCompare(b.customerDcNo || '', undefined, {
            numeric: true,
            sensitivity: 'base'
          }) * mult;
        case 'customerName': {
          const nameA = a.customerCompanyNameSnapshot || a.customerName || '';
          const nameB = b.customerCompanyNameSnapshot || b.customerName || '';
          return nameA.localeCompare(nameB) * mult;
        }
        case 'poNumber': {
          const poA = a.poNumberSnapshot || a.poNumber || '';
          const poB = b.poNumberSnapshot || b.poNumber || '';
          return poA.localeCompare(poB, undefined, { numeric: true, sensitivity: 'base' }) * mult;
        }
        case 'orderedQty': {
          const totA = qA.ordered.piece + qA.ordered.kg + qA.ordered.meter;
          const totB = qB.ordered.piece + qB.ordered.kg + qB.ordered.meter;
          return (totA - totB) * mult;
        }
        case 'previousQty': {
          const totA = qA.prev.piece + qA.prev.kg + qA.prev.meter;
          const totB = qB.prev.piece + qB.prev.kg + qB.prev.meter;
          return (totA - totB) * mult;
        }
        case 'receivedQty': {
          const totA = qA.received.piece + qA.received.kg + qA.received.meter || Number(a.totalQuantity) || 0;
          const totB = qB.received.piece + qB.received.kg + qB.received.meter || Number(b.totalQuantity) || 0;
          return (totA - totB) * mult;
        }
        case 'balanceQty': {
          const totA = qA.balance.piece + qA.balance.kg + qA.balance.meter;
          const totB = qB.balance.piece + qB.balance.kg + qB.balance.meter;
          return (totA - totB) * mult;
        }
        case 'status':
          return (a.status || '').localeCompare(b.status || '') * mult;
        default:
          return 0;
      }
    });
  }, [filteredInwards, sortField, sortDirection]);

  const visibleInwards = useProgressiveSlice(sortedInwards, { initialCount: 50, chunkSize: 180 });

  // Grand totals for sticky footer
  const inwardTotals = useMemo(() => {
    return sortedInwards.reduce(
      (acc, row) => {
        const q = getQuantitySummaries(row);
        acc.ordered.piece += q.ordered.piece;
        acc.ordered.kg += q.ordered.kg;
        acc.ordered.meter += q.ordered.meter;
        acc.prev.piece += q.prev.piece;
        acc.prev.kg += q.prev.kg;
        acc.prev.meter += q.prev.meter;
        acc.received.piece += q.received.piece;
        acc.received.kg += q.received.kg;
        acc.received.meter += q.received.meter;
        acc.balance.piece += q.balance.piece;
        acc.balance.kg += q.balance.kg;
        acc.balance.meter += q.balance.meter;
        return acc;
      },
      {
        ordered: { piece: 0, kg: 0, meter: 0 },
        prev: { piece: 0, kg: 0, meter: 0 },
        received: { piece: 0, kg: 0, meter: 0 },
        balance: { piece: 0, kg: 0, meter: 0 }
      }
    );
  }, [sortedInwards]);

  const renderSortIcon = (field: InwardSortField) => {
    if (sortField === field) {
      if (sortDirection === 'asc') {
        return (
          <span className="p-0.5 rounded bg-blue-200/80 text-[#1F4E79] shadow-2xs">
            <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
        );
      }
      if (sortDirection === 'desc') {
        return (
          <span className="p-0.5 rounded bg-blue-200/80 text-[#1F4E79] shadow-2xs">
            <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
        );
      }
    }
    return (
      <span className="p-0.5 rounded text-slate-400 group-hover:text-slate-600 transition-colors">
        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100" />
      </span>
    );
  };

  const getSortTooltip = (field: InwardSortField, label: string) => {
    if (sortField !== field || !sortDirection) {
      return `Click to sort ${label} ascending`;
    }
    if (sortDirection === 'asc') {
      return `Currently sorted ascending. Click to sort descending`;
    }
    return `Currently sorted descending. Click to desort`;
  };

  const getSortColumnLabel = (field: InwardSortField) => {
    switch (field) {
      case 'inwardNo':
        return 'Inward Number';
      case 'inwardDate':
        return 'Receipt Date';
      case 'customerDcNo':
        return 'Customer DC Number';
      case 'customerName':
        return 'Customer / Company';
      case 'poNumber':
        return 'PO Number';
      case 'orderedQty':
        return 'PO Order Qty';
      case 'previousQty':
        return 'Previous Received Qty';
      case 'receivedQty':
        return 'Received Qty';
      case 'balanceQty':
        return 'Balance Qty';
      case 'status':
        return 'Status';
      default:
        return '';
    }
  };

  // Vendor mapping for quick inward cards
  const vendorMap = useMemo(() => {
    const map = new Map<string, Vendor>();
    vendors.forEach((v) => {
      if (v.id) map.set(v.id, v);
      if (v.vendorId) map.set(v.vendorId, v);
    });
    return map;
  }, [vendors]);

  // Compute PO stats for eligible Quick Inward cards (O(N+M) Map indexed)
  const eligiblePoCards = useMemo(() => {
    const inwardsById = new Map<string, InwardEntry[]>();
    const inwardsByNum = new Map<string, InwardEntry[]>();

    for (const inw of inwards) {
      if ((inw.status || '').toLowerCase() !== 'posted') continue;
      if (inw.poId) {
        const list = inwardsById.get(inw.poId) || [];
        list.push(inw);
        inwardsById.set(inw.poId, list);
      }
      if (inw.id && inw.id !== inw.poId) {
        const list = inwardsById.get(inw.id) || [];
        list.push(inw);
        inwardsById.set(inw.id, list);
      }
      if (inw.poNumber) {
        const list = inwardsByNum.get(inw.poNumber) || [];
        list.push(inw);
        inwardsByNum.set(inw.poNumber, list);
      }
      if (inw.poNumberSnapshot && inw.poNumberSnapshot !== inw.poNumber) {
        const list = inwardsByNum.get(inw.poNumberSnapshot) || [];
        list.push(inw);
        inwardsByNum.set(inw.poNumberSnapshot, list);
      }
    }

    return pos
      .filter((p) => {
        const s = (p.status || '').toLowerCase();
        return s !== 'cancelled' && s !== 'completed';
      })
      .map((po) => {
        const poId = po.id || po.poId;
        const poNumber = po.poNumber;

        const matchingInwards = (() => {
          const byId = (poId ? inwardsById.get(poId) : undefined) || [];
          const byNum = (poNumber ? inwardsByNum.get(poNumber) : undefined) || [];
          if (byId.length === 0) return byNum;
          if (byNum.length === 0) return byId;
          const merged = [...byId];
          const seen = new Set(merged);
          for (const item of byNum) {
            if (!seen.has(item)) merged.push(item);
          }
          return merged;
        })();

        const lines = po.colourLines || po.lines || [];

        let orderedPieces = 0;
        let orderedKg = 0;
        let orderedMeters = 0;

        if (po.totalQtyByUnit) {
          orderedPieces = Number(po.totalQtyByUnit.piece || 0);
          orderedKg = Number(po.totalQtyByUnit.kg || 0);
          orderedMeters = Number(po.totalQtyByUnit.meter || 0);
        } else if (lines.length > 0) {
          lines.forEach((l) => {
            const u = (l.unit || '').toLowerCase();
            const q = Number(l.quantity || 0);
            if (u === 'kg') orderedKg += q;
            else if (u === 'meter') orderedMeters += q;
            else orderedPieces += q;
          });
        } else {
          orderedPieces = Number(po.totalQuantity || 0);
        }

        let receivedPieces = 0;
        let receivedKg = 0;
        let receivedMeters = 0;

        matchingInwards.forEach((inw) => {
          if (inw.lines && inw.lines.length > 0) {
            inw.lines.forEach((line) => {
              const u = (line.unit || '').toLowerCase();
              const q = Number(line.receivedQty || 0);
              if (u === 'kg') receivedKg += q;
              else if (u === 'meter') receivedMeters += q;
              else receivedPieces += q;
            });
          } else if (inw.totalQtyByUnit) {
            receivedPieces += Number(inw.totalQtyByUnit.piece || 0);
            receivedKg += Number(inw.totalQtyByUnit.kg || 0);
            receivedMeters += Number(inw.totalQtyByUnit.meter || 0);
          } else {
            receivedPieces += Number(inw.totalQuantity || 0);
          }
        });

        const outstandingPieces = Math.max(0, orderedPieces - receivedPieces);
        const outstandingKg = Math.max(0, orderedKg - receivedKg);
        const outstandingMeters = Math.max(0, orderedMeters - receivedMeters);

        const totalOrdered = orderedPieces + orderedKg + orderedMeters;
        const totalOutstanding = outstandingPieces + outstandingKg + outstandingMeters;

        const vendor =
          vendorMap.get(po.customerId || '') ||
          vendorMap.get(po.customerVendorId || '');
        const customerName =
          vendor?.companyName ||
          po.customerName ||
          po.customerCompanyNameSnapshot ||
          'Customer';
        const vendorCode = vendor?.vendorId || po.customerCode || '';

        const processType = (po.processCategory || 'WASHING').toUpperCase();

        return {
          po,
          customerName,
          vendorCode,
          processType,
          orderedPieces,
          orderedKg,
          orderedMeters,
          receivedPieces,
          receivedKg,
          receivedMeters,
          outstandingPieces,
          outstandingKg,
          outstandingMeters,
          totalOrdered,
          totalOutstanding
        };
      })
      .filter((stat) => stat.totalOutstanding > 0);
  }, [pos, inwards, vendorMap]);

  // Filter Quick Inward cards by the search input
  const filteredPoCards = useMemo(() => {
    if (!filters.searchQuery?.trim()) return eligiblePoCards;
    const q = filters.searchQuery.toLowerCase();
    return eligiblePoCards.filter((stat) => {
      const p = stat.po;
      return (
        (p.poNumber || '').toLowerCase().includes(q) ||
        (p.styleNo || p.styleNumber || '').toLowerCase().includes(q) ||
        (p.itemName || '').toLowerCase().includes(q) ||
        stat.customerName.toLowerCase().includes(q) ||
        stat.vendorCode.toLowerCase().includes(q)
      );
    });
  }, [eligiblePoCards, filters.searchQuery]);

  const visiblePoCards = useProgressiveSlice(filteredPoCards, { initialCount: 24, chunkSize: 60 });

  const formatCardQtyStr = (pcs: number, kg: number, mtr: number = 0) => {
    const parts: string[] = [];
    if (pcs > 0) parts.push(`${pcs} pcs`);
    if (kg > 0) parts.push(`${kg} kg`);
    if (mtr > 0) parts.push(`${mtr} mtr`);
    return parts.join(' + ') || '0 pcs';
  };

  return (
    <div className="space-y-4">
      {/* Action and Search Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
          {/* Search bar with Column Selector */}
          <div className="flex items-center bg-slate-50 border border-slate-300 rounded-lg shadow-2xs divide-x divide-slate-200 flex-1 w-full min-w-0 sm:min-w-[280px] max-w-lg">
            <div className="relative">
              <select
                value={searchColumn}
                onChange={(e) => setSearchColumn(e.target.value)}
                className="appearance-none pl-3 pr-7 py-2 text-xs font-semibold text-slate-700 bg-transparent focus:outline-hidden cursor-pointer"
              >
                {INWARD_SEARCH_COLUMNS.map((col) => (
                  <option key={col.value} value={col.value}>
                    {col.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="relative flex-1 flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder={
                  searchColumn === 'ALL'
                    ? 'Search across all columns...'
                    : `Search by ${INWARD_SEARCH_COLUMNS.find((c) => c.value === searchColumn)?.label || searchColumn}...`
                }
                value={filters.searchQuery || ''}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="w-full pl-9 pr-8 py-2 bg-transparent text-xs text-slate-900 placeholder-slate-400 focus:outline-hidden"
              />
              {filters.searchQuery && (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="absolute right-2.5 text-slate-400 hover:text-slate-600 transition cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            {/* Toggle Inline Column Filters Button */}
            <button
              type="button"
              onClick={() => setShowColumnFilters(!showColumnFilters)}
              className={`h-9 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 shadow-2xs ${showColumnFilters || Object.values(columnFilters).some((v) => (v || '').trim() !== '')
                ? 'bg-slate-900 text-white border-slate-900 font-bold'
                : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              title="Toggle column-wise search inputs on table header"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Column Filters</span>
              {Object.values(columnFilters).filter((v) => (v || '').trim() !== '').length > 0 && (
                <span className="bg-slate-500 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                  {Object.values(columnFilters).filter((v) => (v || '').trim() !== '').length}
                </span>
              )}
            </button>

            <Button
              variant="outline"
              size="sm"
              icon={<Filter className="w-3.5 h-3.5" />}
              onClick={() => setShowFilters(!showFilters)}
            >
              Filters {showFilters ? '(Hide)' : ''}
            </Button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Reset Filters"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}

            {canManage && (
              <Button
                variant={showQuickInwardCards ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setShowQuickInwardCards(!showQuickInwardCards)}
                className={showQuickInwardCards ? 'bg-black text-white hover:bg-slate-900 border-black' : 'border-slate-300 hover:border-slate-400 font-medium text-slate-700'}
              >
                {showQuickInwardCards ? 'Show Table View' : 'Quick Inward'}
              </Button>
            )}

            {canManage && (
              <Button
                variant="primary"
                size="sm"
                icon={<Plus className="w-4 h-4" />}
                onClick={onNewInward}
              >
                New Inward Receipt
              </Button>
            )}
          </div>
        </div>

        {/* Collapsible Filter Bar */}
        {showFilters && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Status</label>
              <select
                value={filters.status || 'all'}
                onChange={(e) => handleStatusChange(e.target.value)}
                className="w-full border border-slate-300 rounded-md p-1.5 bg-white text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="posted">Posted</option>
                <option value="draft">Draft</option>
                <option value="reversed">Reversed</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Customer</label>
              <SearchableSelect
                value={filters.customerId || 'all'}
                placeholder="All Customers"
                searchPlaceholder="Search customer..."
                groups={[
                  {
                    options: [
                      { id: 'all', primaryText: 'All Customers' },
                      ...customers.map((c) => ({
                        id: c.vendorId || c.id || '',
                        primaryText: c.companyName,
                        secondaryText: c.vendorCode || undefined
                      }))
                    ]
                  }
                ]}
                onSelect={(opt) => handleCustomerChange(opt.id)}
                onClear={() => handleCustomerChange('all')}
                dropdownWidth="wide"
                triggerClassName="w-full border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">From Date</label>
              <input
                type="date"
                value={filters.startDate || ''}
                onChange={(e) => onFilterChange({ ...filters, startDate: e.target.value || undefined })}
                className="w-full border border-slate-300 rounded-md p-1.5 bg-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">To Date</label>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={filters.endDate || ''}
                  onChange={(e) => onFilterChange({ ...filters, endDate: e.target.value || undefined })}
                  className="w-full border border-slate-300 rounded-md p-1.5 bg-white text-xs"
                />
                <button
                  onClick={handleClearFilters}
                  className="px-2.5 py-1 text-slate-600 hover:text-slate-900 border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
                  title="Clear all filters"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Quick Inward Cards View (Shown instead of table when Quick Inward is toggled) */}
      {showQuickInwardCards ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Ready for Inward — Purchase Orders</h3>
              <p className="text-xs text-slate-500">
                {filteredPoCards.length} purchase orders capable of having an inward receipt
              </p>
            </div>
            <button
              onClick={() => setShowQuickInwardCards(false)}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 underline cursor-pointer"
            >
              Switch back to table view
            </button>
          </div>

          {filteredPoCards.length === 0 ? (
            <Card className="p-12 text-center border-dashed border-slate-200">
              <Package className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">No Eligible Purchase Orders Found</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                {filters.searchQuery
                  ? 'No purchase orders match your current search.'
                  : 'All purchase orders have been fully received or completed.'}
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visiblePoCards.map((stat) => {
                const {
                  po,
                  customerName,
                  vendorCode,
                  processType,
                  orderedPieces,
                  orderedKg,
                  orderedMeters,
                  receivedPieces,
                  receivedKg,
                  receivedMeters,
                  outstandingPieces,
                  outstandingKg,
                  outstandingMeters
                } = stat;

                return (
                  <div
                    key={po.id || po.poId}
                    className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs hover:shadow-md hover:border-blue-300 transition-all flex flex-col justify-between text-xs"
                  >
                    <div>
                      {/* Top Header: PO No & Customer on Left, Ready Badge on Right */}
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-sm tracking-tight truncate">
                            {po.poNumber}
                          </div>
                          <div className="text-slate-600 font-medium text-[11px] uppercase tracking-wide truncate">
                            {customerName} {vendorCode ? `(${vendorCode})` : ''}
                          </div>
                        </div>
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                          Ready For Inward
                        </span>
                      </div>

                      {/* Item / Style / Process */}
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="text-slate-700 truncate">
                          <span className="font-bold text-slate-800">Item: {po.itemName || '—'}</span>
                          <span className="mx-1.5 text-slate-300">•</span>
                          <span className="font-medium text-slate-600">Style: {po.styleNo || po.styleNumber || '—'}</span>
                        </div>
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-slate-100 text-slate-700 uppercase shrink-0">
                          {processType}
                        </span>
                      </div>

                      {/* Metrics Box (Ordered, Received, Outstanding) */}
                      <div className="bg-slate-50 border border-slate-100 rounded-lg p-3 grid grid-cols-3 text-center mb-3">
                        <div className="border-r border-slate-200/80 pr-2">
                          <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-0.5">
                            Ordered
                          </div>
                          <div className="font-bold text-slate-900 text-xs">
                            {formatCardQtyStr(orderedPieces, orderedKg, orderedMeters)}
                          </div>
                        </div>

                        <div className="border-r border-slate-200/80 px-2">
                          <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-0.5">
                            Received
                          </div>
                          <div className="font-bold text-blue-600 text-xs">
                            {formatCardQtyStr(receivedPieces, receivedKg, receivedMeters)}
                          </div>
                        </div>

                        <div className="pl-2">
                          <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-0.5">
                            Outstanding
                          </div>
                          <div className="font-bold text-amber-600 text-xs">
                            {formatCardQtyStr(outstandingPieces, outstandingKg, outstandingMeters)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Footer: Order Date & Receive Goods Action */}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 mt-1">
                      <div className="text-[11px] text-slate-500">
                        Order Date: <span className="font-medium text-slate-700">{formatDate(po.orderDate)}</span>
                      </div>

                      <button
                        onClick={() => (onSelectPoForInward ? onSelectPoForInward(po) : onNewInward())}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors group cursor-pointer"
                      >
                        <span>Receive Goods</span>
                        <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Grid Table Container */
        <TableMaximizeWrapper
          title="Inward Receipts"
          badge={
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1F4E79] border border-blue-200">
              {sortedInwards.length} {sortedInwards.length === 1 ? 'entry' : 'entries'}
            </span>
          }
          extraHeaderActions={
            <div className="flex items-center gap-2">
              {Object.values(columnFilters).some((v) => (v || '').trim() !== '') && (
                <button
                  type="button"
                  onClick={() => setColumnFilters({})}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowColumnFilters(!showColumnFilters)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 shadow-2xs ${
                  showColumnFilters || Object.values(columnFilters).some((v) => (v || '').trim() !== '')
                    ? 'bg-blue-50 text-[#1F4E79] border-blue-300'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
                title="Toggle column-wise filters"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Column Filters</span>
                {Object.values(columnFilters).filter((v) => (v || '').trim() !== '').length > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 text-[10px] font-bold bg-[#1F4E79] text-white rounded-full">
                    {Object.values(columnFilters).filter((v) => (v || '').trim() !== '').length}
                  </span>
                )}
              </button>
            </div>
          }
        >
          {(isMaximized) => (
            <Card className={`overflow-hidden flex-1 flex flex-col min-h-0 ${isMaximized ? 'rounded-xl border border-slate-300 shadow-2xs' : ''}`}>
              {/* Active Sort / Desort Banner */}
              {sortField && sortDirection && (
                <div className="flex items-center justify-between px-3.5 py-2 bg-blue-50/90 border-b border-blue-200 text-xs text-[#1F4E79]">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">
                      Sorted by <strong className="font-bold underline">{getSortColumnLabel(sortField)}</strong> ({sortDirection === 'asc' ? 'Ascending ↑' : 'Descending ↓'})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSortField(null);
                      setSortDirection(null);
                    }}
                    className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline cursor-pointer"
                    title="Reset to default order"
                  >
                    Clear / Desort
                  </button>
                </div>
              )}

              <div
                data-table-scroll="true"
                className={`overflow-x-auto overflow-y-auto relative ${isMaximized ? 'flex-1 max-h-none' : 'max-h-[620px]'}`}
              >
                <table className="w-full text-left text-xs border-collapse border border-slate-300">
                  <thead className="sticky top-0 z-20 shadow-[0_1px_3px_rgba(0,0,0,0.06)] bg-[#EEF5FB] text-[#1F4E79] font-bold text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                    <tr>
                      {/* 1. Inward Number */}
                      <th
                        className={`p-2.5 border border-slate-300 cursor-pointer select-none transition-colors group whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'inwardNo' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('inwardNo')}
                        title={getSortTooltip('inwardNo', 'Inward Number')}
                      >
                        <div className="flex items-center gap-1.5 justify-start">
                          <span>Inward Number</span>
                          {renderSortIcon('inwardNo')}
                        </div>
                      </th>

                      {/* 2. Receipt Date */}
                      <th
                        className={`p-2.5 border border-slate-300 text-center cursor-pointer select-none transition-colors group whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'inwardDate' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('inwardDate')}
                        title={getSortTooltip('inwardDate', 'Receipt Date')}
                      >
                        <div className="flex items-center gap-1.5 justify-center">
                          <span>Receipt Date</span>
                          {renderSortIcon('inwardDate')}
                        </div>
                      </th>

                      {/* 3. Customer DC Number */}
                      <th
                        className={`p-2.5 border border-slate-300 cursor-pointer select-none transition-colors group whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'customerDcNo' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('customerDcNo')}
                        title={getSortTooltip('customerDcNo', 'Customer DC Number')}
                      >
                        <div className="flex items-center gap-1.5 justify-start">
                          <span>Customer DC Number</span>
                          {renderSortIcon('customerDcNo')}
                        </div>
                      </th>

                      {/* 4. Customer / Company */}
                      <th
                        className={`p-2.5 border border-slate-300 min-w-[260px] w-72 cursor-pointer select-none transition-colors group sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'customerName' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('customerName')}
                        title={getSortTooltip('customerName', 'Customer / Company')}
                      >
                        <div className="flex items-center gap-1.5 justify-start">
                          <span>Customer / Company</span>
                          {renderSortIcon('customerName')}
                        </div>
                      </th>

                      {/* 5. Style No / PO No */}
                      <th
                        className={`p-2.5 border border-slate-300 min-w-[170px] cursor-pointer select-none transition-colors group whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'poNumber' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('poNumber')}
                        title={getSortTooltip('poNumber', 'Style No / PO No')}
                      >
                        <div className="flex items-center gap-1.5 justify-start">
                          <span>Style No / PO No</span>
                          {renderSortIcon('poNumber')}
                        </div>
                      </th>

                      {/* 6. PO Order Qty */}
                      <th
                        className={`p-2.5 border border-slate-300 text-right cursor-pointer select-none transition-colors group whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'orderedQty' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('orderedQty')}
                        title={getSortTooltip('orderedQty', 'PO Order Qty')}
                      >
                        <div className="flex items-center gap-1.5 justify-end">
                          <span>PO Order Qty</span>
                          {renderSortIcon('orderedQty')}
                        </div>
                      </th>

                      {/* 7. Previous Received Qty */}
                      <th
                        className={`p-2.5 border border-slate-300 text-right cursor-pointer select-none transition-colors group whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'previousQty' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('previousQty')}
                        title={getSortTooltip('previousQty', 'Previous Received Qty')}
                      >
                        <div className="flex items-center gap-1.5 justify-end">
                          <span>Previous Received Qty</span>
                          {renderSortIcon('previousQty')}
                        </div>
                      </th>

                      {/* 8. Received Qty */}
                      <th
                        className={`p-2.5 border border-slate-300 text-right cursor-pointer select-none transition-colors group whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'receivedQty' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('receivedQty')}
                        title={getSortTooltip('receivedQty', 'Received Qty')}
                      >
                        <div className="flex items-center gap-1.5 justify-end">
                          <span>Received Qty</span>
                          {renderSortIcon('receivedQty')}
                        </div>
                      </th>

                      {/* 9. Balance Qty */}
                      <th
                        className={`p-2.5 border border-slate-300 text-right cursor-pointer select-none transition-colors group whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'balanceQty' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('balanceQty')}
                        title={getSortTooltip('balanceQty', 'Balance Qty')}
                      >
                        <div className="flex items-center gap-1.5 justify-end">
                          <span>Balance Qty</span>
                          {renderSortIcon('balanceQty')}
                        </div>
                      </th>

                      {/* 10. Status */}
                      <th
                        className={`p-2.5 border border-slate-300 text-center cursor-pointer select-none transition-colors group whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] ${sortField === 'status' ? 'bg-[#DCEBF8] text-[#163858]' : 'hover:bg-slate-200/80'
                          }`}
                        onClick={() => handleSort('status')}
                        title={getSortTooltip('status', 'Status')}
                      >
                        <div className="flex items-center gap-1.5 justify-center">
                          <span>Status</span>
                          {renderSortIcon('status')}
                        </div>
                      </th>

                      {/* 11. Actions */}
                      <th className="p-2.5 border border-slate-300 text-left min-w-[130px] pr-12 whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB]">Actions</th>
                    </tr>

                    {/* Inline Column Filter Inputs Row */}
                    {showColumnFilters && (
                      <tr className="bg-[#F5F9FD] border-b-2 border-slate-300">
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter inward..."
                            value={columnFilters.inwardNo || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, inwardNo: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter date..."
                            value={columnFilters.inwardDate || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, inwardDate: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900 text-center"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter DC no..."
                            value={columnFilters.customerDcNo || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, customerDcNo: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter customer..."
                            value={columnFilters.customerName || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, customerName: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter PO..."
                            value={columnFilters.poNumber || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, poNumber: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter order..."
                            value={columnFilters.orderedQty || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, orderedQty: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900 text-right"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter prev..."
                            value={columnFilters.previousQty || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, previousQty: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900 text-right"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter received..."
                            value={columnFilters.receivedQty || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, receivedQty: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900 text-right"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter bal..."
                            value={columnFilters.balanceQty || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, balanceQty: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900 text-right"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD]">
                          <input
                            type="text"
                            placeholder="Filter status..."
                            value={columnFilters.status || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, status: e.target.value })}
                            className="w-full h-7 px-2 text-[11px] font-normal bg-white border border-slate-200 rounded-md focus:outline-hidden focus:ring-1 focus:ring-slate-900 text-center"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-300 sticky top-[41px] z-20 bg-[#F5F9FD] text-center">
                          {Object.values(columnFilters).some((v) => (v || '').trim() !== '') && (
                            <button
                              type="button"
                              onClick={() => setColumnFilters({})}
                              className="text-[10px] text-rose-600 hover:text-rose-800 font-bold px-1.5 py-0.5 bg-rose-50 border border-rose-200 rounded cursor-pointer"
                              title="Clear column filters"
                            >
                              Clear
                            </button>
                          )}
                        </th>
                      </tr>
                    )}
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-medium">
                    {isLoading ? (
                      <tr>
                        <td colSpan={11} className="py-14 text-center text-xs text-slate-400 bg-white">
                          <p>Loading inward receipts from Firebase...</p>
                        </td>
                      </tr>
                    ) : sortedInwards.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-14 text-center text-xs text-slate-400 bg-white">
                          <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                            <div className="p-3 rounded-full bg-slate-50 text-slate-400">
                              <Package className="w-8 h-8 stroke-[1.5]" />
                            </div>
                            <div className="text-sm font-bold text-slate-700">No Matching Inward Receipts</div>
                            <p className="text-slate-400 text-xs leading-relaxed">
                              {hasActiveFilters
                                ? 'No inward receipts match your current search, column filters, or filters.'
                                : 'Click "New Inward Receipt" to record the first customer fabric or garment delivery.'}
                            </p>
                            {hasActiveFilters && (
                              <button
                                type="button"
                                onClick={handleClearFilters}
                                className="mt-2 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition shadow-2xs cursor-pointer flex items-center gap-1.5"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reset All Filters</span>
                              </button>
                            )}
                            {!hasActiveFilters && canManage && (
                              <Button
                                variant="primary"
                                size="sm"
                                icon={<Plus className="w-4 h-4" />}
                                onClick={onNewInward}
                                className="mt-2"
                              >
                                Create Inward Receipt
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      visibleInwards.map((row) => {
                        const q = getQuantitySummaries(row);

                        return (
                          <tr key={row.inwardId || row.id} className="hover:bg-slate-50 transition-colors">
                            {/* 1. Inward Number ALONE (no icon, no ID underneath) */}
                            <td className="p-2.5 border border-slate-200 font-bold text-[#1F4E79] whitespace-nowrap">
                              <button
                                onClick={() => onViewDetails(row.inwardId || row.id)}
                                className="hover:underline text-left"
                                title="View inward details"
                              >
                                {row.inwardNo || row.entryId || 'INW/PENDING'}
                              </button>
                            </td>

                            {/* 2. Receipt Date (Second Column) */}
                            <td className="p-2.5 border border-slate-200 text-center whitespace-nowrap text-slate-700 font-medium">
                              {formatDate(row.inwardDate || row.customerDate)}
                            </td>

                            {/* 3. Customer DC Number (normal plain text, no box) */}
                            <td className="p-2.5 border border-slate-200 whitespace-nowrap">
                              <div className="font-semibold text-slate-900">{row.customerDcNo}</div>
                              <div className="text-[11px] text-slate-500 font-normal">
                                DC Date: {formatDate(row.customerDate)}
                              </div>
                            </td>

                            {/* 4. Customer / Company */}
                            <td className="p-2.5 border border-slate-200 min-w-[260px]">
                              <div className="inline-block">
                                <div className="font-semibold text-slate-900">
                                  {row.customerCompanyNameSnapshot || row.customerName || 'Customer'}
                                </div>
                                {row.subcontractorNameSnapshot && (
                                  <div className="text-[11px] text-slate-500 font-normal">
                                    Sub: {row.subcontractorNameSnapshot}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* 5. Style No & PO Number (Hover Details) */}
                            <td className="p-2.5 border border-slate-200 whitespace-nowrap min-w-[170px]">
                              <div
                                onMouseEnter={(e) => handleMouseEnter(e, 'po', row)}
                                onMouseLeave={handleMouseLeave}
                                className="cursor-pointer group/po inline-block"
                              >
                                <div className="font-bold text-slate-900 group-hover/po:text-[#1F4E79] group-hover/po:underline transition-colors text-xs">
                                  {row.styleNoSnapshot || row.styleNo || '—'}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                                  {row.poNumberSnapshot || row.poNumber}
                                </div>
                              </div>
                            </td>

                            {/* 6. PO Order Quantity */}
                            <td className="p-2.5 border border-slate-200 text-right whitespace-nowrap">
                              {renderUnitQty(q.ordered, 'text-slate-700')}
                            </td>

                            {/* 7. Previous Received Quantity */}
                            <td className="p-2.5 border border-slate-200 text-right whitespace-nowrap">
                              {renderUnitQty(q.prev, 'text-slate-500')}
                            </td>

                            {/* 8. Received Quantity in This DC */}
                            <td className="p-2.5 border border-slate-200 text-right whitespace-nowrap bg-blue-50/20">
                              {renderUnitQty(q.received, 'text-emerald-700')}
                            </td>

                            {/* 9. Balance Quantity After Receipt */}
                            <td className="p-2.5 border border-slate-200 text-right whitespace-nowrap">
                              {renderUnitQty(q.balance, 'text-[#1F4E79]')}
                            </td>

                            {/* 10. Status */}
                            <td className="p-2.5 border border-slate-200 text-center whitespace-nowrap">
                              {row.status === 'posted' && <StatusChip status="Posted" variant="green" />}
                              {row.status === 'draft' && <StatusChip status="Draft" variant="slate" />}
                              {row.status === 'reversed' && <StatusChip status="Reversed" variant="rose" />}
                              {row.status === 'cancelled' && <StatusChip status="Cancelled" variant="rose" />}
                              {!['posted', 'draft', 'reversed', 'cancelled'].includes(row.status) && (
                                <StatusChip status={row.status} variant="amber" />
                              )}
                            </td>

                            {/* 11. Actions: Clean Text Buttons, Left Aligned */}
                            <td className="p-2.5 border border-slate-200 text-left whitespace-nowrap">
                              <div className="flex items-center justify-start gap-1.5">
                                <button
                                  onClick={() => onViewDetails(row.inwardId || row.id)}
                                  className="px-2 py-1 text-[11px] font-semibold text-slate-700 hover:text-[#1F4E79] bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                                >
                                  View
                                </button>

                                {canManage && !isEditLocked && (() => {
                                  const lockStatus = POLockService.isLocked(row, lockedPOMap);
                                  if (lockStatus) {
                                    return (
                                      <span
                                        title={lockStatus.reason}
                                        className="px-2 py-1 text-[11px] font-semibold text-slate-400 bg-slate-100 rounded cursor-not-allowed select-none inline-flex items-center gap-1"
                                      >
                                        <Lock className="w-2.5 h-2.5 text-slate-400" />
                                        Edit
                                      </span>
                                    );
                                  }
                                  return (
                                    <button
                                      onClick={() => onEdit(row.inwardId || row.id)}
                                      className="px-2 py-1 text-[11px] font-semibold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 rounded transition-colors"
                                    >
                                      Edit
                                    </button>
                                  );
                                })()}

                                {isAdmin && !isDeleteLocked && (() => {
                                  const lockStatus = POLockService.isLocked(row, lockedPOMap);
                                  if (lockStatus) {
                                    return (
                                      <span
                                        title={lockStatus.reason}
                                        className="px-2 py-1 text-[11px] font-semibold text-slate-400 bg-slate-100 rounded cursor-not-allowed select-none inline-flex items-center gap-1"
                                      >
                                        <Lock className="w-2.5 h-2.5 text-slate-400" />
                                        Delete
                                      </span>
                                    );
                                  }
                                  const isBlockedByOutward =
                                    Boolean(row.inwardId && deletableInwardMap?.[row.inwardId] === false) ||
                                    Boolean(row.id && deletableInwardMap?.[row.id] === false);
                                  if (isBlockedByOutward) {
                                    return (
                                      <span
                                        title="Cannot delete: Outward dispatch entry has already been made for this PO"
                                        className="px-2 py-1 text-[11px] font-semibold text-slate-400 bg-slate-100 rounded cursor-not-allowed select-none inline-flex items-center gap-1"
                                      >
                                        <Lock className="w-2.5 h-2.5 text-slate-400" />
                                        Delete
                                      </span>
                                    );
                                  }
                                  return (
                                    <button
                                      onClick={() => setDeleteTargetInward(row)}
                                      className="px-2 py-1 text-[11px] font-semibold text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded transition-colors"
                                    >
                                      Delete
                                    </button>
                                  );
                                })()}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>

                  {/* Sticky Totals Footer */}
                  <TableTotalsFooter
                    cells={[
                      { colSpan: 5, label: `TOTAL (${sortedInwards.length} ${sortedInwards.length === 1 ? 'entry' : 'entries'})` },
                      { pieces: inwardTotals.ordered.piece, kgs: inwardTotals.ordered.kg, meters: inwardTotals.ordered.meter, isTotal: true },
                      { pieces: inwardTotals.prev.piece, kgs: inwardTotals.prev.kg, meters: inwardTotals.prev.meter, isTotal: true },
                      { pieces: inwardTotals.received.piece, kgs: inwardTotals.received.kg, meters: inwardTotals.received.meter, isTotal: true },
                      { pieces: inwardTotals.balance.piece, kgs: inwardTotals.balance.kg, meters: inwardTotals.balance.meter, isTotal: true },
                      { align: 'center' },
                      { align: 'center' }
                    ]}
                  />
                </table>
              </div>

              {/* All Records Summary Bar - One Stretch */}
              <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 text-xs text-slate-500 bg-slate-50/70 shrink-0">
                <div>
                  Showing all <strong className="text-slate-900 font-bold">{sortedInwards.length}</strong> {sortedInwards.length === 1 ? 'entry' : 'entries'} in one stretch
                  {sortedInwards.length !== inwards.length && (
                    <span className="text-slate-400 font-normal ml-1.5">(filtered from {inwards.length} total)</span>
                  )}
                </div>
                <span className="text-[11px] text-slate-400 font-medium">Full view · Header stays at top</span>
              </div>
            </Card>
          )}
        </TableMaximizeWrapper>
      )}

      {/* Admin Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteTargetInward}
        onClose={() => setDeleteTargetInward(null)}
        title="Confirm Inward Receipt Deletion"
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs">
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-900 space-y-1">
            <p className="font-bold">Are you sure you want to delete this Inward Receipt?</p>
            <p className="font-mono font-bold text-rose-700">
              {deleteTargetInward?.inwardNo || deleteTargetInward?.entryId}
            </p>
            <p className="text-[11px] text-rose-600">
              This action is restricted to Administrators only. Deleting this record will remove it
              from the system and re-calculate PO receipt balances.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button variant="outline" size="sm" onClick={() => setDeleteTargetInward(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (deleteTargetInward) {
                  onDelete(deleteTargetInward.inwardId || deleteTargetInward.id);
                  setDeleteTargetInward(null);
                }
              }}
              className="bg-rose-700 hover:bg-rose-800 text-white"
            >
              Delete Inward Receipt
            </Button>
          </div>
        </div>
      </Modal>

      {/* Floating Hover Popover for Company / PO */}
      {hoverCard && hoverCard.type === 'po' && (
        <div
          className="fixed z-50 w-80 bg-white border border-slate-300 rounded-xl shadow-2xl p-4 text-xs pointer-events-none transition-all"
          style={{
            top: hoverCard.top !== undefined ? `${hoverCard.top}px` : undefined,
            bottom: hoverCard.bottom !== undefined ? `${hoverCard.bottom}px` : undefined,
            left: `${hoverCard.left}px`,
          }}
        >
          {(() => {
            const row = hoverCard.row;
            const po = (pos || []).find(
              (p) =>
                p.poId === row.poId ||
                p.id === row.poId ||
                p.poNumber === row.poNumberSnapshot ||
                p.poNumber === row.poNumber
            );

            const poNumber = po?.poNumber || row.poNumberSnapshot || row.poNumber;
            const styleNo = po?.styleNo || row.styleNoSnapshot || 'N/A';
            const itemName = po?.itemName || row.itemNameSnapshot || 'Garments / Fabric';
            const process = po?.processCategory || row.processCategorySnapshot || 'Washing';
            const orderDate = formatDate(po?.orderDate || row.customerDate);
            const deliveryDate = po?.deliveryDate ? formatDate(po.deliveryDate) : 'As per schedule';
            const status = po?.status || 'Approved';

            let totalQtyText = '';
            if (po?.totalQtyByUnit?.piece) totalQtyText += `${po.totalQtyByUnit.piece.toLocaleString()} pcs `;
            if (po?.totalQtyByUnit?.kg) totalQtyText += `${po.totalQtyByUnit.kg.toLocaleString()} kg `;
            if (po?.totalQtyByUnit?.meter) totalQtyText += `${po.totalQtyByUnit.meter.toLocaleString()} mtr`;
            if (!totalQtyText && po?.totalQuantity) totalQtyText = `${po.totalQuantity.toLocaleString()} units`;
            if (!totalQtyText) totalQtyText = 'Per PO Line items';

            return (
              <div className="space-y-2.5">
                <div className="border-b border-slate-100 pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase font-bold text-[#1F4E79] tracking-wider">
                      Purchase Order
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-50 text-[#1F4E79] border border-blue-200/60">
                      {status}
                    </span>
                  </div>
                  <h4 className="font-bold text-[#1F4E79] text-sm mt-0.5 leading-snug">
                    {poNumber}
                  </h4>
                  <p className="text-[11px] text-slate-600 font-medium">
                    Style: <span className="font-bold text-slate-800">{styleNo}</span> · {itemName}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-medium">Process Category</span>
                    <span className="font-semibold text-slate-800 capitalize">{process}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-medium">Total Order Qty</span>
                    <span className="font-bold text-emerald-700">{totalQtyText}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-medium">Order Date</span>
                    <span className="font-medium text-slate-700">{orderDate}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-medium">Expected Delivery</span>
                    <span className="font-medium text-slate-700">{deliveryDate}</span>
                  </div>
                  {po?.customerReferenceNo && (
                    <div className="col-span-2">
                      <span className="text-slate-400 block text-[10px] uppercase font-medium">Customer Ref No</span>
                      <span className="font-medium text-slate-800">{po.customerReferenceNo}</span>
                    </div>
                  )}
                </div>

                {po?.colourLines && po.colourLines.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-1">
                    <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                      Ordered Colour Breakdown
                    </span>
                    <div className="space-y-0.5 max-h-24 overflow-y-auto">
                      {po.colourLines.slice(0, 4).map((c, idx) => (
                        <div key={idx} className="flex justify-between items-center text-[10px] text-slate-700 bg-slate-50 px-2 py-0.5 rounded">
                          <span className="font-medium truncate mr-2">{c.colourName}</span>
                          <span className="font-bold whitespace-nowrap">
                            {c.quantity.toLocaleString()} {c.unit}
                          </span>
                        </div>
                      ))}
                      {po.colourLines.length > 4 && (
                        <div className="text-[9px] text-slate-400 italic text-center">
                          +{po.colourLines.length - 4} more colours in PO
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
