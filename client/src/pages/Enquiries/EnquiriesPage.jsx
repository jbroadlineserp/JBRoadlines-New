import { useState, useEffect, useCallback, useMemo } from 'react';
import api from '@api/axiosInstance';
import toast from 'react-hot-toast';
import Pagination from '@components/shared/Pagination';
import { formatDateTime } from '@utils';
import {
  Inbox,
  Search,
  RefreshCw,
  Phone,
  Mail,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  XCircle,
  Filter,
  Eye,
  MessageSquare,
  X,
  User,
} from 'lucide-react';

const STATUS_CONFIG = {
  new: { label: 'New', badge: 'badge-info bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/40' },
  contacted: { label: 'In Progress', badge: 'badge-warning bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800/40' },
  completed: { label: 'Completed', badge: 'badge-success bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800/40' },
  dismissed: { label: 'Dismissed', badge: 'badge-danger bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-400 dark:border-rose-800/40' },
};

export default function EnquiriesPage() {
  const [enquiries, setEnquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedEnquiry, setSelectedEnquiry] = useState(null);
  const [page, setPage] = useState(1);

  const fetchEnquiries = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);

    try {
      const res = await api.get('/enquiries');
      if (res.data?.success) {
        setEnquiries(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to fetch enquiries:', err);
      if (!isSilent) toast.error('Failed to load website enquiries');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchEnquiries();
    // Auto-refresh every 15 seconds for live sync
    const interval = setInterval(() => fetchEnquiries(true), 15000);
    return () => clearInterval(interval);
  }, [fetchEnquiries]);

  const handleUpdateStatus = async (id, newStatus) => {
    try {
      const res = await api.patch(`/enquiries/${id}/status`, { status: newStatus });
      if (res.data?.success) {
        toast.success(`Status updated to ${newStatus}`);
        setEnquiries((prev) =>
          prev.map((item) => (item.id === id || item._id === id ? { ...item, status: newStatus } : item))
        );
        if (selectedEnquiry && (selectedEnquiry.id === id || selectedEnquiry._id === id)) {
          setSelectedEnquiry((prev) => ({ ...prev, status: newStatus }));
        }
      }
    } catch (err) {
      toast.error('Failed to update status');
    }
  };

  // Filtered List
  const filtered = enquiries.filter((item) => {
    const matchesSearch =
      search === '' ||
      (item.fullName || item.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (item.email || '').toLowerCase().includes(search.toLowerCase()) ||
      (item.phone || '').toLowerCase().includes(search.toLowerCase()) ||
      (item.company || '').toLowerCase().includes(search.toLowerCase()) ||
      (item.message || '').toLowerCase().includes(search.toLowerCase());

    const matchesStatus = statusFilter === 'all' || (item.status || 'new') === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const PER_PAGE = 15;
  const totalPages = Math.ceil(filtered.length / PER_PAGE) || 1;
  const paginatedEnquiries = useMemo(() => {
    return filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  }, [filtered, page]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  // KPIs
  const totalCount = enquiries.length;
  const newCount = enquiries.filter((e) => !e.status || e.status === 'new').length;
  const contactedCount = enquiries.filter((e) => e.status === 'contacted').length;
  const completedCount = enquiries.filter((e) => e.status === 'completed').length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Inbox className="w-5 h-5 text-amber-500" />
            Website Form Enquiries
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time customer enquiries submitted from the website contact desk
          </p>
        </div>

        <button
          onClick={() => fetchEnquiries(true)}
          disabled={refreshing}
          className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin text-amber-500' : ''} />
          {refreshing ? 'Syncing...' : 'Live Sync'}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total Enquiries', value: totalCount, icon: Inbox, color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-400' },
          { label: 'New Leads', value: newCount, icon: Clock, color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/30 dark:text-blue-400' },
          { label: 'In Progress', value: contactedCount, icon: Phone, color: 'text-purple-600 bg-purple-50 dark:bg-purple-950/30 dark:text-purple-400' },
          { label: 'Closed / Completed', value: completedCount, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 dark:text-emerald-400' },
        ].map((card, i) => (
          <div key={i} className="card p-4 flex items-center gap-3.5 shadow-sm border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl">
            <div className={`p-2.5 rounded-lg shrink-0 ${card.color}`}>
              <card.icon size={20} />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-400">{card.label}</p>
              <p className="text-xl font-bold text-slate-800 dark:text-slate-100">{card.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email, company..."
            className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 dark:border-slate-700/80 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Filter size={15} className="text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-sm border border-slate-200 dark:border-slate-700/80 rounded-lg px-3 py-2 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-amber-500/20 outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="new">New</option>
            <option value="contacted">In Progress</option>
            <option value="completed">Completed</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>
      </div>

      {/* Main Table View */}
      <div className="card p-0 overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm rounded-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Contact Info</th>
                <th className="py-3 px-4">Company</th>
                <th className="py-3 px-4">Message</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300">
              {loading ? (
                <tr>
                  <td colSpan={7} className="text-center py-16 text-slate-400">
                    <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-amber-500" />
                    Loading enquiries...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-16 text-slate-400">
                    <Inbox size={40} className="mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <p className="font-semibold text-slate-600 dark:text-slate-400">No Enquiries Found</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {search || statusFilter !== 'all' ? 'Try adjusting your search filters.' : 'New submissions from the website form will appear here live.'}
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedEnquiries.map((item) => {
                  const id = item.id || item._id;
                  const status = item.status || 'new';
                  const statusInfo = STATUS_CONFIG[status] || STATUS_CONFIG.new;
                  const dateStr = item.createdAt ? formatDateTime(item.createdAt) : 'N/A';

                  return (
                    <tr key={id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar size={13} className="text-slate-400" />
                          {dateStr}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-amber-500/10 text-amber-600 font-bold flex items-center justify-center text-xs shrink-0">
                            {(item.fullName || item.name || 'U')[0].toUpperCase()}
                          </div>
                          <span>{item.fullName || item.name || 'Anonymous'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col text-xs gap-0.5">
                          {item.phone && (
                            <a href={`tel:${item.phone}`} className="inline-flex items-center gap-1 font-mono text-amber-600 dark:text-amber-400 hover:underline">
                              <Phone size={11} /> {item.phone}
                            </a>
                          )}
                          {item.email && (
                            <a href={`mailto:${item.email}`} className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:underline">
                              <Mail size={11} /> {item.email}
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {item.company ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700">
                            <Building2 size={12} className="text-amber-500" /> {item.company}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 max-w-xs truncate text-xs text-slate-600 dark:text-slate-300">
                        {item.message || 'No message content.'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          value={status}
                          onChange={(e) => handleUpdateStatus(id, e.target.value)}
                          className={`text-xs px-2.5 py-1 rounded-full border outline-none font-medium capitalize transition cursor-pointer ${statusInfo.badge}`}
                        >
                          <option value="new">New</option>
                          <option value="contacted">In Progress</option>
                          <option value="completed">Completed</option>
                          <option value="dismissed">Dismissed</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => setSelectedEnquiry(item)}
                          className="btn btn-secondary btn-xs inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:border-amber-500 transition"
                        >
                          <Eye size={13} className="text-amber-500" />
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {filtered.length > 0 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalEntries={filtered.length}
          onPageChange={setPage}
          entityLabel="enquiry/enquiries"
        />
      )}

      {/* Modal for Detailed View */}
      {selectedEnquiry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-lg w-full shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-amber-500" />
                Enquiry Details
              </h3>
              <button
                onClick={() => setSelectedEnquiry(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs font-medium text-slate-400">Full Name</div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">
                    {selectedEnquiry.fullName || selectedEnquiry.name || 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-400">Company</div>
                  <div className="font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                    {selectedEnquiry.company || 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-400">Phone</div>
                  {selectedEnquiry.phone ? (
                    <a href={`tel:${selectedEnquiry.phone}`} className="font-mono text-slate-700 dark:text-slate-200 hover:underline">
                      {selectedEnquiry.phone}
                    </a>
                  ) : (
                    'N/A'
                  )}
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-400">Email</div>
                  {selectedEnquiry.email ? (
                    <a href={`mailto:${selectedEnquiry.email}`} className="text-slate-700 dark:text-slate-200 hover:underline truncate block">
                      {selectedEnquiry.email}
                    </a>
                  ) : (
                    'N/A'
                  )}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-1">Message Content:</div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 text-slate-800 dark:text-slate-200 text-sm leading-relaxed whitespace-pre-wrap">
                  {selectedEnquiry.message || 'No message content provided.'}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="text-xs text-slate-400">
                  Submitted:{' '}
                  {selectedEnquiry.createdAt
                    ? formatDateTime(selectedEnquiry.createdAt)
                    : 'N/A'}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">Status:</span>
                  <select
                    value={selectedEnquiry.status || 'new'}
                    onChange={(e) =>
                      handleUpdateStatus(
                        selectedEnquiry.id || selectedEnquiry._id,
                        e.target.value
                      )
                    }
                    className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 outline-none"
                  >
                    <option value="new">New</option>
                    <option value="contacted">In Progress</option>
                    <option value="completed">Completed</option>
                    <option value="dismissed">Dismissed</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                onClick={() => setSelectedEnquiry(null)}
                className="btn btn-secondary btn-sm px-4"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
