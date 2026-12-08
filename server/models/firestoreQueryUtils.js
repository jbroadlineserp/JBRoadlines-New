const crypto = require('crypto');

const MAX_DOC_BYTES = 409600; // 400 KB soft cap (safe under Firestore 1 MiB limit)

/**
 * Safely convert Firestore Timestamp, serialized {_seconds}, Date, or ISO string to JS Date.
 */
function toDateSafe(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === 'object') {
    if (typeof val.toDate === 'function') {
      try {
        const d = val.toDate();
        return d instanceof Date && !isNaN(d.getTime()) ? d : null;
      } catch (_) {
        return null;
      }
    }
    const secs = typeof val._seconds === 'number' ? val._seconds : val.seconds;
    if (typeof secs === 'number') {
      const d = new Date(secs * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Return 'YYYY-MM' month key in UTC (or local fallback) from a date value.
 */
function getMonthKey(val, fallbackNow = true) {
  if (typeof val === 'string' && /^\d{4}-\d{2}/.test(val.trim())) {
    return val.trim().slice(0, 7);
  }
  const d = toDateSafe(val) || (fallbackNow ? new Date() : null);
  if (!d) return null;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Return 'YYYY-MM-DD' day key in UTC from a date value.
 */
function getDayKey(val, fallbackNow = true) {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val.trim())) {
    return val.trim().slice(0, 10);
  }
  const d = toDateSafe(val) || (fallbackNow ? new Date() : null);
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Generate a self-describing ID embedding YYYYMM, e.g. trip_202612_a1b2c3d4.
 */
function generatePartitionedId(prefix, dateVal) {
  const monthKey = getMonthKey(dateVal, true);
  const ymCompact = monthKey.replace('-', '');
  const rand = crypto.randomBytes(4).toString('hex');
  return `${prefix}_${ymCompact}_${rand}`;
}

/**
 * Parse 'YYYY-MM' from a self-describing ID like 'trip_202612_a1b2c3d4' or 'att_20261207_drv_001'.
 */
function parseIdMonthKey(id) {
  if (!id || typeof id !== 'string') return null;
  const match = id.match(/^[a-z]+_(\d{4})(\d{2})(?:\d{2})?_/i);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  return `${match[1]}-${match[2]}`;
}

/**
 * Parse 'YYYY-MM-DD' from attendance ID like 'att_20261207_drv_001'.
 */
function parseAttendanceIdKeys(id) {
  if (!id || typeof id !== 'string') return null;
  const match = id.match(/^att_(\d{4})(\d{2})(\d{2})_(.+)$/);
  if (!match) return null;
  return {
    monthKey: `${match[1]}-${match[2]}`,
    dayKey: `${match[1]}-${match[2]}-${match[3]}`,
    driverId: match[4],
  };
}

/**
 * Compute serialized UTF-8 byte length of a document/object.
 */
function byteSize(obj) {
  return Buffer.byteLength(JSON.stringify(obj), 'utf8');
}

/**
 * Recursively convert Firestore Timestamps in plain objects/arrays to JS Dates.
 */
function convertTimestamps(data) {
  if (!data || typeof data !== 'object') return data;
  if (data instanceof Date) return data;
  if (Array.isArray(data)) return data.map(convertTimestamps);
  if (typeof data.toDate === 'function') return data.toDate();
  if (typeof data._seconds === 'number' || typeof data.seconds === 'number') {
    const secs = typeof data._seconds === 'number' ? data._seconds : data.seconds;
    return new Date(secs * 1000);
  }
  const result = {};
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object') {
      result[k] = convertTimestamps(v);
    } else {
      result[k] = v;
    }
  }
  return result;
}

/**
 * Strip undefined and functions from payload before writing to Firestore.
 */
function cleanForFirestore(data) {
  if (data === null || data === undefined) return null;
  if (typeof data !== 'object') return data;
  if (data instanceof Date) return data;
  if (Array.isArray(data)) return data.map((i) => cleanForFirestore(i));
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || typeof v === 'function') continue;
    if (v instanceof Date) {
      out[k] = v;
    } else if (v && typeof v === 'object') {
      out[k] = cleanForFirestore(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function getNestedVal(obj, path) {
  if (!path || obj == null) return undefined;
  return String(path)
    .split('.')
    .reduce((o, k) => (o != null ? o[k] : undefined), obj);
}

function setNestedVal(obj, path, value) {
  const keys = String(path).split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (!cur[keys[i]] || typeof cur[keys[i]] !== 'object') cur[keys[i]] = {};
    cur = cur[keys[i]];
  }
  cur[keys[keys.length - 1]] = value;
}

function compareVals(a, b) {
  if (a === undefined || a === null || b === undefined || b === null) return { a, b };
  const isADate = a instanceof Date || (typeof a === 'string' && /^\d{4}-\d{2}-\d{2}/.test(a) && !isNaN(Date.parse(a)));
  const isBDate = b instanceof Date || (typeof b === 'string' && /^\d{4}-\d{2}-\d{2}/.test(b) && !isNaN(Date.parse(b)));
  if (isADate && isBDate) {
    return { a: new Date(a).getTime(), b: new Date(b).getTime() };
  }
  return { a, b };
}

function matchFilter(doc, filter) {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, condition] of Object.entries(filter)) {
    if (key === '_monthKeys') continue;
    if (key === '$or') {
      if (!Array.isArray(condition) || !condition.some((sub) => matchFilter(doc, sub))) return false;
      continue;
    }
    if (key === '$and') {
      if (!Array.isArray(condition) || !condition.every((sub) => matchFilter(doc, sub))) return false;
      continue;
    }

    let docVal = getNestedVal(doc, key);
    if (docVal && typeof docVal === 'object' && !Array.isArray(docVal) && !(docVal instanceof Date) && (docVal._id || docVal.id)) {
      // Allow matching against populated or unpopulated ref objects
      docVal = docVal._id || docVal.id;
    }

    if (
      condition !== null &&
      typeof condition === 'object' &&
      !Array.isArray(condition) &&
      !(condition instanceof Date) &&
      !(condition instanceof RegExp)
    ) {
      for (const [op, opVal] of Object.entries(condition)) {
        if (op === '$options') continue;
        const { a, b } = compareVals(docVal, opVal);
        switch (op) {
          case '$gt':
            if (a === undefined || a === null || !(a > b)) return false;
            break;
          case '$gte':
            if (a === undefined || a === null || !(a >= b)) return false;
            break;
          case '$lt':
            if (a === undefined || a === null || !(a < b)) return false;
            break;
          case '$lte':
            if (a === undefined || a === null || !(a <= b)) return false;
            break;
          case '$ne':
            if (opVal === null) {
              if (docVal === null || docVal === undefined || docVal === '') return false;
            } else if (a === b) {
              return false;
            }
            break;
          case '$in':
            if (!Array.isArray(opVal) || !opVal.map(String).includes(String(docVal))) return false;
            break;
          case '$nin':
            if (Array.isArray(opVal) && opVal.map(String).includes(String(docVal))) return false;
            break;
          case '$exists':
            if (opVal && docVal === undefined) return false;
            if (!opVal && docVal !== undefined) return false;
            break;
          case '$regex': {
            const re = opVal instanceof RegExp ? opVal : new RegExp(opVal, condition.$options || 'i');
            if (!re.test(docVal == null ? '' : String(docVal))) return false;
            break;
          }
          default:
            break;
        }
      }
    } else if (condition instanceof RegExp) {
      if (!condition.test(docVal == null ? '' : String(docVal))) return false;
    } else if (condition === null) {
      if (docVal !== null && docVal !== undefined && docVal !== '') return false;
    } else {
      const { a, b } = compareVals(docVal, condition);
      if (a !== b) return false;
    }
  }
  return true;
}

function sortDocs(docs, sortSpec) {
  const entries = Object.entries(sortSpec || {});
  if (!entries.length) return docs;
  return [...docs].sort((a, b) => {
    for (const [f, dir] of entries) {
      let av = getNestedVal(a, f);
      let bv = getNestedVal(b, f);
      const da = toDateSafe(av);
      const db = toDateSafe(bv);
      if (da && db) {
        av = da.getTime();
        bv = db.getTime();
      } else {
        if (av === undefined || av === null) av = '';
        if (bv === undefined || bv === null) bv = '';
      }
      if (av < bv) return -dir;
      if (av > bv) return dir;
    }
    return 0;
  });
}

function applySelect(doc, selectStr) {
  if (!selectStr || typeof selectStr !== 'string') return doc;
  const fields = selectStr.split(/\s+/).filter(Boolean);
  const excludes = fields.filter((f) => f.startsWith('-')).map((f) => f.slice(1));
  const includes = fields.filter((f) => !f.startsWith('-') && !f.startsWith('+'));

  if (includes.length > 0) {
    Object.keys(doc).forEach((k) => {
      if (k !== '_id' && k !== 'id' && k !== '_model' && !includes.includes(k)) {
        delete doc[k];
      }
    });
  }
  if (excludes.length > 0) {
    excludes.forEach((f) => delete doc[f]);
  }
  return doc;
}

/**
 * List YYYY-MM month keys between fromDate and toDate inclusive.
 */
function enumerateMonths(fromDate, toDate) {
  const start = toDateSafe(fromDate);
  const end = toDateSafe(toDate) || new Date();
  if (!start) return [];
  const months = [];
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth() + 1;
  const endY = end.getUTCFullYear();
  const endM = end.getUTCMonth() + 1;
  while (y < endY || (y === endY && m <= endM)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (months.length > 120) break; // safety bound (10 years)
  }
  return months;
}

/**
 * Inspect a Mongo-style filter for date bounds on dateFields (or month/year fields)
 * so monthly/daily storage engines only read relevant partitions.
 */
function extractDateBounds(filter = {}, dateFields = []) {
  let gte = null;
  let lte = null;
  let exactDay = null;
  let exactMonth = null;

  const inspectVal = (val) => {
    if (!val) return;
    if (val instanceof Date || typeof val === 'string') {
      const d = toDateSafe(val);
      if (d) {
        gte = d;
        lte = d;
        exactDay = getDayKey(d, false);
        exactMonth = getMonthKey(d, false);
      }
    } else if (typeof val === 'object' && !Array.isArray(val)) {
      if (val.$gte) {
        const d = toDateSafe(val.$gte);
        if (d && (!gte || d > gte)) gte = d;
      }
      if (val.$gt) {
        const d = toDateSafe(val.$gt);
        if (d && (!gte || d > gte)) gte = d;
      }
      if (val.$lte) {
        const d = toDateSafe(val.$lte);
        if (d && (!lte || d < lte)) lte = d;
      }
      if (val.$lt) {
        const d = toDateSafe(val.$lt);
        if (d) {
          const adj = new Date(d.getTime() - 1);
          if (!lte || adj < lte) lte = adj;
        }
      }
    }
  };

  for (const field of dateFields) {
    if (filter[field] !== undefined) {
      inspectVal(filter[field]);
    }
  }

  if (filter.month && filter.year) {
    const y = Number(filter.year);
    const m = Number(filter.month);
    if (y && m >= 1 && m <= 12) {
      exactMonth = `${y}-${String(m).padStart(2, '0')}`;
      gte = new Date(Date.UTC(y, m - 1, 1));
      lte = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
    }
  }

  if (Array.isArray(filter.$or)) {
    for (const sub of filter.$or) {
      for (const field of dateFields) {
        if (sub && sub[field] !== undefined) inspectVal(sub[field]);
      }
    }
  }

  return { gte, lte, exactDay, exactMonth };
}

module.exports = {
  MAX_DOC_BYTES,
  toDateSafe,
  getMonthKey,
  getDayKey,
  generatePartitionedId,
  parseIdMonthKey,
  parseAttendanceIdKeys,
  byteSize,
  convertTimestamps,
  cleanForFirestore,
  getNestedVal,
  setNestedVal,
  compareVals,
  matchFilter,
  sortDocs,
  applySelect,
  enumerateMonths,
  extractDateBounds,
};
