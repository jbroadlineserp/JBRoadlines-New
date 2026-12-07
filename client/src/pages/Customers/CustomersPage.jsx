import { useState, useCallback, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import Pagination from '@components/shared/Pagination';
import { useCustomers } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatCurrency, formatCompactCurrency, formatStatus } from '@utils';
import CustomerFormModal from './CustomerFormModal';
import {
  Plus, Search, Eye, Building2, Phone, Hash, IndianRupee,
  TrendingUp, Users, X, Filter,
} from 'lucide-react';

const CATEGORY_BADGES = {
  premium:     'badge-purple',
  regular:     'badge-success',
  occasional:  'badge-warning',
  new:         'badge-info',
  blacklisted: 'badge-danger',
};

export default function CustomersPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editCustomer, setEditCustomer] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data: responseData, isLoading } = useCustomers({ search, category: categoryFilter || undefined });
  const customers = responseData?.data || [];
  const isAdminOrManager = ['admin', 'superadmin', 'manager'].includes(user?.role);

  const PER_PAGE = 15;
  const totalPages = Math.ceil(customers.length / PER_PAGE) || 1;
  const paginatedCustomers = useMemo(() => {
    return customers.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  }, [customers, page]);

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter]);

  const handleEdit = useCallback((c) => {
    setEditCustomer(c);
    setShowModal(true);
  }, []);

  const handleAdd = useCallback(() => {
    setEditCustomer(null);
    setShowModal(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setShowModal(false);
    setEditCustomer(null);
  }, []);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Customer CRM</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage corporate clients, GST details, credit limits & outstanding</p>
        </div>
        {isAdminOrManager && (
          <button onClick={handleAdd} className="btn btn-primary btn-sm flex items-center gap-1.5">
            <Plus size={16} /> Add Customer
          </button>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total Clients', value: customers.length, icon: Users, color: 'text-blue-400 bg-blue-500/10' },
          { label: 'Total Business', value: formatCompactCurrency(customers.reduce((s, c) => s + (c.totalBusiness || 0), 0)), icon: TrendingUp, color: 'text-emerald-400 bg-emerald-500/10' },
          { label: 'Outstanding', value: formatCompactCurrency(customers.reduce((s, c) => s + (c.outstandingBalance || 0), 0)), icon: IndianRupee, color: 'text-amber-400 bg-amber-500/10' },
          { label: 'GST Registered', value: customers.filter(c => c.gstin).length, icon: Hash, color: 'text-purple-400 bg-purple-500/10' },
        ].map((card, i) => (
          <div key={i} className="card p-4 flex items-center gap-3">
            <div className={`p-2 rounded-lg ${card.color}`}>
              <card.icon size={18} />
            </div>
            <div>
              <p className="text-xs text-slate-400">{card.label}</p>
              <p className="text-lg font-bold text-slate-800">{card.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by company, phone, GST..."
            className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition" />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
              <X size={14} />
            </button>
          )}
        </div>
        <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}
          className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 focus:ring-2 focus:ring-brand/20 outline-none">
          <option value="">All Categories</option>
          <option value="premium">Premium</option>
          <option value="regular">Regular</option>
          <option value="occasional">Occasional</option>
          <option value="new">New</option>
          <option value="blacklisted">Blacklisted</option>
        </select>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="card p-4 animate-pulse">
              <div className="h-4 bg-slate-200 rounded w-1/3 mb-2" />
              <div className="h-3 bg-slate-100 rounded w-1/2" />
            </div>
          ))}
        </div>
      )}

      {/* Empty */}
      {!isLoading && customers.length === 0 && (
        <div className="card py-16 text-center">
          <Building2 size={48} className="mx-auto text-slate-300 mb-4" />
          <h3 className="text-lg font-semibold text-slate-600 mb-1">No Customers Found</h3>
          <p className="text-sm text-slate-400 mb-4">
            {search || categoryFilter ? 'Try adjusting your filters.' : 'Start by adding your first corporate client.'}
          </p>
          {isAdminOrManager && (
            <button onClick={handleAdd} className="btn btn-primary btn-sm inline-flex items-center gap-1.5">
              <Plus size={16} /> Add First Customer
            </button>
          )}
        </div>
      )}

      {!isLoading && customers.length > 0 && (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block card p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="table w-full text-sm">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Contact</th>
                    <th>Phone</th>
                    <th>GSTIN</th>
                    <th>Category</th>
                    <th>Outstanding</th>
                    <th>Total Business</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedCustomers.map((c) => (
                    <tr key={c._id} className="hover:bg-slate-50/50 transition-colors">
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="p-1.5 rounded-lg bg-brand/10 text-brand shrink-0">
                            <Building2 size={14} />
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{c.companyName}</p>
                            <p className="text-xs text-slate-400 font-mono">{c.customerId}</p>
                          </div>
                        </div>
                      </td>
                      <td className="text-slate-700">{c.contactPerson || '—'}</td>
                      <td>
                        <a href={`tel:${c.phone}`} className="text-sm text-brand hover:underline font-mono">
                          {c.phone}
                        </a>
                      </td>
                      <td>
                        {c.gstin ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono font-medium bg-slate-100 text-slate-600">
                            <Hash size={10} /> {c.gstin}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td>
                        <span className={`badge text-[11px] ${CATEGORY_BADGES[c.category] || 'badge-gray'}`}>
                          {c.category}
                        </span>
                      </td>
                      <td>
                        <span className={`text-sm font-bold ${c.outstandingBalance > 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                          {formatCurrency(c.outstandingBalance)}
                        </span>
                      </td>
                      <td className="font-semibold text-slate-800 text-sm">
                        {formatCurrency(c.totalBusiness)}
                      </td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Link to={`/customers/${c._id}`}
                            className="p-1.5 rounded hover:bg-brand/10 text-brand transition" title="View Details">
                            <Eye size={15} />
                          </Link>
                          {isAdminOrManager && (
                            <button
                              type="button"
                              onClick={() => handleEdit(c)}
                              className="p-1.5 rounded hover:bg-amber-50 text-amber-600 transition text-xs font-medium"
                              title="Edit"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {paginatedCustomers.map((c) => (
              <Link key={c._id} to={`/customers/${c._id}`} className="card p-4 block hover:border-brand/30 transition-colors">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="p-1.5 rounded-lg bg-brand/10 text-brand shrink-0">
                      <Building2 size={16} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">{c.companyName}</p>
                      <p className="text-xs text-slate-400 font-mono">{c.customerId}</p>
                    </div>
                  </div>
                  <span className={`badge text-[10px] shrink-0 ${CATEGORY_BADGES[c.category] || 'badge-gray'}`}>
                    {c.category}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400">Contact:</span>
                    <p className="text-slate-700 font-medium">{c.contactPerson || '—'}</p>
                  </div>
                  <div>
                    <span className="text-slate-400">Phone:</span>
                    <p className="text-slate-700 font-mono">{c.phone}</p>
                  </div>
                  <div>
                    <span className="text-slate-400">GST:</span>
                    <p className="text-slate-700 font-mono">{c.gstin || '—'}</p>
                  </div>
                  <div>
                    <span className="text-slate-400">Outstanding:</span>
                    <p className={`font-bold ${c.outstandingBalance > 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                      {formatCurrency(c.outstandingBalance)}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {/* Pagination */}
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalEntries={customers.length}
            onPageChange={setPage}
            entityLabel="customer(s)"
          />
        </>
      )}

      {/* Form Modal */}
      <CustomerFormModal open={showModal} onClose={handleCloseModal} customer={editCustomer} />
    </div>
  );
}
