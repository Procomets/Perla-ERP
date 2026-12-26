import React from 'react';
import { Card } from '../../../components/ui/Card';
import { InvoiceMetrics, InvoiceFilterOptions } from '../../../types/invoice';
import { Vendor } from '../../../types/vendor';
import { Search, RotateCcw } from 'lucide-react';
import { SearchableSelect } from '../../inward/components/SearchableSelect';

interface InvoiceDashboardMetricsProps {
  metrics?: InvoiceMetrics;
  filters: InvoiceFilterOptions;
  companies: Vendor[];
  onFilterChange: (filters: Partial<InvoiceFilterOptions>) => void;
  onResetFilters: () => void;
}

export const InvoiceDashboardMetrics: React.FC<InvoiceDashboardMetricsProps> = ({
  filters,
  companies,
  onFilterChange,
  onResetFilters
}) => {
  return (
    <div className="space-y-4">

      {/* Filter Ribbon */}
      <Card className="p-4 border border-slate-200 bg-white">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          {/* Search box */}
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search across all sections (PO #, Style, Customer, Colour, Process, Invoice #)..."
              value={filters.searchQuery || ''}
              onChange={(e) => onFilterChange({ searchQuery: e.target.value })}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 text-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Company Dropdown */}
            <div className="min-w-[230px]">
              <SearchableSelect
                value={filters.companyId || ''}
                placeholder="All Companies / Customers"
                searchPlaceholder="Search company..."
                groups={[
                  {
                    options: [
                      { id: '', primaryText: 'All Companies / Customers' },
                      ...companies.map((c) => ({
                        id: c.id || c.vendorId || '',
                        primaryText: c.companyName,
                        secondaryText: c.vendorCode || undefined
                      }))
                    ]
                  }
                ]}
                onSelect={(opt) => onFilterChange({ companyId: opt.id || undefined })}
                onClear={() => onFilterChange({ companyId: undefined })}
                dropdownWidth="wide"
                triggerClassName="w-full py-2 px-3 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 font-medium"
              />
            </div>

            {/* Reset Button */}
            <button
              type="button"
              onClick={onResetFilters}
              title="Reset Filters"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-300 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
};
