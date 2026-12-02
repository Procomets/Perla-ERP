import React, { useState } from 'react';
import { Menu, Lock, Unlock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AccessLockModal } from './AccessLockModal';
import { AccessLockService } from '../../services/accessLockService';

interface HeaderProps {
  title: string;
  subtitle?: string;
  onToggleMobileMenu?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ title, subtitle, onToggleMobileMenu }) => {
  const { user, isAdmin, accessLocks } = useAuth();
  const [isLockModalOpen, setIsLockModalOpen] = useState(false);

  const { editLockedCount, deleteLockedCount, totalLockedModules } =
    AccessLockService.getLockedCounts(accessLocks);
  const anyLocked = totalLockedModules > 0;
  const lockTooltip = anyLocked
    ? `First-Preference Lock Active: ${editLockedCount} module(s) edit-locked, ${deleteLockedCount} module(s) delete-locked`
    : 'Module Access Lock Settings (Admin Only)';

  return (
    <header className="h-16 bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 shrink-0">
      <div className="flex items-center gap-3 sm:gap-6 flex-1 min-w-0">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight truncate">{title}</h2>
          {/* {subtitle && <p className="text-xs text-slate-500 truncate">{subtitle}</p>} */}
        </div>
      </div>

      <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
        {/* Admin-Only Global Access Lock Button */}
        {isAdmin && (
          <button
            type="button"
            onClick={() => setIsLockModalOpen(true)}
            title={lockTooltip}
            aria-label={lockTooltip}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer shadow-2xs ${
              anyLocked
                ? 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {anyLocked ? <Lock className="w-3.5 h-3.5 shrink-0" /> : <Unlock className="w-3.5 h-3.5 shrink-0" />}
            <span className="hidden md:inline">
              {anyLocked ? `Locks Active (${totalLockedModules})` : 'Access Lock'}
            </span>
          </button>
        )}

        {/* User Info */}
        <div className="flex items-center space-x-2.5 sm:space-x-3 cursor-pointer hover:bg-slate-50 p-1.5 rounded-xl transition-colors">
          <div className="hidden sm:block text-right">
            <div className="text-[13px] font-bold text-slate-900 leading-none">{user?.displayName || 'Johan'}</div>
            <div className="text-[11px] text-slate-500 leading-none mt-1">{user?.role || 'Admin'}</div>
          </div>
          <div className="w-8 h-8 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center text-xs border border-slate-200 shadow-sm shrink-0">
            {user?.displayName ? user.displayName.charAt(0) : 'J'}
          </div>
        </div>
      </div>

      {isAdmin && (
        <AccessLockModal
          isOpen={isLockModalOpen}
          onClose={() => setIsLockModalOpen(false)}
        />
      )}
    </header>
  );
};
