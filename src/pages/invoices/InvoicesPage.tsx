import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Invoice, InvoiceFilterOptions, InvoiceReadinessPOGroup } from '../../types/invoice';
import { PurchaseOrder } from '../../types/po';
import { Vendor } from '../../types/vendor';
import { InvoiceService } from '../../services/invoiceService';
import { InvoicePdfService } from '../../services/invoicePdfService';
import { StatementService } from '../../services/statementService';
import { StatementPdfService } from '../../services/statementPdfService';
import { GenerateInvoiceWorkspace } from './components/GenerateInvoiceWorkspace';
import { InvoiceHistoryTable } from './components/InvoiceHistoryTable';
import { InvoiceReportTable } from './components/InvoiceReportTable';
import { InvoiceDetailsModal } from './components/InvoiceDetailsModal';
import { InvoiceCancelModal } from './components/InvoiceCancelModal';
import { InvoiceRevokeModal } from './components/InvoiceRevokeModal';
import { InvoiceSettingsModal } from './components/InvoiceSettingsModal';
import { InvoiceIdDateEditModal } from './components/InvoiceIdDateEditModal';
import { useAuth } from '../../context/AuthContext';
import {
  RotateCcw,
  Settings,
  CheckCircle2,
  AlertCircle,
  ExternalLink
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface InvoicesPageProps {
  invoices: Invoice[];
  pos: PurchaseOrder[];
  vendors: Vendor[];
  approvedPoLineIds: string[];
  onAddInvoice: (inv: Invoice) => void;
  onUpdateInvoice?: (inv: Invoice) => void;
}

export const InvoicesPage: React.FC<InvoicesPageProps> = ({
  invoices: propInvoices,
  pos,
  vendors,
  approvedPoLineIds: _approvedPoLineIds,
  onAddInvoice,
  onUpdateInvoice
}) => {
  const { user, isDemoMode, isModuleEditLocked, isAdmin } = useAuth();
  const isEditLocked = isModuleEditLocked('invoices');
  const navigate = useNavigate();

  // 3-section workflow tabs: 'generate' | 'history' | 'report'
  const [activeTab, setActiveTab] = useState<'generate' | 'history' | 'report'>('generate');

  // Filter state
  const [filters] = useState<InvoiceFilterOptions>({
    status: 'all'
  });

  // Local state for live report ledger and invoices
  const [readinessGroups, setReadinessGroups] = useState<InvoiceReadinessPOGroup[]>([]);
  const [invoicesList, setInvoicesList] = useState<Invoice[]>(() =>
    propInvoices && propInvoices.length > 0
      ? propInvoices
      : InvoiceService.getCachedInvoices() || []
  );
  const [loadingReport, setLoadingReport] = useState<boolean>(false);
  const [loadingInvoices, setLoadingInvoices] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 15;

  // Modals state
  const [selectedViewInvoice, setSelectedViewInvoice] = useState<Invoice | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(false);

  const [invoiceToCancel, setInvoiceToCancel] = useState<Invoice | null>(null);
  const [isCancelOpen, setIsCancelOpen] = useState<boolean>(false);

  const [invoiceToRevoke, setInvoiceToRevoke] = useState<Invoice | null>(null);
  const [isRevokeOpen, setIsRevokeOpen] = useState<boolean>(false);

  const [invoiceToEdit, setInvoiceToEdit] = useState<Invoice | null>(null);
  const [isEditOpen, setIsEditOpen] = useState<boolean>(false);

  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  // Toast notification
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  };

  // Sync prop invoices into state if parent updates
  useEffect(() => {
    if (propInvoices) {
      const seen = new Set<string>();
      const deduped: Invoice[] = [];
      for (const inv of propInvoices) {
        const key = inv.id || inv.invoiceNo;
        if (key) {
          if (!seen.has(key)) {
            seen.add(key);
            deduped.push(inv);
          }
        } else {
          deduped.push(inv);
        }
      }
      setInvoicesList(deduped);
    }
  }, [propInvoices]);

  // Load Invoice Report readiness ledger across all active/invoiced POs
  const refreshReportData = useCallback(async () => {
    try {
      if (readinessGroups.length === 0) {
        setLoadingReport(true);
      }
      const groups = await InvoiceService.getInvoiceReadinessLedger(
        {
          companyId: filters.companyId,
          poNumber: filters.poNumber,
          styleNo: filters.styleNo,
          includeAllForReport: true
        },
        isDemoMode
      );
      setReadinessGroups(groups || []);
    } catch (err) {
      console.warn('Failed to load invoice report:', err);
      setReadinessGroups([]);
    } finally {
      setLoadingReport(false);
    }
  }, [filters.companyId, filters.poNumber, filters.styleNo, isDemoMode]);

  // Load invoices history
  const refreshInvoices = useCallback(async () => {
    try {
      setLoadingInvoices(true);
      const result = await InvoiceService.getInvoices(filters, { page: 1, pageSize: 200 }, isDemoMode);
      setInvoicesList(result.invoices || []);
    } catch (err) {
      console.warn('Failed to load invoices:', err);
      setInvoicesList([]);
    } finally {
      setLoadingInvoices(false);
    }
  }, [filters, isDemoMode]);

  useEffect(() => {
    refreshReportData();
    refreshInvoices();
  }, [refreshReportData, refreshInvoices]);

  // Filtered invoices in memory for search & status filters
  const filteredInvoices = useMemo(() => {
    // Deduplicate by id and invoiceNo
    const seen = new Set<string>();
    const uniqueList = invoicesList.filter((inv) => {
      const key = inv.id || inv.invoiceNo;
      if (!key) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    let list = [...uniqueList];

    if (filters.searchQuery) {
      const q = filters.searchQuery.toLowerCase().trim();
      list = list.filter(
        (inv) =>
          inv.invoiceNo?.toLowerCase().includes(q) ||
          inv.customerSnapshot?.companyName?.toLowerCase().includes(q) ||
          (inv as any).customerBillingSnapshot?.companyName?.toLowerCase().includes(q) ||
          (inv as any).customerName?.toLowerCase().includes(q) ||
          (inv as any).customerCompanyNameSnapshot?.toLowerCase().includes(q) ||
          inv.poNumber?.toLowerCase().includes(q) ||
          (inv.poNumbers && inv.poNumbers.some((p) => p.toLowerCase().includes(q))) ||
          inv.styleNo?.toLowerCase().includes(q) ||
          (inv as any).styleNumber?.toLowerCase().includes(q) ||
          (inv as any).itemName?.toLowerCase().includes(q) ||
          (inv as any).dcNo?.toLowerCase().includes(q) ||
          (inv as any).ourDcNo?.toLowerCase().includes(q) ||
          inv.invoiceDate?.toLowerCase().includes(q) ||
          inv.status?.toLowerCase().includes(q) ||
          String(inv.grandTotal || (inv as any).totalAmount || '').includes(q) ||
          (inv.lines && inv.lines.some((l) =>
            l.colour?.toLowerCase().includes(q) ||
            l.process?.toLowerCase().includes(q) ||
            l.hsnSac?.toLowerCase().includes(q) ||
            l.description?.toLowerCase().includes(q) ||
            l.poNumber?.toLowerCase().includes(q) ||
            l.styleNoSnapshot?.toLowerCase().includes(q)
          ))
      );
    }

    if (filters.companyId) {
      list = list.filter((inv) => inv.customerId === filters.companyId || inv.companyId === filters.companyId);
    }

    if (filters.status && filters.status !== 'all') {
      list = list.filter((inv) => inv.status.toLowerCase() === filters.status?.toLowerCase());
    }

    if (filters.startDate) {
      list = list.filter((inv) => inv.invoiceDate >= filters.startDate!);
    }

    if (filters.endDate) {
      list = list.filter((inv) => inv.invoiceDate <= filters.endDate!);
    }

    return list;
  }, [invoicesList, filters]);

  // Called when GenerateInvoiceWorkspace submits & finalizes a new invoice
  const handleWorkspaceInvoiceGenerated = async (finalized: Invoice) => {
    onAddInvoice(finalized);
    setInvoicesList((prev) => [finalized, ...prev.filter((i) => i.id !== finalized.id)]);
    await refreshReportData();
    showToast(
      'success',
      `Invoice ${finalized.invoiceNo} generated and moved to Generated Invoices!`
    );
    setActiveTab('history');
  };

  // 3. View Invoice Details
  const handleViewInvoice = (inv: Invoice) => {
    setSelectedViewInvoice(inv);
    setIsDetailsOpen(true);
  };

  // 4. Download Invoice PDF
  const handleDownloadPdf = async (inv: Invoice) => {
    try {
      showToast('info', `Downloading Invoice PDF for ${inv.invoiceNo}...`);
      await InvoicePdfService.downloadInvoicePdf(inv);
      showToast('success', `Invoice PDF for ${inv.invoiceNo} downloaded successfully!`);
    } catch (err) {
      showToast('error', 'Failed to generate Invoice PDF document.');
    }
  };

  // 4b. Download Linked Statement PDF
  const handleDownloadStatement = async (inv: Invoice) => {
    try {
      showToast('info', `Downloading Statement PDF for ${inv.invoiceNo}...`);
      if (inv.statementSnapshot && (inv.statementSnapshot.inwards?.length || inv.statementSnapshot.outwards?.length)) {
        StatementPdfService.downloadStatementPdf(inv.statementSnapshot);
        showToast('success', `Statement PDF for ${inv.invoiceNo} downloaded!`);
        return;
      }

      // Fallback reconstruction for legacy invoices without stored statementSnapshot
      const poId = inv.purchaseOrderIds?.[0];
      const poNum = inv.poNumber;
      const companyId = inv.companyId || inv.customerId;
      const stmtData = await StatementService.getStatementData(
        { companyId, poId, poNumber: poNum },
        isDemoMode
      );
      const invColours = new Set(
        (inv.lines || [])
          .map((l) => (l.colourSnapshot || l.colour || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const filteredInwards = (stmtData.inwards || []).filter(
        (r) => (r.qtyReceived ?? 0) > 0 && (invColours.size === 0 || invColours.has((r.colour || '').trim().toLowerCase()))
      );
      const filteredOutwards = (stmtData.outwards || []).filter(
        (r) => (r.qtyDispatched ?? 0) > 0 && (invColours.size === 0 || invColours.has((r.colour || '').trim().toLowerCase()))
      );
      StatementPdfService.downloadStatementPdf({
        companyName: inv.customerSnapshot?.companyName || 'Customer',
        statementDate: inv.invoiceDate,
        styleNo: inv.styleNo,
        poNumber: inv.poNumber,
        itemName: inv.lines?.[0]?.itemNameSnapshot || 'Garments',
        inwards: filteredInwards,
        outwards: filteredOutwards,
        selectedColours: Array.from(invColours)
      });
      showToast('success', `Statement PDF for ${inv.invoiceNo} downloaded!`);
    } catch (err) {
      showToast('error', 'Failed to generate Statement PDF.');
    }
  };

  // 5. Print PDF
  const handlePrintPdf = async (inv: Invoice) => {
    try {
      await InvoicePdfService.printInvoicePdf(inv);
    } catch (err) {
      showToast('error', 'Failed to open printable invoice document.');
    }
  };

  // 6. Cancel Invoice
  const handleConfirmCancel = async (invoiceId: string, reason: string) => {
    const authUser = {
      uid: user?.uid || 'usr-authorized',
      displayName: user?.displayName || 'Admin User'
    };

    const updated = await InvoiceService.cancelInvoice(invoiceId, reason, authUser, isDemoMode);
    setInvoicesList((prev) => prev.map((inv) => (inv.id === invoiceId ? updated : inv)));
    await refreshReportData();
    showToast('info', `Invoice ${updated.invoiceNo} marked as cancelled.`);
  };

  // 6b. Revoke Invoice (Admin Only + Access Lock Password)
  const handleConfirmRevoke = async (invoiceId: string) => {
    if (!isAdmin) {
      throw new Error('Only Admin users can revoke invoices.');
    }
    const authUser = {
      uid: user?.uid || 'usr-authorized',
      displayName: user?.displayName || 'Admin User'
    };

    const revoked = await InvoiceService.revokeInvoice(invoiceId, authUser, isDemoMode);
    setInvoicesList((prev) => prev.filter((inv) => inv.id !== invoiceId && inv.invoiceId !== invoiceId));
    await refreshReportData();
    showToast('success', `Invoice ${revoked.invoiceNo} revoked. Consumed DCs returned for generation.`);
  };

  // 7. Edit Invoice ID / Date
  const handleOpenEdit = (inv: Invoice) => {
    if (isEditLocked) {
      showToast('error', 'Edit access is locked by Admin.');
      return;
    }
    setInvoiceToEdit(inv);
    setIsEditOpen(true);
  };

  const handleSavePermanent = async (updatedInvoice: Invoice) => {
    const authUser = {
      uid: user?.uid || 'usr-authorized',
      displayName: user?.displayName || 'Authorized User'
    };
    const saved = await InvoiceService.updateInvoice(updatedInvoice, authUser, isDemoMode);
    setInvoicesList((prev) => {
      const exists = prev.some((inv) => inv.id === saved.id || inv.invoiceId === saved.invoiceId);
      if (exists) {
        return prev.map((inv) =>
          inv.id === saved.id || inv.invoiceId === saved.invoiceId ? saved : inv
        );
      }
      return [saved, ...prev];
    });

    if (onUpdateInvoice) {
      onUpdateInvoice(saved);
    } else {
      onAddInvoice(saved);
    }

    showToast('success', `Invoice ${saved.invoiceNo} updated successfully!`);
  };

  return (
    <div className="space-y-6 pb-12">

      {/* Floating Notification Banner: Bright & Highly Visible */}
      {toast && (
        <div
          className={`fixed top-6 right-6 sm:right-1/2 sm:translate-x-1/2 z-50 px-5 py-3.5 rounded-xl shadow-2xl border-2 flex items-center gap-3 text-sm font-bold animate-in fade-in slide-in-from-top-4 duration-200 ${toast.type === 'error'
            ? 'bg-rose-600 text-white border-rose-800 shadow-rose-600/30'
            : 'bg-emerald-600 text-white border-emerald-400 shadow-emerald-600/40'
            }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-5 h-5 text-white shrink-0" />
          ) : (
            <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-white" />
            </div>
          )}
          <span className="tracking-wide">{toast.message}</span>
        </div>
      )}

      {/* Top Header - Minimal & Airy */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Invoice Generation</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Generate and track official GST tax invoices for approved textile processing services
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              refreshReportData();
              refreshInvoices();
              showToast('info', 'Refreshing invoices and billing report...');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-medium hover:bg-slate-50 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>Refresh</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate('/erp/settings?tab=tax')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-medium hover:bg-slate-50 transition cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-slate-500" />
              <span>Tax Settings</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigate('/erp/statement')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-medium transition cursor-pointer shadow-2xs"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Go to Statement</span>
          </button>
        </div>
      </div>

      {/* Main 3-Section Tabs Navigation */}
      <div className="flex border-b border-slate-200 gap-6">
        {/* Section 1: Generate Invoice */}
        <button
          type="button"
          onClick={() => setActiveTab('generate')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${activeTab === 'generate'
            ? 'border-black text-black'
            : 'border-transparent text-slate-600 hover:text-black'
            }`}
        >
          <span>Generate Invoice</span>
        </button>

        {/* Section 2: Generated Invoices */}
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${activeTab === 'history'
            ? 'border-black text-black'
            : 'border-transparent text-slate-600 hover:text-black'
            }`}
        >
          <span>Generated Invoices</span>
        </button>

        {/* Section 3: Invoice Report */}
        <button
          type="button"
          onClick={() => setActiveTab('report')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${activeTab === 'report'
            ? 'border-black text-black'
            : 'border-transparent text-slate-600 hover:text-black'
            }`}
        >
          <span>Invoice Report</span>
        </button>
      </div>

      {/* Section 1: Generate Invoice */}
      {activeTab === 'generate' && (
        <GenerateInvoiceWorkspace
          vendors={vendors}
          pos={pos}
          invoices={invoicesList}
          readinessGroups={readinessGroups}
          isDemoMode={isDemoMode}
          user={{
            uid: user?.uid || 'usr-authorized',
            displayName: user?.displayName || 'Authorized User'
          }}
          onInvoiceGenerated={handleWorkspaceInvoiceGenerated}
        />
      )}

      {/* Section 2: Generated Invoices */}
      {activeTab === 'history' && (
        <InvoiceHistoryTable
          invoices={filteredInvoices}
          totalCount={filteredInvoices.length}
          currentPage={currentPage}
          pageSize={pageSize}
          loading={loadingInvoices}
          isAdmin={isAdmin}
          onPageChange={(p) => setCurrentPage(p)}
          onViewInvoice={handleViewInvoice}
          onDownloadPdf={handleDownloadPdf}
          onDownloadStatement={handleDownloadStatement}
          onPrintPdf={handlePrintPdf}
          onOpenCancel={(inv) => {
            setInvoiceToCancel(inv);
            setIsCancelOpen(true);
          }}
          onRevokeInvoice={
            isAdmin
              ? (inv) => {
                  setInvoiceToRevoke(inv);
                  setIsRevokeOpen(true);
                }
              : undefined
          }
          onEditInvoice={handleOpenEdit}
        />
      )}

      {/* Section 3: Invoice Report (Read-Only Table) */}
      {activeTab === 'report' && (
        <InvoiceReportTable
          groups={readinessGroups}
          loading={loadingReport}
        />
      )}

      {/* Modal: Invoice Full Details View */}
      <InvoiceDetailsModal
        isOpen={isDetailsOpen}
        onClose={() => {
          setIsDetailsOpen(false);
          setSelectedViewInvoice(null);
        }}
        invoice={selectedViewInvoice}
        isAdmin={isAdmin}
        onDownloadPdf={handleDownloadPdf}
        onPrintPdf={handlePrintPdf}
        onEditInvoice={handleOpenEdit}
      />

      {/* Modal: Invoice Cancellation Authorization */}
      <InvoiceCancelModal
        isOpen={isCancelOpen}
        onClose={() => {
          setIsCancelOpen(false);
          setInvoiceToCancel(null);
        }}
        invoice={invoiceToCancel}
        onConfirmCancel={handleConfirmCancel}
      />

      {/* Modal: Admin Revoke Invoice (Access Lock Password Required) */}
      <InvoiceRevokeModal
        isOpen={isRevokeOpen}
        onClose={() => {
          setIsRevokeOpen(false);
          setInvoiceToRevoke(null);
        }}
        invoice={invoiceToRevoke}
        isDemoMode={isDemoMode}
        onConfirmRevoke={handleConfirmRevoke}
      />

      {/* Modal: Company Invoice & Tax Settings */}
      <InvoiceSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onSettingsSaved={() => {
          showToast('success', 'Issuer settings updated. New invoices will use this profile.');
        }}
      />

      {/* Modal: Focused Edit Invoice ID & Date */}
      <InvoiceIdDateEditModal
        isOpen={isEditOpen}
        onClose={() => {
          setIsEditOpen(false);
          setInvoiceToEdit(null);
        }}
        invoice={invoiceToEdit}
        onSave={handleSavePermanent}
      />
    </div>
  );
};
