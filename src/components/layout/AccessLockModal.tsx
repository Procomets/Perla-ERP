import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Modal } from '../ui/Modal';
import { useAuth } from '../../context/AuthContext';
import {
  AccessLockService,
  LOCKABLE_MODULES,
  ModuleLocksMap,
  createEmptyModuleLocks
} from '../../services/accessLockService';
import {
  Lock,
  Unlock,
  KeyRound,
  Eye,
  EyeOff,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  Edit3,
  Trash2,
  ArrowLeft,
  Search
} from 'lucide-react';

interface AccessLockModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ModalMode = 'setup' | 'verify' | 'forgot' | 'controls';

export const AccessLockModal: React.FC<AccessLockModalProps> = ({ isOpen, onClose }) => {
  const { user, isDemoMode, accessLocks } = useAuth();
  const hasPassword = Boolean(accessLocks.passwordHash);

  const [mode, setMode] = useState<ModalMode>(hasPassword ? 'verify' : 'setup');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [currentOrRecoveryInput, setCurrentOrRecoveryInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmNewPasswordInput, setConfirmNewPasswordInput] = useState('');

  const [showPass, setShowPass] = useState(false);
  const [moduleLocksDraft, setModuleLocksDraft] = useState<ModuleLocksMap>(() =>
    accessLocks.moduleLocks || createEmptyModuleLocks()
  );
  const [moduleSearch, setModuleSearch] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const cloneLocks = (source?: ModuleLocksMap): ModuleLocksMap => {
    const next = createEmptyModuleLocks(false, false);
    if (source) {
      for (const mod of LOCKABLE_MODULES) {
        if (source[mod.id]) {
          next[mod.id] = {
            lockEdit: Boolean(source[mod.id].lockEdit),
            lockDelete: Boolean(source[mod.id].lockDelete)
          };
        }
      }
    }
    return next;
  };

  const latestAccessLocksRef = useRef(accessLocks);
  latestAccessLocksRef.current = accessLocks;

  useEffect(() => {
    if (isOpen) {
      const current = latestAccessLocksRef.current;
      setMode(current.passwordHash ? 'verify' : 'setup');
      setModuleLocksDraft(cloneLocks(current.moduleLocks));
      setModuleSearch('');
      setPasswordInput('');
      setConfirmInput('');
      setCurrentOrRecoveryInput('');
      setNewPasswordInput('');
      setConfirmNewPasswordInput('');
      setShowPass(false);
      setError(null);
      setSuccessMsg(null);
    }
  }, [isOpen]);

  const authUser = {
    uid: user?.uid || 'admin',
    displayName: user?.displayName || 'Admin',
    email: user?.email || ''
  };

  const handleSetupPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (passwordInput.trim().length < 4) {
      setError('Password must be at least 4 characters long.');
      return;
    }
    if (passwordInput !== confirmInput) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await AccessLockService.savePassword(passwordInput, authUser, isDemoMode);
      setPasswordInput('');
      setConfirmInput('');
      setModuleLocksDraft(cloneLocks(updated.moduleLocks));
      setSuccessMsg('Lock password created and stored securely.');
      setMode('controls');
    } catch (err: any) {
      setError(err?.message || 'Failed to save lock password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!passwordInput) {
      setError('Please enter your lock password.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await AccessLockService.verifyPassword(passwordInput, isDemoMode);
      if (!ok) {
        setError('Incorrect lock password.');
        return;
      }
      const latest = AccessLockService.getCache();
      setPasswordInput('');
      setModuleLocksDraft(cloneLocks(latest.moduleLocks));
      setMode('controls');
    } catch (err: any) {
      setError(err?.message || 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!currentOrRecoveryInput) {
      setError('Please enter your current or recovery password.');
      return;
    }
    if (newPasswordInput.trim().length < 4) {
      setError('New password must be at least 4 characters long.');
      return;
    }
    if (newPasswordInput !== confirmNewPasswordInput) {
      setError('New passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await AccessLockService.resetPassword(
        currentOrRecoveryInput,
        newPasswordInput,
        authUser,
        isDemoMode
      );
      setCurrentOrRecoveryInput('');
      setNewPasswordInput('');
      setConfirmNewPasswordInput('');
      setModuleLocksDraft(cloneLocks(updated.moduleLocks));
      setSuccessMsg('Password updated & hashed successfully.');
      setMode('controls');
    } catch (err: any) {
      setError(err?.message || 'Failed to reset lock password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleModuleLock = (moduleId: string, field: 'lockEdit' | 'lockDelete') => {
    setModuleLocksDraft((prev) => {
      const current = prev[moduleId] || { lockEdit: false, lockDelete: false };
      return {
        ...prev,
        [moduleId]: {
          ...current,
          [field]: !current[field]
        }
      };
    });
  };

  const handleBulkToggle = (action: 'unlock_all' | 'lock_all_edit' | 'lock_all_delete') => {
    setModuleLocksDraft((prev) => {
      const next: ModuleLocksMap = {};
      for (const mod of LOCKABLE_MODULES) {
        const cur = prev[mod.id] || { lockEdit: false, lockDelete: false };
        if (action === 'unlock_all') {
          next[mod.id] = { lockEdit: false, lockDelete: false };
        } else if (action === 'lock_all_edit') {
          next[mod.id] = { ...cur, lockEdit: true };
        } else {
          next[mod.id] = { ...cur, lockDelete: true };
        }
      }
      return next;
    });
  };

  const draftCounts = useMemo(() => {
    let editCount = 0;
    let deleteCount = 0;
    for (const mod of LOCKABLE_MODULES) {
      const entry = moduleLocksDraft[mod.id];
      if (entry?.lockEdit) editCount++;
      if (entry?.lockDelete) deleteCount++;
    }
    return { editCount, deleteCount };
  }, [moduleLocksDraft]);

  const groupedModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    const filtered = q
      ? LOCKABLE_MODULES.filter(
          (m) =>
            m.label.toLowerCase().includes(q) ||
            m.category.toLowerCase().includes(q) ||
            m.id.toLowerCase().includes(q)
        )
      : LOCKABLE_MODULES;

    const groups: Array<{ category: string; modules: typeof LOCKABLE_MODULES }> = [];
    const byCat = new Map<string, typeof LOCKABLE_MODULES>();
    for (const mod of filtered) {
      const list = byCat.get(mod.category) || [];
      list.push(mod);
      byCat.set(mod.category, list);
    }
    byCat.forEach((modules, category) => groups.push({ category, modules }));
    return groups;
  }, [moduleSearch]);

  const handleSaveLocks = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      await AccessLockService.updateLocks(moduleLocksDraft, authUser, isDemoMode);
      setSuccessMsg('Per-module Edit & Delete locks saved and applied with first preference.');
      setTimeout(() => {
        onClose();
      }, 650);
    } catch (err: any) {
      setError(err?.message || 'Failed to update access lock settings.');
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle =
    mode === 'setup'
      ? 'Set Admin Access Lock Password'
      : mode === 'forgot'
        ? 'Forgot / Reset Lock Password'
        : mode === 'controls'
          ? 'Per-Module Edit & Delete Lock Controls'
          : 'Unlock Admin Access Settings';

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={modalTitle}
      maxWidth={mode === 'controls' ? '2xl' : 'md'}
    >
      <div className="space-y-4 text-xs">
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center gap-2 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* 1. SETUP INITIAL PASSWORD */}
        {mode === 'setup' && (
          <form onSubmit={handleSetupPassword} className="space-y-4">
            <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl text-slate-700 space-y-1">
              <div className="font-bold text-[#1F4E79] flex items-center gap-1.5">
                <KeyRound className="w-4 h-4" />
                <span>Create Admin Access Lock Password</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                This password protects Edit &amp; Delete module lock controls. It is stored hashed in General Settings along with its recovery record.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                New Lock Password <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Minimum 4 characters"
                  required
                  autoFocus
                  className="w-full h-10 pl-3.5 pr-10 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Confirm Lock Password <span className="text-rose-500">*</span>
              </label>
              <input
                type={showPass ? 'text' : 'password'}
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder="Re-enter password"
                required
                className="w-full h-10 px-3.5 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Password & Continue'}
              </button>
            </div>
          </form>
        )}

        {/* 2. VERIFY PASSWORD */}
        {mode === 'verify' && (
          <form onSubmit={handleVerifyPassword} className="space-y-4">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 space-y-1">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-[#1F4E79]" />
                <span>Admin Verification Required</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Enter your lock password to configure Edit &amp; Delete access across all ERP modules.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Lock Password <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    setMode('forgot');
                  }}
                  className="text-[11px] font-semibold text-[#1F4E79] hover:underline cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter access lock password"
                  required
                  autoFocus
                  className="w-full h-10 pl-3.5 pr-10 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Verifying...' : 'Verify & Open Controls'}
              </button>
            </div>
          </form>
        )}

        {/* 3. FORGOT / RESET PASSWORD */}
        {mode === 'forgot' && (
          <form onSubmit={handleForgotResetPassword} className="space-y-4">
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-amber-700" />
                <span>Reset Lock Password</span>
              </div>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                Enter your stored recovery / current password to verify against the hashed password in General Settings, then enter your new password.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Recovery / Current Password <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={currentOrRecoveryInput}
                  onChange={(e) => setCurrentOrRecoveryInput(e.target.value)}
                  placeholder="Enter recovery or current password"
                  required
                  autoFocus
                  className="w-full h-10 pl-3.5 pr-10 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  New Password <span className="text-rose-500">*</span>
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Min 4 chars"
                  required
                  className="w-full h-10 px-3.5 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Confirm New Password <span className="text-rose-500">*</span>
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  value={confirmNewPasswordInput}
                  onChange={(e) => setConfirmNewPasswordInput(e.target.value)}
                  placeholder="Confirm new password"
                  required
                  className="w-full h-10 px-3.5 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('verify');
                }}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Updating...' : 'Update & Hash Password'}
              </button>
            </div>
          </form>
        )}

        {/* 4. ACCESS LOCK CONTROLS (INDIVIDUAL MODULE CONTROLS) */}
        {mode === 'controls' && (
          <form onSubmit={handleSaveLocks} className="space-y-3.5">
            <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-slate-700 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-[#1F4E79] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold text-[#1F4E79]">First-Preference Individual Module Lock</div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Lock Edit or Delete access individually per module below. Locked actions take first preference and override all role and admin permissions for that module.
                </p>
              </div>
            </div>

            {/* Search & Quick Actions Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={moduleSearch}
                  onChange={(e) => setModuleSearch(e.target.value)}
                  placeholder="Search module name or category..."
                  className="w-full h-9 pl-8 pr-3 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:border-[#1F4E79]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleBulkToggle('unlock_all')}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold transition cursor-pointer"
                >
                  Unlock All
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkToggle('lock_all_edit')}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold transition cursor-pointer"
                >
                  Lock All Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkToggle('lock_all_delete')}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition cursor-pointer"
                >
                  Lock All Delete
                </button>
              </div>
            </div>

            {/* Summary Strip */}
            <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
              <span>
                Showing <strong className="text-slate-900">{LOCKABLE_MODULES.length}</strong> modules
              </span>
              <div className="flex items-center gap-3 font-bold">
                <span className={draftCounts.editCount > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                  Edit Locked: {draftCounts.editCount}
                </span>
                <span className="text-slate-300">•</span>
                <span className={draftCounts.deleteCount > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                  Delete Locked: {draftCounts.deleteCount}
                </span>
              </div>
            </div>

            {/* Categorized Per-Module Edit & Delete Controls */}
            <div className="max-h-[48vh] overflow-y-auto pr-1 space-y-3">
              {groupedModules.length === 0 ? (
                <div className="p-8 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  No modules match &ldquo;{moduleSearch}&rdquo;.
                </div>
              ) : (
                groupedModules.map((group) => (
                  <div key={group.category} className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                    <div className="px-3.5 py-2 bg-slate-100/90 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                        {group.category}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {group.modules.length} {group.modules.length === 1 ? 'module' : 'modules'}
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {group.modules.map((mod) => {
                        const state = moduleLocksDraft[mod.id] || { lockEdit: false, lockDelete: false };
                        return (
                          <div
                            key={mod.id}
                            className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/60 transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-slate-900 text-xs truncate">{mod.label}</div>
                              <div className="text-[11px] text-slate-500 truncate">{mod.description}</div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {/* Individual Edit Control */}
                              <button
                                type="button"
                                onClick={() => handleToggleModuleLock(mod.id, 'lockEdit')}
                                className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer min-w-[106px] justify-center ${
                                  state.lockEdit
                                    ? 'bg-rose-600 text-white border-rose-600 shadow-2xs hover:bg-rose-700'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                }`}
                                title={`Toggle Edit lock for ${mod.label}`}
                              >
                                <Edit3 className="w-3 h-3 shrink-0" />
                                <span>{state.lockEdit ? 'Edit Locked' : 'Edit Open'}</span>
                              </button>

                              {/* Individual Delete Control */}
                              <button
                                type="button"
                                onClick={() => handleToggleModuleLock(mod.id, 'lockDelete')}
                                className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer min-w-[114px] justify-center ${
                                  state.lockDelete
                                    ? 'bg-rose-600 text-white border-rose-600 shadow-2xs hover:bg-rose-700'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                }`}
                                title={`Toggle Delete lock for ${mod.label}`}
                              >
                                <Trash2 className="w-3 h-3 shrink-0" />
                                <span>{state.lockDelete ? 'Delete Locked' : 'Delete Open'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setSuccessMsg(null);
                  setMode('forgot');
                }}
                className="text-[11px] font-semibold text-[#1F4E79] hover:underline text-left cursor-pointer"
              >
                Change / Forgot Lock Password?
              </button>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Apply Lock Settings'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
