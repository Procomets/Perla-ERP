import React, { useState, useEffect } from 'react';
import { PurchaseOrder } from '../../types/po';
import { Vendor } from '../../types/vendor';
import {
  InwardEntry,
  InwardFilterOptions,
  InwardPagination,
  InwardDashboardMetrics,
  InwardAuditLog
} from '../../types/inward';
import { InwardService } from '../../services/inwardService';
import { POService } from '../../services/poService';
import { VendorService } from '../../services/vendorService';
import { useAuth } from '../../context/AuthContext';
import { InwardDashboard } from './components/InwardDashboard';
import { InwardList } from './components/InwardList';
import { InwardForm } from './components/InwardForm';
import { InwardDetails } from './components/InwardDetails';
import { InwardPrintView } from './components/InwardPrintView';
import { QuickInwardView } from './components/QuickInwardView';
import { InwardReport } from './components/InwardReport';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { AlertTriangle, RotateCcw, Plus, Zap } from 'lucide-react';
import { POLockService, POLockStatus } from '../../services/poLockService';

interface InwardContainerProps {
  initialPOs?: PurchaseOrder[];
  initialInwards?: InwardEntry[];
  initialVendors?: Vendor[];
  onAddInward?: (newInward: InwardEntry) => void;
  onUpdateInward?: (inward: InwardEntry) => void;
}

export const InwardContainer: React.FC<InwardContainerProps> = ({
  initialPOs,
  initialInwards,
  initialVendors,
  onAddInward,
  onUpdateInward
}) => {
  const { user, activeRole, isDemoMode, canView, canEdit, canDelete, isModuleEditLocked, isModuleDeleteLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('inward');
  const isDeleteLocked = isModuleDeleteLocked('inward');
  const canManage = activeRole === 'Admin' || activeRole === 'Manager' || canEdit('inward');
  const isAdmin =
    activeRole === 'Admin' ||
    (user as any)?.role === 'Admin' ||
    (user as any)?.role === 'admin' ||
    (user as any)?.designation?.toLowerCase() === 'admin' ||
    canDelete('inward');

  // Navigation Views
  const [currentView, setCurrentView] = useState<'list' | 'quick-inward' | 'add' | 'edit' | 'details' | 'print' | 'report'>('list');
  const [selectedInwardId, setSelectedInwardId] = useState<string | null>(null);
  const [preselectedPoId, setPreselectedPoId] = useState<string | null>(null);

  // Data States (hydrate synchronously from props or memory cache)
  const [inwards, setInwards] = useState<InwardEntry[]>(() =>
    initialInwards && initialInwards.length > 0
      ? initialInwards
      : InwardService.getCachedInwardEntries() || []
  );
  const [pos, setPos] = useState<PurchaseOrder[]>(() =>
    initialPOs && initialPOs.length > 0
      ? initialPOs
      : POService.getCachedPOs() || []
  );
  const [vendors, setVendors] = useState<Vendor[]>(() =>
    initialVendors && initialVendors.length > 0
      ? initialVendors
      : VendorService.getCachedVendors() || []
  );
  const [pagination, setPagination] = useState<InwardPagination>({
    page: 1,
    pageSize: 1000,
    totalRecords: 0,
    totalPages: 1
  });

  const [filters, setFilters] = useState<InwardFilterOptions>({
    searchQuery: '',
    status: 'all'
  });

  const [metrics, setMetrics] = useState<InwardDashboardMetrics>({
    totalInwardCount: 0,
    draftCount: 0,
    postedCount: 0,
    reversedCount: 0,
    totalPiecesReceived: 0,
    totalKgReceived: 0,
    totalMetersReceived: 0,
    pendingInwardPieces: 0,
    pendingInwardKg: 0,
    pendingInwardMeters: 0
  });

  const [loading, setLoading] = useState(
    () =>
      (!initialInwards || initialInwards.length === 0) &&
      !InwardService.getCachedInwardEntries()
  );
  const [isSaving, setIsSaving] = useState(false);
  const [lockedPOMap, setLockedPOMap] = useState<Record<string, POLockStatus>>({});

  // Selected Inward Details & Logs
  const [selectedInwardDetails, setSelectedInwardDetails] = useState<{
    inward: InwardEntry | null;
    logs: InwardAuditLog[];
  }>({ inward: null, logs: [] });

  // Reversal Modal State from List
  const [reverseTargetId, setReverseTargetId] = useState<string | null>(null);
  const [reverseModalReason, setReverseModalReason] = useState('');
  const [reverseModalError, setReverseModalError] = useState<string | null>(null);

  // Inward deletability map & PO outward counts based on outward entry presence
  const [deletableInwardMap, setDeletableInwardMap] = useState<Record<string, boolean>>({});
  const [outwardCountByPo, setOutwardCountByPo] = useState<Record<string, number>>({});

  // Load Inward data, POs, and Vendors in parallel
  const loadData = async () => {
    if (inwards.length === 0 && (!initialInwards || initialInwards.length === 0)) {
      setLoading(true);
    }
    try {
      // Execute all independent network queries concurrently via Promise.all
      const [inwResult, poResult, vResult, outwDeps, lockMap] = await Promise.all([
        InwardService.getInwardEntries(
          filters,
          { page: pagination.page, pageSize: pagination.pageSize },
          isDemoMode
        ),
        POService.getPurchaseOrders({}, { page: 1, pageSize: 500 }, isDemoMode),
        VendorService.getVendors({}, { page: 1, pageSize: 500 }, isDemoMode),
        InwardService.getInwardOutwardDependencies(undefined, isDemoMode).catch((depErr) => {
          console.warn('Failed to load inward outward dependencies:', depErr);
          return {
            deletableInwardMap: {},
            inwardMinAllowedMap: {},
            inwardConsumedByOutwardMap: {},
            outwardCountByPo: {}
          };
        }),
        POLockService.getLockedPOMap(isDemoMode, false).catch((lockErr) => {
          console.warn('Failed to load PO lock map:', lockErr);
          return {};
        })
      ]);

      setInwards(inwResult.inwards);
      setPagination(inwResult.pagination);
      setPos(poResult.pos || []);
      setVendors(vResult.vendors || []);
      setDeletableInwardMap(outwDeps.deletableInwardMap || {});
      setOutwardCountByPo(outwDeps.outwardCountByPo || {});
      setLockedPOMap(lockMap || {});

      // Compute dashboard metrics directly in memory (eliminates redundant full database re-fetch)
      const entries = inwResult.inwards || [];
      let draftCount = 0;
      let postedCount = 0;
      let reversedCount = 0;
      let totalPiecesReceived = 0;
      let totalKgReceived = 0;
      let totalMetersReceived = 0;

      for (const item of entries) {
        if (item.status === 'draft') draftCount++;
        else if (item.status === 'posted') {
          postedCount++;
          totalPiecesReceived += item.totalQtyByUnit?.piece || 0;
          totalKgReceived += item.totalQtyByUnit?.kg || 0;
          totalMetersReceived += item.totalQtyByUnit?.meter || 0;
        } else if (item.status === 'reversed') reversedCount++;
      }

      setMetrics({
        totalInwardCount: inwResult.pagination?.totalRecords || entries.length,
        draftCount,
        postedCount,
        reversedCount,
        totalPiecesReceived,
        totalKgReceived,
        totalMetersReceived: Math.round(totalMetersReceived * 100) / 100,
        pendingInwardPieces: 0,
        pendingInwardKg: 0,
        pendingInwardMeters: 0
      });
    } catch (err) {
      console.error('Failed to load inward data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filters, pagination.page, isDemoMode]);

  useEffect(() => {
    const refreshLocks = () => {
      POLockService.clearCache();
      POLockService.getLockedPOMap(isDemoMode, true)
        .then((lockMap) => setLockedPOMap(lockMap || {}))
        .catch(() => {});
    };
    window.addEventListener('perla:invoices-updated', refreshLocks);
    window.addEventListener('perla:approvals-updated', refreshLocks);
    return () => {
      window.removeEventListener('perla:invoices-updated', refreshLocks);
      window.removeEventListener('perla:approvals-updated', refreshLocks);
    };
  }, [isDemoMode]);

  useEffect(() => {
    if (initialPOs && initialPOs.length > 0) {
      setPos(initialPOs);
    }
  }, [initialPOs]);

  useEffect(() => {
    if (initialInwards && initialInwards.length > 0) {
      setInwards(initialInwards);
      setLoading(false);
    }
  }, [initialInwards]);

  // Load single inward details (instant from in-memory list when available, hydrate logs in background)
  const loadSingleInward = async (inwardId: string, background: boolean = false) => {
    const cached = inwards.find((i) => i.inwardId === inwardId || i.id === inwardId) || null;
    if (cached) {
      setSelectedInwardDetails((prev) => ({
        inward: cached,
        logs: prev.inward?.inwardId === inwardId || prev.inward?.id === inwardId ? prev.logs : []
      }));
      setSelectedInwardId(inwardId);
    } else if (!background) {
      setLoading(true);
    }

    try {
      const result = await InwardService.getInwardEntryById(inwardId, isDemoMode);
      if (result.inward) {
        setSelectedInwardDetails(result);
        setSelectedInwardId(inwardId);
      }
    } catch (err) {
      console.error('Failed to load inward receipt details:', err);
    } finally {
      if (!cached && !background) {
        setLoading(false);
      }
    }
  };

  // View handlers (instant navigation using cached record; audit logs hydrate in background)
  const handleViewDetails = (inwardId: string) => {
    const cached = inwards.find((i) => i.inwardId === inwardId || i.id === inwardId);
    if (cached) {
      setSelectedInwardDetails({ inward: cached, logs: [] });
      setSelectedInwardId(inwardId);
      setCurrentView('details');
      loadSingleInward(inwardId, true).catch(console.warn);
      return;
    }
    loadSingleInward(inwardId).then(() => setCurrentView('details'));
  };

  const handlePrint = (inwardId: string) => {
    const cached = inwards.find((i) => i.inwardId === inwardId || i.id === inwardId);
    if (cached) {
      setSelectedInwardDetails({ inward: cached, logs: [] });
      setSelectedInwardId(inwardId);
      setCurrentView('print');
      loadSingleInward(inwardId, true).catch(console.warn);
      return;
    }
    loadSingleInward(inwardId).then(() => setCurrentView('print'));
  };

  const handleEditDraft = (inwardId: string) => {
    if (isEditLocked) {
      alert('Edit access is locked by Admin.');
      return;
    }
    const target = inwards.find((i) => i.inwardId === inwardId || i.id === inwardId) || selectedInwardDetails.inward;
    const lock = POLockService.isLocked(target, lockedPOMap);
    if (lock) {
      alert(lock.reason);
      return;
    }
    if (target) {
      setSelectedInwardDetails({ inward: target, logs: [] });
      setSelectedInwardId(inwardId);
      setCurrentView('edit');
      loadSingleInward(inwardId, true).catch(console.warn);
      return;
    }
    loadSingleInward(inwardId).then(() => setCurrentView('edit'));
  };

  const handleDeleteInward = async (inwardId: string) => {
    if (isDeleteLocked) {
      alert('Delete access is locked by Admin.');
      return;
    }
    const target = inwards.find((i) => i.inwardId === inwardId || i.id === inwardId) || selectedInwardDetails.inward;
    const lock = POLockService.isLocked(target, lockedPOMap);
    if (lock) {
      alert(lock.reason);
      return;
    }

    setIsSaving(true);
    try {
      const activeUser = {
        uid: user?.uid || 'user-101',
        displayName: user?.displayName || 'Admin User'
      };
      await InwardService.deleteInwardReceipt(inwardId, activeUser, isDemoMode);
      await loadData();
    } catch (err: any) {
      alert(`Error deleting inward receipt: ${err.message || 'Unknown error'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleNewInward = () => {
    setSelectedInwardId(null);
    setSelectedInwardDetails({ inward: null, logs: [] });
    setPreselectedPoId(null);
    setCurrentView('add');
  };

  const handleSelectQuickInwardPo = (po: PurchaseOrder) => {
    setSelectedInwardId(null);
    setSelectedInwardDetails({ inward: null, logs: [] });
    setPreselectedPoId(po.id || po.poId);
    setCurrentView('add');
  };

  // Form Submission: Save Draft
  const handleSaveDraft = async (data: any) => {
    setIsSaving(true);
    try {
      const activeUser = {
        uid: user?.uid || 'user-101',
        displayName: user?.displayName || 'Authorized User'
      };

      const savedDraft = await InwardService.createInwardDraft(data, activeUser, isDemoMode);

      // Instantly update in-memory list
      setInwards((prev) => [savedDraft, ...prev.filter((i) => i.id !== savedDraft.id && i.inwardId !== savedDraft.inwardId)]);

      if (onAddInward) {
        onAddInward(savedDraft);
      }

      // Immediately dismiss saving overlay and switch view (0ms delay)
      setIsSaving(false);
      setSelectedInwardId(savedDraft.inwardId);
      setSelectedInwardDetails({ inward: savedDraft, logs: [] });
      setCurrentView('details');

      // Refresh in background non-blocking
      loadData().catch(console.warn);
      loadSingleInward(savedDraft.inwardId, true).catch(console.warn);
    } catch (err: any) {
      alert(`Error saving draft: ${err.message || 'Unknown error'}`);
      setIsSaving(false);
    }
  };

  // Form Submission: Post Inward Receipt
  const handlePostReceipt = async (data: any) => {
    setIsSaving(true);
    try {
      const activeUser = {
        uid: user?.uid || 'user-101',
        displayName: user?.displayName || 'Authorized User'
      };

      const posted = await InwardService.postInwardReceipt(data, activeUser, isDemoMode);

      // Instantly update in-memory list
      setInwards((prev) => [posted, ...prev.filter((i) => i.id !== posted.id && i.inwardId !== posted.inwardId)]);

      if (onAddInward) {
        onAddInward(posted);
      }

      // Immediately dismiss saving overlay and switch view (0ms delay)
      setIsSaving(false);
      setSelectedInwardId(posted.inwardId);
      setSelectedInwardDetails({ inward: posted, logs: [] });
      setCurrentView('details');

      // Refresh in background non-blocking
      loadData().catch(console.warn);
      loadSingleInward(posted.inwardId, true).catch(console.warn);
    } catch (err: any) {
      alert(`Error posting inward receipt: ${err.message || 'Unknown error'}`);
      setIsSaving(false);
    }
  };

  // Reversal handler from Details view
  const handleReverseReceipt = async (reason: string) => {
    if (!selectedInwardId) return;

    const target = selectedInwardDetails.inward;
    const lock = POLockService.isLocked(target, lockedPOMap);
    if (lock) {
      alert(lock.reason);
      return;
    }

    setIsSaving(true);
    try {
      const activeUser = {
        uid: user?.uid || 'user-101',
        displayName: user?.displayName || 'Authorized User'
      };

      const reversed = await InwardService.reverseInwardReceipt(selectedInwardId, reason, activeUser, isDemoMode);

      setInwards((prev) =>
        prev.map((i) => (i.id === selectedInwardId || i.inwardId === selectedInwardId ? reversed : i))
      );
      setSelectedInwardDetails((prev) => ({ ...prev, inward: reversed }));

      if (onUpdateInward) {
        onUpdateInward(reversed);
      } else if (onAddInward) {
        onAddInward(reversed);
      }

      setIsSaving(false);
      loadData().catch(console.warn);
      loadSingleInward(selectedInwardId).catch(console.warn);
    } catch (err: any) {
      setIsSaving(false);
      throw err;
    }
  };

  // Direct post handler from Details view
  const handleDirectPostDraft = async () => {
    const targetId = selectedInwardId || selectedInwardDetails.inward?.inwardId;
    if (!targetId) return;
    setIsSaving(true);
    try {
      const activeUser = {
        uid: user?.uid || 'user-101',
        displayName: user?.displayName || 'Authorized User'
      };

      const posted = await InwardService.postExistingDraft(targetId, activeUser, isDemoMode);

      setInwards((prev) =>
        prev.map((i) => (i.id === targetId || i.inwardId === targetId ? posted : i))
      );
      setSelectedInwardDetails((prev) => ({ ...prev, inward: posted }));

      if (onUpdateInward) {
        onUpdateInward(posted);
      } else if (onAddInward) {
        onAddInward(posted);
      }

      setIsSaving(false);
      loadData().catch(console.warn);
      loadSingleInward(posted.inwardId).catch(console.warn);
    } catch (err: any) {
      alert(`Error posting draft inward receipt: ${err.message || 'Unknown error'}`);
      setIsSaving(false);
    }
  };

  // Quick reversal from list view
  const handleConfirmListReverse = async () => {
    if (!reverseTargetId) return;

    const target = inwards.find((i) => i.inwardId === reverseTargetId || i.id === reverseTargetId);
    const lock = POLockService.isLocked(target, lockedPOMap);
    if (lock) {
      setReverseModalError(lock.reason);
      return;
    }

    if (!reverseModalReason || reverseModalReason.trim().length < 5) {
      setReverseModalError('Please enter a detailed reversal reason of at least 5 characters.');
      return;
    }

    setIsSaving(true);
    try {
      setReverseModalError(null);
      const activeUser = {
        uid: user?.uid || 'user-101',
        displayName: user?.displayName || 'Authorized User'
      };

      const reversed = await InwardService.reverseInwardReceipt(
        reverseTargetId,
        reverseModalReason.trim(),
        activeUser,
        isDemoMode
      );

      if (onUpdateInward) {
        onUpdateInward(reversed);
      } else if (onAddInward) {
        onAddInward(reversed);
      }

      setReverseTargetId(null);
      setReverseModalReason('');
      await loadData();
    } catch (err: any) {
      setReverseModalError(err?.message || 'Failed to reverse receipt.');
    } finally {
      setIsSaving(false);
    }
  };

  const matchedPO = selectedInwardDetails.inward
    ? pos.find((p) => p.poId === selectedInwardDetails.inward?.poId || p.poNumber === (selectedInwardDetails.inward?.poNumberSnapshot || selectedInwardDetails.inward?.poNumber))
    : null;

  const selectedCustomerVendor = selectedInwardDetails.inward
    ? vendors.find(
        (v) =>
          (v.id && (v.id === selectedInwardDetails.inward?.customerId || v.id === selectedInwardDetails.inward?.customerVendorId)) ||
          (v.vendorId && (v.vendorId === selectedInwardDetails.inward?.customerId || v.vendorId === selectedInwardDetails.inward?.customerVendorId)) ||
          (v.vendorCode && (v.vendorCode === selectedInwardDetails.inward?.customerId || v.vendorCode === selectedInwardDetails.inward?.customerVendorId)) ||
          (v.companyName && (
            v.companyName.trim().toLowerCase() === (selectedInwardDetails.inward?.customerCompanyNameSnapshot || '').trim().toLowerCase() ||
            v.companyName.trim().toLowerCase() === (selectedInwardDetails.inward?.customerName || '').trim().toLowerCase()
          ))
      ) || null
    : null;

  const selectedSubcontractorVendor = selectedInwardDetails.inward
    ? vendors.find(
        (v) =>
          (v.id && (v.id === selectedInwardDetails.inward?.subcontractorVendorId || v.id === selectedInwardDetails.inward?.subContractorId || v.id === matchedPO?.subcontractorId)) ||
          (v.vendorId && (v.vendorId === selectedInwardDetails.inward?.subcontractorVendorId || v.vendorId === selectedInwardDetails.inward?.subContractorId || v.vendorId === matchedPO?.subcontractorId)) ||
          (v.vendorCode && (
            v.vendorCode === (selectedInwardDetails.inward as any)?.subcontractorCodeSnapshot ||
            v.vendorCode === (selectedInwardDetails.inward as any)?.subcontractorCode ||
            v.vendorCode === matchedPO?.subcontractorCode
          )) ||
          (v.companyName && (
            v.companyName.trim().toLowerCase() === (selectedInwardDetails.inward?.subcontractorNameSnapshot || '').trim().toLowerCase() ||
            v.companyName.trim().toLowerCase() === (selectedInwardDetails.inward?.subContractorName || '').trim().toLowerCase() ||
            v.companyName.trim().toLowerCase() === (matchedPO?.subcontractorName || '').trim().toLowerCase()
          ))
      ) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Top Header & Section Tabs */}
      {(currentView === 'list' || currentView === 'report') && (
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-2 border-b border-slate-200/80">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Inward Receipts</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Record incoming customer fabric batches against open purchase orders
            </p>
          </div>

          {/* Section Tabs */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold self-start sm:self-auto border border-slate-200/80 shadow-2xs">
            <button
              type="button"
              onClick={() => setCurrentView('list')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-2 cursor-pointer ${
                currentView === 'list'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>All Inwards</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600 font-bold border border-slate-200">
                {inwards.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCurrentView('report')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-2 cursor-pointer ${
                currentView === 'report'
                  ? 'bg-white text-[#1F4E79] shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Report Generation</span>
            </button>
          </div>
        </div>
      )}

      {/* 1. Inward Dashboard Metrics (controlled via User Management -> Module Dashboards) */}
      {currentView === 'list' && canView('module-dashboards') && (
        <InwardDashboard
          metrics={metrics}
          onFilterStatus={(status) => setFilters((prev) => ({ ...prev, status: status as any }))}
        />
      )}

      {/* 2. Main Inward List View */}
      {currentView === 'list' && (
        <InwardList
          inwards={inwards}
          vendors={vendors}
          pos={pos}
          pagination={pagination}
          filters={filters}
          onFilterChange={(newFilters) => setFilters(newFilters)}
          onPageChange={(page) => setPagination((prev) => ({ ...prev, page }))}
          onNewInward={handleNewInward}
          onSelectPoForInward={handleSelectQuickInwardPo}
          onViewDetails={handleViewDetails}
          onPrint={handlePrint}
          onEdit={handleEditDraft}
          onDelete={handleDeleteInward}
          deletableInwardMap={deletableInwardMap}
          canManage={canManage}
          isAdmin={isAdmin}
          isLoading={loading}
          lockedPOMap={lockedPOMap}
        />
      )}

      {/* 2.2 Inward Report Generation View */}
      {currentView === 'report' && (
        <InwardReport
          inwards={inwards}
          vendors={vendors}
          pos={pos}
          onBack={() => setCurrentView('list')}
          onViewInward={handleViewDetails}
        />
      )}

      {/* 2.5 Quick Inward Card View (Replaces the table with cards directly on page) */}
      {currentView === 'quick-inward' && (
        <QuickInwardView
          pos={pos}
          inwards={inwards}
          vendors={vendors}
          onSelectPo={handleSelectQuickInwardPo}
          onBackToTable={() => setCurrentView('list')}
        />
      )}

      {/* 3. New Inward / Edit Draft Form */}
      {(currentView === 'add' || currentView === 'edit') && (
        <InwardForm
          pos={pos}
          vendors={vendors}
          inwards={inwards}
          initialInward={currentView === 'edit' ? selectedInwardDetails.inward : null}
          initialPoId={currentView === 'add' ? preselectedPoId : null}
          onSaveDraft={handleSaveDraft}
          onPostReceipt={handlePostReceipt}
          onCancel={() => {
            setPreselectedPoId(null);
            setCurrentView('list');
          }}
          isSaving={isSaving}
          isDemoMode={isDemoMode}
        />
      )}

      {/* 4. Inward Details View */}
      {currentView === 'details' && selectedInwardDetails.inward && (() => {
        const curInw = selectedInwardDetails.inward;
        const curInwId = curInw.inwardId || curInw.id;
        const curPoNumLower = (curInw.poNumberSnapshot || curInw.poNumber || '').trim().toLowerCase();
        const hasOutwardBlock =
          deletableInwardMap[curInwId] === false ||
          deletableInwardMap[curInw.id] === false ||
          (curInw.poId && (outwardCountByPo[curInw.poId] || 0) > 0) ||
          (curPoNumLower && (outwardCountByPo[curPoNumLower] || 0) > 0);
        return (
        <InwardDetails
          inward={curInw}
          auditLogs={selectedInwardDetails.logs}
          customerVendor={selectedCustomerVendor}
          subcontractorVendor={selectedSubcontractorVendor}
          lockedPOMap={lockedPOMap}
          outwardBlockReason={
            hasOutwardBlock
              ? 'Cannot reverse or delete Inward Receipt: Outward dispatch entry(s) already exist for this PO.'
              : null
          }
          onBack={() => setCurrentView('list')}
          onPrint={() => setCurrentView('print')}
          onEditDraft={() => setCurrentView('edit')}
          onPostDraft={handleDirectPostDraft}
          onReverse={handleReverseReceipt}
          canManage={canManage}
          isProcessing={isSaving}
        />
        );
      })()}

      {/* 5. Inward Delivery Note Print View */}
      {currentView === 'print' && selectedInwardDetails.inward && (
        <InwardPrintView
          inward={selectedInwardDetails.inward}
          customerVendor={selectedCustomerVendor}
          subcontractorVendor={selectedSubcontractorVendor}
          onBack={() => setCurrentView('details')}
        />
      )}

      {/* Quick Reversal Modal for List View */}
      <Modal
        isOpen={!!reverseTargetId}
        onClose={() => setReverseTargetId(null)}
        title="Authorised Inward Reversal"
        maxWidth="md"
      >
        <div className="space-y-4 text-xs">
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800">
            <span className="font-bold block mb-1 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" /> Warning: Authorised Inward Reversal
            </span>
            This action will mark the receipt as reversed, adjust cumulative balances, and recalculate PO completion.
            Reversal will be prevented if any quantities have already been dispatched in Outward.
          </div>

          {reverseModalError && (
            <div className="p-2.5 bg-rose-100 text-rose-800 rounded font-medium">
              {reverseModalError}
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Reversal Reason <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              placeholder="e.g. Returned to customer / Duplicate DC entry error."
              value={reverseModalReason}
              onChange={(e) => setReverseModalReason(e.target.value)}
              className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-[#1F4E79] focus:border-[#1F4E79]"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t">
            <Button variant="outline" size="sm" onClick={() => setReverseTargetId(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<RotateCcw className="w-4 h-4" />}
              onClick={handleConfirmListReverse}
              disabled={isSaving}
              className="bg-rose-700 hover:bg-rose-800 text-white"
            >
              {isSaving ? 'Reversing...' : 'Confirm Reversal'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
