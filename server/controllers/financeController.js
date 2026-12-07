const LedgerEntry = require('../models/LedgerEntry');
const Invoice = require('../models/Invoice');
const Expense = require('../models/Expense');
const Trip = require('../models/Trip');
const Customer = require('../models/Customer');
const Vehicle = require('../models/Vehicle');
const Plant = require('../models/Plant');
const Driver = require('../models/Driver');
const DriverSettlement = require('../models/DriverSettlement');
const DriverAttendance = require('../models/DriverAttendance');
const { buildQuery } = require('../utils/queryBuilder');
const { syncExpenseToDriverLedger } = require('../utils/driverLedgerHelper');

// ── Simple in-memory cache (no extra npm package needed) ─────────────────────
// Stores { data, expiresAt } keyed by a cache key string.
const _cache = new Map();
const _getCache = (key) => {
  const entry = _cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { _cache.delete(key); return null; }
  return entry.data;
};
const _setCache = (key, data, ttlMs) => _cache.set(key, { data, expiresAt: Date.now() + ttlMs });
const _bustCache = (...prefixes) => {
  for (const [k] of _cache) {
    if (prefixes.some(p => k.startsWith(p))) _cache.delete(k);
  }
};
const CACHE_3MIN = 3 * 60 * 1000;
const CACHE_5MIN = 5 * 60 * 1000;

exports.bustFinanceCache = () => _bustCache('vehicle-profitability');


exports.getLedger = async (req, res, next) => {
  try {
    const { query, pagination } = buildQuery(req.query, LedgerEntry);
    const rawEntries = await query.populate('party', 'companyName').populate('createdBy', 'name').sort({ transactionDate: -1 });
    // Fuel/diesel and CCMS expenses are not part of general ledger
    const entries = (rawEntries || []).filter((e) => {
      const debitAcc = String(e.debitAccount || '').toLowerCase();
      const pMode = String(e.paymentMode || '').toLowerCase();
      const desc = String(e.description || '').toLowerCase();
      if (pMode === 'ccms') return false;
      if (debitAcc.includes('fuel') || debitAcc.includes('diesel')) return false;
      if (desc.includes('fuel expense') || desc.includes('diesel expense')) return false;
      return true;
    });
    res.status(200).json({ success: true, count: entries.length, pagination, data: entries });
  } catch (err) { next(err); }
};

exports.getLedgerEntry = async (req, res, next) => {
  try {
    const entry = await LedgerEntry.findById(req.params.id).populate('party createdBy verifiedBy');
    if (!entry) return res.status(404).json({ success: false, message: 'Ledger entry not found.' });
    res.status(200).json({ success: true, data: entry });
  } catch (err) { next(err); }
};

exports.createLedgerEntry = async (req, res, next) => {
  try {
    req.body.createdBy = req.user.id;
    const isExpense = req.body.entryType === 'expense' || req.body.entryType === 'payment_made';
    const isCash = String(req.body.paymentMode || '').toLowerCase() === 'cash' || String(req.body.creditAccount || '').toLowerCase() === 'cash';
    if (isExpense && isCash) {
      req.body.debitAmt = 0; // Cash expense is track record only - not deducted from balance
      req.body.isCashExpense = true;
    }
    const entry = await LedgerEntry.create(req.body);
    res.status(201).json({ success: true, message: 'Ledger entry created.', data: entry });
  } catch (err) { next(err); }
};

exports.updateLedgerEntry = async (req, res, next) => {
  try {
    const allowed = ['debitAccount','creditAccount','debitAmt','creditAmt','amount','description','narration','transactionDate','entryType','paymentMode','isCashExpense'];
    const updates = {};
    allowed.forEach((f) => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });
    const isExpense = (updates.entryType === 'expense' || updates.entryType === 'payment_made' || req.body.entryType === 'expense' || req.body.entryType === 'payment_made');
    const isCash = String(updates.paymentMode || req.body.paymentMode || '').toLowerCase() === 'cash' || String(updates.creditAccount || req.body.creditAccount || '').toLowerCase() === 'cash';
    if (isExpense && isCash) {
      updates.debitAmt = 0;
      updates.isCashExpense = true;
    }
    const entry = await LedgerEntry.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!entry) return res.status(404).json({ success: false, message: 'Ledger entry not found.' });
    res.status(200).json({ success: true, message: 'Ledger entry updated.', data: entry });
  } catch (err) { next(err); }
};

// Helper functions for date extraction
function getDocDate(val) {
  if (!val) return null;
  if (val && typeof val === 'object' && typeof val.toDate === 'function') return val.toDate();
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (val && typeof val === 'object' && typeof val._seconds === 'number') return new Date(val._seconds * 1000);
  if (val && typeof val === 'object' && typeof val.seconds === 'number') return new Date(val.seconds * 1000);
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

function getYearMonth(val) {
  if (!val) return null;
  if (typeof val === 'string' && /^\d{4}-\d{2}/.test(val)) {
    const parts = val.split('-');
    return { year: parseInt(parts[0], 10), month: parseInt(parts[1], 10) };
  }
  const d = getDocDate(val);
  if (!d) return null;
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

exports.getProfitLoss = async (req, res, next) => {
  try {
    const { from, to, fiscalYear } = req.query;
    const allEntries = await LedgerEntry.find({});
    const fromDate = from ? new Date(from) : null;
    const toDate = to ? new Date(to) : null;

    const filtered = (allEntries || []).filter(entry => {
      if (fiscalYear && entry.fiscalYear !== fiscalYear) return false;
      const d = getDocDate(entry.transactionDate || entry.date || entry.createdAt);
      if (fromDate && d && d < fromDate) return false;
      if (toDate && d && d > toDate) return false;
      return true;
    });

    const incomeMap = {};
    const expenseMap = {};

    filtered.forEach(entry => {
      const amt = Number(entry.amount) || 0;
      const type = entry.entryType;
      if (['income', 'payment_received'].includes(type)) {
        const acct = entry.creditAccount || 'General Income';
        incomeMap[acct] = (incomeMap[acct] || 0) + amt;
      } else if (['expense', 'payment_made'].includes(type)) {
        const acct = entry.debitAccount || 'General Expense';
        expenseMap[acct] = (expenseMap[acct] || 0) + amt;
      }
    });

    const income = Object.entries(incomeMap).map(([_id, total]) => ({ _id, total })).sort((a, b) => b.total - a.total);
    const expenses = Object.entries(expenseMap).map(([_id, total]) => ({ _id, total })).sort((a, b) => b.total - a.total);

    const totalIncome  = income.reduce((s, i) => s + i.total, 0);
    const totalExpense = expenses.reduce((s, i) => s + i.total, 0);

    res.status(200).json({
      success: true,
      data: {
        income,
        expenses,
        totalIncome,
        totalExpense,
        netProfit: totalIncome - totalExpense,
        profitMargin: totalIncome > 0 ? (((totalIncome - totalExpense) / totalIncome) * 100).toFixed(2) : 0,
      },
    });
  } catch (err) { next(err); }
};

exports.getTrialBalance = async (req, res, next) => {
  try {
    const { fiscalYear } = req.query;
    const allEntries = await LedgerEntry.find({});
    const filtered = (allEntries || []).filter(e => !fiscalYear || e.fiscalYear === fiscalYear);

    const debitMap = {};
    const creditMap = {};

    filtered.forEach(e => {
      const amt = Number(e.amount) || 0;
      if (e.debitAccount) debitMap[e.debitAccount] = (debitMap[e.debitAccount] || 0) + amt;
      if (e.creditAccount) creditMap[e.creditAccount] = (creditMap[e.creditAccount] || 0) + amt;
    });

    const debits = Object.entries(debitMap).map(([_id, totalDebit]) => ({ _id, totalDebit }));
    const credits = Object.entries(creditMap).map(([_id, totalCredit]) => ({ _id, totalCredit }));

    res.status(200).json({ success: true, data: { debits, credits } });
  } catch (err) { next(err); }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get finance summary — total revenue, expenses, profit (monthly/yearly)
// @route   GET /api/v1/finance/summary
// @access  Private (admin, accountant, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.getFinanceSummary = async (req, res, next) => {
  try {
    const { year, month } = req.query;
    const _cacheKey = `finance-summary:${year||''}:${month||''}`;
    const _cached = _getCache(_cacheKey);
    if (_cached) return res.status(200).json(_cached);

    const targetYear = year ? parseInt(year, 10) : new Date().getFullYear();
    const targetMonth = month ? parseInt(month, 10) : null;

    const [allTrips, allExpenses, allInvoices] = await Promise.all([
      Trip.find({ status: { $ne: 'cancelled' } }),
      Expense.find({}),
      Invoice.find({}),
    ]);

    // Filter trips for selected year/month
    const filteredTrips = (allTrips || []).filter(t => {
      const ym = getYearMonth(t.scheduledDeparture || t.createdAt || t.date);
      if (!ym) return false;
      if (ym.year !== targetYear) return false;
      if (targetMonth && ym.month !== targetMonth) return false;
      return true;
    });

    // Filter expenses for selected year/month
    const filteredExpenses = (allExpenses || []).filter(e => {
      const ym = getYearMonth(e.expenseDate || e.createdAt || e.date);
      if (!ym) return false;
      if (ym.year !== targetYear) return false;
      if (targetMonth && ym.month !== targetMonth) return false;
      return true;
    });

    // Filter invoices for selected year/month
    const filteredInvoices = (allInvoices || []).filter(inv => {
      const ym = getYearMonth(inv.invoiceDate || inv.createdAt || inv.date);
      if (!ym) return false;
      if (ym.year !== targetYear) return false;
      if (targetMonth && ym.month !== targetMonth) return false;
      return true;
    });

    // Calculate revenue: sum of trip freight in that period
    const totalFreightRevenue = filteredTrips.reduce((sum, t) => sum + (Number(t.freight?.amount) || 0), 0);
    const invoiceTotalBilled = filteredInvoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || Number(inv.total) || 0), 0);
    const totalRevenue = totalFreightRevenue > 0 ? totalFreightRevenue : invoiceTotalBilled;

    // Calculate expenses in that period
    const totalExpenses = filteredExpenses.reduce((sum, e) => sum + (Number(e.totalAmount) || Number(e.amount) || 0), 0);

    // Invoice breakdown by status
    const statusMap = {};
    filteredInvoices.forEach(inv => {
      const st = inv.status || 'draft';
      if (!statusMap[st]) statusMap[st] = { count: 0, total: 0 };
      statusMap[st].count += 1;
      statusMap[st].total += Number(inv.grandTotal) || Number(inv.total) || 0;
    });
    const invoiceStatusBreakdown = Object.entries(statusMap).map(([status, val]) => ({
      _id: status,
      count: val.count,
      total: val.total,
    }));

    const responseData = {
      period: { year: targetYear, month: targetMonth || (new Date().getMonth() + 1) },
      revenue: {
        total: totalRevenue,
        invoiceCount: filteredTrips.length || filteredInvoices.length,
        byStatus: invoiceStatusBreakdown,
      },
      expenses: {
        total: totalExpenses,
        expenseCount: filteredExpenses.length,
      },
      profit: totalRevenue - totalExpenses,
      profitMargin: totalRevenue > 0 ? Number(((totalRevenue - totalExpenses) / totalRevenue * 100).toFixed(2)) : 0,
      trips: {
        total: filteredTrips.length,
        completed: filteredTrips.length,
        totalFreight: totalFreightRevenue,
      },
    };

    _setCache(_cacheKey, { success: true, data: responseData }, CACHE_3MIN);
    res.status(200).json({ success: true, data: responseData });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get month-by-month cashflow data
// @route   GET /api/v1/finance/cashflow
// @access  Private (admin, accountant, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.getCashflow = async (req, res, next) => {
  try {
    const { months = 12 } = req.query;
    const _cacheKey = `cashflow:${months}`;
    const _cached = _getCache(_cacheKey);
    if (_cached) return res.status(200).json(_cached);

    const limit = parseInt(months, 10) || 12;
    const now = new Date();
    const monthsArr = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const [allTrips, allExpenses, allInvoices] = await Promise.all([
      Trip.find({ status: { $ne: 'cancelled' } }),
      Expense.find({}),
      Invoice.find({}),
    ]);

    // Build timeline buckets for the last N months
    const timeline = [];
    for (let i = limit - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      timeline.push({
        year: d.getFullYear(),
        month: d.getMonth() + 1,
        monthName: monthsArr[d.getMonth()],
        revenue: 0,
        expenses: 0,
      });
    }

    // Accumulate trip freight revenue into timeline buckets
    (allTrips || []).forEach(t => {
      const ym = getYearMonth(t.scheduledDeparture || t.createdAt || t.date);
      if (!ym) return;
      const bucket = timeline.find(b => b.year === ym.year && b.month === ym.month);
      if (bucket) {
        bucket.revenue += Number(t.freight?.amount) || 0;
      }
    });

    // Also include any invoice payments if trips freight is missing for that bucket
    (allInvoices || []).forEach(inv => {
      const ym = getYearMonth(inv.invoiceDate || inv.createdAt || inv.date);
      if (!ym) return;
      const bucket = timeline.find(b => b.year === ym.year && b.month === ym.month);
      if (bucket && bucket.revenue === 0) {
        bucket.revenue += Number(inv.amountPaid) || Number(inv.grandTotal) || 0;
      }
    });

    // Accumulate expenses
    (allExpenses || []).forEach(e => {
      const ym = getYearMonth(e.expenseDate || e.createdAt || e.date);
      if (!ym) return;
      const bucket = timeline.find(b => b.year === ym.year && b.month === ym.month);
      if (bucket) {
        bucket.expenses += Number(e.totalAmount) || Number(e.amount) || 0;
      }
    });

    const monthly = timeline.map(b => ({
      month: b.monthName,
      year: b.year,
      revenue: Math.round(b.revenue),
      expenses: Math.round(b.expenses),
      netCashflow: Math.round(b.revenue - b.expenses),
    }));

    const totalRevenue = monthly.reduce((s, c) => s + c.revenue, 0);
    const totalExpenses = monthly.reduce((s, c) => s + c.expenses, 0);

    const cfResponse = {
      success: true,
      data: {
        totalRevenue,
        totalExpenses,
        netCashflow: totalRevenue - totalExpenses,
        monthly,
      },
    };
    _setCache(_cacheKey, cfResponse, CACHE_5MIN);
    res.status(200).json(cfResponse);
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get top 5 customers by revenue
// @route   GET /api/v1/finance/top-customers
// @access  Private (admin, accountant, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.getTopCustomers = async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 5;

    const [allTrips, allCustomers] = await Promise.all([
      Trip.find({ status: { $ne: 'cancelled' } }),
      Customer.find({}),
    ]);

    const custMap = {};
    (allCustomers || []).forEach(c => {
      const id = String(c._id || c.id || '');
      if (id) custMap[id] = c;
    });

    const groupMap = {};
    (allTrips || []).forEach(t => {
      let custId = '';
      let custObj = null;
      if (t.customer) {
        if (typeof t.customer === 'object') {
          custId = String(t.customer._id || t.customer.id || '');
          custObj = t.customer;
        } else {
          custId = String(t.customer);
        }
      }
      if (!custId && t.party) {
        custId = typeof t.party === 'object' ? String(t.party._id || t.party.id || '') : String(t.party);
      }
      if (!custId) return;

      if (!groupMap[custId]) {
        const resolved = custMap[custId] || custObj || {};
        groupMap[custId] = {
          _id: custId,
          totalRevenue: 0,
          tripCount: 0,
          completedTrips: 0,
          customer: {
            companyName: resolved.companyName || resolved.name || 'Customer ' + custId.slice(0, 6),
            contactPerson: resolved.contactPerson || '',
            phone: resolved.phone || '',
            category: resolved.category || '',
            gstin: resolved.gstin || '',
          },
        };
      }
      const rev = Number(t.freight?.amount) || 0;
      groupMap[custId].totalRevenue += rev;
      groupMap[custId].tripCount += 1;
      groupMap[custId].completedTrips += 1;
    });

    const topCustomers = Object.values(groupMap)
      .sort((a, b) => b.totalRevenue - a.totalRevenue)
      .slice(0, limit);

    res.status(200).json({
      success: true,
      count: topCustomers.length,
      data: topCustomers,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get revenue per vehicle performance
// @route   GET /api/v1/finance/vehicle-performance
// @access  Private (admin, accountant, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.getVehiclePerformance = async (req, res, next) => {
  try {
    const [allTrips, allVehicles] = await Promise.all([
      Trip.find({ status: { $ne: 'cancelled' } }),
      Vehicle.find({}),
    ]);

    const vehMap = {};
    (allVehicles || []).forEach(v => {
      const id = String(v._id || v.id || '');
      if (id) vehMap[id] = v;
    });

    const groupMap = {};
    (allTrips || []).forEach(t => {
      let vehId = '';
      let vehObj = null;
      if (t.vehicle) {
        if (typeof t.vehicle === 'object') {
          vehId = String(t.vehicle._id || t.vehicle.id || '');
          vehObj = t.vehicle;
        } else {
          vehId = String(t.vehicle);
        }
      }
      if (!vehId) return;

      if (!groupMap[vehId]) {
        const resolved = vehMap[vehId] || vehObj || {};
        groupMap[vehId] = {
          _id: vehId,
          totalTrips: 0,
          completedTrips: 0,
          totalFreight: 0,
          totalKm: 0,
          totalExpenses: 0,
          vehicle: {
            registrationNumber: resolved.registrationNumber || 'Unknown Vehicle',
            vehicleType: resolved.vehicleType || '',
            make: resolved.make || '',
            model: resolved.model || '',
          },
        };
      }

      groupMap[vehId].totalTrips += 1;
      groupMap[vehId].completedTrips += 1;
      groupMap[vehId].totalFreight += Number(t.freight?.amount) || 0;
      groupMap[vehId].totalKm += Number(t.actualKm) || Number(t.distanceKm) || 0;

      const expSum = (t.expenses || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);
      groupMap[vehId].totalExpenses += expSum;
    });

    const vehiclePerformance = Object.values(groupMap)
      .map(item => ({
        ...item,
        netRevenue: item.totalFreight - item.totalExpenses,
      }))
      .sort((a, b) => b.totalFreight - a.totalFreight);

    res.status(200).json({
      success: true,
      count: vehiclePerformance.length,
      data: vehiclePerformance,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get revenue reports (vehicle, plant, monthly revenue)
// @route   GET /api/v1/finance/revenue-reports
// @access  Private (admin, accountant, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.getRevenueReports = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const fromDate = from ? new Date(from) : null;
    const toDate = to ? new Date(to) : null;
    if (toDate) toDate.setHours(23, 59, 59, 999);

    const [allTrips, allVehicles, allPlants] = await Promise.all([
      Trip.find({ status: { $ne: 'cancelled' } }),
      Vehicle.find({}),
      Plant.find({}),
    ]);

    const vehMap = {};
    (allVehicles || []).forEach(v => {
      const id = String(v._id || v.id || '');
      if (id) vehMap[id] = v;
    });

    const plantMap = {};
    (allPlants || []).forEach(p => {
      const id = String(p._id || p.id || '');
      if (id) plantMap[id] = p.name;
    });

    // Filter trips by date if provided
    const filteredTrips = (allTrips || []).filter(t => {
      const d = getDocDate(t.scheduledDeparture || t.createdAt || t.date);
      if (fromDate && d && d < fromDate) return false;
      if (toDate && d && d > toDate) return false;
      return true;
    });

    // 1. Vehicle Revenue
    const vehicleRevMap = {};
    filteredTrips.forEach(t => {
      let vId = '';
      let vObj = null;
      if (t.vehicle) {
        if (typeof t.vehicle === 'object') {
          vId = String(t.vehicle._id || t.vehicle.id || '');
          vObj = t.vehicle;
        } else {
          vId = String(t.vehicle);
        }
      }
      if (!vId) return;

      if (!vehicleRevMap[vId]) {
        const resolved = vehMap[vId] || vObj || {};
        vehicleRevMap[vId] = {
          _id: vId,
          revenue: 0,
          tripCount: 0,
          registrationNumber: resolved.registrationNumber || 'Unknown Vehicle',
          vehicleType: resolved.vehicleType || '',
          make: resolved.make || '',
          model: resolved.model || '',
        };
      }
      vehicleRevMap[vId].revenue += Number(t.freight?.amount) || 0;
      vehicleRevMap[vId].tripCount += 1;
    });
    const vehicleRevenue = Object.values(vehicleRevMap).sort((a, b) => b.revenue - a.revenue);

    // 2. Plant Revenue
    const plantRevMap = {};
    filteredTrips.forEach(t => {
      let pName = '';
      if (t.pickupPlant) {
        pName = typeof t.pickupPlant === 'object' ? (t.pickupPlant.name || String(t.pickupPlant._id)) : String(t.pickupPlant);
      } else if (t.pickupPlantId) {
        pName = plantMap[String(t.pickupPlantId)] || String(t.pickupPlantId);
      } else if (t.origin?.city) {
        pName = t.origin.city;
      }
      pName = pName || 'General / Unspecified';

      if (!plantRevMap[pName]) {
        plantRevMap[pName] = { _id: pName, plantName: pName, revenue: 0, tripCount: 0 };
      }
      plantRevMap[pName].revenue += Number(t.freight?.amount) || 0;
      plantRevMap[pName].tripCount += 1;
    });
    const plantRevenue = Object.values(plantRevMap).sort((a, b) => b.revenue - a.revenue);

    // 3. Monthly Revenue
    const monthlyRevMap = {};
    filteredTrips.forEach(t => {
      const ym = getYearMonth(t.scheduledDeparture || t.createdAt || t.date);
      if (!ym) return;
      const key = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
      if (!monthlyRevMap[key]) {
        monthlyRevMap[key] = { year: ym.year, month: ym.month, revenue: 0, tripCount: 0 };
      }
      monthlyRevMap[key].revenue += Number(t.freight?.amount) || 0;
      monthlyRevMap[key].tripCount += 1;
    });
    const monthlyRevenue = Object.values(monthlyRevMap).sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      return b.month - a.month;
    });

    res.status(200).json({
      success: true,
      data: {
        vehicleRevenue,
        plantRevenue,
        monthlyRevenue,
      },
    });
  } catch (err) {
    next(err);
  }
};

function normalizeExpenseCategory(rawCat, desc = '') {
  const c = String(rawCat || '').toLowerCase().trim();
  const d = String(desc || '').toLowerCase();
  if (c.includes('fuel') || c.includes('diesel') || d.includes('fuel') || d.includes('diesel')) return 'diesel';
  if (c === 'loading_unloading' || c === 'loading_charges' || c.includes('loading') || d.includes('loading')) {
    if (c.includes('unloading') || d.includes('unloading')) return 'unloading_charges';
    return 'loading_charges';
  }
  if (c.includes('unloading') || d.includes('unloading')) return 'unloading_charges';
  if (c.includes('salary') || (c.includes('driver') && !c.includes('incentive') && !c.includes('allowance'))) return 'driver_salary';
  if (c.includes('incentive') || c.includes('allowance')) return 'driver_incentive';
  if (c.includes('emi') || c.includes('bank')) return 'bank_emi';
  if (c.includes('kharchi') || c.includes('advance')) return 'kharchi';
  if (c.includes('lump')) return 'lump_sum';
  if (c.includes('short') || c.includes('cap')) return 'cap_short';
  return c || 'other';
}

function matchDocToVehicle(vehRef, vehicle) {
  if (!vehRef || !vehicle) return false;
  const vId = String(vehicle._id || vehicle.id || '').trim();
  const vReg = (vehicle.registrationNumber || '').trim().toLowerCase();

  if (typeof vehRef === 'string') {
    const ref = vehRef.trim();
    if (vId && ref === vId) return true;
    if (vReg && ref.toLowerCase() === vReg) return true;
  } else if (typeof vehRef === 'object') {
    const refId = String(vehRef._id || vehRef.id || '').trim();
    const refReg = (vehRef.registrationNumber || '').trim().toLowerCase();
    if (vId && refId && refId === vId) return true;
    if (vReg && refReg && refReg === vReg) return true;
  }
  return false;
}

function extractDocId(ref) {
  if (!ref) return '';
  if (typeof ref === 'string') return ref.trim();
  if (typeof ref === 'object') return String(ref._id || ref.id || '').trim();
  return '';
}

/**
 * Compute per-vehicle Driver Exp (Base Salary + Daily Allowance / Incentive)
 * from driver-linked Expenses, direct Ledger entries, DriverSettlements, and DriverAttendance.
 */
function buildVehicleDriverExpenseMap({
  allVehicles,
  allDrivers,
  allTrips,
  allExpenses,
  allLedgerEntries,
  allSettlements,
  allAttendance,
  targetYear,
  targetMonth,
}) {
  const result = new Map(); // vehicleId -> { salary: number, incentive: number }
  const addForVehicle = (vId, salaryAmt, incAmt) => {
    if (!vId) return;
    if (!result.has(vId)) result.set(vId, { salary: 0, incentive: 0 });
    const cur = result.get(vId);
    cur.salary += Number(salaryAmt) || 0;
    cur.incentive += Number(incAmt) || 0;
  };

  // Map vehicle identifiers (id / regNo) -> canonical vehicle._id
  const resolveVehicleId = (vehRef) => {
    for (const v of allVehicles) {
      if (matchDocToVehicle(vehRef, v)) return String(v._id || v.id);
    }
    return '';
  };

  // Map driverId -> assigned vehicleId (via driver.currentVehicle or vehicle.assignedDriver)
  const driverAssignedVehicleMap = new Map();
  allVehicles.forEach((v) => {
    const vId = String(v._id || v.id);
    const dId = extractDocId(v.assignedDriver);
    if (dId) driverAssignedVehicleMap.set(dId, vId);
  });
  const driverById = new Map();
  allDrivers.forEach((d) => {
    const dId = String(d._id || d.id);
    driverById.set(dId, d);
    if (d.currentVehicle) {
      const vId = resolveVehicleId(d.currentVehicle);
      if (vId) driverAssignedVehicleMap.set(dId, vId);
    }
  });

  // Track manual driver expenses per (vehicleId, year-month) to avoid double counting
  const manualByVehicleMonth = new Map(); // `${vId}:${y}-${m}` -> { salary, incentive }
  const addManual = (vId, ym, cat, amt) => {
    if (!vId || !amt || amt <= 0) return;
    const key = ym ? `${vId}:${ym.year}-${ym.month}` : `${vId}:all`;
    if (!manualByVehicleMonth.has(key)) manualByVehicleMonth.set(key, { salary: 0, incentive: 0 });
    const cur = manualByVehicleMonth.get(key);
    if (cat === 'driver_salary') cur.salary += amt;
    else if (cat === 'driver_incentive') cur.incentive += amt;
  };

  // 1a. Existing vehicle-linked Expenses (recorded so we don't double-count)
  allExpenses.forEach((e) => {
    const cat = normalizeExpenseCategory(e.category, e.description);
    if (cat !== 'driver_salary' && cat !== 'driver_incentive') return;
    const ym = getYearMonth(e.expenseDate || e.createdAt || e.date);
    if (targetYear && (!ym || ym.year !== targetYear || (targetMonth && ym.month !== targetMonth))) return;
    const amt = Number(e.totalAmount || e.amount || 0);
    if (amt <= 0) return;

    if (e.linkedVehicle) {
      const vId = resolveVehicleId(e.linkedVehicle);
      if (vId) addManual(vId, ym, cat, amt);
    } else if (e.linkedDriver) {
      // Driver-linked expense without linkedVehicle -> attribute to driver's assigned vehicle
      const dId = extractDocId(e.linkedDriver);
      const vId = driverAssignedVehicleMap.get(dId);
      if (vId) {
        addForVehicle(vId, cat === 'driver_salary' ? amt : 0, cat === 'driver_incentive' ? amt : 0);
        addManual(vId, ym, cat, amt);
      }
    }
  });

  // 1b. Direct Finance Ledger entries (not backed by Expense) for driver salary/allowance
  allLedgerEntries.forEach((le) => {
    if (le.referenceType === 'Expense') return;
    if (le.entryType !== 'expense' && le.entryType !== 'payment_made') return;
    const cat = normalizeExpenseCategory(le.debitAccount || le.category, le.description);
    if (cat !== 'driver_salary' && cat !== 'driver_incentive') return;
    const ym = getYearMonth(le.transactionDate || le.createdAt || le.date);
    if (targetYear && (!ym || ym.year !== targetYear || (targetMonth && ym.month !== targetMonth))) return;
    const amt = Number(le.debitAmt || le.amount || 0);
    if (amt <= 0) return;

    let vId = le.linkedVehicle ? resolveVehicleId(le.linkedVehicle) : '';
    if (!vId && le.linkedDriver) {
      vId = driverAssignedVehicleMap.get(extractDocId(le.linkedDriver)) || '';
    }
    if (vId) {
      addForVehicle(vId, cat === 'driver_salary' ? amt : 0, cat === 'driver_incentive' ? amt : 0);
      addManual(vId, ym, cat, amt);
    }
  });

  // 2. Determine (year, month) buckets for DriverSettlement + DriverAttendance + Trip salary calculation
  const bucketSet = new Set();
  const addBucket = (y, m) => {
    if (!y || !m) return;
    if (targetYear && y !== targetYear) return;
    if (targetMonth && m !== targetMonth) return;
    bucketSet.add(`${y}-${m}`);
  };

  if (targetYear && targetMonth) {
    addBucket(targetYear, targetMonth);
  } else {
    allTrips.forEach((t) => {
      const ym = getYearMonth(t.actualArrival || t.scheduledDeparture || t.createdAt || t.date);
      if (ym) addBucket(ym.year, ym.month);
    });
    allSettlements.forEach((s) => addBucket(Number(s.year), Number(s.month)));
    allAttendance.forEach((a) => {
      const ym = getYearMonth(a.date);
      if (ym) addBucket(ym.year, ym.month);
    });
  }

  // Index settlements, attendance, and trip days/vehicles by (year-month, driverId)
  const settlementByKey = new Map();
  allSettlements.forEach((s) => {
    const dId = extractDocId(s.driver);
    if (dId && s.year && s.month) settlementByKey.set(`${Number(s.year)}-${Number(s.month)}:${dId}`, s);
  });

  const attByKey = new Map();
  allAttendance.forEach((a) => {
    const dId = extractDocId(a.driver);
    const ym = getYearMonth(a.date);
    if (!dId || !ym) return;
    const key = `${ym.year}-${ym.month}:${dId}`;
    if (!attByKey.has(key)) attByKey.set(key, { present: 0, absent: 0, halfDay: 0, paidLeave: 0 });
    const rec = attByKey.get(key);
    if (a.status === 'present') rec.present++;
    else if (a.status === 'absent') rec.absent++;
    else if (a.status === 'half_day') rec.halfDay++;
    else if (a.status === 'paid_leave') rec.paidLeave++;
  });

  const tripStatsByKey = new Map(); // `${y}-${m}:${dId}` -> { days: Set, vehCounts: Map<vId, count> }
  allTrips.forEach((t) => {
    const dId = extractDocId(t.driver);
    const ym = getYearMonth(t.actualArrival || t.scheduledDeparture || t.createdAt || t.date);
    if (!dId || !ym) return;
    const key = `${ym.year}-${ym.month}:${dId}`;
    if (!tripStatsByKey.has(key)) tripStatsByKey.set(key, { days: new Set(), vehCounts: new Map() });
    const st = tripStatsByKey.get(key);
    const dStr = t.actualArrival || t.scheduledDeparture || t.createdAt;
    if (dStr) {
      const parsed = new Date(dStr);
      if (!isNaN(parsed.getTime())) st.days.add(parsed.toISOString().slice(0, 10));
    }
    const vId = resolveVehicleId(t.vehicle);
    if (vId) st.vehCounts.set(vId, (st.vehCounts.get(vId) || 0) + 1);
  });

  // Evaluate each bucket
  bucketSet.forEach((ymStr) => {
    const [yStr, mStr] = ymStr.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const totalMonthDays = new Date(y, m, 0).getDate() || 30;

    // Accumulate computed driver pay per vehicle for this month first
    const computedVehicleMonth = new Map(); // vId -> { salary, incentive }
    const addComp = (vId, sal, inc) => {
      if (!vId) return;
      if (!computedVehicleMonth.has(vId)) computedVehicleMonth.set(vId, { salary: 0, incentive: 0 });
      const cur = computedVehicleMonth.get(vId);
      cur.salary += sal;
      cur.incentive += inc;
    };

    allDrivers.forEach((d) => {
      const dId = String(d._id || d.id);
      const key = `${ymStr}:${dId}`;
      const settled = settlementByKey.get(key);
      const tStats = tripStatsByKey.get(key);
      const att = attByKey.get(key);

      let earnedSalary = 0;
      let earnedDA = 0;

      if (settled) {
        earnedSalary = Number(settled.baseSalary) || 0;
        earnedDA = (Number(settled.dailyAllowanceAmount) || 0) + (Number(settled.incentive) || 0);
        if (earnedSalary + earnedDA === 0 && Number(settled.totalEarnings) > 0) {
          earnedSalary = Number(settled.totalEarnings);
        }
      } else {
        const hasAtt = att && (att.present + att.absent + att.halfDay + att.paidLeave) > 0;
        const presentDays = hasAtt
          ? att.present + att.paidLeave + att.halfDay * 0.5
          : (tStats ? tStats.days.size : 0);

        if (presentDays > 0) {
          const driverPlant = d.assignedPlant || d.currentVehicle?.currentLocation || d.currentVehicle?.plant || '';
          const isSanand = String(driverPlant).toLowerCase().includes('sanand');
          const salaryBase = (d.salary?.base && Number(d.salary.base) > 0)
            ? Number(d.salary.base)
            : (isSanand ? 20000 : (Number(d.salary?.base) || 0));
          const dailyAllowance = (d.salary?.dailyAllowance && Number(d.salary.dailyAllowance) > 0)
            ? Number(d.salary.dailyAllowance)
            : (d.salary?.perDay && Number(d.salary.perDay) > 0)
              ? Number(d.salary.perDay)
              : (isSanand ? 100 : 0);

          earnedSalary = presentDays >= totalMonthDays
            ? salaryBase
            : Math.round((salaryBase / totalMonthDays) * presentDays);
          earnedDA = dailyAllowance > 0 ? Math.round(dailyAllowance * presentDays) : 0;
        }
      }

      if (earnedSalary <= 0 && earnedDA <= 0) return;

      // Attribute to vehicle(s) driven in this month, or fallback to assigned vehicle
      if (tStats && tStats.vehCounts.size > 0) {
        let totalTripCount = 0;
        tStats.vehCounts.forEach((cnt) => { totalTripCount += cnt; });
        tStats.vehCounts.forEach((cnt, vId) => {
          const ratio = cnt / totalTripCount;
          addComp(vId, Math.round(earnedSalary * ratio), Math.round(earnedDA * ratio));
        });
      } else {
        const assignedVId = driverAssignedVehicleMap.get(dId);
        if (assignedVId) addComp(assignedVId, earnedSalary, earnedDA);
      }
    });

    // Add only the portion not already covered by manual Expense/Ledger entries for that vehicle & month
    computedVehicleMonth.forEach((comp, vId) => {
      const manual = manualByVehicleMonth.get(`${vId}:${ymStr}`) || { salary: 0, incentive: 0 };
      const extraSal = Math.max(0, comp.salary - manual.salary);
      const extraInc = Math.max(0, comp.incentive - manual.incentive);
      if (extraSal > 0 || extraInc > 0) {
        addForVehicle(vId, extraSal, extraInc);
      }
    });
  });

  return result;
}

// @desc    Get vehicle-wise profitability & P&L reports (monthly/yearly)
// @route   GET /api/v1/finance/vehicle-profitability
// @access  Private (admin, accountant, manager)
exports.getVehicleProfitability = async (req, res, next) => {
  try {
    const { year, month, vehicleId } = req.query;
    const _cacheKey = `vehicle-profitability:${year||''}:${month||''}:${vehicleId||''}`;
    const _cached = _getCache(_cacheKey);
    if (_cached) return res.status(200).json(_cached);

    const vehicleFilter = vehicleId ? { _id: vehicleId } : {};
    const [allVehicles, allPlants, allTrips, allExpenses, allDrivers, allSettlements, allAttendance, allLedgerEntries] = await Promise.all([
      Vehicle.find(vehicleFilter),
      Plant.find({}),
      Trip.find({ status: { $ne: 'cancelled' } }),
      Expense.find({}),
      Driver.find({}),
      DriverSettlement.find({}),
      DriverAttendance.find({}),
      LedgerEntry.find({}),
    ]);

    const targetYear = year ? parseInt(year, 10) : null;
    const targetMonth = month ? parseInt(month, 10) : null;

    const vehicleDriverExpenseMap = buildVehicleDriverExpenseMap({
      allVehicles,
      allDrivers,
      allTrips,
      allExpenses,
      allLedgerEntries,
      allSettlements,
      allAttendance,
      targetYear,
      targetMonth,
    });

    const plantMap = {};
    allPlants.forEach(p => {
      if (p._id) plantMap[String(p._id)] = p;
      if (p.id) plantMap[String(p.id)] = p;
      if (p.name) {
        plantMap[p.name] = p;
        plantMap[p.name.toLowerCase().trim()] = p;
      }
    });

    // Filter trips for selected year/month and optional vehicle
    const filteredTrips = allTrips.filter(t => {
      if (vehicleId && !matchDocToVehicle(t.vehicle, { _id: vehicleId, id: vehicleId })) {
        return false;
      }
      if (!targetYear) return true;
      const ym = getYearMonth(t.scheduledDeparture || t.createdAt || t.date);
      if (!ym) return false;
      if (ym.year !== targetYear) return false;
      if (targetMonth && ym.month !== targetMonth) return false;
      return true;
    });

    // Filter expenses for selected year/month and optional vehicle
    const filteredExpenses = allExpenses.filter(e => {
      if (vehicleId && !matchDocToVehicle(e.linkedVehicle, { _id: vehicleId, id: vehicleId })) {
        return false;
      }
      if (!targetYear) return true;
      const ym = getYearMonth(e.expenseDate || e.createdAt || e.date);
      if (!ym) return false;
      if (ym.year !== targetYear) return false;
      if (targetMonth && ym.month !== targetMonth) return false;
      return true;
    });

    // Map existing separate Expense collection categories per linkedTrip to avoid double-counting
    const tripExpenseCategoriesInDb = new Map();
    allExpenses.forEach(e => {
      const tId = e.linkedTrip ? String(e.linkedTrip._id || e.linkedTrip.id || e.linkedTrip) : null;
      if (!tId) return;
      if (!tripExpenseCategoriesInDb.has(tId)) {
        tripExpenseCategoriesInDb.set(tId, new Set());
      }
      const c = normalizeExpenseCategory(e.category, e.description);
      tripExpenseCategoriesInDb.get(tId).add(c);
    });

    // Compile vehicle reports
    const report = allVehicles.map(vehicle => {
      const vehicleTrips = filteredTrips.filter(t => matchDocToVehicle(t.vehicle, vehicle));
      const vehicleExpenses = filteredExpenses.filter(e => matchDocToVehicle(e.linkedVehicle, vehicle));

      const totalTrips = vehicleTrips.length;
      const totalFreightRevenue = vehicleTrips.reduce((sum, t) => sum + (Number(t.freight?.amount) || 0), 0);

      const expBreakdown = {
        diesel: 0,
        driver_salary: 0,
        driver_incentive: 0,
        bank_emi: 0,
        loading_charges: 0,
        unloading_charges: 0,
        kharchi: 0,
        lump_sum: 0,
        cap_short: 0,
        other: 0,
      };

      const addExpense = (cat, amt) => {
        if (!amt || isNaN(amt) || amt <= 0) return;
        if (expBreakdown[cat] !== undefined) {
          expBreakdown[cat] += amt;
        } else {
          expBreakdown.other += amt;
        }
      };

      // 1. Separate Expense collection records for this vehicle
      vehicleExpenses.forEach(e => {
        const cat = normalizeExpenseCategory(e.category, e.description);
        const amt = Number(e.totalAmount || e.amount || 0);
        addExpense(cat, amt);
      });

      // 2. Process each trip of this vehicle for embedded expenses and loading/unloading
      vehicleTrips.forEach(t => {
        const tripIdStr = String(t._id || t.id || '');
        const existingCategories = tripExpenseCategoriesInDb.get(tripIdStr) || new Set();

        let hasTripLoading = existingCategories.has('loading_charges');
        let hasTripUnloading = existingCategories.has('unloading_charges');

        // Embedded expenses in t.expenses
        if (Array.isArray(t.expenses)) {
          t.expenses.forEach(e => {
            const cat = normalizeExpenseCategory(e.type || e.category, e.description);
            if (cat === 'loading_charges') hasTripLoading = true;
            if (cat === 'unloading_charges') hasTripUnloading = true;

            // Skip if this specific trip already has a separate Expense document in DB for this category
            if (existingCategories.has(cat)) return;

            const amt = Number(e.amount) || 0;
            addExpense(cat, amt);
          });
        }

        // Loading Charges: from Plant configuration and trip loadingAmount
        // Only apply plant-based loading when loadingPriceType is explicitly set on the trip
        if (!hasTripLoading && !existingCategories.has('loading_charges')) {
          let plantLoadingPrice = 0;
          if (t.loadingPriceType === 'custom' && Number(t.customLoadingPrice) > 0) {
            plantLoadingPrice = Number(t.customLoadingPrice);
          } else if (t.loadingPriceType === '342' || t.loadingPriceType === '525') {
            const pKey = String(t.pickupPlantId || t.pickupPlant || '');
            const pKeyLower = typeof t.pickupPlant === 'string' ? t.pickupPlant.toLowerCase().trim() : '';
            const plant = plantMap[pKey] || plantMap[pKeyLower];
            if (plant) {
              if (t.loadingPriceType === '342') {
                plantLoadingPrice = Number(plant.loadingPrice342 || plant.loadingPrice || 0);
              } else {
                plantLoadingPrice = Number(plant.loadingPrice525 || plant.loadingPrice || 0);
              }
            }
          }

          const tripLoadingAmount = Number(t.loadingAmount) || 0;
          if (plantLoadingPrice > 0) {
            addExpense('loading_charges', plantLoadingPrice);
            if (tripLoadingAmount > 0 && tripLoadingAmount !== plantLoadingPrice) {
              addExpense('loading_charges', tripLoadingAmount);
            }
          } else if (tripLoadingAmount > 0) {
            addExpense('loading_charges', tripLoadingAmount);
          }
        }

        // Unloading Charges: from trip unloadingAmount
        if (!hasTripUnloading && !existingCategories.has('unloading_charges')) {
          const tripUnloadingAmount = Number(t.unloadingAmount) || 0;
          if (tripUnloadingAmount > 0) {
            addExpense('unloading_charges', tripUnloadingAmount);
          }
        }
      });

      // 3. Vehicle-wise EMI Management & Calculation:
      // EMI is only included when the vehicle has an explicitly configured emiAmount > 0.
      // If current date is before or on Loan Closing Date, include configured EMI Amount.
      // Once current date is after Loan Closing Date (or no EMI configured), automatically show 0 EMI.
      const configuredEmi = (vehicle.emiAmount !== undefined && vehicle.emiAmount !== null && Number(vehicle.emiAmount) > 0)
        ? Number(vehicle.emiAmount)
        : 0;
      const loanClosingDateVal = vehicle.loanClosingDate || vehicle.documents?.loanClosing?.expiryDate || null;

      let vehicleEmi = 0;
      if (configuredEmi > 0) {
        if (loanClosingDateVal) {
          const closingDate = new Date(loanClosingDateVal);
          closingDate.setHours(23, 59, 59, 999);
          const now = new Date();
          if (now <= closingDate) {
            vehicleEmi = configuredEmi;
          } else {
            vehicleEmi = 0;
          }
        } else {
          vehicleEmi = configuredEmi;
        }
      }

      expBreakdown.bank_emi = vehicleEmi;

      const driverExpExtra = vehicleDriverExpenseMap.get(String(vehicle._id || vehicle.id));
      if (driverExpExtra) {
        expBreakdown.driver_salary += driverExpExtra.salary;
        expBreakdown.driver_incentive += driverExpExtra.incentive;
      }

      const totalDriverExpense = expBreakdown.driver_salary + expBreakdown.driver_incentive;
      const totalExpense =
        expBreakdown.diesel +
        totalDriverExpense +
        expBreakdown.bank_emi +
        expBreakdown.loading_charges +
        expBreakdown.unloading_charges +
        expBreakdown.kharchi +
        expBreakdown.lump_sum +
        expBreakdown.cap_short +
        expBreakdown.other;

      const netProfit = totalFreightRevenue - totalExpense;
      const profitMargin = totalFreightRevenue > 0 ? (netProfit / totalFreightRevenue) * 100 : 0;

      return {
        vehicleId: vehicle._id || vehicle.id,
        vehicleNumber: vehicle.registrationNumber,
        vehicleType: vehicle.vehicleType,
        make: vehicle.make,
        model: vehicle.model,
        totalTrips,
        totalFreightRevenue,
        totalDiesel: expBreakdown.diesel,
        totalDriverSalary: expBreakdown.driver_salary,
        totalDriverIncentive: expBreakdown.driver_incentive,
        totalDriverExpense,
        totalEMI: expBreakdown.bank_emi,
        configuredEMI: configuredEmi,
        loanClosingDate: loanClosingDateVal,
        totalLoading: expBreakdown.loading_charges,
        totalUnloading: expBreakdown.unloading_charges,
        totalKharchi: expBreakdown.kharchi,
        totalLumpSum: expBreakdown.lump_sum,
        totalCapShort: expBreakdown.cap_short,
        totalOther: expBreakdown.other,
        totalExpense,
        netProfit,
        profitMargin,
      };
    });

    // Sort report: vehicles with more trips first (more trips -> low trips)
    report.sort((a, b) => (Number(b.totalTrips) || 0) - (Number(a.totalTrips) || 0));

    // Compile Rankings
    const activeVehicles = report.filter(v => v.totalFreightRevenue > 0 || v.totalExpense > 0);
    const rankingPool = activeVehicles.length > 0 ? activeVehicles : report;

    const sortedByProfitDesc = [...rankingPool].sort((a, b) => b.netProfit - a.netProfit);
    const sortedByProfitAsc = [...rankingPool].sort((a, b) => a.netProfit - b.netProfit);
    const sortedByRevenue = [...rankingPool].sort((a, b) => b.totalFreightRevenue - a.totalFreightRevenue);
    const sortedByExpense = [...rankingPool].sort((a, b) => b.totalExpense - a.totalExpense);
    const sortedByMargin = [...rankingPool].sort((a, b) => b.profitMargin - a.profitMargin);

    const analytics = {
      mostProfitable: sortedByProfitDesc[0] || null,
      leastProfitable: sortedByProfitAsc[0] || null,
      highestRevenue: sortedByRevenue[0] || null,
      highestExpense: sortedByExpense[0] || null,
      profitMarginRank: sortedByMargin,
    };

    // Compile Monthly Business Summary across all non-cancelled trips and expenses
    const monthlySummaryMap = {};
    const monthsName = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    allTrips.forEach(t => {
      const ym = getYearMonth(t.scheduledDeparture || t.createdAt || t.date);
      if (!ym) return;
      const key = `${ym.year}-${ym.month}`;
      if (!monthlySummaryMap[key]) {
        monthlySummaryMap[key] = {
          year: ym.year,
          month: ym.month,
          monthName: monthsName[ym.month - 1] || `M${ym.month}`,
          revenue: 0,
          trips: 0,
          expenses: 0,
          netProfit: 0,
        };
      }
      monthlySummaryMap[key].trips += 1;
      monthlySummaryMap[key].revenue += (Number(t.freight?.amount) || 0);

      const tripIdStr = String(t._id || t.id || '');
      const existingCategories = tripExpenseCategoriesInDb.get(tripIdStr) || new Set();
      let hasTripLoading = existingCategories.has('loading_charges');
      let hasTripUnloading = existingCategories.has('unloading_charges');

      if (Array.isArray(t.expenses)) {
        t.expenses.forEach(e => {
          const cat = normalizeExpenseCategory(e.type || e.category, e.description);
          if (cat === 'loading_charges') hasTripLoading = true;
          if (cat === 'unloading_charges') hasTripUnloading = true;
          if (!existingCategories.has(cat)) {
            monthlySummaryMap[key].expenses += (Number(e.amount) || 0);
          }
        });
      }

      if (!hasTripLoading && !existingCategories.has('loading_charges')) {
        let plantLoadingPrice = 0;
        if (t.loadingPriceType === 'custom' && Number(t.customLoadingPrice) > 0) {
          plantLoadingPrice = Number(t.customLoadingPrice);
        } else if (t.loadingPriceType === '342' || t.loadingPriceType === '525') {
          const pKey = String(t.pickupPlantId || t.pickupPlant || '');
          const pKeyLower = typeof t.pickupPlant === 'string' ? t.pickupPlant.toLowerCase().trim() : '';
          const plant = plantMap[pKey] || plantMap[pKeyLower];
          if (plant) {
            if (t.loadingPriceType === '342') {
              plantLoadingPrice = Number(plant.loadingPrice342 || plant.loadingPrice || 0);
            } else {
              plantLoadingPrice = Number(plant.loadingPrice525 || plant.loadingPrice || 0);
            }
          }
        }
        const tripLoadingAmount = Number(t.loadingAmount) || 0;
        if (plantLoadingPrice > 0) {
          monthlySummaryMap[key].expenses += plantLoadingPrice;
          if (tripLoadingAmount > 0 && tripLoadingAmount !== plantLoadingPrice) {
            monthlySummaryMap[key].expenses += tripLoadingAmount;
          }
        } else if (tripLoadingAmount > 0) {
          monthlySummaryMap[key].expenses += tripLoadingAmount;
        }
      }

      if (!hasTripUnloading && !existingCategories.has('unloading_charges')) {
        const tripUnloadingAmount = Number(t.unloadingAmount) || 0;
        if (tripUnloadingAmount > 0) {
          monthlySummaryMap[key].expenses += tripUnloadingAmount;
        }
      }
    });

    allExpenses.forEach(e => {
      const ym = getYearMonth(e.expenseDate || e.createdAt || e.date);
      if (!ym) return;
      const key = `${ym.year}-${ym.month}`;
      if (!monthlySummaryMap[key]) {
        monthlySummaryMap[key] = {
          year: ym.year,
          month: ym.month,
          monthName: monthsName[ym.month - 1] || `M${ym.month}`,
          revenue: 0,
          trips: 0,
          expenses: 0,
          netProfit: 0,
        };
      }
      monthlySummaryMap[key].expenses += Number(e.totalAmount || e.amount || 0);
    });

    Object.values(monthlySummaryMap).forEach(m => {
      m.netProfit = m.revenue - m.expenses;
    });

    const monthlyBusinessSummary = Object.values(monthlySummaryMap).sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      return b.month - a.month;
    });

    const profResponse = { success: true, data: { report, analytics, monthlyBusinessSummary } };
    _setCache(_cacheKey, profResponse, CACHE_3MIN);
    res.status(200).json(profResponse);
  } catch (err) {
    next(err);
  }
};

exports.deleteLedgerEntry = async (req, res, next) => {
  try {
    const entry = await LedgerEntry.findByIdAndDelete(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Ledger entry not found.' });

    if (entry.referenceType === 'Expense' && entry.referenceId) {
      const expense = await Expense.findByIdAndDelete(entry.referenceId);
      if (expense) {
        await syncExpenseToDriverLedger(expense, 'delete');
      }
    }

    res.status(200).json({ success: true, message: 'Ledger entry deleted successfully.' });
  } catch (err) { next(err); }
};

exports.bulkDeleteLedgerEntries = async (req, res, next) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'Please provide array of ledger entry IDs.' });
    }

    const entries = await LedgerEntry.find({ _id: { $in: ids } });
    if (entries.length === 0) {
      return res.status(404).json({ success: false, message: 'No matching ledger entries found.' });
    }

    let deletedCount = 0;
    for (const entry of entries) {
      if (entry.referenceType === 'Expense' && entry.referenceId) {
        const expense = await Expense.findByIdAndDelete(entry.referenceId);
        if (expense) {
          await syncExpenseToDriverLedger(expense, 'delete');
        }
      }
      await entry.deleteOne();
      deletedCount++;
    }

    res.status(200).json({
      success: true,
      message: `${deletedCount} ledger entry/entries deleted successfully.`,
      deletedCount,
    });
  } catch (err) { next(err); }
};

// @desc    Delete a vehicle record from profitability / database
// @route   DELETE /api/v1/finance/vehicle-profitability/:vehicleId
// @access  Private (admin, superadmin, accountant, manager)
exports.deleteVehicleProfitability = async (req, res, next) => {
  try {
    const { vehicleId } = req.params;
    const vehicle = await Vehicle.findById(vehicleId);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }

    // Permanently remove the vehicle record
    await Vehicle.findByIdAndDelete(vehicleId);

    // Bust the finance cache so recalculation happens immediately
    _bustCache('vehicle-profitability');

    res.status(200).json({ success: true, message: 'Vehicle deleted successfully from P&L spreadsheet.' });
  } catch (err) {
    next(err);
  }
};
