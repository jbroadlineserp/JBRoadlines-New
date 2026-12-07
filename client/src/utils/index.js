import { getApiBaseURL } from '@api/axiosInstance';

/**
 * Client-side utility functions for JB Roadlines ERP
 */


// ── Safe render (prevents React #31: object-as-child crash) ─────────────────
export const safe = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

// ── Currency ──────────────────────────────────────────────────────────────────
export const formatCurrency = (amount, options = {}) => {
  if (amount === null || amount === undefined || isNaN(amount)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    ...options,
  }).format(amount);
};

export const formatCompactCurrency = (amount) => {
  if (!amount) return '₹0';
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(1)}Cr`;
  if (amount >= 100000)   return `₹${(amount / 100000).toFixed(1)}L`;
  if (amount >= 1000)     return `₹${(amount / 1000).toFixed(1)}K`;
  return `₹${amount}`;
};

// ── Dates ─────────────────────────────────────────────────────────────────────
export const parseDateSafe = (date) => {
  if (!date) return null;
  if (date instanceof Date) return isNaN(date.getTime()) ? null : date;
  if (typeof date === 'number') {
    const d = new Date(date);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof date === 'object') {
    if (typeof date.toDate === 'function') {
      try {
        const d = date.toDate();
        if (d instanceof Date && !isNaN(d.getTime())) return d;
      } catch (_) {}
    }
    const secs = date._seconds ?? date.seconds;
    if (typeof secs === 'number') {
      const d = new Date(secs * 1000);
      if (!isNaN(d.getTime())) return d;
    }
    if (typeof date._milliseconds === 'number') {
      const d = new Date(date._milliseconds);
      if (!isNaN(d.getTime())) return d;
    }
  }
  if (typeof date === 'string') {
    const trimmed = date.trim();
    if (!trimmed || trimmed === 'Invalid Date' || trimmed === 'undefined' || trimmed === 'null') {
      return null;
    }
    // Check for DD/MM/YYYY or DD-MM-YYYY (with optional time)
    const ddmmyyyyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?$/i);
    if (ddmmyyyyMatch) {
      const day = parseInt(ddmmyyyyMatch[1], 10);
      const month = parseInt(ddmmyyyyMatch[2], 10) - 1;
      const year = parseInt(ddmmyyyyMatch[3], 10);
      let hours = ddmmyyyyMatch[4] ? parseInt(ddmmyyyyMatch[4], 10) : 0;
      const minutes = ddmmyyyyMatch[5] ? parseInt(ddmmyyyyMatch[5], 10) : 0;
      const seconds = ddmmyyyyMatch[6] ? parseInt(ddmmyyyyMatch[6], 10) : 0;
      const ampm = ddmmyyyyMatch[7] ? ddmmyyyyMatch[7].toUpperCase() : null;
      if (ampm === 'PM' && hours < 12) hours += 12;
      if (ampm === 'AM' && hours === 12) hours = 0;
      const d = new Date(year, month, day, hours, minutes, seconds);
      if (!isNaN(d.getTime())) return d;
    }
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
};

export const formatDate = (date) => {
  const d = parseDateSafe(date);
  if (!d) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

export const formatDateTime = (date) => {
  const d = parseDateSafe(date);
  if (!d) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? String(hours).padStart(2, '0') : '12';
  return `${day}/${month}/${year}, ${hours}:${minutes} ${ampm}`;
};

export const daysUntil = (date) => {
  if (!date) return null;
  const d = new Date(date);
  if (isNaN(d.getTime())) return null;
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

export const isExpired = (date) => {
  if (!date) return false;
  const d = daysUntil(date);
  return d !== null && d < 0;
};
export const isExpiringSoon = (date, days = 30) => {
  if (!date) return false;
  const d = daysUntil(date);
  return d !== null && d <= days;
};

// ── GST ───────────────────────────────────────────────────────────────────────
export const calculateGST = (amount, rate = 18, supplyType = 'intrastate') => {
  if (supplyType === 'interstate') {
    const igst = parseFloat(((amount * rate) / 100).toFixed(2));
    return { cgst: 0, sgst: 0, igst, totalGst: igst, total: amount + igst };
  }
  const half = rate / 2;
  const cgst = parseFloat(((amount * half) / 100).toFixed(2));
  const sgst = parseFloat(((amount * half) / 100).toFixed(2));
  return { cgst, sgst, igst: 0, totalGst: cgst + sgst, total: amount + cgst + sgst };
};

export const validateGSTIN = (gstin) =>
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin?.toUpperCase());

// ── Status Badges ─────────────────────────────────────────────────────────────
export const getStatusBadgeClass = (status) => {
  const map = {
    active:          'badge-success',
    idle:            'badge-info',
    in_transit:      'badge-warning',
    maintenance:     'badge-danger',
    retired:         'badge-gray',
    available:       'badge-success',
    on_trip:         'badge-warning',
    on_leave:        'badge-info',
    inactive:        'badge-gray',
    scheduled:       'badge-info',
    completed:       'badge-success',
    cancelled:       'badge-danger',
    delayed:         'badge-warning',
    loading:         'badge-warning',
    unloading:       'badge-warning',
    draft:           'badge-gray',
    sent:            'badge-info',
    paid:            'badge-success',
    partially_paid:  'badge-warning',
    overdue:         'badge-danger',
    new:             'badge-info',
    regular:         'badge-success',
    premium:         'badge-purple',
    blacklisted:     'badge-danger',
  };
  return map[status] || 'badge-gray';
};

export const formatStatus = (status) =>
  status?.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || '—';

// ── Misc ──────────────────────────────────────────────────────────────────────
export const truncate = (str, n = 30) => (str?.length > n ? `${str.substring(0, n)}…` : str);

export const getInitials = (name = '') =>
  name.split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase();

export const debounce = (fn, ms = 300) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
};

export const getFullFileUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) {
    return url;
  }
  const apiBase = getApiBaseURL();
  if (apiBase.startsWith('http')) {
    const origin = new URL(apiBase).origin;
    return `${origin}${url}`;
  }
  return `${window.location.origin}${url}`;
};

