import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Search, RefreshCw, MapPin, AlertCircle, Trash2 } from 'lucide-react';
import { DestinationMasterEntry } from '../../../types/destinationMaster';
import { DestinationMasterService } from '../../../services/destinationMasterService';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { Card } from '../../../components/ui/Card';
import { TableMaximizeWrapper, TableTotalsFooter } from '../../../components/ui/TableMaximizeWrapper';
import { useAuth } from '../../../context/AuthContext';

interface DestinationMasterSettingsProps {
  currentUserId: string;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const DestinationMasterSettings: React.FC<DestinationMasterSettingsProps> = ({
  currentUserId,
  onNotify
}) => {
  const { isModuleEditLocked, isModuleDeleteLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('settings');
  const isDeleteLocked = isModuleDeleteLocked('settings');

  const [destinations, setDestinations] = useState<DestinationMasterEntry[]>(() =>
    DestinationMasterService.getCache()
  );
  const [loading, setLoading] = useState<boolean>(
    () => DestinationMasterService.getCache().length === 0
  );
  const [search, setSearch] = useState<string>('');

  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [selectedDestination, setSelectedDestination] = useState<DestinationMasterEntry | null>(null);

  const [placeName, setPlaceName] = useState<string>('');
  const [addressDetails, setAddressDetails] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    const unsubscribe = DestinationMasterService.subscribeDestinations(
      (list) => {
        setDestinations(list);
        setLoading(false);
      },
      (error) => {
        console.error('Dispatch Destination Master subscription error:', error);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = !q
      ? destinations
      : destinations.filter(
          (d) =>
            d.name.toLowerCase().includes(q) ||
            (d.address || '').toLowerCase().includes(q)
        );
    return [...list].sort((a, b) =>
      (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [destinations, search]);

  const handleOpenAdd = () => {
    if (isEditLocked) return;
    setPlaceName('');
    setAddressDetails('');
    setFormError('');
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (entry: DestinationMasterEntry) => {
    if (isEditLocked) return;
    setSelectedDestination(entry);
    setPlaceName(entry.name);
    setAddressDetails(entry.address || '');
    setFormError('');
    setIsEditModalOpen(true);
  };

  const handleOpenDelete = (entry: DestinationMasterEntry) => {
    if (isDeleteLocked) return;
    setSelectedDestination(entry);
    setIsDeleteModalOpen(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!placeName.trim()) {
      setFormError('Destination / Place Name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      const added = await DestinationMasterService.addDestination(
        placeName,
        addressDetails,
        currentUserId
      );
      setIsAddModalOpen(false);
      onNotify?.('success', `Destination "${added.name}" added to General Settings.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to add destination.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDestination || isEditLocked) return;
    setFormError('');
    if (!placeName.trim()) {
      setFormError('Destination / Place Name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      await DestinationMasterService.updateDestination(
        selectedDestination.id,
        { name: placeName, address: addressDetails },
        currentUserId
      );
      setIsEditModalOpen(false);
      onNotify?.('success', `Destination "${placeName.trim()}" updated successfully.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update destination.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedDestination || isDeleteLocked) return;
    try {
      setIsSubmitting(true);
      await DestinationMasterService.deleteDestination(selectedDestination.id);
      setIsDeleteModalOpen(false);
      onNotify?.('success', `Destination "${selectedDestination.name}" removed.`);
    } catch (err: any) {
      onNotify?.('error', err?.message || 'Failed to remove destination.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h2 className="text-lg font-bold text-[#1F4E79] flex items-center gap-2">
            <MapPin className="w-5 h-5" />
            <span>Dispatch Destination Master</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Maintain dispatch destinations and delivery places. Available in alphabetical order across outward dispatch destination dropdowns.
          </p>
        </div>

        {!isEditLocked && (
          <Button
            onClick={handleOpenAdd}
            size="sm"
            icon={<Plus className="w-4 h-4" />}
            className="bg-black hover:bg-neutral-800 text-white cursor-pointer"
          >
            Add Place
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search place name or area details..."
            className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-black/5 focus:border-black"
          />
        </div>
        <span className="text-[11px] font-semibold text-slate-500">
          Sorted alphabetically (A–Z)
        </span>
      </div>

      <TableMaximizeWrapper
        title="Dispatch Destination Master"
        badge={
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1F4E79] border border-blue-200">
            {filteredList.length} place{filteredList.length === 1 ? '' : 's'}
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
                    <th className="py-2.5 px-3 border-r border-slate-200">Place / Destination Name</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">Area / Address Details</th>
                    <th className="py-2.5 px-3 w-44 text-left">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loading ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-slate-500">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-1 text-[#1F4E79]" />
                        Loading dispatch destinations...
                      </td>
                    </tr>
                  ) : filteredList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-slate-500">
                        No dispatch destinations found. Click &ldquo;Add Place&rdquo; to create one.
                      </td>
                    </tr>
                  ) : (
                    filteredList.map((dest, idx) => (
                      <tr key={dest.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-900">
                          {dest.name}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-slate-600">
                          {dest.address ? dest.address : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-left">
                          <div className="flex items-center justify-start gap-2">
                            {!isEditLocked && (
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(dest)}
                                className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                            {!isDeleteLocked && (
                              <button
                                type="button"
                                onClick={() => handleOpenDelete(dest)}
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
                    { colSpan: 3, label: `Total Destinations (${filteredList.length})`, isTotal: true },
                    { content: '—', align: 'left' }
                  ]}
                />
              </table>
            </div>
          </Card>
        )}
      </TableMaximizeWrapper>

      {/* ADD DESTINATION MODAL */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title="Add Dispatch Destination"
        maxWidth="md"
      >
        <form onSubmit={handleAddSubmit} className="space-y-4">
          <Input
            label="Place / Destination Name *"
            placeholder="e.g. Tiruppur, Erode Unit 2, Tambaram - Chennai"
            value={placeName}
            onChange={(e) => {
              setPlaceName(e.target.value);
              setFormError('');
            }}
            autoFocus
            required
          />

          <Input
            label="Area / Address Details (Optional)"
            placeholder="e.g. Avinashi Road Industrial Estate"
            value={addressDetails}
            onChange={(e) => {
              setAddressDetails(e.target.value);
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
              disabled={isSubmitting || !placeName.trim()}
            >
              {isSubmitting ? 'Saving...' : 'Add Place'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT DESTINATION MODAL */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => !isSubmitting && setIsEditModalOpen(false)}
        title="Edit Dispatch Destination"
        maxWidth="md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <Input
            label="Place / Destination Name *"
            value={placeName}
            onChange={(e) => {
              setPlaceName(e.target.value);
              setFormError('');
            }}
            autoFocus
            required
          />

          <Input
            label="Area / Address Details (Optional)"
            placeholder="e.g. Avinashi Road Industrial Estate"
            value={addressDetails}
            onChange={(e) => {
              setAddressDetails(e.target.value);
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
              disabled={isSubmitting || !placeName.trim()}
            >
              {isSubmitting ? 'Updating...' : 'Update Place'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* DELETE DESTINATION MODAL */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => !isSubmitting && setIsDeleteModalOpen(false)}
        title="Remove Dispatch Destination"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Are you sure you want to remove destination{' '}
            <strong className="text-slate-900">{selectedDestination?.name}</strong> from General Settings?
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
