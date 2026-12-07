/**
 * Date & Currency formatting utilities for JB Roadlines ERP.
 */

// ── Date Formatters ───────────────────────────────────────────────────────────

const parseDateSafe = (date) => {
  if (!date) return null;
  if (date instanceof Date) return isNaN(date.getTime()) ? null : date;
  if (typeof date === 'number') {
    const d = new Date(date);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof date === 'string') {
    const trimmed = date.trim();
    if (!trimmed || trimmed === 'Invalid Date' || trimmed === 'undefined' || trimmed === 'null') {
      return null;
    }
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

/**
 * Format a date to Indian locale (DD/MM/YYYY).
 * @param {Date|string} date
 * @returns {string}
 */
const formatDate = (date) => {
  const d = parseDateSafe(date);
  if (!d) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

/**
 * Format date with time (DD/MM/YYYY, hh:mm AM/PM).
 * @param {Date|string} date
 * @returns {string}
 */
const formatDateTime = (date) => {
  const d = parseDateSafe(date);
  if (!d) return '';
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

/**
 * Get Indian Fiscal Year string for a given date.
 * @param {Date} date
 * @returns {string} e.g. "2024-25"
 */
const getFiscalYear = (date = new Date()) => {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1-12
  return month >= 4
    ? `${year}-${(year + 1).toString().slice(2)}`
    : `${year - 1}-${year.toString().slice(2)}`;
};

/**
 * Get start and end of Indian fiscal year.
 * @param {string} fy - e.g. "2024-25"
 * @returns {{ start: Date, end: Date }}
 */
const getFiscalYearRange = (fy) => {
  const [startYear] = fy.split('-').map(Number);
  return {
    start: new Date(startYear, 3, 1),       // April 1
    end: new Date(startYear + 1, 2, 31, 23, 59, 59), // March 31
  };
};

/**
 * Get how many days until a given date (negative = past).
 * @param {Date|string} date
 * @returns {number}
 */
const daysUntil = (date) => {
  if (!date) return null;
  const d = new Date(date);
  if (isNaN(d.getTime())) return null;
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

// ── Currency Formatter ─────────────────────────────────────────────────────────

/**
 * Format a number as Indian Rupees.
 * @param {number} amount
 * @param {boolean} showSymbol
 * @returns {string}
 */
const formatCurrency = (amount, showSymbol = true) => {
  if (amount === null || amount === undefined) return '';
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return showSymbol ? formatted : formatted.replace('₹', '').trim();
};

/**
 * Convert number to words (for invoice amount in words).
 * @param {number} num
 * @returns {string}
 */
const numberToWords = (num) => {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const toWords = (n) => {
    if (n === 0) return '';
    if (n < 20) return ones[n] + ' ';
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '') + ' ';
    if (n < 1000) {
      const hundredPart = ones[Math.floor(n / 100)] + ' Hundred';
      const remainder = n % 100;
      return hundredPart + (remainder ? ' and ' + toWords(remainder) : ' ');
    }
    if (n < 100000) return toWords(Math.floor(n / 1000)) + 'Thousand ' + toWords(n % 1000);
    if (n < 10000000) return toWords(Math.floor(n / 100000)) + 'Lakh ' + toWords(n % 100000);
    return toWords(Math.floor(n / 10000000)) + 'Crore ' + toWords(n % 10000000);
  };

  const integer = Math.floor(Math.abs(num));
  const decimal = Math.round((Math.abs(num) - integer) * 100);
  let result = (toWords(integer) || 'Zero ').trim() + ' Rupees';
  if (decimal > 0) {
    result += ` And ${toWords(decimal).trim()} Paisa`;
  }
  result += ' only';
  return result.replace(/\s+/g, ' ').trim();
};

module.exports = {
  formatDate,
  formatDateTime,
  getFiscalYear,
  getFiscalYearRange,
  daysUntil,
  formatCurrency,
  numberToWords,
};
