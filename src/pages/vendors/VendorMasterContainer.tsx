import React, { useState, useEffect } from 'react';
import {
  Vendor,
  VendorFilterOptions,
  VendorPagination,
  VendorContact
} from '../../types/vendor';
import { VendorService } from '../../services/vendorService';
import { VendorList } from './components/VendorList';
import { VendorForm } from './components/VendorForm';
import { VendorDetails } from './components/VendorDetails';
import { useAuth } from '../../context/AuthContext';

export const VendorMasterContainer: React.FC = () => {
  const { user, activeRole, isDemoMode } = useAuth();

  // Navigation State - Default to Vendor List directly
  const [currentView, setCurrentView] = useState<'list' | 'add' | 'edit' | 'details'>('list');
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);

  // Data & Pagination State (hydrate immediately from memory cache)
  const [vendors, setVendors] = useState<Vendor[]>(() => VendorService.getCachedVendors() || []);
  const [pagination, setPagination] = useState<VendorPagination>({
    page: 1,
    pageSize: 1000,
    totalRecords: 0,
    totalPages: 1
  });

  // Filter State
  const [filters, setFilters] = useState<VendorFilterOptions>({
    searchQuery: '',
    vendorType: 'all',
    status: 'all',
    state: '',
    gstStatus: 'all',
    hasSubcompany: 'all',
    parentCompanyName: 'all'
  });

  const [parentCompanies, setParentCompanies] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(() => !VendorService.getCachedVendors());

  // Load vendors list
  const loadData = async () => {
    if (vendors.length === 0) {
      setLoading(true);
    }
    try {
      const vendorsResult = await VendorService.getVendors(
        filters,
        { page: pagination.page, pageSize: pagination.pageSize },
        isDemoMode
      );
      setVendors(vendorsResult.vendors);
      setPagination(vendorsResult.pagination);
      if (vendorsResult.parentCompanies && vendorsResult.parentCompanies.length > 0) {
        setParentCompanies(vendorsResult.parentCompanies);
      }
    } catch (err) {
      console.error('Error loading vendor master data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filters, pagination.page, isDemoMode]);

  // Vendor Form Save handler
  const handleSaveVendor = async (
    vendorData: Partial<Vendor>,
    contacts: Partial<VendorContact>[],
    isAddAnother?: boolean
  ) => {
    const authorId = user?.uid || user?.displayName || activeRole || 'Admin';
    if (currentView === 'edit' && selectedVendorId) {
      await VendorService.updateVendor(selectedVendorId, vendorData, authorId);
    } else {
      await VendorService.createVendor(vendorData, contacts, authorId, isDemoMode);
    }

    await loadData();

    if (isAddAnother) {
      setCurrentView('add');
    } else {
      setCurrentView('list');
    }
  };

  const handleToggleStatus = async (vendorId: string, currentStatus: 'active' | 'inactive') => {
    const nextStatus = currentStatus === 'active' ? 'inactive' : 'active';
    await VendorService.setVendorStatus(vendorId, nextStatus, activeRole);
    await loadData();
  };

  return (
    <div className="space-y-6">
      {/* Top Header - Minimal & Airy */}
      {currentView === 'list' && (
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Vendor Master</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Directory of customers, fabric suppliers, chemical vendors, and contractor profiles
            </p>
          </div>
        </div>
      )}

      {/* Main View Router */}
      {currentView === 'list' && (
        <VendorList
          vendors={vendors}
          parentCompanies={parentCompanies}
          pagination={pagination}
          filters={filters}
          onFilterChange={(newFilters) => {
            setFilters(newFilters);
            setPagination({ ...pagination, page: 1 });
          }}
          onPageChange={(newPage) => setPagination({ ...pagination, page: newPage })}
          onViewVendor={(id) => {
            setSelectedVendorId(id);
            setCurrentView('details');
          }}
          onEditVendor={(id) => {
            setSelectedVendorId(id);
            setCurrentView('edit');
          }}
          onAddContact={(id) => {
            setSelectedVendorId(id);
            setCurrentView('details');
          }}
          onViewSubcompanies={(id) => {
            setSelectedVendorId(id);
            setCurrentView('details');
          }}
          onToggleStatus={handleToggleStatus}
          onViewHistory={(id) => {
            setSelectedVendorId(id);
            setCurrentView('details');
          }}
          onAddNewVendor={() => {
            setSelectedVendorId(null);
            setCurrentView('add');
          }}
        />
      )}

      {currentView === 'add' && (
        <VendorForm
          existingVendors={vendors}
          userRole={activeRole}
          onSave={handleSaveVendor}
          onCancel={() => setCurrentView('list')}
        />
      )}

      {currentView === 'edit' && selectedVendorId && (
        <VendorForm
          initialVendor={vendors.find((v) => v.vendorId === selectedVendorId)}
          existingVendors={vendors}
          userRole={activeRole}
          onSave={handleSaveVendor}
          onCancel={() => setCurrentView('list')}
        />
      )}

      {currentView === 'details' && selectedVendorId && (
        <VendorDetails
          vendorId={selectedVendorId}
          userRole={activeRole}
          onBack={() => setCurrentView('list')}
          onEdit={(id) => {
            setSelectedVendorId(id);
            setCurrentView('edit');
          }}
          onNavigateToVendor={(id) => {
            setSelectedVendorId(id);
            setCurrentView('details');
          }}
        />
      )}
    </div>
  );
};
