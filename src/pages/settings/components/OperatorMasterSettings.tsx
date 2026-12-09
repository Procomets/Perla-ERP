import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Search, RefreshCw, UserCog, Phone, AlertCircle, Trash2 } from 'lucide-react';
import { OperatorMasterEntry } from '../../../types/operatorMaster';
import { OperatorMasterService } from '../../../services/operatorMasterService';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { Card } from '../../../components/ui/Card';
import { TableMaximizeWrapper, TableTotalsFooter } from '../../../components/ui/TableMaximizeWrapper';
import { useAuth } from '../../../context/AuthContext';

interface OperatorMasterSettingsProps {
  currentUserId: string;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const OperatorMasterSettings: React.FC<OperatorMasterSettingsProps> = ({
  currentUserId,
  onNotify
}) => {
  const { isModuleEditLocked, isModuleDeleteLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('settings');
  const isDeleteLocked = isModuleDeleteLocked('settings');

  const [operators, setOperators] = useState<OperatorMasterEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');

  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [selectedOperator, setSelectedOperator] = useState<OperatorMasterEntry | null>(null);

  const [operatorName, setOperatorName] = useState<string>('');
  const [contactNo, setContactNo] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = OperatorMasterService.subscribeOperators(
      (list) => {
        setOperators(list);
        setLoading(false);
      },
      (error) => {
        console.error('Operator Master subscription error:', error);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = !q
      ? operators
      : operators.filter(
          (o) =>
            o.name.toLowerCase().includes(q) ||
            (o.contactNo || '').toLowerCase().includes(q)
        );
    return [...list].sort((a, b) =>
      (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [operators, search]);

  const handleOpenAdd = () => {
    setOperatorName('');
    setContactNo('');
    setFormError('');
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (operator: OperatorMasterEntry) => {
    if (isEditLocked) return;
    setSelectedOperator(operator);
    setOperatorName(operator.name);
    setContactNo(operator.contactNo || '');
    setFormError('');
    setIsEditModalOpen(true);
  };

  const handleOpenDelete = (operator: OperatorMasterEntry) => {
    if (isDeleteLocked) return;
    setSelectedOperator(operator);
    setIsDeleteModalOpen(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!operatorName.trim()) {
      setFormError('Operator Name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      const added = await OperatorMasterService.addOperator(operatorName, contactNo, currentUserId);
      setIsAddModalOpen(false);
      onNotify?.('success', `Operator "${added.name}" added to Operator Master.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to add operator.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOperator || isEditLocked) return;
    setFormError('');
    if (!operatorName.trim()) {
      setFormError('Operator Name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      await OperatorMasterService.updateOperator(
        selectedOperator.id,
        { name: operatorName, contactNo },
        currentUserId
      );
      setIsEditModalOpen(false);
      onNotify?.('success', `Operator "${operatorName.trim()}" updated successfully.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update operator.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedOperator || isDeleteLocked) return;
    try {
      setIsSubmitting(true);
      await OperatorMasterService.deleteOperator(selectedOperator.id);
      setIsDeleteModalOpen(false);
      onNotify?.('success', `Operator "${selectedOperator.name}" removed from Operator Master.`);
    } catch (err: any) {
      onNotify?.('error', err?.message || 'Failed to remove operator.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h2 className="text-lg font-bold text-[#1F4E79] flex items-center gap-2">
            <UserCog className="w-5 h-5" />
            <span>Operator Master</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Maintain machine operator names and contact numbers for Process Entry dropdown selection.
          </p>
        </div>

        <Button
          onClick={handleOpenAdd}
          size="sm"
          icon={<Plus className="w-4 h-4" />}
          className="bg-black hover:bg-neutral-800 text-white cursor-pointer"
        >
          Add Operator
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search operator name or contact no..."
            className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-black/5 focus:border-black"
          />
        </div>
        <span className="text-[11px] font-semibold text-slate-500">
          Sorted alphabetically (A–Z)
        </span>
      </div>

      <TableMaximizeWrapper
        title="Operator Master"
        badge={
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1F4E79] border border-blue-200">
            {filteredList.length} operator{filteredList.length === 1 ? '' : 's'}
          </span>
        }
      >
        {(isMaximized) => (
          <Card
            className={`overflow-hidden border border-slate-200 shadow-xs flex-1 flex flex-col min-h-0 ${
              isMaximized ? 'rounded-xl' : ''
            }`}
          >
            <div
              data-table-scroll="true"
              className={`overflow-x-auto overflow-y-auto text-xs ${
                isMaximized ? 'flex-1 max-h-none' : 'max-h-[540px]'
              }`}
            >
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] uppercase font-bold text-[11px] tracking-wider border-b-2 border-slate-300">
                  <tr>
                    <th className="py-2.5 px-3 border-r border-slate-200 w-14 text-center">S.No</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">Operator Name</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">Contact No.</th>
                    <th className="py-2.5 px-3 w-44 text-left">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loading ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-slate-500">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-1 text-[#1F4E79]" />
                        Loading operators...
                      </td>
                    </tr>
                  ) : filteredList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-slate-500">
                        No operators found. Click &ldquo;Add Operator&rdquo; to create one.
                      </td>
                    </tr>
                  ) : (
                    filteredList.map((operator, idx) => (
                      <tr key={operator.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-900">
                          {operator.name}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-slate-700 font-mono">
                          {operator.contactNo ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Phone className="w-3 h-3 text-slate-400" />
                              {operator.contactNo}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-left">
                          <div className="flex items-center justify-start gap-2">
                            {!isEditLocked && (
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(operator)}
                                className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                            {!isDeleteLocked && (
                              <button
                                type="button"
                                onClick={() => handleOpenDelete(operator)}
                                className="px-2.5 py-1 rounded-md text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 transition cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <TableTotalsFooter
                  cells={[
                    { colSpan: 3, label: `Total Operators (${filteredList.length})`, isTotal: true },
                    { content: '—', align: 'left' }
                  ]}
                />
              </table>
            </div>
          </Card>
        )}
      </TableMaximizeWrapper>

      {/* ADD OPERATOR MODAL */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title="Add Operator to Master"
        maxWidth="md"
      >
        <form onSubmit={handleAddSubmit} className="space-y-4">
          <Input
            label="Operator Name *"
            placeholder="e.g. Rajesh Kumar"
            value={operatorName}
            onChange={(e) => {
              setOperatorName(e.target.value);
              setFormError('');
            }}
            autoFocus
            required
          />

          <Input
            label="Contact No."
            placeholder="e.g. 9876543210"
            value={contactNo}
            onChange={(e) => {
              setContactNo(e.target.value);
              setFormError('');
            }}
          />

          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setIsAddModalOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={isSubmitting || !operatorName.trim()}
            >
              {isSubmitting ? 'Saving...' : 'Add Operator'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT OPERATOR MODAL */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => !isSubmitting && setIsEditModalOpen(false)}
        title="Edit Operator Details"
        maxWidth="md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <Input
            label="Operator Name *"
            value={operatorName}
            onChange={(e) => {
              setOperatorName(e.target.value);
              setFormError('');
            }}
            autoFocus
            required
          />

          <Input
            label="Contact No."
            placeholder="e.g. 9876543210"
            value={contactNo}
            onChange={(e) => {
              setContactNo(e.target.value);
              setFormError('');
            }}
          />

          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setIsEditModalOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={isSubmitting || !operatorName.trim()}
            >
              {isSubmitting ? 'Updating...' : 'Update Operator'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* DELETE OPERATOR MODAL */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => !isSubmitting && setIsDeleteModalOpen(false)}
        title="Remove Operator"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Are you sure you want to remove operator{' '}
            <strong className="text-slate-900">{selectedOperator?.name}</strong> from Operator Master?
          </p>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsDeleteModalOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              icon={isSubmitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              onClick={handleDeleteConfirm}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
