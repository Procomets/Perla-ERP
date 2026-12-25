import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  FileText,
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
  Receipt,
  FlaskConical,
  Beaker,
  Flame,
  Warehouse,
  ShoppingBag,
  Users,
  Banknote,
  Zap,
  Truck,
  Building2,
  Package,
  LogOut,
  Shirt,
  UserCheck,
  Settings,
  ChevronLeft,
  ChevronRight,
  X,
  Wallet
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { preloadModuleChunk, preloadFrequentErpChunks } from '../../utils/modulePreloader';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface SidebarProps {
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  onGoToLogin: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  onGoToLogin,
  isMobileOpen = false,
  onCloseMobile
}) => {
  const { user, designation, isAdmin, canView, logout } = useAuth();

  useEffect(() => {
    preloadFrequentErpChunks();
  }, []);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('perla_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('perla_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const navCategories = [
    [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> }
    ],
    [
      { id: 'po', label: 'Purchase Orders', icon: <FileText className="w-4 h-4" /> },
      { id: 'inward', label: 'Inward Receipts', icon: <ArrowDownLeft className="w-4 h-4" /> },
      { id: 'outward', label: 'Outward Dispatches', icon: <ArrowUpRight className="w-4 h-4" /> },
      { id: 'statement', label: 'Statement & Approval', icon: <Scale className="w-4 h-4" /> },
      { id: 'invoices', label: 'Invoice Generation', icon: <Receipt className="w-4 h-4" /> },
    ],
    [
      { id: 'sample-po', label: 'Sample PO / Inward', icon: <Shirt className="w-4 h-4" /> },
      { id: 'sample-outward', label: 'Sample Outward', icon: <Truck className="w-4 h-4" /> },
      { id: 'sample-statement', label: 'Sample Statement', icon: <Scale className="w-4 h-4" /> },
      { id: 'sample-invoice', label: 'Sample Invoice', icon: <Receipt className="w-4 h-4" /> },
    ],
    [
      
      { id: 'chemical-recipe', label: 'Chemical Recipe', icon: <Beaker className="w-4 h-4" /> },
      { id: 'chemical', label: 'Process Entry', icon: <FlaskConical className="w-4 h-4" /> },
      { id: 'raw-wood', label: 'Raw Wood Usage', icon: <Flame className="w-4 h-4" /> },
      { id: 'warehouse', label: 'Warehouse & Stock', icon: <Warehouse className="w-4 h-4" /> },
      { id: 'purchases', label: 'Raw Material Purchase', icon: <ShoppingBag className="w-4 h-4" /> },
    ],
    [
      { id: 'employees', label: 'Employee Master', icon: <UserCheck className="w-4 h-4" /> },
      { id: 'attendance', label: 'Attendance', icon: <Users className="w-4 h-4" /> },
      { id: 'salary', label: 'Salary', icon: <Banknote className="w-4 h-4" /> },
    ],
    [
      { id: 'eb', label: 'EB Monitoring', icon: <Zap className="w-4 h-4" /> },
      { id: 'transport', label: 'Transportation', icon: <Truck className="w-4 h-4" /> },
      { id: 'miscellaneous', label: 'Misc. Spending & Credits', icon: <Wallet className="w-4 h-4" /> },
    ],
    [
      { id: 'vendors', label: 'Vendor Master', icon: <Building2 className="w-4 h-4" /> },
      { id: 'items', label: 'Item / Chemical Master', icon: <Package className="w-4 h-4" /> },
      { id: 'users', label: 'User Management', icon: <Users className="w-4 h-4" /> },
      { id: 'settings', label: 'General Settings', icon: <Settings className="w-4 h-4" /> },
    ]
  ];

  // Filter items in each category: Dashboard always requires explicit permission; other modules allow Admin or canView(id)
  const visibleCategories = navCategories
    .map((category) =>
      category.filter((item) =>
        item.id === 'dashboard' ? canView('dashboard') : isAdmin || canView(item.id)
      )
    )
    .filter(category => category.length > 0);

  return (
    <>
      {/* Mobile & Tablet Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs z-40 lg:hidden transition-opacity"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-[#F8F9FA] text-slate-800 flex flex-col shrink-0 h-[100dvh] border-r border-slate-200/80 transition-all duration-200 ease-in-out lg:static lg:translate-x-0 ${
          isCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        } ${
          isMobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`py-5 border-b border-slate-200/80 flex items-center bg-white h-16 shrink-0 ${
            isCollapsed ? 'px-5 lg:px-2 lg:justify-center justify-between' : 'px-5 justify-between gap-2'
          }`}
        >
          <div className={`min-w-0 ${isCollapsed ? 'lg:hidden' : ''}`}>
            <h1 className="font-bold text-base tracking-wide text-slate-900 leading-tight truncate">Perla Textiles Processor</h1>
          </div>
          <button
            type="button"
            onClick={toggleCollapse}
            title={isCollapsed ? 'Expand navbar' : 'Minimize navbar'}
            aria-label={isCollapsed ? 'Expand navbar' : 'Minimize navbar'}
            className="hidden lg:inline-flex p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1.5 -mr-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Navigation List */}
        <div className={`flex-1 overflow-y-auto py-4 space-y-3 ${isCollapsed ? 'px-3 lg:px-2' : 'px-3'}`}>
          {visibleCategories.map((category, catIndex) => (
            <React.Fragment key={catIndex}>
              <div className="space-y-1">
                {category.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      title={isCollapsed ? item.label : undefined}
                      onMouseEnter={() => preloadModuleChunk(item.id)}
                      onFocus={() => preloadModuleChunk(item.id)}
                      onClick={() => {
                        onSelectTab(item.id);
                        onCloseMobile?.();
                      }}
                      className={`w-full flex items-center py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-150 cursor-pointer ${
                        isCollapsed ? 'px-3 space-x-3 lg:px-0 lg:space-x-0 lg:justify-center' : 'px-3 space-x-3'
                      } ${
                        isActive
                          ? 'bg-black text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                      }`}
                    >
                      <span className={`shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`}>{item.icon}</span>
                      <span className={`truncate ${isCollapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                    </button>
                  );
                })}
              </div>
              {/* Divider between categories (skip after last category) */}
              {catIndex < visibleCategories.length - 1 && (
                <div className={`border-b border-slate-300/80 ${isCollapsed ? 'mx-2 lg:mx-1' : 'mx-2'}`} />
              )}
            </React.Fragment>
          ))}
        </div>

        {/* User Info & Footer Controls */}
        <div className={`p-3 border-t border-slate-200/80 space-y-2 bg-[#F8F9FA] ${isCollapsed ? 'lg:px-2' : ''}`}>
          <div
            title={isCollapsed ? `${user?.displayName || 'User'} (${designation})` : undefined}
            className={`bg-white rounded-xl border border-slate-200/60 flex items-center gap-2 shadow-xs ${
              isCollapsed ? 'px-3 py-2 justify-between lg:px-1 lg:py-2 lg:justify-center' : 'px-3 py-2 justify-between'
            }`}
          >
            <div className={`min-w-0 ${isCollapsed ? 'lg:hidden' : ''}`}>
              <div className="text-xs font-semibold text-slate-900 truncate">
                {user?.displayName || 'User'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {user?.email}
              </div>
            </div>
            <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-black text-white shrink-0 uppercase tracking-tight">
              {designation}
            </span>
          </div>

          <button
            title={isCollapsed ? 'Sign Out' : undefined}
            onClick={async () => {
              onCloseMobile?.();
              await logout();
              onGoToLogin();
            }}
            className={`w-full flex items-center py-2 rounded-xl text-xs font-medium text-rose-600 hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer ${
              isCollapsed ? 'px-3 space-x-2.5 lg:px-0 lg:space-x-0 lg:justify-center' : 'px-3 space-x-2.5'
            }`}
          >
            <LogOut className="w-4 h-4 text-rose-500 shrink-0" />
            <span className={isCollapsed ? 'lg:hidden' : ''}>Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
};
