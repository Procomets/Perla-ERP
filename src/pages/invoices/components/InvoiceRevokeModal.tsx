import React, { useState, useEffect } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Invoice } from '../../../types/invoice';
import { AccessLockService } from '../../../services/accessLockService';
import { AlertTriangle, Lock, Eye, EyeOff, RotateCcw } from 'lucide-react';

interface InvoiceRevokeModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: Invoice | null;
  isDemoMode: boolean;
  onConfirmRevoke: (invoiceId: string) => Promise<void>;
}

export const InvoiceRevokeModal: React.FC<InvoiceRevokeModalProps> = ({
  isOpen,
  onClose,
  invoice,
  isDemoMode,
  onConfirmRevoke
}) => {
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setShowPassword(false);
      setError('');
    }
  }, [isOpen, invoice?.id]);

  if (!invoice) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = password.trim();
    if (!trimmed) {
      setError('Please enter the Access Lock password to revoke this invoice.');
      return;
    }

    try {
      setLoading(true);
      setError('');

      const settings = await AccessLockService.getSettings(isDemoMode);
      if (!settings.passwordHash) {
        setError('No Access Lock password is set. Please configure it in General Settings → Access & Edit/Delete Lock.');
        return;
      }

      const isValid = await AccessLockService.verifyPassword(trimmed, isDemoMode);
      if (!isValid) {
        setError('Incorrect password. Please enter the Access Lock password.');
        return;
      }

      await onConfirmRevoke(invoice.id);
      setPassword('');
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke invoice.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={loading ? () => {} : onClose}
      title="Revoke Invoice (Admin Authorization)"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs text-slate-700">
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-rose-900">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Revoking Invoice {invoice.invoiceNo || invoice.invoiceNumber}</p>
            <p className="text-[11px] leading-relaxed">
              This will remove the invoice from Invoice History, unlock the associated Purchase Order lines, and return
              them to <span className="font-semibold">Invoice Generation</span> so they can be re-invoiced.
            </p>
          </div>
        </div>

        <div>
          <label className="font-bold text-slate-800 flex items-center gap-1.5 mb-1.5">
            <Lock className="w-3.5 h-3.5 text-slate-500" />
            Access Lock Password <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter edit/delete lock password..."
              autoFocus
              className="w-full pl-3 pr-9 py-2.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              tabIndex={-1}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {error && <p className="text-rose-600 mt-1.5 font-medium">{error}</p>}
        </div>

        <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="danger"
            disabled={loading || !password.trim()}
            className="inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {loading ? 'Revoking Invoice...' : 'Confirm Revoke Invoice'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
