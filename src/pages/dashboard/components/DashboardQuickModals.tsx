import React, { useState, useEffect } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { MISC_EXPENSE_CATEGORIES } from '../../../types/miscellaneous';
import { VehicleExpenseCategory, VehicleRecord } from '../../../types/vehicle';
import { InvoicePaymentRecord } from '../../../types/invoice';
import { DashboardTransactionRow } from '../../../services/businessDashboardService';
import { formatCurrency } from '../../../utils/formatters';

interface AddMiscExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    date: string;
    description: string;
    category: string;
    amount: number;
  }) => Promise<void>;
}

export const AddMiscExpenseModal: React.FC<AddMiscExpenseModalProps> = ({
  isOpen,
  onClose,
  onSubmit
}) => {
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [category, setCategory] = useState<string>('General');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setDate(new Date().toISOString().split('T')[0]);
      setCategory('General');
      setDescription('');
      setAmount('');
      setError('');
    }
  }, [isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!description.trim()) {
      setError('Expense description is required.');
      return;
    }
    if (isNaN(num) || num <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSubmit({ date, description: description.trim(), category, amount: num });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to add miscellaneous expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Miscellaneous Expense" maxWidth="md">
      <form onSubmit={handleSave} className="space-y-4">
        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Date *
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Category *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs bg-white"
            >
              {MISC_EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
            Expense Description *
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Office stationery, tea/coffee supplies, plumbing repair..."
            required
            className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
            Amount (₹) *
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            required
            className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-mono"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#1F4E79] hover:bg-[#163A5C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Misc Expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

interface AddVehicleExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  vehicles: VehicleRecord[];
  onSubmit: (payload: {
    tripDate: string;
    vehicleNumber: string;
    expenseCategory: VehicleExpenseCategory;
    driverName: string;
    amountSpent: number;
    remarks: string;
  }) => Promise<void>;
}

export const AddVehicleExpenseModal: React.FC<AddVehicleExpenseModalProps> = ({
  isOpen,
  onClose,
  vehicles,
  onSubmit
}) => {
  const [tripDate, setTripDate] = useState(new Date().toISOString().split('T')[0]);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [expenseCategory, setExpenseCategory] = useState<VehicleExpenseCategory>('Vehicle Maintenance');
  const [driverName, setDriverName] = useState('');
  const [amountSpent, setAmountSpent] = useState('');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTripDate(new Date().toISOString().split('T')[0]);
      setVehicleNumber(vehicles[0]?.vehicleNo || '');
      setExpenseCategory('Vehicle Maintenance');
      setDriverName(vehicles[0]?.driverName || '');
      setAmountSpent('');
      setRemarks('');
      setError('');
    }
  }, [isOpen, vehicles]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amountSpent);
    if (!vehicleNumber.trim()) {
      setError('Vehicle number is required.');
      return;
    }
    if (isNaN(num) || num <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSubmit({
        tripDate,
        vehicleNumber: vehicleNumber.trim().toUpperCase(),
        expenseCategory,
        driverName: driverName.trim() || 'Driver',
        amountSpent: num,
        remarks: remarks.trim()
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save vehicle expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Vehicle Expense" maxWidth="md">
      <form onSubmit={handleSave} className="space-y-4">
        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Date *
            </label>
            <input
              type="date"
              value={tripDate}
              onChange={(e) => setTripDate(e.target.value)}
              required
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Category *
            </label>
            <select
              value={expenseCategory}
              onChange={(e) => setExpenseCategory(e.target.value as VehicleExpenseCategory)}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="Transportation">Transportation Expense</option>
              <option value="Vehicle Maintenance">Vehicle Maintenance</option>
              <option value="Fuel">Fuel Expense</option>
              <option value="Other">Other Vehicle Expense</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Vehicle Number *
            </label>
            <input
              type="text"
              list="dash-modal-vehicles"
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              placeholder="e.g. TN87H9298"
              required
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs uppercase"
            />
            <datalist id="dash-modal-vehicles">
              {vehicles.map((v) => (
                <option key={v.id} value={v.vehicleNo} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Driver / Contact
            </label>
            <input
              type="text"
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder="Driver name"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
            Amount Spent (₹) *
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={amountSpent}
            onChange={(e) => setAmountSpent(e.target.value)}
            placeholder="0.00"
            required
            className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-mono"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
            Description / Remarks
          </label>
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g. Oil service, toll charges, freight dispatch..."
            className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#1F4E79] hover:bg-[#163A5C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Vehicle Expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

interface RecordPaymentModalProps {
  invoiceTx: DashboardTransactionRow | null;
  onClose: () => void;
  onSubmit: (payload: {
    invoiceId: string;
    isSample: boolean;
    date: string;
    amount: number;
    mode: InvoicePaymentRecord['mode'];
    reference: string;
    notes: string;
  }) => Promise<void>;
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  invoiceTx,
  onClose,
  onSubmit
}) => {
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<InvoicePaymentRecord['mode']>('Bank Transfer');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (invoiceTx) {
      setDate(new Date().toISOString().split('T')[0]);
      setAmount(String(invoiceTx.pendingAmount || ''));
      setMode('Bank Transfer');
      setReference('');
      setNotes('');
      setError('');
    }
  }, [invoiceTx]);

  if (!invoiceTx) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (isNaN(num) || num <= 0) {
      setError('Payment amount must be greater than zero.');
      return;
    }
    if (num - invoiceTx.pendingAmount > 0.01) {
      setError(`Amount cannot exceed pending balance (${formatCurrency(invoiceTx.pendingAmount)}).`);
      return;
    }

    const invoiceId = invoiceTx.rawRecord?.id || invoiceTx.rawRecord?.invoiceId;
    if (!invoiceId) {
      setError('Missing invoice identifier.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSubmit({
        invoiceId,
        isSample: Boolean(invoiceTx.isSampleInvoice),
        date,
        amount: num,
        mode,
        reference: reference.trim(),
        notes: notes.trim()
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={Boolean(invoiceTx)} onClose={onClose} title={`Record Payment — ${invoiceTx.referenceNo}`} maxWidth="md">
      <form onSubmit={handleSave} className="space-y-4">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-3 gap-2 text-xs">
          <div>
            <div className="text-[10px] text-slate-400 uppercase font-bold">Total Billed</div>
            <div className="font-bold text-slate-900">{formatCurrency(invoiceTx.amount)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400 uppercase font-bold">Received</div>
            <div className="font-bold text-emerald-700">{formatCurrency(invoiceTx.receivedAmount)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400 uppercase font-bold">Pending</div>
            <div className="font-bold text-rose-700">{formatCurrency(invoiceTx.pendingAmount)}</div>
          </div>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Payment Date *
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Payment Mode *
            </label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as InvoicePaymentRecord['mode'])}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="NEFT/RTGS">NEFT/RTGS</option>
              <option value="UPI">UPI</option>
              <option value="Cheque">Cheque</option>
              <option value="Cash">Cash</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Amount Received (₹) *
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              UTR / Cheque Ref No
            </label>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Transaction ref"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
            Notes
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional payment remarks"
            className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Recording...' : 'Record Payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
