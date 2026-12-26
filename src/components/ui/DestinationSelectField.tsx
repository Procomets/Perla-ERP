import React, { useState, useEffect, useMemo } from 'react';
import { Plus, AlertCircle, MapPin } from 'lucide-react';
import { DestinationMasterEntry } from '../../types/destinationMaster';
import { DestinationMasterService } from '../../services/destinationMasterService';
import { Modal } from './Modal';
import { Button } from './Button';
import { Input } from './Input';

export const DESTINATION_OTHERS_VALUE = '__others__';

interface DestinationSelectFieldProps {
  value: string;
  onChange: (destinationName: string, entry?: DestinationMasterEntry | null) => void;
  label?: string;
  required?: boolean;
  optionalTag?: boolean;
  disabled?: boolean;
  placeholder?: string;
  helperText?: string;
  labelClassName?: string;
  selectClassName?: string;
  customInputClassName?: string;
  addButtonClassName?: string;
  showAddButton?: boolean;
  currentUserId?: string;
}

export const DestinationSelectField: React.FC<DestinationSelectFieldProps> = ({
  value,
  onChange,
  label = 'Dispatch Destination',
  required = false,
  optionalTag = false,
  disabled = false,
  placeholder = 'Select Dispatch Destination...',
  helperText,
  labelClassName,
  selectClassName,
  customInputClassName,
  addButtonClassName,
  showAddButton = true,
  currentUserId = 'user'
}) => {
  const [destinations, setDestinations] = useState<DestinationMasterEntry[]>(() =>
    DestinationMasterService.getCache()
  );
  const [explicitOthers, setExplicitOthers] = useState<boolean>(false);

  // Quick Add Destination Modal state (uses div instead of form to avoid nesting inside parent forms)
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [newPlaceName, setNewPlaceName] = useState<string>('');
  const [newAddress, setNewAddress] = useState<string>('');
  const [addError, setAddError] = useState<string>('');
  const [adding, setAdding] = useState<boolean>(false);

  useEffect(() => {
    const unsubscribe = DestinationMasterService.subscribeDestinations((list) => {
      setDestinations(list);
    });
    return () => unsubscribe();
  }, []);

  const sortedDestinations = useMemo(() => {
    return [...destinations].sort((a, b) =>
      (a.name || '').localeCompare(b.name || '', undefined, {
        numeric: true,
        sensitivity: 'base'
      })
    );
  }, [destinations]);

  const matchedMaster = useMemo(() => {
    const trimmed = (value || '').trim().toLowerCase();
    if (!trimmed) return undefined;
    return sortedDestinations.find((d) => d.name.trim().toLowerCase() === trimmed);
  }, [value, sortedDestinations]);

  const isOthersActive =
    !matchedMaster && (explicitOthers || Boolean((value || '').trim()));

  const selectValue = isOthersActive
    ? DESTINATION_OTHERS_VALUE
    : matchedMaster
      ? matchedMaster.name
      : '';

  const handleSelectChange = (selected: string) => {
    if (selected === DESTINATION_OTHERS_VALUE) {
      setExplicitOthers(true);
      if (matchedMaster || !value) {
        onChange('', null);
      }
      return;
    }

    setExplicitOthers(false);
    if (!selected) {
      onChange('', null);
      return;
    }

    const found = sortedDestinations.find((d) => d.name === selected) || null;
    onChange(found ? found.name : selected, found);
  };

  const handleOpenAddModal = () => {
    const prefill = isOthersActive && value.trim() ? value.trim() : '';
    setNewPlaceName(prefill);
    setNewAddress('');
    setAddError('');
    setIsAddModalOpen(true);
  };

  const handleSaveNewDestination = async () => {
    setAddError('');
    const trimmedName = newPlaceName.trim();
    if (!trimmedName) {
      setAddError('Place / Destination Name is required.');
      return;
    }

    try {
      setAdding(true);
      const added = await DestinationMasterService.addDestination(
        trimmedName,
        newAddress,
        currentUserId
      );
      setDestinations((prev) => {
        const exists = prev.some((d) => d.id === added.id);
        const next = exists ? prev : [...prev, added];
        return [...next].sort((a, b) =>
          (a.name || '').localeCompare(b.name || '', undefined, {
            numeric: true,
            sensitivity: 'base'
          })
        );
      });
      setExplicitOthers(false);
      onChange(added.name, added);
      setIsAddModalOpen(false);
    } catch (err: any) {
      setAddError(err?.message || 'Failed to add destination.');
    } finally {
      setAdding(false);
    }
  };

  const defaultLabelCls = 'block text-xs font-semibold text-slate-700';
  const defaultSelectCls =
    'flex-1 min-w-0 bg-white border border-slate-200 rounded-lg text-xs p-2.5 focus:outline-none focus:ring-1 focus:ring-[#1F4E79] disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed';
  const defaultAddBtnCls =
    'inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 text-xs font-bold text-[#1F4E79] transition cursor-pointer shrink-0 whitespace-nowrap';
  const defaultCustomInputCls =
    'w-full bg-white border border-slate-200 rounded-lg text-xs p-2.5 focus:outline-none focus:ring-1 focus:ring-[#1F4E79] text-slate-900 disabled:bg-slate-100 disabled:cursor-not-allowed';

  return (
    <div className="space-y-1.5">
      <label className={labelClassName || defaultLabelCls}>
        {label}{' '}
        {optionalTag && <span className="font-normal text-slate-400">(Optional)</span>}
        {required && <span className="text-rose-500">*</span>}
      </label>

      <div className="flex items-center gap-2">
        <select
          required={required && !isOthersActive}
          disabled={disabled}
          value={selectValue}
          onChange={(e) => handleSelectChange(e.target.value)}
          className={selectClassName ? `${selectClassName} flex-1 min-w-0` : defaultSelectCls}
        >
          <option value="">{placeholder}</option>
          {sortedDestinations.map((dst) => (
            <option key={dst.id} value={dst.name}>
              {dst.address ? `${dst.name} (${dst.address})` : dst.name}
            </option>
          ))}
          <option value={DESTINATION_OTHERS_VALUE}>Others (Enter Manually)</option>
        </select>

        {showAddButton && !disabled && (
          <button
            type="button"
            onClick={handleOpenAddModal}
            className={addButtonClassName || defaultAddBtnCls}
            title="Add new place to General Settings Dispatch Destination Master"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        )}
      </div>

      {isOthersActive && (
        <div className="space-y-1 pt-0.5">
          <input
            type="text"
            required={required}
            disabled={disabled}
            value={value}
            onChange={(e) => onChange(e.target.value, null)}
            placeholder="Enter dispatch destination..."
            className={customInputClassName || defaultCustomInputCls}
            autoFocus={explicitOthers}
          />
          <p className="text-[11px] text-slate-400">
            Enter custom destination manually, or click &ldquo;+ Add&rdquo; to save it in General Settings.
          </p>
        </div>
      )}

      {!isOthersActive && helperText && (
        <p className="text-[11px] text-slate-400">{helperText}</p>
      )}

      {/* Quick Add Dispatch Destination Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !adding && setIsAddModalOpen(false)}
        title="Add Dispatch Destination"
        maxWidth="sm"
      >
        <div
          className="space-y-4"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              if (!adding && newPlaceName.trim()) {
                handleSaveNewDestination();
              }
            }
          }}
        >
          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-xs text-slate-700 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#1F4E79] shrink-0" />
            <span>Saved in General Settings &gt; Dispatch Destinations for future outward forms.</span>
          </div>

          <Input
            label="Place / Destination Name *"
            placeholder="e.g. Tiruppur, Erode Unit 2, Tambaram - Chennai"
            value={newPlaceName}
            onChange={(e) => {
              setNewPlaceName(e.target.value);
              setAddError('');
            }}
            autoFocus
          />

          <Input
            label="Area / Address Details (Optional)"
            placeholder="e.g. Avinashi Road Industrial Estate"
            value={newAddress}
            onChange={(e) => {
              setNewAddress(e.target.value);
              setAddError('');
            }}
          />

          {addError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{addError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAddModalOpen(false)}
              disabled={adding}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleSaveNewDestination}
              disabled={adding || !newPlaceName.trim()}
            >
              {adding ? 'Saving...' : 'Save Place'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
