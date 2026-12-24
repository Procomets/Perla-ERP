import React, { useState, useEffect } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Invoice } from '../../../types/invoice';
import { getFinancialYear } from '../../../utils/taxCalculations';
import { formatCurrency } from '../../../utils/formatters';
import { Hash, Calendar, Save, AlertCircle } from 'lucide-react';

interface InvoiceIdDateEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: Invoice | null;
  onSave: (updatedInvoice: Invoice) => Promise<void>;
}

export const InvoiceIdDateEditModal: React.FC<InvoiceIdDateEditModalProps> = ({
  isOpen,
  onClose,
  invoice,
  onSave
}) => {
  const [invoiceNo, setInvoiceNo] = useState<string>('');
  const [invoiceDate, setInvoiceDate] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && invoice) {
      setInvoiceNo(invoice.invoiceNo || invoice.invoiceNumber || '');
      setInvoiceDate(invoice.invoiceDate || new Date().toISOString().split('T')[0]);
      setError(null);
    }
  }, [isOpen, invoice]);

  if (!isOpen || !invoice) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNo = invoiceNo.trim();
    if (!trimmedNo) {
      setError('Invoice ID / Number cannot be empty.');
      return;
    }
    if (!invoiceDate) {
      setError('Invoice Date cannot be empty.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const updatedSnapshot = invoice.statementSnapshot
        ? { ...invoice.statementSnapshot, statementDate: invoiceDate }
        : undefined;

      const updated: Invoice = {
        ...invoice,
        invoiceNo: trimmedNo,
        invoiceNumber: trimmedNo,
        invoiceDate,
        financialYear: getFinancialYear(invoiceDate),
        ...(updatedSnapshot ? { statementSnapshot: updatedSnapshot } : {})
      };

      await onSave(updated);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update Invoice ID / Date.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title="Edit Invoice ID & Date"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs text-slate-700">
        {/* Read-only context summary */}
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900">
              {invoice.customerSnapshot?.companyName || 'Customer'}
            </span>
            <span className="font-mono font-bold text-slate-900">
              {formatCurrency(invoice.finalTotal || invoice.grandTotal || 0)}
            </span>
          </div>
          <div className="text-[11px] text-slate-500">
            PO: <strong className="text-slate-700">{invoice.poNumber}</strong> • Style:{' '}
            <strong className="text-slate-700">{invoice.styleNo}</strong>
          </div>
        </div>

        <div>
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5 mb-1.5">
            <Hash className="w-3.5 h-3.5 text-[#1F4E79]" />
            Invoice ID / Number <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={invoiceNo}
            onChange={(e) => setInvoiceNo(e.target.value)}
            placeholder="e.g. PTP/2026-27/0001"
            className="w-full h-9 px-3 text-xs font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div>
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5 mb-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#1F4E79]" />
            Invoice Date <span className="text-rose-500">*</span>
          </label>
          <input
            type="date"
            value={invoiceDate}
            onChange={(e) => setInvoiceDate(e.target.value)}
            className="w-full h-9 px-3 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900"
          />
        </div>

        {error && (
          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
          <Button variant="outline" type="button" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            loading={isSaving}
            icon={<Save className="w-4 h-4" />}
          >
            Save Changes
          </Button>
        </div>
      </form>
    </Modal>
  );
};
