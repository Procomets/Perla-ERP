import React, { useState, useEffect } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Invoice } from '../../../types/invoice';
import { Vendor } from '../../../types/vendor';
import { formatCurrency } from '../../../utils/formatters';
import { OfficialInvoiceDocument } from './OfficialInvoiceDocument';
import {
  calculateInvoiceTaxes,
  convertNumberToIndianWords,
  isIntraStateSupply
} from '../../../utils/taxCalculations';
import {
  Download,
  Save,
  RotateCcw,
  Percent,
  Ban,
  Calendar,
  CreditCard,
  Hash,
  AlertCircle
} from 'lucide-react';

interface InvoiceEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: Invoice | null;
  vendors?: Vendor[];
  onSavePermanent: (updatedInvoice: Invoice) => Promise<void>;
  onDownloadTemporary: (tempInvoice: Invoice) => Promise<void>;
  hideSavePermanent?: boolean;
  titleOverride?: string;
}

const QUICK_PAYMENT_TERMS = [
  'Against Delivery / 30 Days',
  'Immediate Payment',
  'Against Delivery / 15 Days',
  'Against Delivery / 45 Days',
  'Cash on Delivery'
];

export const InvoiceEditModal: React.FC<InvoiceEditModalProps> = ({
  isOpen,
  onClose,
  invoice,
  onSavePermanent,
  onDownloadTemporary,
  hideSavePermanent = false,
  titleOverride
}) => {
  const [formData, setFormData] = useState<Invoice | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Sync form data whenever invoice changes or modal opens
  useEffect(() => {
    if (invoice && isOpen) {
      // Deep clone to allow safe editing
      const cloned: Invoice = JSON.parse(JSON.stringify(invoice));
      
      // Ensure modeOfPayment & customStyleField defaults (Firestore rejects undefined values)
      if (!cloned.modeOfPayment && cloned.paymentTerms) {
        cloned.modeOfPayment = cloned.paymentTerms;
      } else if (!cloned.modeOfPayment) {
        cloned.modeOfPayment = 'Against Delivery / 30 Days';
      }
      cloned.customStyleFieldEnabled = Boolean(cloned.customStyleFieldEnabled);
      cloned.customStyleFieldTitle = cloned.customStyleFieldTitle || '';
      cloned.customStyleFieldValue = cloned.customStyleFieldValue || '';

      setFormData(cloned);
      setError(null);
    }
  }, [invoice, isOpen]);

  if (!isOpen || !formData) return null;

  const isWithoutGst = Boolean(
    formData.isWithoutGst ||
    formData.gstType === 'without_gst' ||
    (Number(formData.totalCgst) === 0 && Number(formData.totalSgst) === 0 && Number(formData.totalIgst) === 0 && Number(formData.cgstRate) === 0)
  );

  // Toggle GST vs Without GST
  const handleToggleGstMode = (withoutGst: boolean) => {
    setFormData((prev) => {
      if (!prev) return null;
      const subtotal = Number(prev.subtotal) || 0;

      if (withoutGst) {
        // Without GST: all GST rates & amounts are "0", total amount equals subtotal
        const newWords = convertNumberToIndianWords(subtotal);
        const updatedLines = (prev.lines || []).map((l) => ({
          ...l,
          cgstRate: 0,
          cgstAmount: 0,
          sgstRate: 0,
          sgstAmount: 0,
          igstRate: 0,
          igstAmount: 0,
          lineTotal: Number(l.amount) || 0
        }));

        return {
          ...prev,
          isWithoutGst: true,
          gstType: 'without_gst',
          cgstRate: 0,
          totalCgst: 0,
          sgstRate: 0,
          totalSgst: 0,
          igstRate: 0,
          totalIgst: 0,
          roundOff: 0,
          finalTotal: subtotal,
          grandTotal: subtotal,
          amountInWords: newWords,
          lines: updatedLines
        };
      } else {
        // With GST: calculate standard 5% GST (2.5% CGST + 2.5% SGST or 5% IGST)
        const isIntra = isIntraStateSupply(
          prev.customerSnapshot?.stateCode || '33',
          prev.customerSnapshot?.state || 'Tamil Nadu',
          prev.issuerSnapshot?.stateCode || '33'
        );

        const taxResult = calculateInvoiceTaxes(subtotal, {
          isIntraState: isIntra,
          discountAmount: Number(prev.discountAmount) || 0,
          otherCharges: Number(prev.otherCharges) || 0
        });

        const updatedLines = (prev.lines || []).map((l) => {
          const lAmt = Number(l.amount) || 0;
          return {
            ...l,
            cgstRate: isIntra ? 2.5 : 0,
            cgstAmount: isIntra ? Math.round(lAmt * 0.025 * 100) / 100 : 0,
            sgstRate: isIntra ? 2.5 : 0,
            sgstAmount: isIntra ? Math.round(lAmt * 0.025 * 100) / 100 : 0,
            igstRate: !isIntra ? 5.0 : 0,
            igstAmount: !isIntra ? Math.round(lAmt * 0.05 * 100) / 100 : 0,
            lineTotal: isIntra
              ? lAmt + Math.round(lAmt * 0.05 * 100) / 100
              : lAmt + Math.round(lAmt * 0.05 * 100) / 100
          };
        });

        return {
          ...prev,
          isWithoutGst: false,
          gstType: 'with_gst',
          cgstRate: isIntra ? 2.5 : 0,
          totalCgst: taxResult.cgstAmount,
          sgstRate: isIntra ? 2.5 : 0,
          totalSgst: taxResult.sgstAmount,
          igstRate: !isIntra ? 5.0 : 0,
          totalIgst: taxResult.igstAmount,
          roundOff: taxResult.roundOff,
          finalTotal: taxResult.finalTotal,
          grandTotal: taxResult.finalTotal,
          amountInWords: convertNumberToIndianWords(taxResult.finalTotal),
          lines: updatedLines
        };
      }
    });
  };

  const handleSave = async () => {
    if (!formData) return;
    const isEnabled = Boolean(formData.customStyleFieldEnabled);
    const titleTrimmed = (formData.customStyleFieldTitle || '').trim();
    const valueTrimmed = (formData.customStyleFieldValue || '').trim();
    if (isEnabled && (!titleTrimmed || !valueTrimmed)) {
      setError('Please enter both Field Title and Field Data, or untick the custom field option.');
      return;
    }
    try {
      setIsSaving(true);
      setError(null);
      await onSavePermanent({
        ...formData,
        customStyleFieldEnabled: isEnabled,
        customStyleFieldTitle: isEnabled ? titleTrimmed : '',
        customStyleFieldValue: isEnabled ? valueTrimmed : ''
      });
      onClose();
    } catch (err: any) {
      console.error('Save failed:', err);
      setError(err.message || 'Failed to save invoice changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownload = async () => {
    if (!formData) return;
    try {
      setIsDownloading(true);
      await onDownloadTemporary(formData);
    } catch (err: any) {
      console.error('Download failed:', err);
      setError(err.message || 'Failed to download PDF.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={titleOverride || `Edit Invoice • ${formData.invoiceNo || formData.invoiceNumber || 'INV'}`}
      maxWidth="5xl"
    >
      <div className="space-y-5">
        {/* Error Callout */}
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2 shadow-2xs">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* --- EDITABLE CONTROLS CARD --- */}
        <div className="bg-white border border-neutral-300 rounded-xl p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-neutral-200 pb-3">
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-black flex items-center gap-2">
                <span>Editable Invoice Parameters</span>
                <span className="text-[10px] font-semibold text-neutral-500 lowercase">
                  (invoice no., date, payment terms &amp; gst type)
                </span>
              </h4>
            </div>

            {/* GST Status Indicator Pill */}
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-neutral-100 text-black border border-neutral-300">
                {isWithoutGst ? (
                  <>
                    <Ban className="w-3.5 h-3.5 text-black" />
                    Without GST (Total: {formatCurrency(Number(formData.subtotal) || 0)})
                  </>
                ) : (
                  <>
                    <Percent className="w-3.5 h-3.5 text-black" />
                    With GST (Total: {formatCurrency(Number(formData.finalTotal) || 0)})
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
            {/* 1. Invoice No. */}
            <div>
              <label className="h-5 text-[11px] font-bold text-neutral-800 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                <Hash className="w-3.5 h-3.5 text-black shrink-0" />
                <span>Invoice No. *</span>
              </label>
              <input
                type="text"
                value={formData.invoiceNo || formData.invoiceNumber || ''}
                onChange={(e) =>
                  setFormData((prev) =>
                    prev
                      ? {
                          ...prev,
                          invoiceNo: e.target.value,
                          invoiceNumber: e.target.value
                        }
                      : null
                  )
                }
                placeholder="e.g. PTP/2026-27/0001"
                className="h-10 w-full px-3 bg-white border border-neutral-300 rounded-lg text-xs font-mono font-bold text-black focus:outline-none focus:ring-1 focus:ring-black focus:border-black shadow-2xs"
              />
            </div>

            {/* 2. Date */}
            <div>
              <label className="h-5 text-[11px] font-bold text-neutral-800 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                <Calendar className="w-3.5 h-3.5 text-black shrink-0" />
                <span>Invoice Date *</span>
              </label>
              <input
                type="date"
                value={formData.invoiceDate ? formData.invoiceDate.split('T')[0] : ''}
                onChange={(e) =>
                  setFormData((prev) =>
                    prev ? { ...prev, invoiceDate: e.target.value } : null
                  )
                }
                className="h-10 w-full px-3 bg-white border border-neutral-300 rounded-lg text-xs font-semibold text-black focus:outline-none focus:ring-1 focus:ring-black focus:border-black shadow-2xs cursor-pointer"
              />
            </div>

            {/* 3. Mode/Terms of Payment */}
            <div>
              <label className="h-5 text-[11px] font-bold text-neutral-800 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                <CreditCard className="w-3.5 h-3.5 text-black shrink-0" />
                <span>Mode/Terms of Payment</span>
              </label>
              <input
                type="text"
                value={formData.modeOfPayment || formData.paymentTerms || ''}
                onChange={(e) =>
                  setFormData((prev) =>
                    prev
                      ? {
                          ...prev,
                          modeOfPayment: e.target.value,
                          paymentTerms: e.target.value
                        }
                      : null
                  )
                }
                placeholder="Against Delivery / 30 Days"
                className="h-10 w-full px-3 bg-white border border-neutral-300 rounded-lg text-xs font-semibold text-black focus:outline-none focus:ring-1 focus:ring-black focus:border-black shadow-2xs"
              />
            </div>

            {/* 4. GST Type Button (With GST vs Without GST) */}
            <div>
              <label className="h-5 text-[11px] font-bold text-neutral-800 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                <Percent className="w-3.5 h-3.5 text-black shrink-0" />
                <span>Tax Calculation Mode</span>
              </label>
              <div className="h-10 p-1 bg-neutral-100 border border-neutral-300 rounded-lg grid grid-cols-2 gap-1 items-stretch shadow-2xs">
                <button
                  type="button"
                  onClick={() => handleToggleGstMode(false)}
                  className={`h-full rounded-md text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    !isWithoutGst
                      ? 'bg-black text-white shadow-xs'
                      : 'text-slate-600 hover:text-black hover:bg-slate-200/60'
                  }`}
                  title="Apply standard GST (CGST + SGST or IGST)"
                >
                  <Percent className="w-3 h-3" />
                  <span>With GST</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleGstMode(true)}
                  className={`h-full rounded-md text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    isWithoutGst
                      ? 'bg-black text-white shadow-xs'
                      : 'text-slate-600 hover:text-black hover:bg-slate-200/60'
                  }`}
                  title="Make all GST values '0' and set total amount equal to subtotal"
                >
                  <Ban className="w-3 h-3" />
                  <span>Without GST</span>
                </button>
              </div>
            </div>
          </div>

          {/* Quick Payment Terms Selection Chips */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider mr-1">
              Quick Terms:
            </span>
            {QUICK_PAYMENT_TERMS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() =>
                  setFormData((prev) =>
                    prev
                      ? {
                          ...prev,
                          modeOfPayment: term,
                          paymentTerms: term
                        }
                      : null
                  )
                }
                className={`h-7 px-3 text-[11px] font-medium rounded-full border transition cursor-pointer ${
                  (formData.modeOfPayment || formData.paymentTerms) === term
                    ? 'bg-black text-white border-black shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-black hover:bg-slate-50'
                }`}
              >
                {term}
              </button>
            ))}
          </div>

          {/* Optional Extra Field below Style No. (Divides Style box in half) */}
          <div className="pt-3 border-t border-neutral-200 space-y-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-neutral-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(formData.customStyleFieldEnabled)}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setError(null);
                  setFormData((prev) =>
                    prev
                      ? {
                          ...prev,
                          customStyleFieldEnabled: checked
                        }
                      : null
                  );
                }}
                className="w-4 h-4 rounded border-neutral-400 accent-black cursor-pointer"
              />
              <span>Add Extra Field Below Style No.</span>
              <span className="text-[10px] font-normal text-neutral-500">
                (divides Style No. box into half in view &amp; downloaded PDF)
              </span>
            </label>

            {formData.customStyleFieldEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-6">
                <div>
                  <label className="block text-[10.5px] font-bold text-neutral-700 uppercase tracking-wider mb-1">
                    Field Title *
                  </label>
                  <input
                    type="text"
                    value={formData.customStyleFieldTitle || ''}
                    onChange={(e) => {
                      setError(null);
                      setFormData((prev) =>
                        prev ? { ...prev, customStyleFieldTitle: e.target.value } : null
                      );
                    }}
                    placeholder="e.g. Lot No. / Batch No."
                    className="h-9 w-full px-3 bg-white border border-neutral-300 rounded-lg text-xs font-semibold text-black focus:outline-none focus:ring-1 focus:ring-black focus:border-black shadow-2xs"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-neutral-700 uppercase tracking-wider mb-1">
                    Field Data *
                  </label>
                  <input
                    type="text"
                    value={formData.customStyleFieldValue || ''}
                    onChange={(e) => {
                      setError(null);
                      setFormData((prev) =>
                        prev ? { ...prev, customStyleFieldValue: e.target.value } : null
                      );
                    }}
                    placeholder="Enter field value..."
                    className="h-9 w-full px-3 bg-white border border-neutral-300 rounded-lg text-xs font-bold text-black focus:outline-none focus:ring-1 focus:ring-black focus:border-black shadow-2xs"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* --- LIVE INVOICE DOCUMENT PREVIEW --- */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-600 px-1">
            <span>Live Document Preview (reflects font increase &amp; real-time edits)</span>
            {isWithoutGst ? (
              <span className="text-black font-semibold">GST numbers set to 0.00 • Total = Subtotal</span>
            ) : (
              <span className="text-black font-semibold">Standard GST applied</span>
            )}
          </div>
          <div className="bg-neutral-200/60 p-4 sm:p-6 rounded-xl overflow-x-auto shadow-inner flex justify-center max-h-[580px] overflow-y-auto">
            <OfficialInvoiceDocument invoice={formData} isDraft={false} />
          </div>
        </div>

        {/* --- MODAL ACTIONS --- */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-3 border-t border-slate-200">
          <Button
            variant="outline"
            onClick={onClose}
            disabled={isSaving || isDownloading}
          >
            Cancel
          </Button>

          <div className="flex items-center gap-2">
            <Button
              variant={hideSavePermanent ? 'primary' : 'outline'}
              onClick={handleDownload}
              disabled={isSaving || isDownloading}
              icon={<Download className={`w-4 h-4 ${hideSavePermanent ? 'text-white' : 'text-slate-600'}`} />}
              className={hideSavePermanent ? 'bg-black hover:bg-neutral-800 text-white border-black shadow-xs cursor-pointer' : undefined}
            >
              {isDownloading ? 'Generating...' : 'Download PDF'}
            </Button>

            {!hideSavePermanent && (
              <Button
                variant="primary"
                onClick={handleSave}
                disabled={isSaving || isDownloading}
                icon={isSaving ? undefined : <Save className="w-4 h-4" />}
                className="bg-black hover:bg-neutral-800 text-white border-black shadow-xs cursor-pointer"
              >
                {isSaving ? 'Saving Changes...' : 'Save Changes'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
