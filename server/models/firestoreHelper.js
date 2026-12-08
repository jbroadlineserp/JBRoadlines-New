/**
 * firestoreHelper.js
 * Optimized Firestore data layer implementing Final_Structure.md:
 *  - individual     (users, enquiries)
 *  - shardedMaster  (vehicles, drivers, customers, plants)
 *  - entityGrouped  (plantDocuments, vehicleMaintenances, freightMasters)
 *  - attendance     (driverAttendances/{YYYY-MM}/days/{YYYY-MM-DD})
 *  - monthly        (trips, invoices, expenses, ledgerEntries, ccLedgerEntries,
 *                    driverLedgerEntries, driverSettlements, mileageLogs, freightAuditLogs)
 */

const { db, admin } = require('../config/firebase');
const { v4: uuidv4 } = require('uuid');
const {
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
  matchFilter,
  sortDocs,
  applySelect,
  enumerateMonths,
  extractDateBounds,
} = require('./firestoreQueryUtils');

const FieldPath = admin.firestore.FieldPath;
const FieldValue = admin.firestore.FieldValue;

// Global registry so populate() can resolve refs via each target model's optimized reader
const MODEL_REGISTRY = new Map();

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
  pickupPlantId: 'plants',
  freightMaster: 'freightMasters',
  updatedBy: 'users',
  referenceId: null,
};

function pad3(n) {
  return String(n).padStart(3, '0');
}

function nextChunkName(currentName, prefix = 'chunk_') {
  const num = parseInt(String(currentName || `${prefix}000`).replace(prefix, ''), 10) || 0;
  return `${prefix}${pad3(num + 1)}`;
}

// ── Shared Atomic Counters & RecordIndex Helpers ─────────────────────────────

async function nextCounter(counterDocId, mapPath = null) {
  const ref = db.collection('counters').doc(counterDocId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : {};
    if (!mapPath) {
      const nextVal = (Number(data.seq) || 0) + 1;
      tx.set(ref, { seq: nextVal }, { merge: true });
      return nextVal;
    }
    const [topKey, subKey] = mapPath.split('.');
    const mapObj = { ...(data[topKey] || {}) };
    const nextVal = (Number(mapObj[subKey]) || 0) + 1;
    mapObj[subKey] = nextVal;
    tx.set(ref, { [topKey]: mapObj }, { merge: true });
    return nextVal;
  });
}

const _indexCache = new Map();
const INDEX_CACHE_TTL = 20000;

async function getIndexMap(docId) {
  const hit = _indexCache.get(docId);
  if (hit && Date.now() < hit.expiry) return hit.entries;
  const snap = await db.collection('recordIndex').doc(docId).get();
  const entries = snap.exists ? (snap.data().entries || {}) : {};
  _indexCache.set(docId, { entries, expiry: Date.now() + INDEX_CACHE_TTL });
  return entries;
}

async function getIndexEntry(docId, key) {
  if (!key) return null;
  const entries = await getIndexMap(docId);
  return entries[String(key)] || null;
}

async function setIndexEntry(docId, key, val) {
  if (!key) return;
  const ref = db.collection('recordIndex').doc(docId);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({ entries: { [String(key)]: val }, updatedAt: new Date() });
  } else {
    await ref.update(new FieldPath('entries', String(key)), val, 'updatedAt', new Date());
  }
  _indexCache.delete(docId);
}

async function deleteIndexEntry(docId, key) {
  if (!key) return;
  const ref = db.collection('recordIndex').doc(docId);
  const snap = await ref.get();
  if (snap.exists) {
    await ref.update(new FieldPath('entries', String(key)), FieldValue.delete(), 'updatedAt', new Date());
  }
  _indexCache.delete(docId);
}

// ── Main FirestoreModel Class ────────────────────────────────────────────────

class FirestoreModel {
  constructor(collectionName, options = {}) {
    this.col = collectionName;
    this.modelName = collectionName;
    this.mode = options.mode || 'individual';
    this.beforeCreate = options.beforeCreate || null;
    this.beforeUpdate = options.beforeUpdate || null;
    this.virtuals = options.virtuals || {};

    // Mode-specific configuration
    this.idPrefix = options.idPrefix || collectionName.slice(0, 3);
    this.dateFields = options.dateFields || [options.dateField || 'createdAt'];
    this.entityField = options.entityField || null;
    this.mapField = options.mapField || 'records';
    this.indexDocName = options.indexDocName || null;
    this.inlineFirst = Boolean(options.inlineFirst);
    this.keyByField = options.keyByField || 'id';
    this.buildMonthSummary = options.buildMonthSummary || null;
    this.defaultLimit = options.defaultLimit || 500;

    this._cache = new Map();
    this._cacheTTL = options.cacheTTL || 25000;

    MODEL_REGISTRY.set(collectionName, this);
  }

  _col() {
    return db.collection(this.col);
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

  _hydrateRecord(raw, idOverride = null) {
    if (!raw || typeof raw !== 'object') return null;
    const converted = convertTimestamps(raw);
    const id = idOverride || converted.id || converted._id;
    const obj = { ...converted, id, _id: id };
    for (const [key, fn] of Object.entries(this.virtuals)) {
      try {
        obj[key] = fn(obj);
      } catch (_) {
        obj[key] = null;
      }
    }
    return obj;
  }

  _toDocWrapper(obj) {
    if (!obj) return null;
    return new FirestoreDocument(obj, this);
  }

  _applyUpdateOperators(existing, updateData) {
    const merged = { ...existing };
    const data = { ...updateData };

    if (data.$inc) {
      for (const [k, v] of Object.entries(data.$inc)) {
        const cur = Number(getNestedVal(merged, k)) || 0;
        setNestedVal(merged, k, cur + Number(v));
      }
      delete data.$inc;
    }
    if (data.$push) {
      for (const [k, v] of Object.entries(data.$push)) {
        const cur = getNestedVal(merged, k);
        const arr = Array.isArray(cur) ? [...cur] : [];
        if (v && typeof v === 'object' && !v._id) {
          v._id = uuidv4();
        }
        arr.push(v);
        setNestedVal(merged, k, arr);
      }
      delete data.$push;
    }
    if (data.$set) {
      for (const [k, v] of Object.entries(data.$set)) {
        if (k.includes('.')) setNestedVal(merged, k, v);
        else merged[k] = v;
      }
      delete data.$set;
    }
    if (data.$unset) {
      for (const k of Object.keys(data.$unset)) {
        if (k.includes('.')) setNestedVal(merged, k, null);
        else merged[k] = null;
      }
      delete data.$unset;
    }

    for (const [k, v] of Object.entries(data)) {
      if (k === '_id' || k === 'id' || k === '_model') continue;
      if (k.includes('.')) setNestedVal(merged, k, v);
      else merged[k] = v;
    }

    merged.updatedAt = new Date();
    return merged;
  }

  // ── Public Query API ────────────────────────────────────────────────────────

  find(filter = {}) {
    return new FirestoreQuery(this, filter);
  }

  findOne(filter = {}) {
    return new FirestoreQueryOne(this, filter, false);
  }

  findById(id) {
    return new FirestoreQueryOne(this, id, true);
  }

  async countDocuments(filter = {}) {
    if (this.mode === 'shardedMaster' && (!filter || Object.keys(filter).length === 0)) {
      const meta = await this._getShardedMetadata();
      if (meta && typeof meta.totalRecords === 'number') return meta.totalRecords;
    }
    if (this.mode === 'monthly' && (!filter || Object.keys(filter).length === 0)) {
      const headers = await this.getMonthHeaders();
      return headers.reduce((s, h) => s + (Number(h.totalCount) || 0), 0);
    }
    const docs = await this._findRaw(filter);
    return docs.length;
  }

  async findOneAndUpdate(filter, updateData, options = {}) {
    const existing = await this.findOne(filter);
    if (!existing) return null;
    return this.findByIdAndUpdate(existing._id, updateData, options);
  }

  // ── Mode-Dispatched CRUD ────────────────────────────────────────────────────

  async create(data) {
    const now = new Date();
    let docData = {
      ...data,
      createdAt: data.createdAt || now,
      updatedAt: data.updatedAt || now,
    };

    let id = data._id || data.id;
    if (!id) {
      if (this.mode === 'monthly') {
        const primaryDate = this._resolvePrimaryDate(docData);
        if (this.col === 'driverSettlements' && docData.driver) {
          const ymCompact = getMonthKey(primaryDate, true).replace('-', '');
          id = `settle_${ymCompact}_${docData.driver}`;
        } else {
          id = generatePartitionedId(this.idPrefix, primaryDate);
        }
      } else if (this.mode === 'attendance') {
        const dayKey = getDayKey(docData.date, true).replace(/-/g, '');
        id = `att_${dayKey}_${docData.driver}`;
      } else {
        id = `${this.idPrefix}_${uuidv4().slice(0, 8)}`;
      }
    }

    delete docData._id;
    delete docData.id;

    if (this.beforeCreate) {
      docData = await this.beforeCreate(docData, id);
    }
    docData.id = id;
    docData = cleanForFirestore(docData);

    let savedObj;
    switch (this.mode) {
      case 'shardedMaster':
        savedObj = await this._createShardedMaster(id, docData);
        break;
      case 'entityGrouped':
        savedObj = await this._createEntityGrouped(id, docData);
        break;
      case 'attendance':
        savedObj = await this._createAttendance(id, docData);
        break;
      case 'monthly':
        savedObj = await this._createMonthly(id, docData);
        break;
      default:
        savedObj = await this._createIndividual(id, docData);
        break;
    }

    this._clearCache();
    return this._toDocWrapper(this._hydrateRecord(savedObj, id));
  }

  async findByIdAndUpdate(id, updateData, options = {}) {
    if (!id) return null;
    const strId = String(id);
    let updatedObj = null;

    switch (this.mode) {
      case 'shardedMaster':
        updatedObj = await this._updateShardedMaster(strId, updateData);
        break;
      case 'entityGrouped':
        updatedObj = await this._updateEntityGrouped(strId, updateData);
        break;
      case 'attendance':
        updatedObj = await this._updateAttendance(strId, updateData);
        break;
      case 'monthly':
        updatedObj = await this._updateMonthly(strId, updateData);
        break;
      default:
        updatedObj = await this._updateIndividual(strId, updateData);
        break;
    }

    this._clearCache();
    if (!updatedObj) return null;
    return this._toDocWrapper(this._hydrateRecord(updatedObj, strId));
  }

  async findByIdAndDelete(id) {
    if (!id) return null;
    const strId = String(id);
    let deletedObj = null;

    switch (this.mode) {
      case 'shardedMaster':
        deletedObj = await this._deleteShardedMaster(strId);
        break;
      case 'entityGrouped':
        deletedObj = await this._deleteEntityGrouped(strId);
        break;
      case 'attendance':
        deletedObj = await this._deleteAttendance(strId);
        break;
      case 'monthly':
        deletedObj = await this._deleteMonthly(strId);
        break;
      default:
        deletedObj = await this._deleteIndividual(strId);
        break;
    }

    this._clearCache();
    if (!deletedObj) return null;
    return this._toDocWrapper(this._hydrateRecord(deletedObj, strId));
  }

  async deleteMany(filter = {}) {
    const docs = await this._findRaw(filter);
    let deletedCount = 0;
    for (const d of docs) {
      const res = await this.findByIdAndDelete(d._id || d.id);
      if (res) deletedCount++;
    }
    this._clearCache();
    return { deletedCount };
  }

  async updateMany(filter = {}, updateData = {}) {
    const docs = await this._findRaw(filter);
    let modifiedCount = 0;
    for (const d of docs) {
      const res = await this.findByIdAndUpdate(d._id || d.id, updateData);
      if (res) modifiedCount++;
    }
    this._clearCache();
    return { modifiedCount };
  }

  // ── Internal Find By ID & Raw Find ──────────────────────────────────────────

  async _findByIdRaw(id) {
    if (!id || id === 'undefined' || id === 'null') return null;
    const strId = String(id);

    switch (this.mode) {
      case 'shardedMaster':
        return this._findByIdShardedMaster(strId);
      case 'entityGrouped':
        return this._findByIdEntityGrouped(strId);
      case 'attendance':
        return this._findByIdAttendance(strId);
      case 'monthly':
        return this._findByIdMonthly(strId);
      default:
        return this._findByIdIndividual(strId);
    }
  }

  async _findRaw(filter = {}, queryHints = {}) {
    let rawDocs = [];
    switch (this.mode) {
      case 'shardedMaster':
        rawDocs = await this._findAllShardedMaster();
        break;
      case 'entityGrouped':
        rawDocs = await this._findRawEntityGrouped(filter);
        break;
      case 'attendance':
        rawDocs = await this._findRawAttendance(filter);
        break;
      case 'monthly':
        rawDocs = await this._findRawMonthly(filter, queryHints);
        break;
      default:
        rawDocs = await this._findRawIndividual(filter);
        break;
    }

    const filtered = Object.keys(filter || {}).length > 0
      ? rawDocs.filter((doc) => matchFilter(doc, filter))
      : rawDocs;

    return filtered.map((d) => this._toDocWrapper(this._hydrateRecord(d)));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STRATEGY 1: INDIVIDUAL (users, enquiries)
  // ═══════════════════════════════════════════════════════════════════════════

  async _findByIdIndividual(id) {
    const cached = this._getCached(`id:${id}`);
    if (cached) return cached;
    const snap = await this._col().doc(id).get();
    if (!snap.exists) return null;
    const obj = this._hydrateRecord(snap.data(), snap.id);
    this._setCached(`id:${id}`, obj);
    return obj;
  }

  async _findRawIndividual(filter = {}) {
    const entries = Object.entries(filter || {});
    if (entries.length === 0) {
      const cached = this._getCached('all');
      if (cached) return cached;
      let q = this._col();
      if (this.col === 'enquiries') {
        q = q.orderBy('createdAt', 'desc').limit(100);
      }
      const snap = await q.get();
      const docs = snap.docs.map((d) => this._hydrateRecord(d.data(), d.id)).filter(Boolean);
      this._setCached('all', docs);
      return docs;
    }

    // Push first simple equality to Firestore
    let q = this._col();
    for (const [k, v] of entries) {
      if (!k.startsWith('$') && !k.includes('.') && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
        q = q.where(k, '==', v);
        break;
      }
    }
    const snap = await q.get();
    return snap.docs.map((d) => this._hydrateRecord(d.data(), d.id)).filter(Boolean);
  }

  async _createIndividual(id, data) {
    await this._col().doc(id).set(data);
    const snap = await this._col().doc(id).get();
    return { ...snap.data(), id: snap.id, _id: snap.id };
  }

  async _updateIndividual(id, updateData) {
    const ref = this._col().doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const existing = this._hydrateRecord(snap.data(), snap.id);
    let merged = this._applyUpdateOperators(existing, updateData);
    if (this.beforeUpdate) {
      merged = await this.beforeUpdate(merged, existing);
    }
    delete merged._id;
    delete merged._model;
    merged.id = id;
    const cleaned = cleanForFirestore(merged);
    await ref.set(cleaned);
    const updated = await ref.get();
    return { ...updated.data(), id: updated.id, _id: updated.id };
  }

  async _deleteIndividual(id) {
    const ref = this._col().doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const existing = this._hydrateRecord(snap.data(), snap.id);
    await ref.delete();
    return existing;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STRATEGY 2: SHARDED MASTER (vehicles, drivers, customers, plants)
  // ═══════════════════════════════════════════════════════════════════════════

  async _getShardedMetadata() {
    const cached = this._getCached('__meta__');
    if (cached) return cached;
    const snap = await this._col().doc('metadata').get();
    const meta = snap.exists
      ? snap.data()
      : { totalRecords: 0, activeCount: 0, shardCount: 1, activeShardId: 'shard_000', shardBytes: {}, index: {} };
    this._setCached('__meta__', meta);
    return meta;
  }

  async _getShard(shardId) {
    const cached = this._getCached(`shard:${shardId}`);
    if (cached) return cached;
    const snap = await this._col().doc(shardId).get();
    const data = snap.exists ? snap.data() : { shardId, recordCount: 0, estimatedBytes: 0, isFull: false, records: {} };
    this._setCached(`shard:${shardId}`, data);
    return data;
  }

  async _findAllShardedMaster() {
    const cached = this._getCached('__all_sharded__');
    if (cached) return cached;

    const meta = await this._getShardedMetadata();
    const shardIds = Object.keys(meta.shardBytes || {});
    if (shardIds.length === 0) shardIds.push(meta.activeShardId || 'shard_000');

    const docs = [];
    for (const sId of shardIds) {
      const shard = await this._getShard(sId);
      const records = shard.records || {};
      for (const [id, rec] of Object.entries(records)) {
        docs.push(this._hydrateRecord(rec, id));
      }
    }
    this._setCached('__all_sharded__', docs);
    return docs;
  }

  async _findByIdShardedMaster(id) {
    const meta = await this._getShardedMetadata();
    const shardId = meta.index?.[id];
    if (shardId) {
      const shard = await this._getShard(shardId);
      const rec = shard.records?.[id];
      return rec ? this._hydrateRecord(rec, id) : null;
    }
    // Fallback check across shards if index wasn't populated
    const all = await this._findAllShardedMaster();
    return all.find((d) => String(d._id) === id) || null;
  }

  async _createShardedMaster(id, docData) {
    const metaRef = this._col().doc('metadata');
    const newRecBytes = byteSize({ [id]: docData });

    return db.runTransaction(async (tx) => {
      const metaSnap = await tx.get(metaRef);
      const meta = metaSnap.exists
        ? metaSnap.data()
        : {
            totalRecords: 0,
            activeCount: 0,
            shardCount: 1,
            activeShardId: 'shard_000',
            shardBytes: {},
            index: {},
          };

      let targetShardId = meta.activeShardId || 'shard_000';
      let shardRef = this._col().doc(targetShardId);
      let shardSnap = await tx.get(shardRef);
      let shardData = shardSnap.exists
        ? shardSnap.data()
        : { shardId: targetShardId, recordCount: 0, estimatedBytes: 0, isFull: false, records: {} };

      const currentBytes = shardData.estimatedBytes || byteSize(shardData);
      if (shardData.recordCount > 0 && currentBytes + newRecBytes > MAX_DOC_BYTES) {
        tx.set(shardRef, { isFull: true, updatedAt: new Date() }, { merge: true });
        targetShardId = nextChunkName(targetShardId, 'shard_');
        shardRef = this._col().doc(targetShardId);
        shardData = { shardId: targetShardId, recordCount: 0, estimatedBytes: 0, isFull: false, records: {} };
        meta.shardCount = (meta.shardCount || 1) + 1;
        meta.activeShardId = targetShardId;
      }

      const records = { ...(shardData.records || {}), [id]: docData };
      const updatedShard = {
        shardId: targetShardId,
        recordCount: Object.keys(records).length,
        estimatedBytes: 0,
        isFull: false,
        updatedAt: new Date(),
        records,
      };
      updatedShard.estimatedBytes = byteSize(updatedShard);

      meta.totalRecords = (meta.totalRecords || 0) + 1;
      if (docData.isActive !== false) {
        meta.activeCount = (meta.activeCount || 0) + 1;
      }
      meta.shardBytes = { ...(meta.shardBytes || {}), [targetShardId]: updatedShard.estimatedBytes };
      meta.index = { ...(meta.index || {}), [id]: targetShardId };
      meta.updatedAt = new Date();

      tx.set(shardRef, updatedShard);
      tx.set(metaRef, meta);
      return docData;
    });
  }

  async _updateShardedMaster(id, updateData) {
    const meta = await this._getShardedMetadata();
    let shardId = meta.index?.[id];
    if (!shardId) {
      const shardIds = Object.keys(meta.shardBytes || {});
      for (const sId of shardIds) {
        const s = await this._getShard(sId);
        if (s.records && s.records[id]) {
          shardId = sId;
          break;
        }
      }
    }
    if (!shardId) return null;

    const shardRef = this._col().doc(shardId);
    const snap = await shardRef.get();
    if (!snap.exists) return null;
    const shardData = snap.data();
    const existingRaw = shardData.records?.[id];
    if (!existingRaw) return null;

    const existing = this._hydrateRecord(existingRaw, id);
    let merged = this._applyUpdateOperators(existing, updateData);
    if (this.beforeUpdate) {
      merged = await this.beforeUpdate(merged, existing);
    }
    delete merged._id;
    delete merged._model;
    merged.id = id;
    const cleaned = cleanForFirestore(merged);

    // Field-level update via FieldPath (avoids rewriting other records & avoids metadata write)
    await shardRef.update(new FieldPath('records', id), cleaned, 'updatedAt', new Date());

    // Update activeCount in metadata only if isActive actually toggled
    if (existing.isActive !== cleaned.isActive) {
      const delta = cleaned.isActive === false ? -1 : 1;
      await this._col().doc('metadata').update('activeCount', FieldValue.increment(delta), 'updatedAt', new Date());
    }

    return cleaned;
  }

  async _deleteShardedMaster(id) {
    const metaRef = this._col().doc('metadata');
    return db.runTransaction(async (tx) => {
      const metaSnap = await tx.get(metaRef);
      if (!metaSnap.exists) return null;
      const meta = metaSnap.data();
      const shardId = meta.index?.[id];
      if (!shardId) return null;

      const shardRef = this._col().doc(shardId);
      const shardSnap = await tx.get(shardRef);
      if (!shardSnap.exists) return null;
      const shardData = shardSnap.data();
      const existing = shardData.records?.[id];
      if (!existing) return null;

      const records = { ...(shardData.records || {}) };
      delete records[id];
      const updatedShard = {
        ...shardData,
        recordCount: Object.keys(records).length,
        updatedAt: new Date(),
        records,
      };
      updatedShard.estimatedBytes = byteSize(updatedShard);

      const newIndex = { ...(meta.index || {}) };
      delete newIndex[id];
      const newMeta = {
        ...meta,
        totalRecords: Math.max(0, (meta.totalRecords || 1) - 1),
        activeCount: existing.isActive !== false ? Math.max(0, (meta.activeCount || 1) - 1) : (meta.activeCount || 0),
        shardBytes: { ...(meta.shardBytes || {}), [shardId]: updatedShard.estimatedBytes },
        index: newIndex,
        updatedAt: new Date(),
      };

      tx.set(shardRef, updatedShard);
      tx.set(metaRef, newMeta);
      return existing;
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STRATEGY 3: ENTITY-GROUPED (plantDocuments, vehicleMaintenances, freightMasters)
  // ═══════════════════════════════════════════════════════════════════════════

  async _readEntityAllRecords(entityId) {
    const cached = this._getCached(`ent:${entityId}`);
    if (cached) return cached;

    const parentRef = this._col().doc(String(entityId));
    const snap = await parentRef.get();
    if (!snap.exists) return [];

    const parent = snap.data();
    const out = [];
    const inlineMap = parent[this.mapField] || {};
    for (const [id, rec] of Object.entries(inlineMap)) {
      out.push(this._hydrateRecord(rec, id));
    }

    if (parent.chunked && Array.isArray(parent.chunkList)) {
      const chunkSnaps = await Promise.all(
        parent.chunkList.map((cId) => parentRef.collection('chunks').doc(cId).get())
      );
      for (const cs of chunkSnaps) {
        if (!cs.exists) continue;
        const cMap = cs.data().records || {};
        for (const [id, rec] of Object.entries(cMap)) {
          out.push(this._hydrateRecord(rec, id));
        }
      }
    }

    this._setCached(`ent:${entityId}`, out);
    return out;
  }

  async _findRawEntityGrouped(filter = {}) {
    const entityVal = filter[this.entityField];
    if (typeof entityVal === 'string' && entityVal.trim()) {
      return this._readEntityAllRecords(entityVal.trim());
    }
    // Load all entity parent docs (e.g., 5–20 plants or 30–100 vehicles)
    const snap = await this._col().get();
    const out = [];
    for (const docSnap of snap.docs) {
      const parent = docSnap.data();
      const inlineMap = parent[this.mapField] || {};
      for (const [id, rec] of Object.entries(inlineMap)) {
        out.push(this._hydrateRecord(rec, id));
      }
      if (parent.chunked && Array.isArray(parent.chunkList)) {
        const chunkSnaps = await Promise.all(
          parent.chunkList.map((cId) => docSnap.ref.collection('chunks').doc(cId).get())
        );
        for (const cs of chunkSnaps) {
          if (!cs.exists) continue;
          const cMap = cs.data().records || {};
          for (const [id, rec] of Object.entries(cMap)) {
            out.push(this._hydrateRecord(rec, id));
          }
        }
      }
    }
    return out;
  }

  async _locateEntityRecord(id) {
    if (this.indexDocName) {
      const loc = await getIndexEntry(this.indexDocName, id);
      if (loc) {
        const [entityId, chunkLoc] = loc.split('|');
        const parentRef = this._col().doc(entityId);
        if (!chunkLoc || chunkLoc === 'inline') {
          const snap = await parentRef.get();
          const rec = snap.exists ? snap.data()[this.mapField]?.[id] : null;
          if (rec) return { entityId, docRef: parentRef, mapPath: this.mapField, record: rec };
        } else {
          const cRef = parentRef.collection('chunks').doc(chunkLoc);
          const snap = await cRef.get();
          const rec = snap.exists ? snap.data().records?.[id] : null;
          if (rec) return { entityId, docRef: cRef, mapPath: 'records', record: rec };
        }
      }
    }

    // Fallback scan across entity parent docs
    const snap = await this._col().get();
    for (const docSnap of snap.docs) {
      const parent = docSnap.data();
      if (parent[this.mapField]?.[id]) {
        return { entityId: docSnap.id, docRef: docSnap.ref, mapPath: this.mapField, record: parent[this.mapField][id] };
      }
      if (parent.chunked && Array.isArray(parent.chunkList)) {
        for (const cId of parent.chunkList) {
          const cRef = docSnap.ref.collection('chunks').doc(cId);
          const cSnap = await cRef.get();
          if (cSnap.exists && cSnap.data().records?.[id]) {
            return { entityId: docSnap.id, docRef: cRef, mapPath: 'records', record: cSnap.data().records[id] };
          }
        }
      }
    }
    return null;
  }

  async _findByIdEntityGrouped(id) {
    const located = await this._locateEntityRecord(id);
    return located ? this._hydrateRecord(located.record, id) : null;
  }

  async _createEntityGrouped(id, docData) {
    const entityId = String(docData[this.entityField] || 'default');
    const parentRef = this._col().doc(entityId);
    const countField = this.col === 'plantDocuments' ? 'docCount' : this.col === 'freightMasters' ? 'rateCount' : 'recordCount';
    const newRecBytes = byteSize({ [id]: docData });

    const chunkLoc = await db.runTransaction(async (tx) => {
      const pSnap = await tx.get(parentRef);
      const parent = pSnap.exists
        ? pSnap.data()
        : {
            [this.entityField === 'vehicle' ? 'vehicleId' : 'plantId']: entityId,
            [countField]: 0,
            estimatedBytes: 0,
            chunked: false,
            activeChunkId: null,
            chunkList: [],
            [this.mapField]: {},
          };

      if (this.entityField === 'plantId' || this.entityField === 'pickupPlant') {
        parent.plantId = entityId;
        if (docData.plantName) parent.plantName = docData.plantName;
        if (docData.pickupPlantName) parent.plantName = docData.pickupPlantName;
      } else if (this.entityField === 'vehicle') {
        parent.vehicleId = entityId;
        if (docData.vehicleRegNo) parent.vehicleNumber = docData.vehicleRegNo;
      }

      if (!parent.chunked) {
        const curBytes = parent.estimatedBytes || byteSize(parent);
        if (Object.keys(parent[this.mapField] || {}).length > 0 && curBytes + newRecBytes > MAX_DOC_BYTES) {
          // Migrate inline map to chunk_000 and create chunk_001
          const chunk0Ref = parentRef.collection('chunks').doc('chunk_000');
          const chunk0 = {
            chunkId: 'chunk_000',
            recordCount: Object.keys(parent[this.mapField] || {}).length,
            estimatedBytes: curBytes,
            isFull: true,
            createdAt: new Date(),
            updatedAt: new Date(),
            records: parent[this.mapField] || {},
          };
          const chunk1Ref = parentRef.collection('chunks').doc('chunk_001');
          const chunk1 = {
            chunkId: 'chunk_001',
            recordCount: 1,
            estimatedBytes: 0,
            isFull: false,
            createdAt: new Date(),
            updatedAt: new Date(),
            records: { [id]: docData },
          };
          chunk1.estimatedBytes = byteSize(chunk1);

          parent.chunked = true;
          parent.activeChunkId = 'chunk_001';
          parent.chunkList = ['chunk_000', 'chunk_001'];
          parent[this.mapField] = {};
          parent[countField] = chunk0.recordCount + 1;
          parent.estimatedBytes = byteSize(parent);
          parent.updatedAt = new Date();

          tx.set(chunk0Ref, chunk0);
          tx.set(chunk1Ref, chunk1);
          tx.set(parentRef, parent);
          return 'chunk_001';
        }

        const mapObj = { ...(parent[this.mapField] || {}), [id]: docData };
        parent[this.mapField] = mapObj;
        parent[countField] = Object.keys(mapObj).length;
        parent.estimatedBytes = 0;
        parent.updatedAt = new Date();
        parent.estimatedBytes = byteSize(parent);
        tx.set(parentRef, parent);
        return 'inline';
      }

      // Already chunked
      let activeChunkId = parent.activeChunkId || 'chunk_000';
      let cRef = parentRef.collection('chunks').doc(activeChunkId);
      let cSnap = await tx.get(cRef);
      let cData = cSnap.exists
        ? cSnap.data()
        : { chunkId: activeChunkId, recordCount: 0, estimatedBytes: 0, isFull: false, createdAt: new Date(), records: {} };

      const cBytes = cData.estimatedBytes || byteSize(cData);
      if (cData.recordCount > 0 && cBytes + newRecBytes > MAX_DOC_BYTES) {
        tx.set(cRef, { isFull: true, updatedAt: new Date() }, { merge: true });
        activeChunkId = nextChunkName(activeChunkId, 'chunk_');
        cRef = parentRef.collection('chunks').doc(activeChunkId);
        cData = { chunkId: activeChunkId, recordCount: 0, estimatedBytes: 0, isFull: false, createdAt: new Date(), records: {} };
        parent.chunkList = [...(parent.chunkList || []), activeChunkId];
        parent.activeChunkId = activeChunkId;
      }

      const records = { ...(cData.records || {}), [id]: docData };
      const updatedChunk = {
        ...cData,
        recordCount: Object.keys(records).length,
        updatedAt: new Date(),
        records,
      };
      updatedChunk.estimatedBytes = byteSize(updatedChunk);

      parent[countField] = (parent[countField] || 0) + 1;
      parent.updatedAt = new Date();

      tx.set(cRef, updatedChunk);
      tx.set(parentRef, parent);
      return activeChunkId;
    });

    if (this.indexDocName) {
      await setIndexEntry(this.indexDocName, id, `${entityId}|${chunkLoc}`);
    }
    return docData;
  }

  async _updateEntityGrouped(id, updateData) {
    const located = await this._locateEntityRecord(id);
    if (!located) return null;

    const existing = this._hydrateRecord(located.record, id);
    let merged = this._applyUpdateOperators(existing, updateData);
    if (this.beforeUpdate) {
      merged = await this.beforeUpdate(merged, existing);
    }
    delete merged._id;
    delete merged._model;
    merged.id = id;
    const cleaned = cleanForFirestore(merged);

    await located.docRef.update(new FieldPath(located.mapPath, id), cleaned, 'updatedAt', new Date());
    return cleaned;
  }

  async _deleteEntityGrouped(id) {
    const located = await this._locateEntityRecord(id);
    if (!located) return null;
    const existing = this._hydrateRecord(located.record, id);
    const countField = this.col === 'plantDocuments' ? 'docCount' : this.col === 'freightMasters' ? 'rateCount' : 'recordCount';

    await located.docRef.update(new FieldPath(located.mapPath, id), FieldValue.delete(), 'updatedAt', new Date());
    await this._col().doc(located.entityId).update(countField, FieldValue.increment(-1), 'updatedAt', new Date());

    if (this.indexDocName) {
      await deleteIndexEntry(this.indexDocName, id);
    }
    return existing;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STRATEGY 4: ATTENDANCE (driverAttendances/{YYYY-MM}/days/{YYYY-MM-DD})
  // ═══════════════════════════════════════════════════════════════════════════

  async getMonthlySummaryDoc(month, year) {
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const cached = this._getCached(`attMonth:${monthKey}`);
    if (cached) return cached;
    const snap = await this._col().doc(monthKey).get();
    const doc = snap.exists ? snap.data() : { month, year, totalDriversMarked: 0, summary: {} };
    this._setCached(`attMonth:${monthKey}`, doc);
    return doc;
  }

  async _findByIdAttendance(id) {
    const parsed = parseAttendanceIdKeys(id);
    if (!parsed) return null;
    const snap = await this._col().doc(parsed.monthKey).collection('days').doc(parsed.dayKey).get();
    if (!snap.exists) return null;
    const rec = snap.data().records?.[parsed.driverId];
    return rec ? this._hydrateRecord(rec, id) : null;
  }

  async _findRawAttendance(filter = {}) {
    const bounds = extractDateBounds(filter, ['date', 'createdAt']);
    if (bounds.exactDay) {
      const mKey = bounds.exactDay.slice(0, 7);
      const snap = await this._col().doc(mKey).collection('days').doc(bounds.exactDay).get();
      if (!snap.exists) return [];
      const recs = snap.data().records || {};
      return Object.values(recs).map((r) => this._hydrateRecord(r, r.id));
    }

    let months = [];
    if (bounds.gte || bounds.lte) {
      months = enumerateMonths(bounds.gte || new Date(), bounds.lte || new Date());
    } else {
      const mSnaps = await this._col().get();
      months = mSnaps.docs.map((d) => d.id);
    }

    const out = [];
    for (const mKey of months) {
      const daySnaps = await this._col().doc(mKey).collection('days').get();
      for (const ds of daySnaps.docs) {
        const recs = ds.data().records || {};
        for (const r of Object.values(recs)) {
          out.push(this._hydrateRecord(r, r.id));
        }
      }
    }
    return out;
  }

  async _recomputeMonthSummary(monthKey) {
    const [yStr, mStr] = monthKey.split('-');
    const daySnaps = await this._col().doc(monthKey).collection('days').get();
    const summary = {};
    for (const ds of daySnaps.docs) {
      const recs = ds.data().records || {};
      for (const [driverId, rec] of Object.entries(recs)) {
        if (!summary[driverId]) {
          summary[driverId] = { present: 0, absent: 0, half_day: 0, paid_leave: 0, totalWorkingDays: 0 };
        }
        const st = String(rec.status || '').toLowerCase();
        if (st === 'present') summary[driverId].present += 1;
        else if (st === 'absent') summary[driverId].absent += 1;
        else if (st === 'half_day') summary[driverId].half_day += 1;
        else if (['paid_leave', 'leave_with_pay', 'holiday'].includes(st)) summary[driverId].paid_leave += 1;
      }
    }
    for (const val of Object.values(summary)) {
      val.totalWorkingDays = val.present + val.paid_leave + val.half_day * 0.5;
    }
    await this._col().doc(monthKey).set(
      {
        month: Number(mStr),
        year: Number(yStr),
        totalDriversMarked: Object.keys(summary).length,
        updatedAt: new Date(),
        summary,
      },
      { merge: true }
    );
  }

  async upsertDayAttendanceBatch(dateVal, items, markedBy, markedByName = null) {
    const dayKey = getDayKey(dateVal, true);
    const monthKey = dayKey.slice(0, 7);
    const midnight = new Date(`${dayKey}T00:00:00.000Z`);
    const dayRef = this._col().doc(monthKey).collection('days').doc(dayKey);
    const now = new Date();

    const snap = await dayRef.get();
    const existingDay = snap.exists ? snap.data() : { date: midnight, dateStr: dayKey, markedCount: 0, records: {} };
    const records = { ...(existingDay.records || {}) };

    for (const item of items) {
      const driverId = String(item.driverId || item.driver);
      if (!driverId) continue;
      const prev = records[driverId];
      records[driverId] = cleanForFirestore({
        id: prev?.id || `att_${dayKey.replace(/-/g, '')}_${driverId}`,
        driver: driverId,
        driverName: item.driverName || prev?.driverName || null,
        date: midnight,
        status: item.status,
        markedBy,
        markedByName: markedByName || prev?.markedByName || null,
        createdAt: prev?.createdAt || now,
        updatedAt: now,
      });
    }

    await dayRef.set({
      date: midnight,
      dateStr: dayKey,
      markedCount: Object.keys(records).length,
      updatedAt: now,
      records,
    });

    await this._recomputeMonthSummary(monthKey);
    this._clearCache();
  }

  async _createAttendance(id, docData) {
    const dayKey = getDayKey(docData.date, true);
    const monthKey = dayKey.slice(0, 7);
    const midnight = new Date(`${dayKey}T00:00:00.000Z`);
    const driverId = String(docData.driver);
    const dayRef = this._col().doc(monthKey).collection('days').doc(dayKey);

    const record = {
      ...docData,
      id,
      date: midnight,
    };
    const snap = await dayRef.get();
    const records = snap.exists ? { ...(snap.data().records || {}), [driverId]: record } : { [driverId]: record };
    await dayRef.set({
      date: midnight,
      dateStr: dayKey,
      markedCount: Object.keys(records).length,
      updatedAt: new Date(),
      records,
    });
    await this._recomputeMonthSummary(monthKey);
    return record;
  }

  async _updateAttendance(id, updateData) {
    const parsed = parseAttendanceIdKeys(id);
    if (!parsed) return null;
    const dayRef = this._col().doc(parsed.monthKey).collection('days').doc(parsed.dayKey);
    const snap = await dayRef.get();
    if (!snap.exists) return null;
    const existingRaw = snap.data().records?.[parsed.driverId];
    if (!existingRaw) return null;

    const existing = this._hydrateRecord(existingRaw, id);
    const merged = cleanForFirestore(this._applyUpdateOperators(existing, updateData));
    delete merged._id;
    delete merged._model;
    merged.id = id;

    await dayRef.update(new FieldPath('records', parsed.driverId), merged, 'updatedAt', new Date());
    await this._recomputeMonthSummary(parsed.monthKey);
    return merged;
  }

  async _deleteAttendance(id) {
    const parsed = parseAttendanceIdKeys(id);
    if (!parsed) return null;
    const dayRef = this._col().doc(parsed.monthKey).collection('days').doc(parsed.dayKey);
    const snap = await dayRef.get();
    if (!snap.exists) return null;
    const existing = snap.data().records?.[parsed.driverId];
    if (!existing) return null;

    await dayRef.update(new FieldPath('records', parsed.driverId), FieldValue.delete(), 'updatedAt', new Date());
    await this._recomputeMonthSummary(parsed.monthKey);
    return existing;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STRATEGY 5: MONTHLY INLINE/CHUNKED (trips, invoices, expenses, ledgers...)
  // ═══════════════════════════════════════════════════════════════════════════

  _resolvePrimaryDate(docData) {
    if (this.col === 'driverSettlements' && docData.year && docData.month) {
      return new Date(Date.UTC(Number(docData.year), Number(docData.month) - 1, 15));
    }
    for (const f of this.dateFields) {
      if (docData[f]) {
        const d = toDateSafe(docData[f]);
        if (d) return d;
      }
    }
    return new Date();
  }

  async getMonthHeaders(monthKeys = null) {
    if (Array.isArray(monthKeys) && monthKeys.length > 0) {
      const snaps = await Promise.all(monthKeys.map((mk) => this._col().doc(mk).get()));
      return snaps
        .filter((s) => s.exists)
        .map((s) => ({ monthKey: s.id, ...convertTimestamps(s.data()) }))
        .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
    }
    const cached = this._getCached('__month_headers__');
    if (cached) return cached;
    const snap = await this._col().get();
    const headers = snap.docs
      .map((s) => ({ monthKey: s.id, ...convertTimestamps(s.data()) }))
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
    this._setCached('__month_headers__', headers);
    return headers;
  }

  async _readMonthRecords(monthKey) {
    const cached = this._getCached(`month:${monthKey}`);
    if (cached) return cached;

    const parentRef = this._col().doc(monthKey);
    const snap = await parentRef.get();
    if (!snap.exists) return [];
    const parent = snap.data();

    const out = [];
    if (this.inlineFirst && !parent.chunked && parent.records) {
      for (const [k, rec] of Object.entries(parent.records)) {
        out.push(this._hydrateRecord(rec, rec.id || k));
      }
    }

    const chunkIds = Array.isArray(parent.chunkList) ? parent.chunkList : [];
    if (chunkIds.length > 0) {
      const chunkSnaps = await Promise.all(
        chunkIds.map((cId) => parentRef.collection('chunks').doc(cId).get())
      );
      for (const cs of chunkSnaps) {
        if (!cs.exists) continue;
        const recs = cs.data().records || {};
        for (const [k, rec] of Object.entries(recs)) {
          out.push(this._hydrateRecord(rec, rec.id || k));
        }
      }
    }

    this._setCached(`month:${monthKey}`, out);
    return out;
  }

  async _findRawMonthly(filter = {}, queryHints = {}) {
    const bounds = extractDateBounds(filter, this.dateFields);
    let monthKeys = [];

    if (Array.isArray(filter?._monthKeys) && filter._monthKeys.length > 0) {
      monthKeys = [...new Set(filter._monthKeys.map(String))];
    } else if (bounds.exactMonth) {
      monthKeys = [bounds.exactMonth];
    } else if (bounds.gte || bounds.lte) {
      const existingHeaders = await this.getMonthHeaders();
      const existingSet = new Set(existingHeaders.map((h) => h.monthKey));
      const rangeMonths = enumerateMonths(bounds.gte || new Date('2023-01-01'), bounds.lte || new Date());
      monthKeys = rangeMonths.filter((m) => existingSet.has(m));
    } else {
      const headers = await this.getMonthHeaders();
      monthKeys = headers.map((h) => h.monthKey);
    }

    // Read newest months first; if query has a limit and default newest-first sort, stop early!
    monthKeys.sort((a, b) => b.localeCompare(a));
    const maxNeeded = queryHints.canEarlyStop ? queryHints.skip + queryHints.limit : Infinity;

    const out = [];
    for (const mk of monthKeys) {
      const recs = await this._readMonthRecords(mk);
      if (Object.keys(filter || {}).length > 0) {
        for (const r of recs) {
          if (matchFilter(r, filter)) out.push(r);
        }
      } else {
        out.push(...recs);
      }
      if (out.length >= maxNeeded) break;
    }
    return out;
  }

  async _locateMonthlyRecord(id) {
    // 1. Parse YYYY-MM directly from self-describing ID (0 index reads!)
    let monthKey = parseIdMonthKey(id);
    // Also support settle_YYYYMM_drv_xxx
    if (!monthKey && /^settle_(\d{4})(\d{2})_/.test(id)) {
      const m = id.match(/^settle_(\d{4})(\d{2})_/);
      monthKey = `${m[1]}-${m[2]}`;
    }

    // 2. Fallback to legacy index if ID has no embedded month
    if (!monthKey) {
      const idxLoc = await getIndexEntry(`legacy_${this.col}_000`, id);
      if (idxLoc) {
        const [mk] = idxLoc.split('|');
        monthKey = mk;
      }
    }

    const searchMonth = async (mk) => {
      const parentRef = this._col().doc(mk);
      const snap = await parentRef.get();
      if (!snap.exists) return null;
      const parent = snap.data();

      if (this.inlineFirst && !parent.chunked && parent.records) {
        for (const [k, rec] of Object.entries(parent.records)) {
          if (k === id || rec.id === id) {
            return { monthKey: mk, recordKey: k, docRef: parentRef, mapPath: 'records', inline: true, record: rec, parent };
          }
        }
      }

      for (const cId of parent.chunkList || []) {
        const cRef = parentRef.collection('chunks').doc(cId);
        const cSnap = await cRef.get();
        if (!cSnap.exists) continue;
        const recs = cSnap.data().records || {};
        for (const [k, rec] of Object.entries(recs)) {
          if (k === id || rec.id === id) {
            return { monthKey: mk, chunkId: cId, recordKey: k, docRef: cRef, mapPath: 'records', inline: false, record: rec, parent };
          }
        }
      }
      return null;
    };

    if (monthKey) {
      const found = await searchMonth(monthKey);
      if (found) return found;
    }

    // Last resort: scan existing month headers newest-first
    const headers = await this.getMonthHeaders();
    for (const h of headers) {
      if (h.monthKey === monthKey) continue;
      const found = await searchMonth(h.monthKey);
      if (found) return found;
    }
    return null;
  }

  async _findByIdMonthly(id) {
    const located = await this._locateMonthlyRecord(id);
    return located ? this._hydrateRecord(located.record, id) : null;
  }

  async _recomputeAndSaveMonthHeader(monthKey, parentOverride = null) {
    if (!this.buildMonthSummary) return;
    const parentRef = this._col().doc(monthKey);
    const parentSnap = await parentRef.get();
    if (!parentSnap.exists) return;
    const parent = parentOverride || parentSnap.data();
    const records = await this._readMonthRecords(monthKey);
    const summaryPatch = this.buildMonthSummary(records, monthKey, parent);
    await parentRef.set({ ...summaryPatch, updatedAt: new Date() }, { merge: true });
  }

  async _createMonthly(id, docData) {
    const primaryDate = this._resolvePrimaryDate(docData);
    const monthKey = getMonthKey(primaryDate, true);
    const [yStr, mStr] = monthKey.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const recordKey = this.keyByField !== 'id' && docData[this.keyByField] ? String(docData[this.keyByField]) : id;
    const parentRef = this._col().doc(monthKey);
    const newRecBytes = byteSize({ [recordKey]: docData });

    const storedAt = await db.runTransaction(async (tx) => {
      const pSnap = await tx.get(parentRef);
      const parent = pSnap.exists
        ? pSnap.data()
        : {
            month,
            year,
            activeChunkId: this.inlineFirst ? null : 'chunk_000',
            totalCount: 0,
            chunkList: this.inlineFirst ? [] : ['chunk_000'],
            ...(this.inlineFirst ? { settledCount: 0, estimatedBytes: 0, chunked: false, records: {} } : {}),
          };

      if (this.inlineFirst && !parent.chunked) {
        const curBytes = parent.estimatedBytes || byteSize(parent);
        if (Object.keys(parent.records || {}).length > 0 && curBytes + newRecBytes > MAX_DOC_BYTES) {
          // Spill inline records into chunk_000 and add new record to chunk_001
          const chunk0Ref = parentRef.collection('chunks').doc('chunk_000');
          const chunk0 = {
            chunkId: 'chunk_000',
            monthKey,
            recordCount: Object.keys(parent.records || {}).length,
            estimatedBytes: curBytes,
            isFull: true,
            createdAt: new Date(),
            updatedAt: new Date(),
            records: parent.records || {},
          };
          const chunk1Ref = parentRef.collection('chunks').doc('chunk_001');
          const chunk1 = {
            chunkId: 'chunk_001',
            monthKey,
            recordCount: 1,
            estimatedBytes: 0,
            isFull: false,
            createdAt: new Date(),
            updatedAt: new Date(),
            records: { [recordKey]: docData },
          };
          chunk1.estimatedBytes = byteSize(chunk1);

          parent.chunked = true;
          parent.activeChunkId = 'chunk_001';
          parent.chunkList = ['chunk_000', 'chunk_001'];
          parent.records = {};
          parent.totalCount = chunk0.recordCount + 1;
          if (parent.settledCount !== undefined) parent.settledCount = parent.totalCount;
          parent.estimatedBytes = byteSize(parent);
          parent.updatedAt = new Date();

          tx.set(chunk0Ref, chunk0);
          tx.set(chunk1Ref, chunk1);
          tx.set(parentRef, parent);
          return 'chunk_001';
        }

        const records = { ...(parent.records || {}), [recordKey]: docData };
        parent.records = records;
        parent.totalCount = Object.keys(records).length;
        if (parent.settledCount !== undefined) parent.settledCount = parent.totalCount;
        parent.estimatedBytes = 0;
        parent.updatedAt = new Date();
        parent.estimatedBytes = byteSize(parent);
        tx.set(parentRef, parent);
        return 'inline';
      }

      // Chunked subcollection path
      let activeChunkId = parent.activeChunkId || 'chunk_000';
      if (!Array.isArray(parent.chunkList) || parent.chunkList.length === 0) {
        parent.chunkList = [activeChunkId];
      }
      let cRef = parentRef.collection('chunks').doc(activeChunkId);
      let cSnap = await tx.get(cRef);
      let cData = cSnap.exists
        ? cSnap.data()
        : { chunkId: activeChunkId, monthKey, recordCount: 0, estimatedBytes: 0, isFull: false, createdAt: new Date(), records: {} };

      const cBytes = cData.estimatedBytes || byteSize(cData);
      if (cData.recordCount > 0 && cBytes + newRecBytes > MAX_DOC_BYTES) {
        tx.set(cRef, { isFull: true, updatedAt: new Date() }, { merge: true });
        activeChunkId = nextChunkName(activeChunkId, 'chunk_');
        cRef = parentRef.collection('chunks').doc(activeChunkId);
        cData = { chunkId: activeChunkId, monthKey, recordCount: 0, estimatedBytes: 0, isFull: false, createdAt: new Date(), records: {} };
        parent.chunkList = [...parent.chunkList, activeChunkId];
        parent.activeChunkId = activeChunkId;
      }

      const records = { ...(cData.records || {}), [recordKey]: docData };
      const updatedChunk = {
        ...cData,
        recordCount: Object.keys(records).length,
        updatedAt: new Date(),
        records,
      };
      updatedChunk.estimatedBytes = byteSize(updatedChunk);

      parent.totalCount = (parent.totalCount || 0) + 1;
      parent.updatedAt = new Date();

      tx.set(cRef, updatedChunk);
      tx.set(parentRef, parent);
      return activeChunkId;
    });

    if (!parseIdMonthKey(id) && !/^settle_(\d{4})(\d{2})_/.test(id)) {
      await setIndexEntry(`legacy_${this.col}_000`, id, `${monthKey}|${storedAt}`);
    }

    this._clearCache();
    await this._recomputeAndSaveMonthHeader(monthKey);
    return docData;
  }

  async _updateMonthly(id, updateData) {
    const located = await this._locateMonthlyRecord(id);
    if (!located) return null;

    const existing = this._hydrateRecord(located.record, id);
    let merged = this._applyUpdateOperators(existing, updateData);
    if (this.beforeUpdate) {
      merged = await this.beforeUpdate(merged, existing);
    }
    delete merged._id;
    delete merged._model;
    merged.id = id;
    const cleaned = cleanForFirestore(merged);

    await located.docRef.update(new FieldPath(located.mapPath, located.recordKey), cleaned, 'updatedAt', new Date());
    this._clearCache();
    await this._recomputeAndSaveMonthHeader(located.monthKey);
    return cleaned;
  }

  async _deleteMonthly(id) {
    const located = await this._locateMonthlyRecord(id);
    if (!located) return null;
    const existing = this._hydrateRecord(located.record, id);

    await located.docRef.update(new FieldPath(located.mapPath, located.recordKey), FieldValue.delete(), 'updatedAt', new Date());
    if (!located.inline) {
      await located.docRef.update('recordCount', FieldValue.increment(-1), 'updatedAt', new Date());
    }
    await this._col().doc(located.monthKey).update('totalCount', FieldValue.increment(-1), 'updatedAt', new Date());

    this._clearCache();
    await this._recomputeAndSaveMonthHeader(located.monthKey);
    return existing;
  }

  // ── Aggregate Compatibility (runs ONLY over matched scope) ──────────────────

  async aggregate(pipeline = []) {
    let docs;
    const firstStage = pipeline[0];
    if (firstStage && firstStage.$match) {
      const rawDocs = await this._findRaw(firstStage.$match);
      docs = rawDocs.map((d) => (typeof d.toObject === 'function' ? d.toObject() : { ...d }));
    } else {
      const rawDocs = await this._findRaw({});
      docs = rawDocs.map((d) => (typeof d.toObject === 'function' ? d.toObject() : { ...d }));
    }

    for (let i = 0; i < pipeline.length; i++) {
      const stage = pipeline[i];
      if (i === 0 && stage.$match) continue;
      if (stage.$match) {
        docs = docs.filter((d) => matchFilter(d, stage.$match));
      } else if (stage.$group) {
        docs = this._aggregateGroup(docs, stage.$group);
      } else if (stage.$sort) {
        docs = sortDocs(docs, stage.$sort);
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
          const arr = getNestedVal(doc, path);
          if (Array.isArray(arr) && arr.length > 0) {
            for (const item of arr) result.push({ ...doc, [path]: item });
          } else if (preserve) {
            result.push(doc);
          }
        }
        docs = result;
      }
    }
    return docs;
  }

  _aggregateGroup(docs, groupStage) {
    const groups = new Map();
    const idExpr = groupStage._id;

    for (const doc of docs) {
      let key;
      let groupIdVal;
      if (idExpr === null) {
        key = '__ALL__';
        groupIdVal = null;
      } else if (typeof idExpr === 'string' && idExpr.startsWith('$')) {
        key = getNestedVal(doc, idExpr.slice(1));
        if (key instanceof Date) key = key.toISOString();
        groupIdVal = key;
      } else if (typeof idExpr === 'object') {
        const parts = {};
        for (const [k, v] of Object.entries(idExpr)) {
          parts[k] = this._evalAggExpr(doc, v);
        }
        key = JSON.stringify(parts);
        groupIdVal = parts;
      } else {
        key = String(idExpr);
        groupIdVal = key;
      }

      if (!groups.has(key)) groups.set(key, { _id: groupIdVal, _docs: [] });
      groups.get(key)._docs.push(doc);
    }

    const result = [];
    for (const group of groups.values()) {
      const out = { _id: group._id };
      for (const [field, expr] of Object.entries(groupStage)) {
        if (field === '_id') continue;
        out[field] = this._evalAccumulator(group._docs, expr);
      }
      result.push(out);
    }
    return result;
  }

  _evalAccumulator(docs, expr) {
    if (typeof expr === 'object' && expr !== null) {
      const [op, valExpr] = Object.entries(expr)[0];
      switch (op) {
        case '$sum':
          return docs.reduce((s, d) => s + (Number(this._evalAggExpr(d, valExpr)) || 0), 0);
        case '$avg': {
          const vals = docs.map((d) => this._evalAggExpr(d, valExpr)).filter((v) => v != null);
          return vals.length ? vals.reduce((s, v) => s + Number(v), 0) / vals.length : 0;
        }
        case '$first':
          return this._evalAggExpr(docs[0], valExpr);
        case '$last':
          return this._evalAggExpr(docs[docs.length - 1], valExpr);
        case '$max':
          return Math.max(...docs.map((d) => Number(this._evalAggExpr(d, valExpr)) || 0));
        case '$min':
          return Math.min(...docs.map((d) => Number(this._evalAggExpr(d, valExpr)) || 0));
        case '$addToSet': {
          const set = new Set();
          docs.forEach((d) => {
            const v = this._evalAggExpr(d, valExpr);
            if (v != null) set.add(typeof v === 'object' ? JSON.stringify(v) : v);
          });
          return [...set];
        }
        case '$push':
          return docs.map((d) => this._evalAggExpr(d, valExpr));
        default:
          return null;
      }
    }
    return expr;
  }

  _evalAggExpr(doc, expr) {
    if (expr === null) return null;
    if (typeof expr === 'number') return expr;
    if (typeof expr === 'string') return expr.startsWith('$') ? getNestedVal(doc, expr.slice(1)) : expr;
    if (Array.isArray(expr)) return expr.map((e) => this._evalAggExpr(doc, e));
    if (typeof expr === 'object') {
      const [op, args] = Object.entries(expr)[0];
      switch (op) {
        case '$year': {
          const d = toDateSafe(this._evalAggExpr(doc, args));
          return d ? d.getFullYear() : null;
        }
        case '$month': {
          const d = toDateSafe(this._evalAggExpr(doc, args));
          return d ? d.getMonth() + 1 : null;
        }
        case '$sum':
          return Array.isArray(args)
            ? args.reduce((s, a) => s + (Number(this._evalAggExpr(doc, a)) || 0), 0)
            : Number(this._evalAggExpr(doc, args)) || 0;
        case '$ifNull': {
          const v = this._evalAggExpr(doc, args[0]);
          return v != null ? v : this._evalAggExpr(doc, args[1]);
        }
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
        case '$subtract': return (Number(this._evalAggExpr(doc, args[0])) || 0) - (Number(this._evalAggExpr(doc, args[1])) || 0);
        case '$add': return args.reduce((s, a) => s + (Number(this._evalAggExpr(doc, a)) || 0), 0);
        case '$multiply': return args.reduce((p, a) => p * (Number(this._evalAggExpr(doc, a)) || 0), 1);
        case '$divide': {
          const d = Number(this._evalAggExpr(doc, args[1]));
          return d ? (Number(this._evalAggExpr(doc, args[0])) || 0) / d : 0;
        }
        case '$size': {
          const arr = this._evalAggExpr(doc, args);
          return Array.isArray(arr) ? arr.length : 0;
        }
        default:
          return null;
      }
    }
    return expr;
  }

  _evalCondition(doc, cond) {
    if (typeof cond === 'boolean') return cond;
    if (typeof cond === 'object' && cond !== null) {
      const [op, args] = Object.entries(cond)[0];
      if (op === '$eq') return this._evalAggExpr(doc, args[0]) === this._evalAggExpr(doc, args[1]);
      if (op === '$ne') return this._evalAggExpr(doc, args[0]) !== this._evalAggExpr(doc, args[1]);
      if (op === '$gt') return this._evalAggExpr(doc, args[0]) > this._evalAggExpr(doc, args[1]);
      if (op === '$in') return (this._evalAggExpr(doc, args[1]) || []).includes(this._evalAggExpr(doc, args[0]));
      return !!this._evalAggExpr(doc, cond);
    }
    return !!cond;
  }

  _aggregateProject(docs, projectStage) {
    return docs.map((doc) => {
      const out = {};
      for (const [field, expr] of Object.entries(projectStage)) {
        if (expr === 0) continue;
        if (expr === 1) out[field] = getNestedVal(doc, field);
        else if (typeof expr === 'string' && expr.startsWith('$')) out[field] = getNestedVal(doc, expr.slice(1));
        else if (typeof expr === 'object') out[field] = this._evalAggExpr(doc, expr);
        else out[field] = expr;
      }
      if (!out._id && projectStage._id !== 0) out._id = doc._id;
      return out;
    });
  }

  async _aggregateLookup(docs, lookupStage) {
    const { from, localField, foreignField, as } = lookupStage;
    const targetModel = MODEL_REGISTRY.get(from);
    let foreignDocs = [];
    if (targetModel) {
      const res = await targetModel._findRaw({});
      foreignDocs = res.map((d) => (typeof d.toObject === 'function' ? d.toObject() : d));
    }
    return docs.map((doc) => {
      let localVal = getNestedVal(doc, localField);
      if (localVal && typeof localVal === 'object') localVal = localVal._id || localVal.id || localVal;
      const matches = foreignDocs.filter((fd) => {
        let fv = getNestedVal(fd, foreignField);
        if (fv && typeof fv === 'object') fv = fv._id || fv.id || fv;
        return String(fv) === String(localVal);
      });
      return { ...doc, [as]: matches };
    });
  }

  createInstance(data) {
    return new FirestoreDocumentInstance(data, this);
  }
}

// ── Batched / Cached Populate Helper ──────────────────────────────────────────

async function populateBatch(docs, populateSpecs) {
  if (!docs || docs.length === 0 || !populateSpecs || populateSpecs.length === 0) return;

  for (const spec of populateSpecs) {
    let fieldPath;
    let selectFields = null;
    let nestedPopulates = [];

    if (typeof spec === 'string') {
      fieldPath = spec;
    } else if (typeof spec === 'object' && spec.field) {
      if (typeof spec.field === 'object' && spec.field.path) {
        fieldPath = spec.field.path;
        selectFields = spec.field.select || spec.select || null;
        if (spec.field.populate) {
          nestedPopulates = Array.isArray(spec.field.populate) ? spec.field.populate : [spec.field.populate];
        }
      } else {
        fieldPath = spec.field;
        selectFields = spec.select || null;
      }
    }
    if (!fieldPath) continue;

    // Support space-separated fields like .populate('party createdBy verifiedBy')
    const fields = String(fieldPath).split(/\s+/).filter(Boolean);
    for (const field of fields) {
      const colName = FIELD_TO_COLLECTION[field];
      if (!colName) continue;
      const targetModel = MODEL_REGISTRY.get(colName);
      if (!targetModel) continue;

      const idsToFetch = new Set();
      for (const doc of docs) {
        const refVal = doc[field];
        if (!refVal) continue;
        const refId = typeof refVal === 'object' ? (refVal._id || refVal.id) : refVal;
        if (refId && (typeof refId === 'string' || typeof refId === 'number')) {
          idsToFetch.add(String(refId));
        }
      }
      if (idsToFetch.size === 0) continue;

      // Resolve all unique IDs (for shardedMaster, loads 1 shard total!)
      const resolvedMap = new Map();
      if (targetModel.mode === 'shardedMaster') {
        const allMaster = await targetModel._findAllShardedMaster();
        allMaster.forEach((m) => resolvedMap.set(String(m._id), m));
      } else {
        await Promise.all(
          [...idsToFetch].map(async (rid) => {
            const obj = await targetModel._findByIdRaw(rid);
            if (obj) resolvedMap.set(rid, obj);
          })
        );
      }

      const childDocsToNestedPopulate = [];
      for (const doc of docs) {
        const refVal = doc[field];
        if (!refVal) continue;
        const refId = String(typeof refVal === 'object' ? (refVal._id || refVal.id) : refVal);
        const found = resolvedMap.get(refId);
        if (!found) continue;
        let copy = { ...found };
        if (selectFields) {
          copy = applySelect(copy, selectFields);
        }
        doc[field] = copy;
        childDocsToNestedPopulate.push(copy);
      }

      if (nestedPopulates.length > 0 && childDocsToNestedPopulate.length > 0) {
        await populateBatch(
          childDocsToNestedPopulate,
          nestedPopulates.map((np) => (typeof np === 'string' ? { field: np } : { field: np }))
        );
      }
    }
  }
}

// ── Document Wrapper ──────────────────────────────────────────────────────────

class FirestoreDocument {
  constructor(data, model) {
    Object.assign(this, data);
    this._model = model;
    this._id = data._id || data.id;
  }

  toObject() {
    const out = { ...this };
    delete out._model;
    return out;
  }

  toJSON() {
    return this.toObject();
  }

  async save() {
    const id = this._id;
    const payload = { ...this };
    delete payload._model;
    delete payload._id;
    delete payload.id;
    const updated = await this._model.findByIdAndUpdate(id, payload);
    if (updated) {
      Object.assign(this, updated.toObject());
    }
    return this;
  }

  async deleteOne() {
    return this._model.findByIdAndDelete(this._id);
  }

  async populate(fieldOrFields, selectFields) {
    const specs = Array.isArray(fieldOrFields)
      ? fieldOrFields.map((f) => ({ field: f, select: selectFields }))
      : [{ field: fieldOrFields, select: selectFields }];
    await populateBatch([this], specs);
    return this;
  }

  select() {
    return this;
  }
}

class FirestoreDocumentInstance {
  constructor(data, model) {
    Object.assign(this, data);
    this._model = model;
    this._isNew = true;
  }

  toObject() {
    const out = { ...this };
    delete out._model;
    delete out._isNew;
    return out;
  }

  toJSON() {
    return this.toObject();
  }

  async save() {
    const created = await this._model.create(this.toObject());
    Object.assign(this, created.toObject());
    this._isNew = false;
    return this;
  }
}

// ── Query Builders ────────────────────────────────────────────────────────────

class FirestoreQuery {
  constructor(model, filter = {}) {
    this._model = model;
    this._filter = { ...filter };
    this._sortSpec = { createdAt: -1 };
    this._limitN = 1000;
    this._skipN = 0;
    this._populateFields = [];
    this._selectFields = null;
    this.model = model;
    this.modelName = model.modelName;
  }

  getFilter() {
    return this._filter;
  }

  where(additionalFilter) {
    Object.assign(this._filter, additionalFilter);
    return this;
  }

  sort(spec) {
    if (typeof spec === 'string') {
      this._sortSpec = {};
      spec
        .split(/\s+/)
        .filter(Boolean)
        .forEach((s) => {
          if (s.startsWith('-')) this._sortSpec[s.slice(1)] = -1;
          else this._sortSpec[s] = 1;
        });
    } else if (spec && typeof spec === 'object') {
      this._sortSpec = spec;
    }
    return this;
  }

  skip(n) {
    this._skipN = Number(n) || 0;
    return this;
  }

  limit(n) {
    this._limitN = Number(n) || 1000;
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
    const sortKeys = Object.keys(this._sortSpec || {});
    const isDefaultDescSort =
      sortKeys.length === 1 &&
      (sortKeys[0] === 'createdAt' || sortKeys[0] === 'scheduledDeparture' || sortKeys[0] === 'invoiceDate' || sortKeys[0] === 'expenseDate' || sortKeys[0] === 'transactionDate') &&
      this._sortSpec[sortKeys[0]] === -1;

    let docs = await this._model._findRaw(this._filter, {
      skip: this._skipN,
      limit: this._limitN,
      canEarlyStop: isDefaultDescSort && this._limitN < 500,
    });

    docs = sortDocs(docs, this._sortSpec);
    docs = docs.slice(this._skipN, this._skipN + this._limitN);

    if (this._populateFields.length > 0) {
      await populateBatch(docs, this._populateFields);
    }

    if (this._selectFields) {
      docs.forEach((doc) => applySelect(doc, this._selectFields));
    }

    return docs;
  }

  then(resolve, reject) {
    return this._exec().then(resolve, reject);
  }

  catch(fn) {
    return this._exec().catch(fn);
  }

  [Symbol.asyncIterator]() {
    return this._exec()[Symbol.asyncIterator]();
  }
}

class FirestoreQueryOne {
  constructor(model, filterOrId, isFindById = false) {
    this._model = model;
    this._filter = isFindById ? null : filterOrId;
    this._id = isFindById ? String(filterOrId) : null;
    this._isFindById = isFindById;
    this._selectFields = null;
    this._populateFields = [];
    this._sortSpec = null;
    this.modelName = model.modelName;
  }

  sort(spec) {
    if (typeof spec === 'string') {
      this._sortSpec = {};
      spec
        .split(/\s+/)
        .filter(Boolean)
        .forEach((s) => {
          if (s.startsWith('-')) this._sortSpec[s.slice(1)] = -1;
          else this._sortSpec[s] = 1;
        });
    } else if (spec && typeof spec === 'object') {
      this._sortSpec = spec;
    }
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
      const raw = await this._model._findByIdRaw(this._id);
      doc = raw ? this._model._toDocWrapper(raw) : null;
    } else {
      let docs = await this._model._findRaw(this._filter || {});
      if (this._sortSpec && docs.length > 1) {
        docs = sortDocs(docs, this._sortSpec);
      }
      if (docs.length > 0) doc = docs[0];
    }

    if (!doc) return null;

    if (this._populateFields.length > 0) {
      await populateBatch([doc], this._populateFields);
    }

    if (this._selectFields) {
      applySelect(doc, this._selectFields);
    }

    return doc;
  }

  then(resolve, reject) {
    return this._exec().then(resolve, reject);
  }

  catch(fn) {
    return this._exec().catch(fn);
  }
}

module.exports = {
  FirestoreModel,
  MODEL_REGISTRY,
  nextCounter,
  getIndexMap,
  getIndexEntry,
  setIndexEntry,
  deleteIndexEntry,
  FieldPath,
  FieldValue,
};
