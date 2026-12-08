/**
 * summaryManager.js
 * Maintains pre-computed summary documents in `systemSummaries/*` and
 * uniqueness/lookup entries in `recordIndex/*` per Final_Structure.md.
 */

const { db } = require('../config/firebase');
const {
  getMonthKey,
  toDateSafe,
  convertTimestamps,
  cleanForFirestore,
} = require('../models/firestoreQueryUtils');
const {
  getIndexEntry,
  setIndexEntry,
  deleteIndexEntry,
  FieldPath,
  FieldValue,
} = require('../models/firestoreHelper');

const ACTIVE_TRIP_STATUSES = new Set(['scheduled', 'loading', 'in_transit', 'unloading', 'delayed']);
const UNPAID_INVOICE_STATUSES = new Set(['sent', 'partially_paid', 'overdue']);

const _summaryCache = new Map();
const SUMMARY_TTL = 20000;

function bustSummaryCache(key = null) {
  if (key) _summaryCache.delete(key);
  else _summaryCache.clear();
}

async function getSummaryDoc(docId, fallback = {}) {
  const hit = _summaryCache.get(docId);
  if (hit && Date.now() < hit.expiry) return hit.data;
  const snap = await db.collection('systemSummaries').doc(docId).get();
  const data = snap.exists ? convertTimestamps(snap.data()) : fallback;
  _summaryCache.set(docId, { data, expiry: Date.now() + SUMMARY_TTL });
  return data;
}

// ── Active Trips Summary (`systemSummaries/activeTrips`) ──────────────────────

async function syncActiveTrip(trip) {
  if (!trip || !trip.id) return;
  const ref = db.collection('systemSummaries').doc('activeTrips');
  const tripId = String(trip.id || trip._id);

  if (!ACTIVE_TRIP_STATUSES.has(trip.status)) {
    const snap = await ref.get();
    if (snap.exists && snap.data().trips?.[tripId]) {
      await ref.update(new FieldPath('trips', tripId), FieldValue.delete(), 'updatedAt', new Date());
    }
    bustSummaryCache('activeTrips');
    return;
  }

  const monthKey = getMonthKey(trip.scheduledDeparture || trip.createdAt, true);
  const summaryEntry = cleanForFirestore({
    id: tripId,
    tripNumber: trip.tripNumber || '',
    status: trip.status,
    vehicle: typeof trip.vehicle === 'object' ? (trip.vehicle?._id || trip.vehicle?.id || null) : (trip.vehicle || null),
    vehicleRegNo: trip.vehicleRegNo || trip.vehicle?.registrationNumber || null,
    driver: typeof trip.driver === 'object' ? (trip.driver?._id || trip.driver?.id || null) : (trip.driver || null),
    driverName: trip.driverName || trip.driver?.name || null,
    customer: typeof trip.customer === 'object' ? (trip.customer?._id || trip.customer?.id || null) : (trip.customer || null),
    customerName: trip.customerName || trip.customer?.companyName || null,
    pickupPlant: trip.pickupPlant || '',
    pickupPlantId: trip.pickupPlantId || null,
    origin: trip.origin || {},
    destination: trip.destination || {},
    scheduledDeparture: trip.scheduledDeparture || null,
    freightAmount: Number(trip.freight?.amount) || 0,
    monthKey,
    chunkId: 'chunk_000',
  });

  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({ trips: { [tripId]: summaryEntry }, updatedAt: new Date() });
  } else {
    await ref.update(new FieldPath('trips', tripId), summaryEntry, 'updatedAt', new Date());
  }
  bustSummaryCache('activeTrips');
}

async function removeActiveTrip(tripId) {
  if (!tripId) return;
  const ref = db.collection('systemSummaries').doc('activeTrips');
  const snap = await ref.get();
  if (snap.exists && snap.data().trips?.[String(tripId)]) {
    await ref.update(new FieldPath('trips', String(tripId)), FieldValue.delete(), 'updatedAt', new Date());
  }
  bustSummaryCache('activeTrips');
}

// ── Outstanding Invoices Summary (`systemSummaries/outstandingInvoices`) ──────

async function syncOutstandingInvoice(invoice) {
  if (!invoice || !(invoice.id || invoice._id)) return;
  const invId = String(invoice.id || invoice._id);
  const ref = db.collection('systemSummaries').doc('outstandingInvoices');

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : { totalOutstanding: 0, count: 0, invoices: {} };
    const invoicesMap = { ...(data.invoices || {}) };

    if (UNPAID_INVOICE_STATUSES.has(invoice.status) && Number(invoice.balanceDue) > 0) {
      const monthKey = getMonthKey(invoice.invoiceDate || invoice.createdAt, true);
      invoicesMap[invId] = cleanForFirestore({
        id: invId,
        invoiceNumber: invoice.invoiceNumber || '',
        customer: typeof invoice.customer === 'object' ? (invoice.customer?._id || invoice.customer?.id || null) : (invoice.customer || null),
        customerName: invoice.customerName || invoice.recipientDetails?.name || null,
        trip: typeof invoice.trip === 'object' ? (invoice.trip?._id || invoice.trip?.id || null) : (invoice.trip || null),
        grandTotal: Number(invoice.grandTotal) || 0,
        amountPaid: Number(invoice.amountPaid) || 0,
        balanceDue: Number(invoice.balanceDue) || 0,
        dueDate: invoice.dueDate || null,
        status: invoice.status,
        monthKey,
        chunkId: null,
      });
    } else {
      delete invoicesMap[invId];
    }

    const entries = Object.values(invoicesMap);
    const totalOutstanding = entries.reduce((s, item) => s + (Number(item.balanceDue) || 0), 0);

    tx.set(ref, {
      totalOutstanding: Number(totalOutstanding.toFixed(2)),
      count: entries.length,
      invoices: invoicesMap,
      updatedAt: new Date(),
    });
  });
  bustSummaryCache('outstandingInvoices');
}

async function removeOutstandingInvoice(invId) {
  if (!invId) return;
  const ref = db.collection('systemSummaries').doc('outstandingInvoices');
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const invoicesMap = { ...(snap.data().invoices || {}) };
    if (!invoicesMap[String(invId)]) return;
    delete invoicesMap[String(invId)];
    const entries = Object.values(invoicesMap);
    const totalOutstanding = entries.reduce((s, item) => s + (Number(item.balanceDue) || 0), 0);
    tx.set(ref, {
      totalOutstanding: Number(totalOutstanding.toFixed(2)),
      count: entries.length,
      invoices: invoicesMap,
      updatedAt: new Date(),
    });
  });
  bustSummaryCache('outstandingInvoices');
}

// ── Maintenance Alerts (`systemSummaries/alerts`) ─────────────────────────────

async function refreshMaintenanceAlerts() {
  try {
    const VehicleMaintenance = require('../models/VehicleMaintenance');
    const allRecords = await VehicleMaintenance.find({});
    const dueMaintenance = allRecords
      .filter((r) => r.nextDueDate)
      .map((r) => ({
        vehicleId: typeof r.vehicle === 'object' ? (r.vehicle._id || r.vehicle.id) : r.vehicle,
        regNo: r.vehicleRegNo || r.vehicle?.registrationNumber || '',
        maintenanceType: r.maintenanceType || '',
        nextDueDate: r.nextDueDate,
      }))
      .sort((a, b) => new Date(a.nextDueDate) - new Date(b.nextDueDate));

    await db.collection('systemSummaries').doc('alerts').set(
      cleanForFirestore({ dueMaintenance, updatedAt: new Date() })
    );
    bustSummaryCache('alerts');
  } catch (err) {
    console.warn('refreshMaintenanceAlerts warning:', err.message);
  }
}

// ── Dashboard Summary (`systemSummaries/dashboard`) ───────────────────────────

async function refreshDashboardSummary() {
  try {
    const Vehicle = require('../models/Vehicle');
    const Driver = require('../models/Driver');
    const Customer = require('../models/Customer');
    const Trip = require('../models/Trip');
    const Expense = require('../models/Expense');

    const [allVehicles, driversCount, customersCount, tripHeaders, expenseHeaders, activeTripsDoc, recentTrips] =
      await Promise.all([
        Vehicle.find({ isActive: true }),
        Driver.countDocuments(),
        Customer.countDocuments(),
        Trip.getMonthHeaders(),
        Expense.getMonthHeaders(),
        getSummaryDoc('activeTrips', { trips: {} }),
        Trip.find().sort({ createdAt: -1 }).limit(5),
      ]);

    const statusBreakdown = {};
    let active = 0;
    let inTransit = 0;
    let maintenance = 0;
    let idle = 0;

    for (const v of allVehicles) {
      const st = v.status || 'available';
      statusBreakdown[st] = (statusBreakdown[st] || 0) + 1;
      if (['active', 'idle', 'available'].includes(st)) active++;
      if (['in_transit', 'on-trip'].includes(st)) inTransit++;
      if (st === 'maintenance') maintenance++;
      if (['idle', 'available'].includes(st)) idle++;
    }

    const monthlyMetrics = {};
    const topCustomers = {};

    for (const th of tripHeaders) {
      const mk = th.monthKey;
      const stats = th.stats || {};
      const byStatus = stats.byStatus || {};
      const completedCount = Number(byStatus.completed) || 0;
      monthlyMetrics[mk] = {
        tripCount: Number(th.totalCount) || 0,
        completedCount,
        revenue: Number(stats.totalFreight) || 0,
        expenses: 0,
      };
      if (stats.byCustomer) {
        for (const [cId, cStat] of Object.entries(stats.byCustomer)) {
          if (!topCustomers[cId]) {
            topCustomers[cId] = {
              companyName: cStat.companyName || '',
              category: 'regular',
              totalRevenue: 0,
              tripCount: 0,
            };
          }
          topCustomers[cId].totalRevenue += Number(cStat.freightAmount) || 0;
          topCustomers[cId].tripCount += Number(cStat.tripCount) || 0;
        }
      }
    }

    for (const eh of expenseHeaders) {
      const mk = eh.monthKey;
      if (!monthlyMetrics[mk]) {
        monthlyMetrics[mk] = { tripCount: 0, completedCount: 0, revenue: 0, expenses: 0 };
      }
      monthlyMetrics[mk].expenses += Number(eh.totalAmount) || 0;
    }

    const plantWiseActive = {};
    for (const at of Object.values(activeTripsDoc.trips || {})) {
      const pName = at.pickupPlant;
      if (!pName) continue;
      if (!plantWiseActive[pName]) {
        plantWiseActive[pName] = { plantId: at.pickupPlantId || null, tripCount: 0, loadingAmount: 0, vehicles: [] };
      }
      plantWiseActive[pName].tripCount += 1;
      plantWiseActive[pName].loadingAmount += Number(at.freightAmount) || 0;
      if (at.vehicle && !plantWiseActive[pName].vehicles.includes(at.vehicle)) {
        plantWiseActive[pName].vehicles.push(at.vehicle);
      }
    }

    const payload = cleanForFirestore({
      fleet: {
        total: allVehicles.length,
        active,
        inTransit,
        maintenance,
        idle,
        statusBreakdown,
      },
      entities: { drivers: driversCount, customers: customersCount },
      monthlyMetrics,
      topCustomers,
      plantWiseActive,
      recentTripIds: recentTrips.map((t) => t._id || t.id),
      updatedAt: new Date(),
    });

    await db.collection('systemSummaries').doc('dashboard').set(payload);
    bustSummaryCache('dashboard');
    return payload;
  } catch (err) {
    console.warn('refreshDashboardSummary warning:', err.message);
    return null;
  }
}

// ── RecordIndex Uniqueness Helpers ────────────────────────────────────────────

async function checkDuplicateErv(ervNumber) {
  if (!ervNumber) return null;
  return getIndexEntry('erv_shard_000', String(ervNumber).trim());
}

async function registerErv(ervNumber, monthKey, tripId, chunkId = 'chunk_000') {
  if (!ervNumber) return;
  await setIndexEntry('erv_shard_000', String(ervNumber).trim(), `${monthKey}|${chunkId}|${tripId}`);
}

async function unregisterErv(ervNumber) {
  if (!ervNumber) return;
  await deleteIndexEntry('erv_shard_000', String(ervNumber).trim());
}

async function checkDuplicateInvoiceNumber(invoiceNumber) {
  if (!invoiceNumber) return null;
  return getIndexEntry('invoiceNo_shard_000', String(invoiceNumber).trim());
}

async function registerInvoiceNumber(invoiceNumber, monthKey, invoiceId, loc = 'inline') {
  if (!invoiceNumber) return;
  await setIndexEntry('invoiceNo_shard_000', String(invoiceNumber).trim(), `${monthKey}|${loc}|${invoiceId}`);
}

async function unregisterInvoiceNumber(invoiceNumber) {
  if (!invoiceNumber) return;
  await deleteIndexEntry('invoiceNo_shard_000', String(invoiceNumber).trim());
}

// ── Active Months Tracking on Driver & Customer ───────────────────────────────

async function trackDriverMonth(driverId, field, dateVal) {
  if (!driverId) return;
  try {
    const Driver = require('../models/Driver');
    const monthKey = getMonthKey(dateVal, true);
    const driver = await Driver.findById(driverId);
    if (!driver) return;
    const list = Array.isArray(driver[field]) ? [...driver[field]] : [];
    if (!list.includes(monthKey)) {
      list.push(monthKey);
      list.sort();
      await Driver.findByIdAndUpdate(driverId, { [field]: list });
    }
  } catch (_) {}
}

async function trackCustomerMonth(customerId, field, dateVal) {
  if (!customerId) return;
  try {
    const Customer = require('../models/Customer');
    const monthKey = getMonthKey(dateVal, true);
    const customer = await Customer.findById(customerId);
    if (!customer) return;
    const list = Array.isArray(customer[field]) ? [...customer[field]] : [];
    if (!list.includes(monthKey)) {
      list.push(monthKey);
      list.sort();
      await Customer.findByIdAndUpdate(customerId, { [field]: list });
    }
  } catch (_) {}
}

module.exports = {
  getSummaryDoc,
  bustSummaryCache,
  syncActiveTrip,
  removeActiveTrip,
  syncOutstandingInvoice,
  removeOutstandingInvoice,
  refreshMaintenanceAlerts,
  refreshDashboardSummary,
  checkDuplicateErv,
  registerErv,
  unregisterErv,
  checkDuplicateInvoiceNumber,
  registerInvoiceNumber,
  unregisterInvoiceNumber,
  trackDriverMonth,
  trackCustomerMonth,
};
