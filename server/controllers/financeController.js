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
const ManualRevenue = require('../models/ManualRevenue');

const getManualSignedAmount = (mr) => {
  const amt = Number(mr?.amount) || 0;
  return mr?.type === 'loss' ? -Math.abs(amt) : Math.abs(amt);
};
const { buildQuery } = require('../utils/queryBuilder');
const { syncExpenseToDriverLedger } = require('../utils/driverLedgerHelper');
const { getSummaryDoc, trackCustomerMonth } = require('../utils/summaryManager');
const { enumerateMonths } = require('../models/firestoreQueryUtils');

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
    if (req.body.party) {
      await trackCustomerMonth(req.body.party, 'activeLedgerMonths', entry.transactionDate || entry.createdAt);
    }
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
    const incomeMap = {};
    const expenseMap = {};

    if (!from && !to) {
      // Fast path: aggregate directly from monthly headers (1 read per month, 0 chunks!)
      const headers = await LedgerEntry.getMonthHeaders();
      headers
        .filter((h) => !fiscalYear || h.fiscalYear === fiscalYear)
        .forEach((h) => {
          Object.entries(h.incomeByAccount || {}).forEach(([acct, val]) => {
            incomeMap[acct] = (incomeMap[acct] || 0) + (Number(val) || 0);
          });
          Object.entries(h.expenseByAccount || {}).forEach(([acct, val]) => {
            expenseMap[acct] = (expenseMap[acct] || 0) + (Number(val) || 0);
          });
        });
    } else {
      const filter = { transactionDate: {} };
      if (from) filter.transactionDate.$gte = new Date(from);
      if (to) filter.transactionDate.$lte = new Date(to);
      const filtered = (await LedgerEntry.find(filter)).filter((e) => !fiscalYear || e.fiscalYear === fiscalYear);
      filtered.forEach((entry) => {
        const amt = Number(entry.amount) || 0;
        if (['income', 'payment_received'].includes(entry.entryType)) {
          const acct = entry.creditAccount || 'General Income';
          incomeMap[acct] = (incomeMap[acct] || 0) + amt;
        } else if (['expense', 'payment_made'].includes(entry.entryType)) {
          const acct = entry.debitAccount || 'General Expense';
          expenseMap[acct] = (expenseMap[acct] || 0) + amt;
        }
      });
    }

    const income = Object.entries(incomeMap).map(([_id, total]) => ({ _id, total })).sort((a, b) => b.total - a.total);
    const expenses = Object.entries(expenseMap).map(([_id, total]) => ({ _id, total })).sort((a, b) => b.total - a.total);

    const totalIncome = income.reduce((s, i) => s + i.total, 0);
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
    const headers = await LedgerEntry.getMonthHeaders();
    const matchingHeaders = headers.filter((h) => !fiscalYear || h.fiscalYear === fiscalYear);
    const monthKeys = matchingHeaders.map((h) => h.monthKey);

    const debitMap = {};
    const creditMap = {};

    if (monthKeys.length > 0) {
      const firstDate = new Date(`${monthKeys[monthKeys.length - 1]}-01T00:00:00.000Z`);
      const lastParts = monthKeys[0].split('-');
      const lastDate = new Date(Date.UTC(Number(lastParts[0]), Number(lastParts[1]), 0, 23, 59, 59, 999));
      const entries = await LedgerEntry.find({ transactionDate: { $gte: firstDate, $lte: lastDate } });
      entries
        .filter((e) => !fiscalYear || e.fiscalYear === fiscalYear)
        .forEach((e) => {
          const amt = Number(e.amount) || 0;
          if (e.debitAccount) debitMap[e.debitAccount] = (debitMap[e.debitAccount] || 0) + amt;
          if (e.creditAccount) creditMap[e.creditAccount] = (creditMap[e.creditAccount] || 0) + amt;
        });
    }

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

    const monthKeys = targetMonth
      ? [`${targetYear}-${String(targetMonth).padStart(2, '0')}`]
      : Array.from({ length: 12 }, (_, i) => `${targetYear}-${String(i + 1).padStart(2, '0')}`);

    // Read ONLY monthly headers (0 chunk reads for trips & expenses!)
    const [tripHeaders, expenseHeaders, invoiceHeaders, allManualRevenues] = await Promise.all([
      Trip.getMonthHeaders(monthKeys),
      Expense.getMonthHeaders(monthKeys),
      Invoice.getMonthHeaders(monthKeys),
      ManualRevenue.find({}).limit(50000),
    ]);

    const manualRevSum = (allManualRevenues || []).reduce((s, mr) => {
      const ym = getYearMonth(mr.date || mr.createdAt);
      if (!ym) return s;
      const mk = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
      if (!monthKeys.includes(mk)) return s;
      return s + getManualSignedAmount(mr);
    }, 0);

    const totalFreightRevenue = tripHeaders.reduce((s, h) => s + (Number(h.stats?.totalFreight) || 0), 0) + manualRevSum;
    const totalTripsCount = tripHeaders.reduce((s, h) => {
      const cancelled = Number(h.stats?.byStatus?.cancelled) || 0;
      return s + Math.max(0, (Number(h.totalCount) || 0) - cancelled);
    }, 0);
    const invoiceTotalBilled = invoiceHeaders.reduce((s, h) => s + (Number(h.totalBilled) || 0), 0);
    const totalInvoiceCount = invoiceHeaders.reduce((s, h) => s + (Number(h.totalCount) || 0), 0);
    const totalRevenue = totalFreightRevenue > 0 ? totalFreightRevenue : invoiceTotalBilled;

    const totalExpenses = expenseHeaders.reduce((s, h) => s + (Number(h.totalAmount) || 0), 0);
    const totalExpenseCount = expenseHeaders.reduce((s, h) => s + (Number(h.totalCount) || 0), 0);

    const statusMap = {};
    invoiceHeaders.forEach((h) => {
      Object.entries(h.byStatus || {}).forEach(([st, val]) => {
        if (!statusMap[st]) statusMap[st] = { count: 0, total: 0 };
        statusMap[st].count += Number(val.count) || 0;
        statusMap[st].total += Number(val.total) || 0;
      });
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
        invoiceCount: totalTripsCount || totalInvoiceCount,
        byStatus: invoiceStatusBreakdown,
      },
      expenses: {
        total: totalExpenses,
        expenseCount: totalExpenseCount,
      },
      profit: totalRevenue - totalExpenses,
      profitMargin: totalRevenue > 0 ? Number(((totalRevenue - totalExpenses) / totalRevenue * 100).toFixed(2)) : 0,
      trips: {
        total: totalTripsCount,
        completed: totalTripsCount,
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
// @desc    Get month-by-month cashflow data (reads monthly headers only!)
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

    const timeline = [];
    for (let i = limit - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth() + 1;
      timeline.push({
        year: y,
        month: m,
        monthKey: `${y}-${String(m).padStart(2, '0')}`,
        monthName: monthsArr[d.getMonth()],
        revenue: 0,
        expenses: 0,
      });
    }

    const monthKeys = timeline.map((b) => b.monthKey);
    const [tripHeaders, expenseHeaders, invoiceHeaders, allManualRevenues] = await Promise.all([
      Trip.getMonthHeaders(monthKeys),
      Expense.getMonthHeaders(monthKeys),
      Invoice.getMonthHeaders(monthKeys),
      ManualRevenue.find({}).limit(50000),
    ]);

    const tripMap = new Map(tripHeaders.map((h) => [h.monthKey, h]));
    const expMap = new Map(expenseHeaders.map((h) => [h.monthKey, h]));
    const invMap = new Map(invoiceHeaders.map((h) => [h.monthKey, h]));
    const manualRevByMonth = new Map();
    (allManualRevenues || []).forEach((mr) => {
      const ym = getYearMonth(mr.date || mr.createdAt);
      if (!ym) return;
      const mk = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
      manualRevByMonth.set(mk, (manualRevByMonth.get(mk) || 0) + getManualSignedAmount(mr));
    });

    timeline.forEach((b) => {
      const th = tripMap.get(b.monthKey);
      const ih = invMap.get(b.monthKey);
      const eh = expMap.get(b.monthKey);
      b.revenue = (Number(th?.stats?.totalFreight) || 0) + (manualRevByMonth.get(b.monthKey) || 0);
      if (b.revenue === 0 && ih) {
        b.revenue = Number(ih.totalCollected) || Number(ih.totalBilled) || 0;
      }
      b.expenses = Number(eh?.totalAmount) || 0;
    });

    const monthly = timeline.map((b) => ({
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
// @desc    Get top 5 customers by revenue (reads summary + 1 customer shard)
// @route   GET /api/v1/finance/top-customers
// @access  Private (admin, accountant, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.getTopCustomers = async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 5;

    const [dashboardDoc, allCustomers] = await Promise.all([
      getSummaryDoc('dashboard', { topCustomers: {} }),
      Customer.find({}),
    ]);

    const custMap = {};
    (allCustomers || []).forEach((c) => {
      const id = String(c._id || c.id || '');
      if (id) custMap[id] = c;
    });

    const topCustomers = Object.entries(dashboardDoc.topCustomers || {})
      .map(([custId, stats]) => {
        const resolved = custMap[custId] || {};
        return {
          _id: custId,
          totalRevenue: Number(stats.totalRevenue) || 0,
          tripCount: Number(stats.tripCount) || 0,
          completedTrips: Number(stats.tripCount) || 0,
          customer: {
            companyName: resolved.companyName || stats.companyName || `Customer ${custId.slice(0, 6)}`,
            contactPerson: resolved.contactPerson || '',
            phone: resolved.phone || '',
            category: resolved.category || stats.category || '',
            gstin: resolved.gstin || '',
          },
        };
      })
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

    // Fast header-only path when no date filter is passed (0 trip chunk reads!)
    if (!fromDate && !toDate) {
      const [tripHeaders, allVehicles, allManualRevenues] = await Promise.all([
        Trip.getMonthHeaders(),
        Vehicle.find({}).limit(5000),
        ManualRevenue.find({}).limit(50000),
      ]);

      const vehMap = {};
      (allVehicles || []).forEach(v => {
        const id = String(v._id || v.id || '');
        if (id) vehMap[id] = v;
      });

      const vehicleRevMap = {};
      const plantRevMap = {};
      const monthlyRevMap = {};

      for (const th of tripHeaders) {
        const [yStr, mStr] = String(th.monthKey || '').split('-');
        const stats = th.stats || {};
        const byStatus = stats.byStatus || {};
        const cancelledCount = Number(byStatus.cancelled) || 0;
        const totalInMonth = (Number(th.totalCount) || Object.values(byStatus).reduce((s, n) => s + (Number(n) || 0), 0)) - cancelledCount;

        if (yStr && mStr) {
          const mk = `${Number(yStr)}-${String(Number(mStr)).padStart(2, '0')}`;
          monthlyRevMap[mk] = {
            year: Number(yStr),
            month: Number(mStr),
            revenue: Number(stats.totalFreight) || 0,
            tripCount: Math.max(0, totalInMonth),
          };
        }

        for (const [vId, vStat] of Object.entries(stats.byVehicle || {})) {
          if (!vehicleRevMap[vId]) {
            const resolved = vehMap[vId] || {};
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
          vehicleRevMap[vId].revenue += Number(vStat.freightAmount) || 0;
          vehicleRevMap[vId].tripCount += Number(vStat.tripCount) || 0;
        }

        for (const [pName, pStat] of Object.entries(stats.byPlant || {})) {
          if (!plantRevMap[pName]) {
            plantRevMap[pName] = { _id: pName, plantName: pName, revenue: 0, tripCount: 0 };
          }
          plantRevMap[pName].revenue += Number(pStat.freightAmount) || 0;
          plantRevMap[pName].tripCount += Number(pStat.tripCount) || 0;
        }
      }

      // Include manual revenue adjustments (gain = +, loss = -)
      (allManualRevenues || []).forEach((mr) => {
        const signed = getManualSignedAmount(mr);
        const vId = String(mr.vehicle || '');
        if (vId) {
          if (!vehicleRevMap[vId]) {
            const resolved = vehMap[vId] || {};
            vehicleRevMap[vId] = {
              _id: vId,
              revenue: 0,
              tripCount: 0,
              registrationNumber: resolved.registrationNumber || mr.vehicleRegNo || 'Unknown Vehicle',
              vehicleType: resolved.vehicleType || '',
              make: resolved.make || '',
              model: resolved.model || '',
            };
          }
          vehicleRevMap[vId].revenue += signed;
        }

        const resolvedVeh = vehMap[vId] || {};
        const pName = resolvedVeh.plant || resolvedVeh.currentLocation || 'Manual Adjustments';
        if (!plantRevMap[pName]) {
          plantRevMap[pName] = { _id: pName, plantName: pName, revenue: 0, tripCount: 0 };
        }
        plantRevMap[pName].revenue += signed;

        const ym = getYearMonth(mr.date || mr.createdAt);
        if (ym) {
          const mk = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
          if (!monthlyRevMap[mk]) {
            monthlyRevMap[mk] = { year: ym.year, month: ym.month, revenue: 0, tripCount: 0 };
          }
          monthlyRevMap[mk].revenue += signed;
        }
      });

      const monthlyRevenue = Object.values(monthlyRevMap);
      const vehicleRevenue = Object.values(vehicleRevMap).sort((a, b) => b.revenue - a.revenue);
      const plantRevenue = Object.values(plantRevMap).sort((a, b) => b.revenue - a.revenue);
      monthlyRevenue.sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month));

      return res.status(200).json({
        success: true,
        data: { vehicleRevenue, plantRevenue, monthlyRevenue },
      });
    }

    const tripFilter = { status: { $ne: 'cancelled' } };
    tripFilter.scheduledDeparture = {};
    if (fromDate) tripFilter.scheduledDeparture.$gte = fromDate;
    if (toDate) tripFilter.scheduledDeparture.$lte = toDate;

    const [allTrips, allVehicles, allPlants, allManualRevenues] = await Promise.all([
      Trip.find(tripFilter).limit(50000),
      Vehicle.find({}).limit(5000),
      Plant.find({}).limit(1000),
      ManualRevenue.find({}).limit(50000),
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
    // Filter manual revenues by date if provided
    const filteredManualRevenues = (allManualRevenues || []).filter(mr => {
      const d = getDocDate(mr.date || mr.createdAt);
      if (fromDate && d && d < fromDate) return false;
      if (toDate && d && d > toDate) return false;
      return true;
    });

    filteredManualRevenues.forEach(mr => {
      const signed = getManualSignedAmount(mr);
      const vId = String(mr.vehicle || '');
      if (vId) {
        if (!vehicleRevMap[vId]) {
          const resolved = vehMap[vId] || {};
          vehicleRevMap[vId] = {
            _id: vId,
            revenue: 0,
            tripCount: 0,
            registrationNumber: resolved.registrationNumber || mr.vehicleRegNo || 'Unknown Vehicle',
            vehicleType: resolved.vehicleType || '',
            make: resolved.make || '',
            model: resolved.model || '',
          };
        }
        vehicleRevMap[vId].revenue += signed;
      }

      const resolvedVeh = vehMap[vId] || {};
      const pName = resolvedVeh.plant || resolvedVeh.currentLocation || 'Manual Adjustments';
      if (!plantRevMap[pName]) {
        plantRevMap[pName] = { _id: pName, plantName: pName, revenue: 0, tripCount: 0 };
      }
      plantRevMap[pName].revenue += signed;

      const ym = getYearMonth(mr.date || mr.createdAt);
      if (ym) {
        const key = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
        if (!monthlyRevMap[key]) {
          monthlyRevMap[key] = { year: ym.year, month: ym.month, revenue: 0, tripCount: 0 };
        }
        monthlyRevMap[key].revenue += signed;
      }
    });

    // Re-sort vehicleRevenue & plantRevenue after manual revenue additions
    vehicleRevenue.sort((a, b) => b.revenue - a.revenue);
    plantRevenue.sort((a, b) => b.revenue - a.revenue);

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
  result.byMonth = new Map(); // `${y}-${m}` -> total driver expense (salary + incentive)
  const addForVehicle = (vId, salaryAmt, incAmt, ymStr = null) => {
    if (!vId) return;
    if (!result.has(vId)) result.set(vId, { salary: 0, incentive: 0 });
    const cur = result.get(vId);
    const s = Number(salaryAmt) || 0;
    const i = Number(incAmt) || 0;
    cur.salary += s;
    cur.incentive += i;
    if (ymStr) {
      result.byMonth.set(ymStr, (result.byMonth.get(ymStr) || 0) + s + i);
    }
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

  const tripStatsByKey = new Map(); // `${y}-${m}:${dId}` -> { days: Set, vehCounts: Map<vId, count>, completedVehCounts: Map<vId, count> }
  allTrips.forEach((t) => {
    const dId = extractDocId(t.driver);
    const ym = getYearMonth(t.actualArrival || t.scheduledDeparture || t.createdAt || t.date);
    if (!dId || !ym) return;
    const key = `${ym.year}-${ym.month}:${dId}`;
    if (!tripStatsByKey.has(key)) tripStatsByKey.set(key, { days: new Set(), vehCounts: new Map(), completedVehCounts: new Map() });
    const st = tripStatsByKey.get(key);
    const dStr = t.actualArrival || t.scheduledDeparture || t.createdAt;
    if (dStr) {
      const parsed = new Date(dStr);
      if (!isNaN(parsed.getTime())) st.days.add(parsed.toISOString().slice(0, 10));
    }
    const vId = resolveVehicleId(t.vehicle);
    if (vId) {
      st.vehCounts.set(vId, (st.vehCounts.get(vId) || 0) + 1);
      if (t.status !== 'cancelled') {
        st.completedVehCounts.set(vId, (st.completedVehCounts.get(vId) || 0) + 1);
      }
    }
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
      const perTripRate = Number(d.salary?.perTrip) || 0;
      let completedTripsTotal = 0;
      if (tStats && tStats.completedVehCounts) {
        tStats.completedVehCounts.forEach((cnt) => { completedTripsTotal += cnt; });
      }
      const earnedPerTripTotal = (!settled && perTripRate > 0) ? Math.round(perTripRate * completedTripsTotal) : 0;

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
          const hasExplicitDA = d.salary?.dailyAllowance !== undefined && d.salary?.dailyAllowance !== null;
          const hasExplicitPerDay = d.salary?.perDay !== undefined && d.salary?.perDay !== null;
          const dailyAllowance = hasExplicitDA
            ? (Number(d.salary.dailyAllowance) || 0)
            : hasExplicitPerDay
              ? (Number(d.salary.perDay) || 0)
              : (isSanand ? 100 : 0);

          earnedSalary = presentDays >= totalMonthDays
            ? salaryBase
            : Math.round((salaryBase / totalMonthDays) * presentDays);
          earnedDA = dailyAllowance > 0 ? Math.round(dailyAllowance * presentDays) : 0;
        }
      }

      if (earnedSalary <= 0 && earnedDA <= 0 && earnedPerTripTotal <= 0) return;

      // Attribute to vehicle(s) driven in this month, or fallback to assigned vehicle
      if (tStats && tStats.vehCounts.size > 0) {
        let totalTripCount = 0;
        tStats.vehCounts.forEach((cnt) => { totalTripCount += cnt; });
        tStats.vehCounts.forEach((cnt, vId) => {
          const ratio = cnt / totalTripCount;
          const vCompletedTrips = tStats.completedVehCounts?.get(vId) || 0;
          const vPerTrip = (!settled && perTripRate > 0) ? Math.round(perTripRate * vCompletedTrips) : 0;
          addComp(vId, Math.round(earnedSalary * ratio), Math.round(earnedDA * ratio) + vPerTrip);
        });
      } else {
        const assignedVId = driverAssignedVehicleMap.get(dId);
        if (assignedVId) addComp(assignedVId, earnedSalary, earnedDA + earnedPerTripTotal);
      }
    });

    // Add only the portion not already covered by manual Expense/Ledger entries for that vehicle & month
    computedVehicleMonth.forEach((comp, vId) => {
      const manual = manualByVehicleMonth.get(`${vId}:${ymStr}`) || { salary: 0, incentive: 0 };
      const extraSal = Math.max(0, comp.salary - manual.salary);
      const extraInc = Math.max(0, comp.incentive - manual.incentive);
      if (extraSal > 0 || extraInc > 0) {
        addForVehicle(vId, extraSal, extraInc, ymStr);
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

    const targetYear = year ? parseInt(year, 10) : null;
    const targetMonth = month ? parseInt(month, 10) : null;

    // Scope queries ONLY to requested year/month when provided!
    const tripFilter = { status: { $ne: 'cancelled' } };
    const expFilter = {};
    const ledFilter = {};
    const settleFilter = {};
    const attFilter = {};

    if (targetYear) {
      const startD = targetMonth
        ? new Date(Date.UTC(targetYear, targetMonth - 1, 1))
        : new Date(Date.UTC(targetYear, 0, 1));
      const endD = targetMonth
        ? new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999))
        : new Date(Date.UTC(targetYear, 11, 31, 23, 59, 59, 999));

      tripFilter.scheduledDeparture = { $gte: startD, $lte: endD };
      expFilter.expenseDate = { $gte: startD, $lte: endD };
      ledFilter.transactionDate = { $gte: startD, $lte: endD };
      attFilter.date = { $gte: startD, $lte: endD };
      settleFilter.year = targetYear;
      if (targetMonth) settleFilter.month = targetMonth;
    }

    const vehicleFilter = vehicleId ? { _id: vehicleId } : {};
    const [allVehicles, allPlants, allTrips, allExpenses, allDrivers, allSettlements, allAttendance, allLedgerEntries, allManualRevenues] = await Promise.all([
      Vehicle.find(vehicleFilter).limit(5000),
      Plant.find({}).limit(1000),
      Trip.find(tripFilter).limit(50000),
      Expense.find(expFilter).limit(50000),
      Driver.find({}).limit(5000),
      DriverSettlement.find(settleFilter).limit(10000),
      DriverAttendance.find(attFilter).limit(100000),
      LedgerEntry.find(ledFilter).limit(50000),
      ManualRevenue.find({}).limit(50000),
    ]);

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

    // Filter manual revenues for selected year/month and optional vehicle
    const filteredManualRevenues = (allManualRevenues || []).filter(mr => {
      if (vehicleId && !matchDocToVehicle(mr.vehicle, { _id: vehicleId, id: vehicleId })) {
        return false;
      }
      if (!targetYear) return true;
      const ym = getYearMonth(mr.date || mr.createdAt);
      if (!ym) return false;
      if (ym.year !== targetYear) return false;
      if (targetMonth && ym.month !== targetMonth) return false;
      return true;
    });

    // Compile vehicle reports
    const report = allVehicles.map(vehicle => {
      const vehicleTrips = filteredTrips.filter(t => matchDocToVehicle(t.vehicle, vehicle));
      const vehicleExpenses = filteredExpenses.filter(e => matchDocToVehicle(e.linkedVehicle, vehicle));
      const vehicleManualRevs = filteredManualRevenues.filter(mr => matchDocToVehicle(mr.vehicle, vehicle));

      const totalTrips = vehicleTrips.length;
      const tripFreightRevenue = vehicleTrips.reduce((sum, t) => sum + (Number(t.freight?.amount) || 0), 0);
      const manualRevAdjustment = vehicleManualRevs.reduce((sum, mr) => sum + getManualSignedAmount(mr), 0);
      const totalFreightRevenue = tripFreightRevenue + manualRevAdjustment;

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
      // For a single month, apply 1x EMI if that month is on or before Loan Closing Date.
      // For All Months / yearly view, apply EMI for each active month (trips/expenses) on or before Loan Closing Date.
      const configuredEmi = (vehicle.emiAmount !== undefined && vehicle.emiAmount !== null && Number(vehicle.emiAmount) > 0)
        ? Number(vehicle.emiAmount)
        : 0;
      const loanClosingDateVal = vehicle.loanClosingDate || vehicle.documents?.loanClosing?.expiryDate || null;
      const closingDate = loanClosingDateVal ? new Date(loanClosingDateVal) : null;
      if (closingDate) closingDate.setHours(23, 59, 59, 999);

      let vehicleEmi = 0;
      if (configuredEmi > 0) {
        if (targetYear && targetMonth) {
          const monthStart = new Date(targetYear, targetMonth - 1, 1);
          if (!closingDate || monthStart <= closingDate) {
            vehicleEmi = configuredEmi;
          }
        } else {
          const activeMonths = new Set();
          vehicleTrips.forEach(t => {
            const ym = getYearMonth(t.scheduledDeparture || t.createdAt || t.date);
            if (ym) activeMonths.add(`${ym.year}-${String(ym.month).padStart(2, '0')}`);
          });
          vehicleExpenses.forEach(e => {
            const ym = getYearMonth(e.expenseDate || e.createdAt || e.date);
            if (ym) activeMonths.add(`${ym.year}-${String(ym.month).padStart(2, '0')}`);
          });
          if (activeMonths.size === 0) {
            const now = new Date();
            if (!closingDate || now <= closingDate) {
              vehicleEmi = configuredEmi;
            }
          } else {
            let emiMonths = 0;
            activeMonths.forEach(ymStr => {
              const [yS, mS] = ymStr.split('-');
              const monthStart = new Date(Number(yS), Number(mS) - 1, 1);
              if (!closingDate || monthStart <= closingDate) {
                emiMonths++;
              }
            });
            vehicleEmi = configuredEmi * emiMonths;
          }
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

    // Include manual revenue adjustments in Monthly Business Summary
    (allManualRevenues || []).forEach(mr => {
      if (vehicleId && !matchDocToVehicle(mr.vehicle, { _id: vehicleId, id: vehicleId })) return;
      const ym = getYearMonth(mr.date || mr.createdAt);
      if (!ym) return;
      if (targetYear && ym.year !== targetYear) return;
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
          unlinkedExpenses: 0,
          unlinkedExpenseItems: [],
        };
      }
      monthlySummaryMap[key].revenue += getManualSignedAmount(mr);
    });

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
          unlinkedExpenses: 0,
          unlinkedExpenseItems: [],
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
          unlinkedExpenses: 0,
          unlinkedExpenseItems: [],
        };
      }
      const expAmt = Number(e.totalAmount || e.amount || 0);
      monthlySummaryMap[key].expenses += expAmt;
      const isLinkedToKnownVehicle = allVehicles.some(v => matchDocToVehicle(e.linkedVehicle, v));
      if (!isLinkedToKnownVehicle && expAmt > 0) {
        monthlySummaryMap[key].unlinkedExpenses += expAmt;
        monthlySummaryMap[key].unlinkedExpenseItems.push({
          expenseNumber: e.expenseNumber || String(e._id || ''),
          category: e.category || 'other',
          amount: expAmt,
          vendorName: e.vendorName || '',
          description: e.description || '',
        });
      }
    });

    // Include computed Driver Expense (Salary + DA + Per Trip) in Monthly Business Summary
    if (vehicleDriverExpenseMap.byMonth) {
      vehicleDriverExpenseMap.byMonth.forEach((drvAmt, ymStr) => {
        if (monthlySummaryMap[ymStr]) {
          monthlySummaryMap[ymStr].expenses += drvAmt;
        }
      });
    }

    // Include Vehicle EMI per active month in Monthly Business Summary
    const vehicleActiveYmSet = new Map(); // vId -> Set(`${y}-${m}`)
    allTrips.forEach(t => {
      const ym = getYearMonth(t.scheduledDeparture || t.createdAt || t.date);
      const vId = extractDocId(t.vehicle);
      if (ym && vId) {
        if (!vehicleActiveYmSet.has(vId)) vehicleActiveYmSet.set(vId, new Set());
        vehicleActiveYmSet.get(vId).add(`${ym.year}-${ym.month}`);
      }
    });
    allExpenses.forEach(e => {
      const ym = getYearMonth(e.expenseDate || e.createdAt || e.date);
      const vId = extractDocId(e.linkedVehicle);
      if (ym && vId) {
        if (!vehicleActiveYmSet.has(vId)) vehicleActiveYmSet.set(vId, new Set());
        vehicleActiveYmSet.get(vId).add(`${ym.year}-${ym.month}`);
      }
    });
    allVehicles.forEach(vehicle => {
      const vId = String(vehicle._id || vehicle.id || '');
      const configuredEmi = (vehicle.emiAmount !== undefined && vehicle.emiAmount !== null && Number(vehicle.emiAmount) > 0)
        ? Number(vehicle.emiAmount)
        : 0;
      if (configuredEmi <= 0) return;
      const loanClosingDateVal = vehicle.loanClosingDate || vehicle.documents?.loanClosing?.expiryDate || null;
      const closingDate = loanClosingDateVal ? new Date(loanClosingDateVal) : null;
      if (closingDate) closingDate.setHours(23, 59, 59, 999);

      if (targetYear && targetMonth) {
        const key = `${targetYear}-${targetMonth}`;
        const monthStart = new Date(targetYear, targetMonth - 1, 1);
        if (monthlySummaryMap[key] && (!closingDate || monthStart <= closingDate)) {
          monthlySummaryMap[key].expenses += configuredEmi;
        }
      } else {
        const activeYms = vehicleActiveYmSet.get(vId);
        if (activeYms) {
          activeYms.forEach(key => {
            if (!monthlySummaryMap[key]) return;
            const [yS, mS] = key.split('-');
            const monthStart = new Date(Number(yS), Number(mS) - 1, 1);
            if (!closingDate || monthStart <= closingDate) {
              monthlySummaryMap[key].expenses += configuredEmi;
            }
          });
        }
      }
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

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get manual revenue adjustment entries (Gain / Loss log)
// @route   GET /api/v1/finance/manual-revenue
// @access  Private (admin, superadmin, accountant, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.getManualRevenues = async (req, res, next) => {
  try {
    const { vehicleId, type } = req.query;
    const entries = await ManualRevenue.find({}).sort({ date: -1, createdAt: -1 });
    const filtered = (entries || []).filter((e) => {
      if (vehicleId && String(e.vehicle) !== String(vehicleId)) return false;
      if (type && e.type !== type) return false;
      return true;
    });
    res.status(200).json({ success: true, count: filtered.length, data: filtered });
  } catch (err) {
    next(err);
  }
};

// @desc    Create a manual revenue adjustment entry (Gain = +, Loss = -)
// @route   POST /api/v1/finance/manual-revenue
// @access  Private (admin, superadmin, accountant, manager)
exports.createManualRevenue = async (req, res, next) => {
  try {
    const { vehicle: vehicleId, driver: driverId, date, type, amount, remarks } = req.body;

    if (!vehicleId) {
      return res.status(400).json({ success: false, message: 'Please select a vehicle.' });
    }
    const entryType = type === 'loss' ? 'loss' : 'gain';
    const numericAmount = Number(amount);
    if (!numericAmount || isNaN(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Please enter a valid positive amount.' });
    }

    const vehicle = await Vehicle.findById(vehicleId);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }

    let resolvedDriverId = driverId || null;
    let resolvedDriverName = '';
    const vDriverId = vehicle.currentDriver?._id || vehicle.currentDriver?.id || vehicle.currentDriver || null;
    const targetDriverId = resolvedDriverId || vDriverId;
    if (targetDriverId) {
      const drv = await Driver.findById(targetDriverId);
      if (drv) {
        resolvedDriverId = drv._id || drv.id;
        resolvedDriverName = drv.name || '';
      }
    }

    const parsedDate = date ? new Date(date) : new Date();
    const validDate = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    const entry = await ManualRevenue.create({
      vehicle: vehicle._id || vehicle.id,
      vehicleRegNo: vehicle.registrationNumber || '',
      driver: resolvedDriverId,
      driverName: resolvedDriverName || 'Unassigned',
      date: validDate,
      type: entryType,
      amount: Math.abs(numericAmount),
      signedAmount: entryType === 'loss' ? -Math.abs(numericAmount) : Math.abs(numericAmount),
      remarks: (remarks || '').trim(),
      createdBy: req.user?.id || req.user?._id || null,
      createdByName: req.user?.name || 'Admin',
    });

    _bustCache('vehicle-profitability', 'summary', 'cashflow');

    res.status(201).json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete a manual revenue adjustment entry
// @route   DELETE /api/v1/finance/manual-revenue/:id
// @access  Private (admin, superadmin, accountant, manager)
exports.deleteManualRevenue = async (req, res, next) => {
  try {
    const entry = await ManualRevenue.findById(req.params.id);
    if (!entry) {
      return res.status(404).json({ success: false, message: 'Manual revenue entry not found.' });
    }
    await ManualRevenue.findByIdAndDelete(req.params.id);
    _bustCache('vehicle-profitability', 'summary', 'cashflow');
    res.status(200).json({ success: true, message: 'Manual revenue entry deleted.' });
  } catch (err) {
    next(err);
  }
};
