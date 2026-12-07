/**
 * firestoreHelper.js
 * Provides a Mongoose-like interface on top of Firebase Firestore.
 * Each model file creates an instance of FirestoreModel.
 */

const { db } = require('../config/firebase');
const { v4: uuidv4 } = require('uuid');

class FirestoreModel {
  /**
   * @param {string} collectionName - Firestore collection name
   * @param {Object} options
   * @param {Function} options.beforeCreate - hook called before create (like pre-save on new doc)
   * @param {Function} options.beforeUpdate - hook called before update
   * @param {Object}  options.virtuals     - object of { fieldName: fn(doc) } for computed fields
   */
  constructor(collectionName, options = {}) {
    this.col = collectionName;
    this.beforeCreate = options.beforeCreate || null;
    this.beforeUpdate = options.beforeUpdate || null;
    this.virtuals = options.virtuals || {};
    this.modelName = collectionName; // for queryBuilder compatibility
    this._cache = new Map();
    this._cacheTTL = 15000; // 15 seconds TTL
  }

  _clearCache() {
    this._cache.clear();
  }

  _getCached(key) {
    const entry = this._cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiry) {
      this._cache.delete(key);
      return null;
    }
    return entry.val;
  }

  _setCached(key, val) {
    this._cache.set(key, { val, expiry: Date.now() + this._cacheTTL });
  }

  async _getAllDocsCached() {
    const cached = this._getCached('__all_docs__');
    if (cached) return cached;
    const snap = await this._col().get();
    const docs = snap.docs.map(d => this._toObj(d)).filter(Boolean);
    this._setCached('__all_docs__', docs);
    return docs;
  }

  // ── Internal: get collection ref ──────────────────────────────────────────
  _col() {
    return db.collection(this.col);
  }

  // ── Internal: convert Firestore doc to plain object ───────────────────────
  _toObj(snap) {
    if (!snap || !snap.exists) return null;
    const data = snap.data();
    // Convert Firestore Timestamps to JS Dates
    const converted = this._convertTimestamps(data);
    const obj = { ...converted, id: snap.id, _id: snap.id };
    // Apply virtuals safely
    for (const [key, fn] of Object.entries(this.virtuals)) {
      try {
        obj[key] = fn(obj);
      } catch (vErr) {
        obj[key] = null;
      }
    }
    return obj;
  }

  _convertTimestamps(data) {
    if (!data || typeof data !== 'object') return data;
    if (Array.isArray(data)) return data.map(item => this._convertTimestamps(item));
    const result = {};
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && typeof v.toDate === 'function') {
        result[k] = v.toDate();
      } else if (v && typeof v === 'object' && (typeof v._seconds === 'number' || typeof v.seconds === 'number')) {
        const secs = typeof v._seconds === 'number' ? v._seconds : v.seconds;
        result[k] = new Date(secs * 1000);
      } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        result[k] = this._convertTimestamps(v);
      } else {
        result[k] = v;
      }
    }
    return result;
  }

  // Clean undefined fields (Firestore doesn't allow undefined)
  _clean(data) {
    if (!data || typeof data !== 'object') return data;
    if (Array.isArray(data)) return data.map(i => this._clean(i));
    const out = {};
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (typeof v === 'function') continue;
      if (v instanceof Date) { out[k] = v; continue; }
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out[k] = this._clean(v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  // ── Internal: apply in-memory filters (for complex Mongo operators) ────────
  _applyFilter(docs, filter) {
    if (!filter || Object.keys(filter).length === 0) return docs;
    return docs.filter(doc => this._matchFilter(doc, filter));
  }

  _compareVals(a, b) {
    if (a === undefined || a === null) return { a, b };
    if (b === undefined || b === null) return { a, b };

    const isADate = (a instanceof Date) || (typeof a === 'string' && !isNaN(Date.parse(a)) && a.length >= 10);
    const isBDate = (b instanceof Date) || (typeof b === 'string' && !isNaN(Date.parse(b)) && b.length >= 10);

    if (isADate && isBDate) {
      return {
        a: new Date(a).getTime(),
        b: new Date(b).getTime()
      };
    }
    return { a, b };
  }

  _matchFilter(doc, filter) {
    for (const [key, condition] of Object.entries(filter)) {
      if (key === '$or') {
        if (!condition.some(sub => this._matchFilter(doc, sub))) return false;
        continue;
      }
      if (key === '$and') {
        if (!condition.every(sub => this._matchFilter(doc, sub))) return false;
        continue;
      }
      const docVal = this._getNestedVal(doc, key);
      if (condition !== null && typeof condition === 'object' && !Array.isArray(condition) && !(condition instanceof Date) && !(condition instanceof RegExp)) {
        for (const [op, opVal] of Object.entries(condition)) {
          const { a, b } = this._compareVals(docVal, opVal);
          switch (op) {
            case '$gt':  if (a === undefined || a === null || !(a > b)) return false; break;
            case '$gte': if (a === undefined || a === null || !(a >= b)) return false; break;
            case '$lt':  if (a === undefined || a === null || !(a < b)) return false; break;
            case '$lte': if (a === undefined || a === null || !(a <= b)) return false; break;
            case '$ne':  if (a === b) return false; break;
            case '$in':  if (!opVal.includes(docVal)) return false; break;
            case '$nin': if (opVal.includes(docVal)) return false; break;
            case '$exists': if (opVal && docVal === undefined) return false; if (!opVal && docVal !== undefined) return false; break;
            case '$regex': {
              const re = opVal instanceof RegExp ? opVal : new RegExp(opVal, condition.$options || 'i');
              if (!re.test(docVal)) return false;
              break;
            }
            default: break;
          }
        }
      } else if (condition instanceof RegExp) {
        if (!condition.test(docVal)) return false;
      } else if (condition === null) {
        if (docVal !== null && docVal !== undefined && docVal !== '') return false;
      } else {
        const { a, b } = this._compareVals(docVal, condition);
        if (a !== b) return false;
      }
    }
    return true;
  }

  _getNestedVal(obj, path) {
    return path.split('.').reduce((o, k) => (o != null ? o[k] : undefined), obj);
  }

  // ── countDocuments ────────────────────────────────────────────────────────
  async countDocuments(filter = {}) {
    const docs = await this._findRaw(filter);
    return docs.length;
  }

  // ── findById ──────────────────────────────────────────────────────────────
  findById(id) {
    return new FirestoreQueryOne(this, id, true);
  }

  // ── findOne ───────────────────────────────────────────────────────────────
  findOne(filter = {}) {
    return new FirestoreQueryOne(this, filter, false);
  }

  // ── find ──────────────────────────────────────────────────────────────────
  find(filter = {}) {
    return new FirestoreQuery(this, filter);
  }

  // ── Internal raw find ─────────────────────────────────────────────────────
  // Pushes AT MOST ONE filter field to Firestore server-side to avoid full
  // collection scans — without requiring composite indexes.
  // Priority: range filters ($gte/$lt) > equality > everything else in-memory.
  async _findRaw(filter = {}) {
    const cleanFilter = {};
    const stringDateFields = ['scheduledDeparture', 'actualArrival', 'licenseExpiryDate', 'invoiceDate', 'dueDate', 'workOrderDate'];
    const timestampDateFields = ['expenseDate', 'paymentDate', 'transactionDate', 'createdAt', 'updatedAt'];

    for (const [key, val] of Object.entries(filter)) {
      if (stringDateFields.includes(key)) {
        if (val instanceof Date) {
          cleanFilter[key] = val.toISOString();
        } else if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof RegExp)) {
          const cleanObj = {};
          for (const [op, opVal] of Object.entries(val)) {
            cleanObj[op] = (opVal instanceof Date) ? opVal.toISOString() : opVal;
          }
          cleanFilter[key] = cleanObj;
        } else {
          cleanFilter[key] = val;
        }
      } else if (timestampDateFields.includes(key)) {
        if (typeof val === 'string' && !isNaN(Date.parse(val)) && val.length >= 10) {
          cleanFilter[key] = new Date(val);
        } else if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date) && !(val instanceof RegExp)) {
          const cleanObj = {};
          for (const [op, opVal] of Object.entries(val)) {
            cleanObj[op] = (typeof opVal === 'string' && !isNaN(Date.parse(opVal)) && opVal.length >= 10) ? new Date(opVal) : opVal;
          }
          cleanFilter[key] = cleanObj;
        } else {
          cleanFilter[key] = val;
        }
      } else {
        cleanFilter[key] = val;
      }
    }

    let query = this._col();
    const entries = Object.entries(cleanFilter);

    // If small collection or complex key, do full scan + in-memory filter for 100% date type accuracy
    const isSmallCollection = ['expenses', 'ledgerentries', 'vehiclemaintenances', 'trips', 'plants', 'vehicles', 'drivers', 'customers', 'driverledgerentries', 'driversettlements', 'driverattendances', 'ccledgerentries'].includes((this.col || '').toLowerCase());
    const hasComplexKey = entries.some(([k]) => k === '$or' || k === '$and' || k.includes('.'));

    if (isSmallCollection || hasComplexKey || entries.length === 0) {
      const allDocs = await this._getAllDocsCached();
      let docs = allDocs;
      if (entries.length > 0) docs = this._applyFilter(docs, cleanFilter);
      return docs.map(d => new FirestoreDocument(d, this));
    }

    // Find the best single field to push server-side (range filter preferred)
    let serverKey = null;
    let serverOps = null;  // array of [firestoreOp, value] pairs
    const inMemoryFilters = {};

    // First pass: look for a range filter field to push
    for (const [key, condition] of entries) {
      if (serverKey) { inMemoryFilters[key] = condition; continue; }
      if (condition !== null && typeof condition === 'object' && !Array.isArray(condition) &&
          !(condition instanceof Date) && !(condition instanceof RegExp)) {
        const ops = [];
        let allSupported = true;
        for (const [op, opVal] of Object.entries(condition)) {
          if      (op === '$gte') ops.push(['>=', opVal]);
          else if (op === '$gt')  ops.push(['>',  opVal]);
          else if (op === '$lte') ops.push(['<=', opVal]);
          else if (op === '$lt')  ops.push(['<',  opVal]);
          else { allSupported = false; break; }
        }
        if (ops.length > 0 && allSupported) {
          serverKey = key;
          serverOps = ops;
        } else {
          inMemoryFilters[key] = condition;
        }
      } else {
        inMemoryFilters[key] = condition; // equality/complex — handle below
      }
    }

    // Second pass: if no range filter found, pick first simple equality
    if (!serverKey) {
      const newInMemory = {};
      let pickedEquality = false;
      for (const [key, condition] of entries) {
        if (!pickedEquality &&
            (typeof condition === 'string' || typeof condition === 'number' || typeof condition === 'boolean')) {
          serverKey = key;
          serverOps = [['==', condition]];
          pickedEquality = true;
        } else {
          newInMemory[key] = condition;
        }
      }
      Object.assign(inMemoryFilters, newInMemory);
    }

    // Apply the one server-side filter
    if (serverKey && serverOps) {
      for (const [op, val] of serverOps) {
        query = query.where(serverKey, op, val);
      }
    }

    const snap = await query.get();
    let docs = snap.docs.map(d => this._toObj(d)).filter(Boolean);

    // Apply all remaining filters in memory
    if (Object.keys(inMemoryFilters).length > 0) {
      docs = this._applyFilter(docs, inMemoryFilters);
    }

    return docs.map(d => new FirestoreDocument(d, this));
  }


  // ── create ────────────────────────────────────────────────────────────────
  async create(data) {
    const id = data._id || data.id || uuidv4();
    const now = new Date();
    let docData = {
      ...data,
      createdAt: data.createdAt || now,
      updatedAt: data.updatedAt || now,
    };
    delete docData._id;
    delete docData.id;

    if (this.beforeCreate) {
      docData = await this.beforeCreate(docData, id);
    }

    docData = this._clean(docData);
    await this._col().doc(id).set(docData);
    this._clearCache();
    const snap = await this._col().doc(id).get();
    const created = this._toObj(snap);
    return new FirestoreDocument(created, this);
  }

  // ── findByIdAndUpdate ─────────────────────────────────────────────────────
  async findByIdAndUpdate(id, updateData, options = {}) {
    if (!id) return null;
    const ref = this._col().doc(String(id));
    const snap = await ref.get();
    if (!snap.exists) return null;

    let data = { ...updateData };
    // Handle Mongoose $inc, $push, $set operators
    const existing = this._toObj(snap);
    if (data.$inc) {
      for (const [k, v] of Object.entries(data.$inc)) {
        const cur = this._getNestedVal(existing, k) || 0;
        this._setNestedVal(data, k, cur + v);
      }
      delete data.$inc;
    }
    if (data.$push) {
      for (const [k, v] of Object.entries(data.$push)) {
        const cur = this._getNestedVal(existing, k) || [];
        this._setNestedVal(data, k, [...cur, v]);
      }
      delete data.$push;
    }
    if (data.$set) {
      Object.assign(data, data.$set);
      delete data.$set;
    }
    if (data.$unset) {
      for (const k of Object.keys(data.$unset)) {
        data[k] = null;
      }
      delete data.$unset;
    }
    delete data._id; delete data.id;
    data.updatedAt = new Date();

    if (this.beforeUpdate) {
      data = await this.beforeUpdate(data, existing);
    }

    data = this._clean(data);
    await ref.update(data);
    this._clearCache();
    const updated = await ref.get();
    const result = this._toObj(updated);
    return new FirestoreDocument(result, this);
  }

  // ── findByIdAndDelete ─────────────────────────────────────────────────────
  async findByIdAndDelete(id) {
    if (!id) return null;
    const ref = this._col().doc(String(id));
    const snap = await ref.get();
    if (!snap.exists) return null;
    const doc = this._toObj(snap);
    await ref.delete();
    this._clearCache();
    return new FirestoreDocument(doc, this);
  }

  // ── deleteMany ────────────────────────────────────────────────────────────
  async deleteMany(filter = {}) {
    const docs = await this.find(filter);
    const batch = db.batch();
    for (const d of docs) {
      batch.delete(this._col().doc(d._id));
    }
    await batch.commit();
    this._clearCache();
    return { deletedCount: docs.length };
  }

  // ── updateMany ────────────────────────────────────────────────────────────
  async updateMany(filter = {}, updateData = {}) {
    const docs = await this.find(filter);
    if (!docs || docs.length === 0) return { modifiedCount: 0 };
    const CHUNK_SIZE = 450;
    let modifiedCount = 0;
    for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
      const chunk = docs.slice(i, i + CHUNK_SIZE);
      const batch = db.batch();
      for (const d of chunk) {
        let data = { ...updateData };
        if (data.$set) {
          Object.assign(data, data.$set);
          delete data.$set;
        }
        if (data.$unset) {
          for (const k of Object.keys(data.$unset)) {
            data[k] = null;
          }
          delete data.$unset;
        }
        delete data._id; delete data.id;
        data.updatedAt = new Date();
        if (this.beforeUpdate) {
          data = await this.beforeUpdate(data, d);
        }
        data = this._clean(data);
        batch.set(this._col().doc(d._id), data, { merge: true });
        modifiedCount++;
      }
      await batch.commit();
    }
    this._clearCache();
    return { modifiedCount };
  }


  // ── aggregate (simplified — handles common patterns) ─────────────────────
  async aggregate(pipeline) {
    let docs;
    const firstStage = pipeline[0];
    if (firstStage && firstStage.$match) {
      // Use optimized _findRaw (which pushes filters to firestore server-side)
      const rawDocs = await this._findRaw(firstStage.$match);
      docs = rawDocs.map(d => (d && typeof d.toObject === 'function' ? d.toObject() : (d && typeof d === 'object' ? { ...d } : d)));
    } else {
      // Fallback to full scan if no initial $match
      const snap = await this._col().get();
      docs = snap.docs.map(d => ({ ...this._toObj(d) }));
    }

    for (const stage of pipeline) {
      if (stage.$match) {
        docs = this._applyFilter(docs, stage.$match);
      } else if (stage.$group) {
        docs = this._aggregateGroup(docs, stage.$group);
      } else if (stage.$sort) {
        docs = this._aggregateSort(docs, stage.$sort);
      } else if (stage.$limit) {
        docs = docs.slice(0, stage.$limit);
      } else if (stage.$skip) {
        docs = docs.slice(stage.$skip);
      } else if (stage.$project) {
        docs = this._aggregateProject(docs, stage.$project);
      } else if (stage.$lookup) {
        docs = await this._aggregateLookup(docs, stage.$lookup);
      } else if (stage.$unwind) {
        const path = typeof stage.$unwind === 'string' ? stage.$unwind.replace(/^\$/, '') : stage.$unwind.path.replace(/^\$/, '');
        const preserve = typeof stage.$unwind === 'object' && stage.$unwind.preserveNullAndEmptyArrays;
        const result = [];
        for (const doc of docs) {
          const arr = this._getNestedVal(doc, path);
          if (Array.isArray(arr) && arr.length > 0) {
            for (const item of arr) {
              result.push({ ...doc, [path]: item });
            }
          } else if (preserve) {
            result.push(doc);
          }
        }
        docs = result;
      } else if (stage.$facet) {
        // Run sub-pipelines
        const facetResult = {};
        for (const [key, subPipeline] of Object.entries(stage.$facet)) {
          facetResult[key] = await this._runSubPipeline([...docs], subPipeline);
        }
        docs = [facetResult];
      }
    }
    return docs;
  }

  async _runSubPipeline(docs, pipeline) {
    for (const stage of pipeline) {
      if (stage.$match) docs = this._applyFilter(docs, stage.$match);
      else if (stage.$group) docs = this._aggregateGroup(docs, stage.$group);
      else if (stage.$sort) docs = this._aggregateSort(docs, stage.$sort);
      else if (stage.$limit) docs = docs.slice(0, stage.$limit);
      else if (stage.$project) docs = this._aggregateProject(docs, stage.$project);
    }
    return docs;
  }

  _aggregateGroup(docs, groupStage) {
    const groups = new Map();
    const idExpr = groupStage._id;

    for (const doc of docs) {
      // Compute group key
      let key;
      if (idExpr === null) {
        key = '__ALL__';
      } else if (typeof idExpr === 'string' && idExpr.startsWith('$')) {
        key = this._getNestedVal(doc, idExpr.slice(1));
        if (key instanceof Date) key = key.toISOString();
      } else if (typeof idExpr === 'object') {
        const parts = {};
        for (const [k, v] of Object.entries(idExpr)) {
          if (typeof v === 'string' && v.startsWith('$')) {
            parts[k] = this._evalAggExpr(doc, v);
          } else if (typeof v === 'object') {
            // e.g. { $year: '$scheduledDeparture' }
            parts[k] = this._evalAggExpr(doc, v);
          } else {
            parts[k] = v;
          }
        }
        key = JSON.stringify(parts);
        // store parts for retrieval
        if (!groups.has(key)) {
          groups.set(key, { _id: parts, _docs: [] });
        }
        groups.get(key)._docs.push(doc);
        continue;
      } else {
        key = String(idExpr);
      }

      if (!groups.has(key)) {
        groups.set(key, { _id: key === '__ALL__' ? null : key, _docs: [] });
      }
      groups.get(key)._docs.push(doc);
    }

    const result = [];
    for (const [, group] of groups) {
      const out = { _id: group._id };
      for (const [field, expr] of Object.entries(groupStage)) {
        if (field === '_id') continue;
        out[field] = this._evalAccumulator(group._docs, expr, doc => doc);
      }
      result.push(out);
    }
    return result;
  }

  _evalAccumulator(docs, expr, docFn) {
    if (typeof expr === 'object') {
      const [op, valExpr] = Object.entries(expr)[0];
      switch (op) {
        case '$sum': return docs.reduce((s, d) => s + (this._evalAggExpr(d, valExpr) || 0), 0);
        case '$avg': {
          const vals = docs.map(d => this._evalAggExpr(d, valExpr)).filter(v => v != null);
          return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
        }
        case '$first': return this._evalAggExpr(docs[0], valExpr);
        case '$last':  return this._evalAggExpr(docs[docs.length - 1], valExpr);
        case '$max':   return Math.max(...docs.map(d => this._evalAggExpr(d, valExpr) || 0));
        case '$min':   return Math.min(...docs.map(d => this._evalAggExpr(d, valExpr) || 0));
        case '$addToSet': {
          const set = new Set();
          docs.forEach(d => { const v = this._evalAggExpr(d, valExpr); if (v != null) set.add(typeof v === 'object' ? JSON.stringify(v) : v); });
          return [...set];
        }
        case '$push': return docs.map(d => this._evalAggExpr(d, valExpr));
        default: return null;
      }
    }
    return expr;
  }

  _evalAggExpr(doc, expr) {
    if (expr === null) return null;
    if (typeof expr === 'number') return expr;
    if (typeof expr === 'string') {
      if (expr.startsWith('$')) return this._getNestedVal(doc, expr.slice(1));
      return expr;
    }
    if (Array.isArray(expr)) return expr.map(e => this._evalAggExpr(doc, e));
    if (typeof expr === 'object') {
      const [op, args] = Object.entries(expr)[0];
      switch (op) {
        case '$year': { const d = this._evalAggExpr(doc, args); return d ? new Date(d).getFullYear() : null; }
        case '$month': { const d = this._evalAggExpr(doc, args); return d ? new Date(d).getMonth() + 1 : null; }
        case '$sum': {
          if (Array.isArray(args)) return args.reduce((s, a) => s + (this._evalAggExpr(doc, a) || 0), 0);
          return this._evalAggExpr(doc, args) || 0;
        }
        case '$ifNull': { const v = this._evalAggExpr(doc, args[0]); return v != null ? v : this._evalAggExpr(doc, args[1]); }
        case '$cond': {
          const cond = Array.isArray(args) ? args[0] : args.if;
          const thenVal = Array.isArray(args) ? args[1] : args.then;
          const elseVal = Array.isArray(args) ? args[2] : args.else;
          return this._evalCondition(doc, cond) ? this._evalAggExpr(doc, thenVal) : this._evalAggExpr(doc, elseVal);
        }
        case '$eq': return this._evalAggExpr(doc, args[0]) === this._evalAggExpr(doc, args[1]);
        case '$ne': return this._evalAggExpr(doc, args[0]) !== this._evalAggExpr(doc, args[1]);
        case '$gt': return this._evalAggExpr(doc, args[0]) > this._evalAggExpr(doc, args[1]);
        case '$gte': return this._evalAggExpr(doc, args[0]) >= this._evalAggExpr(doc, args[1]);
        case '$lt': return this._evalAggExpr(doc, args[0]) < this._evalAggExpr(doc, args[1]);
        case '$lte': return this._evalAggExpr(doc, args[0]) <= this._evalAggExpr(doc, args[1]);
        case '$subtract': return (this._evalAggExpr(doc, args[0]) || 0) - (this._evalAggExpr(doc, args[1]) || 0);
        case '$add': return args.reduce((s, a) => s + (this._evalAggExpr(doc, a) || 0), 0);
        case '$multiply': return args.reduce((p, a) => p * (this._evalAggExpr(doc, a) || 0), 1);
        case '$divide': { const d = this._evalAggExpr(doc, args[1]); return d ? this._evalAggExpr(doc, args[0]) / d : 0; }
        case '$size': { const arr = this._evalAggExpr(doc, args); return Array.isArray(arr) ? arr.length : 0; }
        case '$reduce': {
          const input = this._evalAggExpr(doc, args.input) || [];
          let acc = this._evalAggExpr(doc, args.initialValue);
          for (const item of input) {
            const ctx = { ...doc, '$$value': acc, '$$this': item };
            acc = this._evalAggExpr(ctx, args.in);
          }
          return acc;
        }
        case '$exists': return this._evalAggExpr(doc, args) !== undefined;
        default: return null;
      }
    }
    return expr;
  }

  _evalCondition(doc, cond) {
    if (typeof cond === 'boolean') return cond;
    if (typeof cond === 'object') {
      const [op, args] = Object.entries(cond)[0];
      switch (op) {
        case '$eq': return this._evalAggExpr(doc, args[0]) === this._evalAggExpr(doc, args[1]);
        case '$ne': return this._evalAggExpr(doc, args[0]) !== this._evalAggExpr(doc, args[1]);
        case '$gt': return this._evalAggExpr(doc, args[0]) > this._evalAggExpr(doc, args[1]);
        case '$in': return (this._evalAggExpr(doc, args[1]) || []).includes(this._evalAggExpr(doc, args[0]));
        default: return !!this._evalAggExpr(doc, cond);
      }
    }
    return !!cond;
  }

  _aggregateSort(docs, sortStage) {
    return [...docs].sort((a, b) => {
      for (const [field, dir] of Object.entries(sortStage)) {
        const aVal = this._getNestedVal(a, field);
        const bVal = this._getNestedVal(b, field);
        if (aVal < bVal) return -dir;
        if (aVal > bVal) return dir;
      }
      return 0;
    });
  }

  _aggregateProject(docs, projectStage) {
    return docs.map(doc => {
      const out = {};
      for (const [field, expr] of Object.entries(projectStage)) {
        if (expr === 0) continue; // exclude
        if (expr === 1) {
          out[field] = this._getNestedVal(doc, field);
        } else if (typeof expr === 'string' && expr.startsWith('$')) {
          out[field] = this._getNestedVal(doc, expr.slice(1));
        } else if (typeof expr === 'object') {
          out[field] = this._evalAggExpr(doc, expr);
        } else {
          out[field] = expr;
        }
      }
      if (!out._id && projectStage._id !== 0) out._id = doc._id;
      return out;
    });
  }

  async _aggregateLookup(docs, lookupStage) {
    const { from, localField, foreignField, as } = lookupStage;
    const foreignSnap = await db.collection(from).get();
    const foreignDocs = foreignSnap.docs.map(d => ({ ...d.data(), _id: d.id, id: d.id }));

    return docs.map(doc => {
      let localVal = this._getNestedVal(doc, localField);
      if (localVal && typeof localVal === 'object') {
        localVal = localVal._id || localVal.id || localVal;
      }
      const matches = foreignDocs.filter(fd => {
        let fv = this._getNestedVal(fd, foreignField);
        if (fv && typeof fv === 'object') {
          fv = fv._id || fv.id || fv;
        }
        return String(fv) === String(localVal);
      });
      return { ...doc, [as]: matches };
    });
  }

  _evalExpr(doc, expr) {
    if (typeof expr === 'string' && expr.startsWith('$')) {
      return this._getNestedVal(doc, expr.slice(1));
    }
    return expr;
  }

  _setNestedVal(obj, path, value) {
    const keys = path.split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!cur[keys[i]]) cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
  }

  // ── Compatibility: allow using as constructor (new Model()) ───────────────
  createInstance(data) {
    return new FirestoreDocumentInstance(data, this);
  }
}

// ── FirestoreDocument — Represents a fetched doc with instance methods ──────
class FirestoreDocument {
  constructor(data, model) {
    Object.assign(this, data);
    this._model = model;
    this._id = data._id || data.id;
  }

  toObject() { return { ...this }; }
  toJSON()   { return { ...this }; }

  async save(options = {}) {
    const id = this._id;
    let data = { ...this };
    delete data._model;
    delete data._id;
    delete data.id;
    data.updatedAt = new Date();
    if (this._model && this._model.beforeUpdate) {
      data = await this._model.beforeUpdate(data, this);
    }
    const cleaned = this._model._clean(data);
    await this._model._col().doc(id).set(cleaned, { merge: true });
    const snap = await this._model._col().doc(id).get();
    const updated = this._model._toObj(snap);
    Object.assign(this, updated);
    return this;
  }

  async deleteOne() {
    await this._model._col().doc(this._id).delete();
  }

  // populate() — fetch referenced documents
  async populate(fieldOrFields, selectFields) {
    const fields = Array.isArray(fieldOrFields) ? fieldOrFields : [fieldOrFields];
    for (const fieldSpec of fields) {
      let field, select;
      if (typeof fieldSpec === 'string') {
        [field, select] = fieldSpec.split(' ').length > 1 ? [fieldSpec.split(' ')[0], null] : [fieldSpec, selectFields];
      } else {
        field = fieldSpec;
        select = selectFields;
      }
      let refId = this[field];
      if (!refId) continue;
      if (typeof refId === 'object') {
        refId = refId._id || refId.id;
      }
      if (!refId || (typeof refId !== 'string' && typeof refId !== 'number')) continue;
      // Infer collection from field name
      const colName = inferCollection(field);
      if (!colName) continue;
      try {
        const snap = await db.collection(colName).doc(String(refId)).get();
        if (snap.exists) {
          let populated = { ...snap.data(), _id: snap.id, id: snap.id };
          // Convert timestamps
          populated = convertTimestamps(populated);
          // Apply select filter
          if (select) {
            const fields2 = select.split(' ').filter(f => !f.startsWith('-'));
            const excludes = select.split(' ').filter(f => f.startsWith('-')).map(f => f.slice(1));
            if (fields2.length > 0) {
              const filtered = {};
              fields2.forEach(f => { filtered[f] = populated[f]; });
              filtered._id = populated._id;
              populated = filtered;
            }
            if (excludes.length > 0) {
              excludes.forEach(f => delete populated[f]);
            }
          }
          this[field] = populated;
        }
      } catch (e) { /* ignore */ }
    }
    return this;
  }

  select(fields) { return this; } // no-op on document level
}

// ── FirestoreDocumentInstance — for `new Model(data); doc.save()` pattern ───
class FirestoreDocumentInstance {
  constructor(data, model) {
    Object.assign(this, data);
    this._model = model;
    this._isNew = true;
  }

  toObject() { return { ...this }; }
  toJSON()   { return { ...this }; }

  async save(options = {}) {
    const data = { ...this };
    delete data._model;
    delete data._isNew;
    const created = await this._model.create(data);
    Object.assign(this, created);
    this._isNew = false;
    return this;
  }
}

// ── Field → Collection name map ───────────────────────────────────────────────
const FIELD_TO_COLLECTION = {
  vehicle: 'vehicles',
  driver: 'drivers',
  customer: 'customers',
  invoice: 'invoices',
  trip: 'trips',
  createdBy: 'users',
  paidBy: 'users',
  approvedBy: 'users',
  verifiedBy: 'users',
  markedBy: 'users',
  party: 'customers',
  linkedTrip: 'trips',
  linkedVehicle: 'vehicles',
  linkedDriver: 'drivers',
  currentVehicle: 'vehicles',
  currentDriver: 'drivers',
  assignedPlant: 'plants',
  pickupPlant: 'plants',
  freightMaster: 'freightMasters',
  updatedBy: 'users',
  referenceId: null,
};

function inferCollection(field) {
  return FIELD_TO_COLLECTION[field] || null;
}

function convertTimestamps(data) {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) return data.map(convertTimestamps);
  const result = {};
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v.toDate === 'function') result[k] = v.toDate();
    else if (v && typeof v === 'object' && (typeof v._seconds === 'number' || typeof v.seconds === 'number')) {
      const secs = typeof v._seconds === 'number' ? v._seconds : v.seconds;
      result[k] = new Date(secs * 1000);
    }
    else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) result[k] = convertTimestamps(v);
    else result[k] = v;
  }
  return result;
}

// ── QueryBuilder compatibility wrapper ───────────────────────────────────────
class FirestoreQuery {
  constructor(model, filter = {}) {
    this._model = model;
    this._filter = filter;
    this._sortSpec = { createdAt: -1 };
    this._limitN = 1000;
    this._skipN = 0;
    this._populateFields = [];
    this._selectFields = null;
    this.model = model; // for countDocuments call in queryBuilder
    this.modelName = model.modelName;
  }

  getFilter() { return this._filter; }

  where(additionalFilter) {
    Object.assign(this._filter, additionalFilter);
    return this;
  }

  sort(spec) {
    if (typeof spec === 'string') {
      this._sortSpec = {};
      spec.split(' ').forEach(s => {
        if (s.startsWith('-')) this._sortSpec[s.slice(1)] = -1;
        else this._sortSpec[s] = 1;
      });
    } else {
      this._sortSpec = spec;
    }
    return this;
  }

  skip(n) { this._skipN = n; return this; }
  limit(n) { this._limitN = n; return this; }
  select(fields) { this._selectFields = fields; return this; }

  populate(field, select) {
    this._populateFields.push({ field, select });
    return this;
  }

  async _exec() {
    let docs = await this._model._findRaw(this._filter);

    // Sort
    const sortEntries = Object.entries(this._sortSpec);
    if (sortEntries.length) {
      docs.sort((a, b) => {
        for (const [f, d] of sortEntries) {
          let av = a[f], bv = b[f];
          if (av instanceof Date) av = av.getTime();
          else if (typeof av === 'string' && !isNaN(Date.parse(av)) && av.length >= 10) av = new Date(av).getTime();

          if (bv instanceof Date) bv = bv.getTime();
          else if (typeof bv === 'string' && !isNaN(Date.parse(bv)) && bv.length >= 10) bv = new Date(bv).getTime();

          if (av < bv) return -d;
          if (av > bv) return d;
        }
        return 0;
      });
    }

    // Pagination
    docs = docs.slice(this._skipN, this._skipN + this._limitN);

    // Populate
    for (const { field, select } of this._populateFields) {
      await Promise.all(docs.map(doc => doc.populate(field, select)));
    }

    // Select
    if (this._selectFields) {
      const selectStr = typeof this._selectFields === 'string' ? this._selectFields : '';
      const fields = selectStr.split(' ');
      const excludes = fields.filter(f => f.startsWith('-')).map(f => f.slice(1));
      const includes = fields.filter(f => f && !f.startsWith('-') && !f.startsWith('+'));

      docs.forEach(doc => {
        if (includes.length > 0) {
          const original = { ...doc };
          Object.keys(doc).forEach(k => {
            if (k !== '_id' && k !== 'id' && k !== '_model' && !includes.includes(k)) {
              delete doc[k];
            }
          });
        }
        if (excludes.length > 0) {
          excludes.forEach(f => delete doc[f]);
        }
      });
    }

    return docs;
  }

  then(resolve, reject) { return this._exec().then(resolve, reject); }
  catch(fn) { return this._exec().catch(fn); }
  [Symbol.asyncIterator]() { return this._exec()[Symbol.asyncIterator](); }
}

// ── Single document query builder ────────────────────────────────────────────
class FirestoreQueryOne {
  constructor(model, filterOrId, isFindById = false) {
    this._model = model;
    this._filter = isFindById ? null : filterOrId;
    this._id = isFindById ? String(filterOrId) : null;
    this._isFindById = isFindById;
    this._selectFields = null;
    this._populateFields = [];
    this.modelName = model.modelName;
  }

  sort(spec) {
    return this;
  }

  select(fields) {
    this._selectFields = fields;
    return this;
  }

  populate(field, select) {
    this._populateFields.push({ field, select });
    return this;
  }

  async _exec() {
    let doc = null;
    if (this._isFindById) {
      if (!this._id || this._id === 'undefined' || this._id === 'null') return null;
      const snap = await this._model._col().doc(this._id).get();
      if (!snap.exists) return null;
      const data = this._model._toObj(snap);
      doc = new FirestoreDocument(data, this._model);
    } else {
      const docs = await this._model._findRaw(this._filter);
      if (docs.length > 0) {
        doc = docs[0];
      }
    }

    if (!doc) return null;

    // Apply populate
    for (const { field, select } of this._populateFields) {
      await doc.populate(field, select);
    }

    // Apply select
    if (this._selectFields) {
      const selectStr = typeof this._selectFields === 'string' ? this._selectFields : '';
      const fields = selectStr.split(' ');
      const excludes = fields.filter(f => f.startsWith('-')).map(f => f.slice(1));
      const includes = fields.filter(f => f && !f.startsWith('-') && !f.startsWith('+'));

      if (includes.length > 0) {
        Object.keys(doc).forEach(k => {
          if (k !== '_id' && k !== 'id' && k !== '_model' && !includes.includes(k)) {
            delete doc[k];
          }
        });
      }
      if (excludes.length > 0) {
        excludes.forEach(f => delete doc[f]);
      }
    }

    return doc;
  }

  then(resolve, reject) { return this._exec().then(resolve, reject); }
  catch(fn) { return this._exec().catch(fn); }
}

module.exports = { FirestoreModel };
