import React, { useState, useEffect } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  Package,
  AlertCircle
} from 'lucide-react';
import { PoItemMasterEntry } from '../../../types/poItemMaster';
import { PoItemMasterService } from '../../../services/poItemMasterService';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { Card } from '../../../components/ui/Card';
import { TableMaximizeWrapper, TableTotalsFooter } from '../../../components/ui/TableMaximizeWrapper';
import { useAuth } from '../../../context/AuthContext';

interface PoItemMasterSettingsProps {
  currentUserId: string;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const PoItemMasterSettings: React.FC<PoItemMasterSettingsProps> = ({
  currentUserId,
  onNotify
}) => {
  const { isModuleEditLocked, isModuleDeleteLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('settings');
  const isDeleteLocked = isModuleDeleteLocked('settings');
  const [items, setItems] = useState<PoItemMasterEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [selectedItem, setSelectedItem] = useState<PoItemMasterEntry | null>(null);

  const [itemName, setItemName] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = PoItemMasterService.subscribePoItems(
      (list) => {
        setItems(list);
        setLoading(false);
      },
      (error) => {
        console.error('Item for PO subscription error:', error);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const filteredList = items.filter((item) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      (item.description || '').toLowerCase().includes(q);

    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && item.isActive) ||
      (statusFilter === 'inactive' && !item.isActive);

    return matchesSearch && matchesStatus;
  });

  const handleOpenAdd = () => {
    setItemName('');
    setDescription('');
    setFormError('');
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (item: PoItemMasterEntry) => {
    setSelectedItem(item);
    setItemName(item.name);
    setDescription(item.description || '');
    setFormError('');
    setIsEditModalOpen(true);
  };

  const handleOpenDelete = (item: PoItemMasterEntry) => {
    setSelectedItem(item);
    setIsDeleteModalOpen(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!itemName.trim()) {
      setFormError('Item Name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      const added = await PoItemMasterService.addPoItem(itemName, description, currentUserId);
      setIsAddModalOpen(false);
      onNotify?.('success', `Item "${added.name}" added to Item for PO master.`);
    } catch (err: any) {
      setFormError(err.message || 'Failed to add item.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    setFormError('');
    if (!itemName.trim()) {
      setFormError('Item Name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      await PoItemMasterService.updatePoItem(
        selectedItem.id,
        { name: itemName, description },
        currentUserId
      );
      setIsEditModalOpen(false);
      onNotify?.('success', `Item "${itemName.trim()}" updated successfully.`);
    } catch (err: any) {
      setFormError(err.message || 'Failed to update item.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (item: PoItemMasterEntry) => {
    try {
      await PoItemMasterService.updatePoItem(
        item.id,
        { isActive: !item.isActive },
        currentUserId
      );
      onNotify?.('info', `"${item.name}" marked as ${!item.isActive ? 'Active' : 'Inactive'}.`);
    } catch (err: any) {
      onNotify?.('error', err.message || 'Failed to update status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!selectedItem) return;
    try {
      setIsSubmitting(true);
      await PoItemMasterService.deletePoItem(selectedItem.id);
      setIsDeleteModalOpen(false);
      onNotify?.('success', `Item "${selectedItem.name}" removed from Item for PO master.`);
    } catch (err: any) {
      onNotify?.('error', err.message || 'Failed to delete item.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h2 className="text-lg font-bold text-[#1F4E79] flex items-center gap-2">
            <Package className="w-5 h-5" />
            <span>Item for PO</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage item names / garment descriptions available in Purchase Order Entry dropdowns.
          </p>
        </div>

        <Button
          onClick={handleOpenAdd}
          size="sm"
          icon={<Plus className="w-4 h-4" />}
          className="bg-black hover:bg-neutral-800 text-white cursor-pointer"
        >
          Add Item
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PO item name or description..."
            className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-black/5 focus:border-black"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-hidden"
        >
          <option value="all">All Status</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      <TableMaximizeWrapper
        title="Item for PO"
        badge={
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1F4E79] border border-blue-200">
            {filteredList.length} item{filteredList.length === 1 ? '' : 's'}
          </span>
        }
      >
        {(isMaximized) => (
          <Card className={`overflow-hidden border border-slate-200 shadow-xs flex-1 flex flex-col min-h-0 ${isMaximized ? 'rounded-xl' : ''}`}>
            <div
              data-table-scroll="true"
              className={`overflow-x-auto overflow-y-auto text-xs ${isMaximized ? 'flex-1 max-h-none' : 'max-h-[540px]'}`}
            >
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] uppercase font-bold text-[11px] tracking-wider border-b-2 border-slate-300">
                  <tr>
                    <th className="py-2.5 px-3 border-r border-slate-200 w-14 text-center">S.No</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">Item Name</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">Description</th>
                    <th className="py-2.5 px-3 border-r border-slate-200 w-28 text-center">Status</th>
                    <th className="py-2.5 px-3 w-48 text-left">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-500">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-1 text-[#1F4E79]" />
                        Loading PO items...
                      </td>
                    </tr>
                  ) : filteredList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-500">
                        No items found. Click "Add Item" to create one.
                      </td>
                    </tr>
                  ) : (
                    filteredList.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-900">
                          {item.name}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-slate-600">
                          {item.description || '—'}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              item.isActive
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {item.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-left whitespace-nowrap">
                          <div className="flex items-center justify-start gap-2">
                            {!isEditLocked && (
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                className="px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                            {!isEditLocked && (
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(item)}
                                className="px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                {item.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                            {!isDeleteLocked && (
                              <button
                                type="button"
                                onClick={() => handleOpenDelete(item)}
                                className="px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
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
                {filteredList.length > 0 && (
                  <TableTotalsFooter
                    cells={[
                      { colSpan: 5, label: `Total: ${filteredList.length} Item(s) for PO`, isTotal: true }
                    ]}
                  />
                )}
              </table>
            </div>
          </Card>
        )}
      </TableMaximizeWrapper>

      {/* Add Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title="Add Item for PO"
        maxWidth="sm"
      >
        <form onSubmit={handleAddSubmit} className="space-y-4">
          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Item Name <span className="text-rose-500">*</span>
            </label>
            <Input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Men's Denim Shirt"
              autoFocus
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Description (Optional)
            </label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description or notes"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsAddModalOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={isSubmitting}>
              Save Item
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => !isSubmitting && setIsEditModalOpen(false)}
        title="Edit Item for PO"
        maxWidth="sm"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Item Name <span className="text-rose-500">*</span>
            </label>
            <Input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              autoFocus
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Description (Optional)
            </label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsEditModalOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={isSubmitting}>
              Update Item
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => !isSubmitting && setIsDeleteModalOpen(false)}
        title="Delete Item for PO"
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-700">
            Are you sure you want to remove <strong>{selectedItem?.name}</strong> from Item for PO master?
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsDeleteModalOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="button" variant="danger" size="sm" onClick={handleConfirmDelete} loading={isSubmitting}>
              Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
