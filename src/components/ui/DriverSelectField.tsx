import React, { useState, useEffect, useMemo } from 'react';
import { Plus, AlertCircle, UserPlus } from 'lucide-react';
import { DriverMasterEntry } from '../../types/driverMaster';
import { DriverMasterService } from '../../services/driverMasterService';
import { Modal } from './Modal';
import { Button } from './Button';
import { Input } from './Input';

export const DRIVER_OTHERS_VALUE = '__others__';

interface DriverSelectFieldProps {
  value: string;
  onChange: (driverName: string, driverEntry?: DriverMasterEntry | null) => void;
  label?: string;
  required?: boolean;
  optionalTag?: boolean;
  disabled?: boolean;
  placeholder?: string;
  helperText?: string;
  labelClassName?: string;
  selectClassName?: string;
  customInputClassName?: string;
  showAddButton?: boolean;
  currentUserId?: string;
}

export const DriverSelectField: React.FC<DriverSelectFieldProps> = ({
  value,
  onChange,
  label = 'Driver Name',
  required = false,
  optionalTag = false,
  disabled = false,
  placeholder = 'Select Driver...',
  helperText,
  labelClassName,
  selectClassName,
  customInputClassName,
  showAddButton = true,
  currentUserId = 'user'
}) => {
  const [drivers, setDrivers] = useState<DriverMasterEntry[]>(() => DriverMasterService.getCache());
  const [explicitOthers, setExplicitOthers] = useState<boolean>(false);

  // Quick Add Driver Modal state (uses div instead of form to avoid nesting inside parent forms)
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [newDriverName, setNewDriverName] = useState<string>('');
  const [newContactNo, setNewContactNo] = useState<string>('');
  const [addError, setAddError] = useState<string>('');
  const [adding, setAdding] = useState<boolean>(false);

  useEffect(() => {
    const unsubscribe = DriverMasterService.subscribeDrivers((list) => {
      setDrivers(list);
    });
    return () => unsubscribe();
  }, []);

  const sortedDrivers = useMemo(() => {
    return [...drivers].sort((a, b) =>
      (a.name || '').localeCompare(b.name || '', undefined, {
        numeric: true,
        sensitivity: 'base'
      })
    );
  }, [drivers]);

  const matchedMaster = useMemo(() => {
    const trimmed = (value || '').trim().toLowerCase();
    if (!trimmed) return undefined;
    return sortedDrivers.find((d) => d.name.trim().toLowerCase() === trimmed);
  }, [value, sortedDrivers]);

  // If external value matches a master driver, exit "Others" mode automatically
  useEffect(() => {
    if (matchedMaster && explicitOthers) {
      setExplicitOthers(false);
    }
  }, [matchedMaster, explicitOthers]);

  const isOthersActive =
    explicitOthers || (Boolean((value || '').trim()) && !matchedMaster);

  const selectValue = isOthersActive
    ? DRIVER_OTHERS_VALUE
    : matchedMaster
      ? matchedMaster.name
      : '';

  const handleSelectChange = (selected: string) => {
    if (selected === DRIVER_OTHERS_VALUE) {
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

    const found = sortedDrivers.find((d) => d.name === selected) || null;
    onChange(found ? found.name : selected, found);
  };

  const handleOpenAddModal = () => {
    // If user already typed an unlisted driver under "Others", prefill it cleanly
    const prefill = isOthersActive && value.trim() ? value.trim() : '';
    setNewDriverName(prefill);
    setNewContactNo('');
    setAddError('');
    setIsAddModalOpen(true);
  };

  const handleSaveNewDriver = async () => {
    setAddError('');
    const trimmedName = newDriverName.trim();
    if (!trimmedName) {
      setAddError('Driver Name is required.');
      return;
    }

    try {
      setAdding(true);
      const added = await DriverMasterService.addDriver(trimmedName, newContactNo, currentUserId);
      setDrivers((prev) => {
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
      setAddError(err?.message || 'Failed to add driver.');
    } finally {
      setAdding(false);
    }
  };

  const defaultLabelCls = 'block text-xs font-semibold text-slate-700';
  const defaultSelectCls =
    'w-full bg-white border border-slate-200 rounded-lg text-xs p-2.5 focus:outline-none focus:ring-1 focus:ring-[#1F4E79] disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed';
  const defaultCustomInputCls =
    'w-full bg-white border border-slate-200 rounded-lg text-xs p-2.5 focus:outline-none focus:ring-1 focus:ring-[#1F4E79] text-slate-900 disabled:bg-slate-100 disabled:cursor-not-allowed';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className={labelClassName || defaultLabelCls}>
          {label}{' '}
          {optionalTag && <span className="font-normal text-slate-400">(Optional)</span>}
          {required && <span className="text-rose-500">*</span>}
        </label>

        {showAddButton && !disabled && (
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1F4E79] hover:text-slate-900 cursor-pointer shrink-0 transition"
            title="Add new driver to General Settings Driver Master"
          >
            <Plus className="w-3 h-3" />
            <span>Add Driver</span>
          </button>
        )}
      </div>

      <select
        required={required && !isOthersActive}
        disabled={disabled}
        value={selectValue}
        onChange={(e) => handleSelectChange(e.target.value)}
        className={selectClassName || defaultSelectCls}
      >
        <option value="">{placeholder}</option>
        {sortedDrivers.map((drv) => (
          <option key={drv.id} value={drv.name}>
            {drv.contactNo ? `${drv.name} (${drv.contactNo})` : drv.name}
          </option>
        ))}
        <option value={DRIVER_OTHERS_VALUE}>Others</option>
      </select>

      {isOthersActive && (
        <div className="space-y-1">
          <input
            type="text"
            required={required}
            disabled={disabled}
            value={value}
            onChange={(e) => onChange(e.target.value, null)}
            placeholder="Enter other driver name"
            className={customInputClassName || defaultCustomInputCls}
            autoFocus={explicitOthers}
          />
          <p className="text-[11px] text-slate-400">
            Enter other driver name manually, or click &ldquo;+ Add Driver&rdquo; above to save in General Settings.
          </p>
        </div>
      )}

      {!isOthersActive && helperText && (
        <p className="text-[11px] text-slate-400">{helperText}</p>
      )}

      {/* Quick Add Driver Modal (stored in General Settings -> driver_master) */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !adding && setIsAddModalOpen(false)}
        title="Add Driver to General Settings"
        maxWidth="sm"
      >
        <div
          className="space-y-4"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              if (!adding && newDriverName.trim()) {
                handleSaveNewDriver();
              }
            }
          }}
        >
          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-xs text-slate-700 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#1F4E79] shrink-0" />
            <span>Saved in General Settings &gt; Driver Master for all future forms.</span>
          </div>

          <Input
            label="Driver Name *"
            placeholder="e.g. Arun Kumar"
            value={newDriverName}
            onChange={(e) => {
              setNewDriverName(e.target.value);
              setAddError('');
            }}
            autoFocus
          />

          <Input
            label="Contact No."
            placeholder="e.g. 9876543210"
            value={newContactNo}
            onChange={(e) => {
              setNewContactNo(e.target.value);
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
              onClick={handleSaveNewDriver}
              disabled={adding || !newDriverName.trim()}
            >
              {adding ? 'Saving...' : 'Save Driver'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
