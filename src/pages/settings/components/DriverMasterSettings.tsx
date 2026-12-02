import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Search, RefreshCw, UserCheck, Phone, AlertCircle, Trash2 } from 'lucide-react';
import { DriverMasterEntry } from '../../../types/driverMaster';
import { DriverMasterService } from '../../../services/driverMasterService';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { Card } from '../../../components/ui/Card';
import { TableMaximizeWrapper, TableTotalsFooter } from '../../../components/ui/TableMaximizeWrapper';
import { useAuth } from '../../../context/AuthContext';

interface DriverMasterSettingsProps {
  currentUserId: string;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const DriverMasterSettings: React.FC<DriverMasterSettingsProps> = ({
  currentUserId,
  onNotify
}) => {
  const { isModuleEditLocked, isModuleDeleteLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('settings');
  const isDeleteLocked = isModuleDeleteLocked('settings');

  const [drivers, setDrivers] = useState<DriverMasterEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');

  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [selectedDriver, setSelectedDriver] = useState<DriverMasterEntry | null>(null);

  const [driverName, setDriverName] = useState<string>('');
  const [contactNo, setContactNo] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = DriverMasterService.subscribeDrivers(
      (list) => {
        setDrivers(list);
        setLoading(false);
      },
      (error) => {
        console.error('Driver Master subscription error:', error);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = !q
      ? drivers
      : drivers.filter(
          (d) =>
            d.name.toLowerCase().includes(q) ||
            (d.contactNo || '').toLowerCase().includes(q)
        );
    return [...list].sort((a, b) =>
      (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [drivers, search]);

  const handleOpenAdd = () => {
    setDriverName('');
    setContactNo('');
    setFormError('');
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (driver: DriverMasterEntry) => {
    if (isEditLocked) return;
    setSelectedDriver(driver);
    setDriverName(driver.name);
    setContactNo(driver.contactNo || '');
    setFormError('');
    setIsEditModalOpen(true);
  };

  const handleOpenDelete = (driver: DriverMasterEntry) => {
    if (isDeleteLocked) return;
    setSelectedDriver(driver);
    setIsDeleteModalOpen(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!driverName.trim()) {
      setFormError('Driver Name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      const added = await DriverMasterService.addDriver(driverName, contactNo, currentUserId);
      setIsAddModalOpen(false);
      onNotify?.('success', `Driver "${added.name}" added to Driver Master.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to add driver.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDriver || isEditLocked) return;
    setFormError('');
    if (!driverName.trim()) {
      setFormError('Driver Name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      await DriverMasterService.updateDriver(
        selectedDriver.id,
        { name: driverName, contactNo },
        currentUserId
      );
      setIsEditModalOpen(false);
      onNotify?.('success', `Driver "${driverName.trim()}" updated successfully.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update driver.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedDriver || isDeleteLocked) return;
    try {
      setIsSubmitting(true);
      await DriverMasterService.deleteDriver(selectedDriver.id);
      setIsDeleteModalOpen(false);
      onNotify?.('success', `Driver "${selectedDriver.name}" removed from Driver Master.`);
    } catch (err: any) {
      onNotify?.('error', err?.message || 'Failed to remove driver.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h2 className="text-lg font-bold text-[#1F4E79] flex items-center gap-2">
            <UserCheck className="w-5 h-5" />
            <span>Driver Master</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Maintain driver names and contact numbers. Available in alphabetical order across all driver selection dropdowns.
          </p>
        </div>

        <Button
          onClick={handleOpenAdd}
          size="sm"
          icon={<Plus className="w-4 h-4" />}
          className="bg-black hover:bg-neutral-800 text-white cursor-pointer"
        >
          Add Driver
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search driver name or contact no..."
            className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-black/5 focus:border-black"
          />
        </div>
        <span className="text-[11px] font-semibold text-slate-500">
          Sorted alphabetically (A–Z)
        </span>
      </div>

      <TableMaximizeWrapper
        title="Driver Master"
        badge={
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1F4E79] border border-blue-200">
            {filteredList.length} driver{filteredList.length === 1 ? '' : 's'}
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
                    <th className="py-2.5 px-3 border-r border-slate-200">Driver Name</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">Contact No.</th>
                    <th className="py-2.5 px-3 w-44 text-left">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loading ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-slate-500">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-1 text-[#1F4E79]" />
                        Loading drivers...
                      </td>
                    </tr>
                  ) : filteredList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-slate-500">
                        No drivers found. Click &ldquo;Add Driver&rdquo; to create one.
                      </td>
                    </tr>
                  ) : (
                    filteredList.map((driver, idx) => (
                      <tr key={driver.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-900">
                          {driver.name}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-slate-700 font-mono">
                          {driver.contactNo ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Phone className="w-3 h-3 text-slate-400" />
                              {driver.contactNo}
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
                                onClick={() => handleOpenEdit(driver)}
                                className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                            {!isDeleteLocked && (
                              <button
                                type="button"
                                onClick={() => handleOpenDelete(driver)}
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
                    { colSpan: 3, label: `Total Drivers (${filteredList.length})`, isTotal: true },
                    { content: '—', align: 'left' }
                  ]}
                />
              </table>
            </div>
          </Card>
        )}
      </TableMaximizeWrapper>

      {/* ADD DRIVER MODAL */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title="Add Driver to Master"
        maxWidth="md"
      >
        <form onSubmit={handleAddSubmit} className="space-y-4">
          <Input
            label="Driver Name *"
            placeholder="e.g. Arun Kumar"
            value={driverName}
            onChange={(e) => {
              setDriverName(e.target.value);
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
              disabled={isSubmitting || !driverName.trim()}
            >
              {isSubmitting ? 'Saving...' : 'Add Driver'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT DRIVER MODAL */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => !isSubmitting && setIsEditModalOpen(false)}
        title="Edit Driver Details"
        maxWidth="md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <Input
            label="Driver Name *"
            value={driverName}
            onChange={(e) => {
              setDriverName(e.target.value);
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
              disabled={isSubmitting || !driverName.trim()}
            >
              {isSubmitting ? 'Updating...' : 'Update Driver'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* DELETE DRIVER MODAL */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => !isSubmitting && setIsDeleteModalOpen(false)}
        title="Remove Driver"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Are you sure you want to remove driver{' '}
            <strong className="text-slate-900">{selectedDriver?.name}</strong> from Driver Master?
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
