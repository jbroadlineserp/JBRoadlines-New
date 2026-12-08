const Driver = require('../models/Driver');
const DriverLedgerEntry = require('../models/DriverLedgerEntry');
const DriverSettlement = require('../models/DriverSettlement');
const Trip = require('../models/Trip');
const Plant = require('../models/Plant');
const DriverAttendance = require('../models/DriverAttendance');
const { trackDriverMonth } = require('../utils/summaryManager');

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get ledger entries for a specific driver (with running balance)
// @route   GET /api/v1/drivers-ledger/:driverId/ledger
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getDriverLedger = async (req, res, next) => {
  try {
    const { driverId } = req.params;
    const { from, to } = req.query;

    const filter = { driver: driverId };
    if (from || to) {
      filter.transactionDate = {};
      if (from) filter.transactionDate.$gte = new Date(from);
      if (to) filter.transactionDate.$lte = new Date(to);
    }

    const driver = await Driver.findById(driverId);
    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found' });
    }

    // Fetch entries ONLY for months where driver has entries (using activeLedgerMonths when available)
    let allEntries = [];
    if (Array.isArray(driver.activeLedgerMonths) && driver.activeLedgerMonths.length > 0) {
      const monthArrays = await Promise.all(
        driver.activeLedgerMonths.map((mk) => DriverLedgerEntry._readMonthRecords(mk))
      );
      allEntries = monthArrays
        .flat()
        .filter((e) => String(typeof e.driver === 'object' ? (e.driver._id || e.driver.id) : e.driver) === String(driverId))
        .sort((a, b) => new Date(a.transactionDate || a.createdAt) - new Date(b.transactionDate || b.createdAt));
    } else {
      allEntries = await DriverLedgerEntry.find({ driver: driverId })
        .sort({ transactionDate: 1 })
        .populate('createdBy', 'name');
    }

    let runningBalance = 0;
    const entriesWithBalance = allEntries.map(entry => {
      const raw = typeof entry.toObject === 'function' ? entry.toObject() : { ...entry };
      const amt = Number(raw.amount) || 0;
      if (raw.type === 'credit') {
        runningBalance += amt;
      } else {
        runningBalance -= amt;
      }

      // Resolve a guaranteed valid Date for transactionDate
      let txDate = raw.transactionDate;
      if (txDate && typeof txDate === 'object') {
        if (typeof txDate.toDate === 'function') {
          txDate = txDate.toDate();
        } else if (typeof txDate._seconds === 'number') {
          txDate = new Date(txDate._seconds * 1000);
        } else if (typeof txDate.seconds === 'number') {
          txDate = new Date(txDate.seconds * 1000);
        }
      }
      if (!txDate || (txDate instanceof Date && isNaN(txDate.getTime())) || (typeof txDate === 'string' && isNaN(Date.parse(txDate)))) {
        const fallback = raw.date || raw.createdAt;
        if (fallback) {
          if (typeof fallback === 'object' && typeof fallback._seconds === 'number') {
            txDate = new Date(fallback._seconds * 1000);
          } else if (typeof fallback === 'object' && typeof fallback.seconds === 'number') {
            txDate = new Date(fallback.seconds * 1000);
          } else if (typeof fallback === 'object' && typeof fallback.toDate === 'function') {
            txDate = fallback.toDate();
          } else if (!isNaN(new Date(fallback).getTime())) {
            txDate = new Date(fallback);
          } else {
            txDate = new Date();
          }
        } else {
          txDate = new Date();
        }
      }

      return {
        ...raw,
        transactionDate: txDate,
        runningBalance,
      };
    });

    // Apply date filters after running balance calculation, to ensure the running balance is correct
    let filteredEntries = entriesWithBalance;
    if (from || to) {
      const fromDate = from ? new Date(from) : null;
      const toDate = to ? new Date(to) : null;
      filteredEntries = entriesWithBalance.filter(entry => {
        const d = new Date(entry.transactionDate);
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
      });
    }

    // Sort descending for UI presentation (newest first)
    filteredEntries.reverse();

    res.status(200).json({
      success: true,
      driver: {
        id: driver._id,
        name: driver.name,
        employeeId: driver.employeeId,
        salary: driver.salary,
        outstandingBalance: runningBalance,
      },
      count: filteredEntries.length,
      data: filteredEntries,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Create manual ledger entry (advance, payout, adjustments)
// @route   POST /api/v1/drivers-ledger/:driverId/ledger
// @access  Private (accountant, admin, superadmin)
// ─────────────────────────────────────────────────────────────────────────────
exports.createManualLedgerEntry = async (req, res, next) => {
  try {
    const { driverId } = req.params;
    const { entryType, amount, description, transactionDate } = req.body;

    const driver = await Driver.findById(driverId);
    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found' });
    }

    // Determine credit or debit
    // credit = we owe driver (salary, incentive), debit = driver owes us / payout / deduction (advances, kharchi, payout)
    let type = 'debit';
    if (['salary', 'incentive'].includes(entryType)) {
      type = 'credit';
    }

    let safeTxDate = new Date();
    if (transactionDate) {
      const parsed = new Date(transactionDate);
      if (!isNaN(parsed.getTime())) {
        safeTxDate = parsed;
      }
    }

    const entry = await DriverLedgerEntry.create({
      driver: driverId,
      driverName: driver.name || null,
      entryType,
      amount,
      type,
      description,
      transactionDate: safeTxDate,
      createdBy: req.user.id,
      createdByName: req.user.name || null,
    });

    await trackDriverMonth(driverId, 'activeLedgerMonths', safeTxDate);
    const balDelta = type === 'credit' ? Number(amount) : -Number(amount);
    await Driver.findByIdAndUpdate(driverId, { $inc: { outstandingBalance: balDelta } });

    res.status(201).json({
      success: true,
      message: 'Ledger entry recorded successfully',
      data: entry,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get historical settlements for a driver
// @route   GET /api/v1/drivers-ledger/:driverId/settlements
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getDriverSettlements = async (req, res, next) => {
  try {
    const { driverId } = req.params;
    const settlements = await DriverSettlement.find({ driver: driverId })
      .sort({ year: -1, month: -1 })
      .populate('createdBy', 'name');

    res.status(200).json({
      success: true,
      count: settlements.length,
      data: settlements,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Calculate settlement draft parameters for a driver
// @route   GET /api/v1/drivers-ledger/:driverId/settle/calculate
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.calculateMonthlySettlement = async (req, res, next) => {
  try {
    const { driverId } = req.params;
    const month = parseInt(req.query.month) || new Date().getMonth() + 1;
    const year = parseInt(req.query.year) || new Date().getFullYear();

    const driver = await Driver.findById(driverId);
    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found' });
    }

    // Date range for the specific month
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 1);

    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const [attMonthDoc, ledgerHeaders] = await Promise.all([
      DriverAttendance.getMonthlySummaryDoc(month, year),
      DriverLedgerEntry.getMonthHeaders([monthKey]),
    ]);

    const statsMap = ledgerHeaders[0]?.driverTotals?.[driverId]?.byEntryType || {};

    // Fetch trips for this driver in this month (not cancelled)
    const trips = await Trip.find({
      driver: driverId,
      $or: [
        { scheduledDeparture: { $gte: startDate, $lt: endDate } },
        { createdAt: { $gte: startDate, $lt: endDate } }
      ],
      status: { $ne: 'cancelled' }
    });

    // 1. Read per-trip rate and trip count (actual incentive calculated below based on DA vs PerTrip mutual exclusivity)
    const perTripRate = Number(driver.salary?.perTrip) || 0;
    const completedTripsCount = trips.length;

    // 2. Monthly Advance: Auto-sum from driver ledger entries with type 'advance' for that month
    // If ledger has entries, sum them. Otherwise fallback to driver.monthlyAdvance
    const ledgerAdvanceSum = statsMap['advance'] || 0;
    const monthlyAdvance = ledgerAdvanceSum > 0 ? ledgerAdvanceSum : (Number(driver.monthlyAdvance) || 0);

    // 3. Unloading Expenses: Auto-sum from trip history unloading_charges / unloadingAmount in that month
    let tripUnloadingTotal = 0;
    trips.forEach(t => {
      tripUnloadingTotal += Number(t.unloadingAmount) || 0;
      if (Array.isArray(t.expenses)) {
        t.expenses.forEach(e => {
          if (e.type === 'unloading_charges') {
            tripUnloadingTotal += Number(e.amount) || 0;
          }
        });
      }
    });
    const ledgerUnloading = statsMap['unloading_charges'] || 0;
    const unloadingCharges = tripUnloadingTotal + ledgerUnloading;

    // 4. Loading Advances: Use the new Driver Loading Price from Plant Master for driver's trips
    let allPlants = [];
    try {
      allPlants = await Plant.find({});
    } catch (_) {}
    const plantMap = new Map();
    allPlants.forEach(p => {
      plantMap.set(String(p._id), p);
      if (p.name) plantMap.set(p.name.trim().toLowerCase(), p);
    });

    let driverLoadingTotal = 0;
    trips.forEach(t => {
      let plant = null;
      if (t.pickupPlantId) {
        plant = plantMap.get(String(t.pickupPlantId));
      }
      if (!plant && t.pickupPlant) {
        plant = plantMap.get(String(t.pickupPlant).trim().toLowerCase());
      }
      if (plant) {
        const is525 = t.loadingPriceType === '525' || 
                      t.cargo?.quantity === 525 || 
                      (t.cargo?.description && String(t.cargo.description).includes('525'));
        const dPrice = is525 ? (Number(plant.driverLoadingPrice525) || 0) : (Number(plant.driverLoadingPrice342) || 0);
        if (dPrice > 0) {
          driverLoadingTotal += dPrice;
        }
      }
    });
    const loadingCharges = driverLoadingTotal > 0 ? driverLoadingTotal : (statsMap['loading_charges'] || 0);

    // 5. Trip Kharchi: from driver ledger
    const kharchi = statsMap['kharchi'] || 0;

    // 6. Advances Outside Trips & Other Manual Recoverable
    const advances = statsMap['advance'] || 0;
    const otherExpenses = statsMap['other_expense'] || 0;

    // Check if settlement already exists
    const existingSettlement = await DriverSettlement.findOne({ driver: driverId, month, year });

    // Calculate current net balance of all time (real-time outstanding balance)
    const allEntries = await DriverLedgerEntry.find({ driver: driverId });
    let outstandingBalance = 0;
    allEntries.forEach(e => {
      if (e.type === 'credit') outstandingBalance += e.amount;
      else outstandingBalance -= e.amount;
    });

    // Calculate prior outstanding balance (before start of this month)
    const previousEntries = await DriverLedgerEntry.find({
      driver: driverId,
      transactionDate: { $lt: startDate }
    });
    let previousOutstanding = 0;
    previousEntries.forEach(e => {
      if (e.type === 'credit') previousOutstanding += e.amount;
      else previousOutstanding -= e.amount;
    });

    // Count present days or unique trip days for per-day calculation
    const totalMonthDays = new Date(year, month, 0).getDate() || 30;

    // Count attendance directly from monthly summary doc (0 day reads!)
    const dAtt = attMonthDoc?.summary?.[driverId] || { present: 0, absent: 0, half_day: 0, paid_leave: 0 };
    const presentAttendanceCount = dAtt.present || 0;
    const paidLeaveCount = dAtt.paid_leave || 0;
    const halfDayCount = dAtt.half_day || 0;
    const explicitAbsentCount = dAtt.absent || 0;

    const uniqueTripDays = new Set(
      trips
        .map(t => t.actualArrival || t.scheduledDeparture || t.createdAt)
        .filter(Boolean)
        .map(d => new Date(d).toISOString().slice(0, 10))
    );

    const hasAttendanceRecords = (presentAttendanceCount + paidLeaveCount + halfDayCount + explicitAbsentCount) > 0;
    let workingDays = 0;
    if (hasAttendanceRecords) {
      workingDays = presentAttendanceCount + paidLeaveCount + (halfDayCount * 0.5);
    } else {
      workingDays = 0; // No attendance marked = no working days = no salary
    }

    const absentDays = Math.max(0, totalMonthDays - Math.floor(workingDays));

    const isSanand = !driver.assignedPlant || 
                     String(driver.assignedPlant).toLowerCase().includes('sanand') ||
                     (driver.currentVehicle && String(driver.currentVehicle.plant).toLowerCase().includes('sanand'));

    const baseSalaryConfigured = (driver.salary?.base && Number(driver.salary.base) > 0)
      ? Number(driver.salary.base)
      : (isSanand ? 20000 : (Number(driver.salary?.base) || 0));

    const dailyAllowance = (driver.salary?.dailyAllowance && Number(driver.salary.dailyAllowance) > 0)
      ? Number(driver.salary.dailyAllowance)
      : (driver.salary?.perDay && Number(driver.salary.perDay) > 0)
        ? Number(driver.salary.perDay)
        : (isSanand ? 100 : 0);

    // Mutual exclusivity: Daily Allowance vs Per Trip
    // If DA > 0 in profile: dailyAllowanceAmount = workingDays * DA rate, incentive = 0
    // If perTrip > 0 in profile: dailyAllowanceAmount = 0, incentive = trips * perTripRate
    // If neither: dailyAllowanceAmount = 0, incentive = 0
    // Base salary is always attendance-based prorated
    let baseSalary = 0;
    let dailyAllowanceAmount = 0;
    let incentive = 0;

    const tripIncentive = perTripRate > 0 ? (perTripRate * completedTripsCount) : 0;

    if (workingDays <= 0) {
      baseSalary = 0;
      dailyAllowanceAmount = 0;
      incentive = 0;
    } else {
      const earnedBase = workingDays >= totalMonthDays
        ? baseSalaryConfigured
        : Math.round((baseSalaryConfigured / totalMonthDays) * workingDays);

      baseSalary = earnedBase;

      if (dailyAllowance > 0) {
        // DA mode: DA is separate, incentive = 0
        dailyAllowanceAmount = Math.round(dailyAllowance * workingDays);
        incentive = 0;
      } else if (perTripRate > 0) {
        // Per Trip mode: DA = 0, incentive = trips * perTripRate
        dailyAllowanceAmount = 0;
        incentive = tripIncentive;
      } else {
        // Neither set
        dailyAllowanceAmount = 0;
        incentive = 0;
      }
    }

    const totalEarnings = baseSalary + dailyAllowanceAmount + incentive;
    const totalDeductions = loadingCharges + unloadingCharges + kharchi + advances + otherExpenses;

    res.status(200).json({
      success: true,
      data: {
        driver: {
          id: driver._id,
          name: driver.name,
          employeeId: driver.employeeId,
        },
        month,
        year,
        baseSalary,
        dailyAllowanceAmount,
        monthlyAdvance,
        incentive,
        loadingCharges,
        unloadingCharges,
        kharchi,
        advances,
        otherExpenses,
        totalEarnings,
        totalDeductions,
        previousOutstanding,
        outstandingBalance,
        isSettled: !!existingSettlement,
        existingSettlement,
        presentDays: workingDays,
        absentDays,
        totalMonthDays,
        totalTrips: completedTripsCount,
        dailyAllowanceRate: dailyAllowance,
        perTripRate,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Post a monthly settlement for a driver
// @route   POST /api/v1/drivers-ledger/:driverId/settle/post
// @access  Private (accountant, admin, superadmin)
// ─────────────────────────────────────────────────────────────────────────────
exports.postMonthlySettlement = async (req, res, next) => {
  try {
    const { driverId } = req.params;
    const {
      month,
      year,
      baseSalary,
      dailyAllowanceAmount,
      monthlyAdvance,
      incentive,
      loadingCharges,
      unloadingCharges,
      kharchi,
      advances,
      otherExpenses,
      remarks,
      presentDays,
      absentDays,
      totalMonthDays,
    } = req.body;

    const driver = await Driver.findById(driverId);
    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found' });
    }

    // Check duplicates
    const existing = await DriverSettlement.findOne({ driver: driverId, month, year });
    if (existing) {
      return res.status(400).json({ success: false, message: `Salary settlement already exists for ${month}/${year}` });
    }

    const appliedMonthlyAdvance = monthlyAdvance !== undefined ? monthlyAdvance : (driver.monthlyAdvance || 0);
    const effectiveAdvances = advances > 0 ? advances : appliedMonthlyAdvance;
    const daAmount = Number(dailyAllowanceAmount) || 0;
    const totalEarnings = (Number(baseSalary) || 0) + daAmount + (Number(incentive) || 0);
    const totalDeductions = (Number(loadingCharges) || 0) + (Number(unloadingCharges) || 0) + (Number(kharchi) || 0) + effectiveAdvances + (Number(otherExpenses) || 0);

    // Compute previous outstanding balance to carry forward
    const startDate = new Date(year, month - 1, 1);
    const previousEntries = await DriverLedgerEntry.find({
      driver: driverId,
      transactionDate: { $lt: startDate }
    });
    let previousOutstanding = 0;
    previousEntries.forEach(e => {
      if (e.type === 'credit') previousOutstanding += e.amount;
      else previousOutstanding -= e.amount;
    });

    const finalSalaryPayable = totalEarnings - totalDeductions + previousOutstanding;

    // 1. Create DriverSettlement record
    const settlement = await DriverSettlement.create({
      driver: driverId,
      month,
      year,
      baseSalary: Number(baseSalary) || 0,
      dailyAllowanceAmount: daAmount,
      monthlyAdvance: appliedMonthlyAdvance,
      incentive: Number(incentive) || 0,
      loadingCharges,
      unloadingCharges,
      kharchi,
      advances: effectiveAdvances,
      otherExpenses,
      totalEarnings,
      totalDeductions,
      finalSalaryPayable,
      presentDays: presentDays !== undefined ? presentDays : null,
      absentDays: absentDays !== undefined ? absentDays : null,
      totalMonthDays: totalMonthDays !== undefined ? totalMonthDays : null,
      status: 'saved',
      remarks,
      createdBy: req.user.id,
    });

    // 2. Post salary credit to ledger if baseSalary > 0
    if (baseSalary > 0) {
      await DriverLedgerEntry.create({
        driver: driverId,
        entryType: 'salary',
        amount: Number(baseSalary),
        type: 'credit',
        description: `Monthly Salary Credit for ${month}/${year}`,
        referenceType: 'DriverSettlement',
        referenceId: settlement._id,
        transactionDate: new Date(year, month - 1, 28), // Post around month end
        createdBy: req.user.id,
      });
    }

    // 3. Post daily allowance credit to ledger if daAmount > 0
    if (daAmount > 0) {
      await DriverLedgerEntry.create({
        driver: driverId,
        entryType: 'daily_allowance',
        amount: daAmount,
        type: 'credit',
        description: `Daily Allowance Credit for ${month}/${year}`,
        referenceType: 'DriverSettlement',
        referenceId: settlement._id,
        transactionDate: new Date(year, month - 1, 28),
        createdBy: req.user.id,
      });
    }

    // 4. Post incentive credit to ledger if > 0
    if (incentive > 0) {
      await DriverLedgerEntry.create({
        driver: driverId,
        entryType: 'incentive',
        amount: Number(incentive),
        type: 'credit',
        description: `Monthly Incentive Credit for ${month}/${year}`,
        referenceType: 'DriverSettlement',
        referenceId: settlement._id,
        transactionDate: new Date(year, month - 1, 28),
        createdBy: req.user.id,
      });
    }

    // Recalculate and update driver's outstanding balance
    try {
      const allDriverEntries = await DriverLedgerEntry.find({ driver: driverId });
      let totalBal = 0;
      (allDriverEntries || []).forEach(e => {
        const a = Number(e.amount) || 0;
        if (e.type === 'credit') totalBal += a;
        else totalBal -= a;
      });
      await Driver.findByIdAndUpdate(driverId, { outstandingBalance: totalBal });
    } catch (_) {}

    res.status(201).json({
      success: true,
      message: 'Settlement posted successfully',
      data: settlement,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get real-time summary of all drivers for the dashboard
// @route   GET /api/v1/drivers-ledger/dashboard-summary
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getDriverDashboardSummary = async (req, res, next) => {
  try {
    const month = parseInt(req.query.month) || new Date().getMonth() + 1;
    const year = parseInt(req.query.year) || new Date().getFullYear();

    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 1);

    // Read ONLY 1 driver shard, 1 monthly ledger header, 1 attendance summary, 1 settlement doc, and this month's trips!
    const [drivers, ledgerHeaders, attMonthDoc, settlements, monthTrips] = await Promise.all([
      Driver.find({ isActive: true }),
      DriverLedgerEntry.getMonthHeaders(),
      DriverAttendance.getMonthlySummaryDoc(month, year),
      DriverSettlement.find({ month, year }),
      Trip.find({
        status: { $ne: 'cancelled' },
        scheduledDeparture: { $gte: startDate, $lt: endDate },
      }),
    ]);

    const settlementMap = {};
    settlements.forEach((s) => {
      if (s.driver) settlementMap[String(s.driver)] = s;
    });

    const monthlyStatsMap = {};
    const overallStatsMap = {};
    ledgerHeaders.forEach((lh) => {
      Object.entries(lh.driverTotals || {}).forEach(([dId, totals]) => {
        overallStatsMap[dId] = (overallStatsMap[dId] || 0) + ((Number(totals.totalCredits) || 0) - (Number(totals.totalDebits) || 0));
        if (lh.monthKey === monthKey) {
          monthlyStatsMap[dId] = totals.byEntryType || {};
        }
      });
    });

    const attendanceMap = {};
    Object.entries(attMonthDoc?.summary || {}).forEach(([dId, st]) => {
      attendanceMap[dId] = {
        present: st.present || 0,
        absent: st.absent || 0,
        halfDay: st.half_day || 0,
        paidLeave: st.paid_leave || 0,
      };
    });

    const driverTripDaysMap = {};
    monthTrips.forEach((t) => {
      const dKey = t.driver ? String(t.driver) : '';
      if (!driverTripDaysMap[dKey]) driverTripDaysMap[dKey] = new Set();
      const d = t.actualArrival || t.scheduledDeparture || t.createdAt;
      if (d) driverTripDaysMap[dKey].add(new Date(d).toISOString().slice(0, 10));
    });

    const totalMonthDays = new Date(year, month, 0).getDate() || 30;

    const data = drivers.map(d => {
      const dId = d._id.toString();
      const mStats = monthlyStatsMap[dId] || {};
      const cumulativeBalance = overallStatsMap[dId] || 0;

      const driverPlant = d.assignedPlant || 
        d.currentVehicle?.currentLocation || 
        d.currentVehicle?.plant || 
        '';

      const isSanand = String(driverPlant).toLowerCase().includes('sanand');

      const salaryBase = (d.salary?.base && Number(d.salary.base) > 0)
        ? Number(d.salary.base)
        : (isSanand ? 20000 : (Number(d.salary?.base) || 0));

      const dailyAllowance = (d.salary?.dailyAllowance && Number(d.salary.dailyAllowance) > 0)
        ? Number(d.salary.dailyAllowance)
        : (d.salary?.perDay && Number(d.salary.perDay) > 0)
          ? Number(d.salary.perDay)
          : (isSanand ? 100 : 0);

      const settled = settlementMap[dId];
      const driverPerTrip = Number(d.salary?.perTrip) || 0;

      const monthlyAdvance = settled ? (settled.monthlyAdvance || 0) : ((mStats['advance'] && mStats['advance'] > 0) ? mStats['advance'] : (d.monthlyAdvance || 0));
      const loadingCharges = mStats['loading_charges'] || 0;
      const unloadingCharges = mStats['unloading_charges'] || 0;
      const kharchi = mStats['kharchi'] || 0;
      const advances = mStats['advance'] || 0;
      const otherExpenses = mStats['other_expense'] || 0;

      const totalDeductions = loadingCharges + unloadingCharges + kharchi + advances + otherExpenses;

      const dAtt = attendanceMap[dId] || { present: 0, absent: 0, halfDay: 0, paidLeave: 0 };
      const hasAttRecords = (dAtt.present + dAtt.absent + dAtt.halfDay + dAtt.paidLeave) > 0;
      const tripDaysCount = driverTripDaysMap[dId] ? driverTripDaysMap[dId].size : 0;

      let presentDays = 0;
      if (hasAttRecords) {
        presentDays = dAtt.present + dAtt.paidLeave + (dAtt.halfDay * 0.5);
      } else if (tripDaysCount > 0) {
        presentDays = tripDaysCount;
      } else {
        presentDays = 0;
      }

      const absentDays = Math.max(0, totalMonthDays - Math.floor(presentDays));

      let incentive = 0;
      let totalEarnings = 0;
      let calculatedBaseSalary = 0;

      if (settled) {
        calculatedBaseSalary = settled.baseSalary || 0;
        incentive = settled.incentive || 0;
        totalEarnings = settled.totalEarnings || 0;
      } else if (presentDays <= 0) {
        calculatedBaseSalary = 0;
        incentive = 0;
        totalEarnings = 0;
      } else {
        const earnedBase = presentDays >= totalMonthDays
          ? salaryBase
          : Math.round((salaryBase / totalMonthDays) * presentDays);

        calculatedBaseSalary = earnedBase;
        const earnedDA = dailyAllowance > 0 ? Math.round(dailyAllowance * presentDays) : 0;
        incentive = earnedDA;
        totalEarnings = calculatedBaseSalary + incentive;
      }

      const finalSalaryPayable = settled ? settled.finalSalaryPayable : (cumulativeBalance + totalEarnings - totalDeductions);

      return {
        _id: d._id,
        name: d.name,
        employeeId: d.employeeId,
        documents: d.documents,
        salaryBase: settled ? settled.baseSalary : calculatedBaseSalary,
        dailyAllowance,
        assignedPlant: driverPlant,
        monthlyAdvance,
        incentive,
        loadingCharges,
        unloadingCharges,
        kharchi,
        advances,
        otherExpenses,
        totalDeductions,
        finalSalaryPayable,
        outstandingBalance: cumulativeBalance,
        isSettled: !!settled,
        presentDays,
        absentDays,
        totalMonthDays,
      };
    });

    res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get various reports for driver salary & settlement
// @route   GET /api/v1/drivers-ledger/reports
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getDriverReports = async (req, res, next) => {
  try {
    const { reportType, driverId } = req.query;
    const month = parseInt(req.query.month) || new Date().getMonth() + 1;
    const year = parseInt(req.query.year) || new Date().getFullYear();

    const filter = {};
    if (driverId) filter.driver = driverId;

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 1);

    let reportData = [];

    switch (reportType) {
      case 'settlement':
        // Monthly Driver Settlement Report
        reportData = await DriverSettlement.find({
          ...filter,
          month,
          year,
        }).populate('driver', 'name employeeId phone');
        break;

      case 'ledger':
        // Driver Ledger Report
        const ledgerQuery = { ...filter };
        if (req.query.from || req.query.to) {
          ledgerQuery.transactionDate = {};
          if (req.query.from) ledgerQuery.transactionDate.$gte = new Date(req.query.from);
          if (req.query.to) ledgerQuery.transactionDate.$lte = new Date(req.query.to);
        } else {
          ledgerQuery.transactionDate = { $gte: startDate, $lt: endDate };
        }
        reportData = await DriverLedgerEntry.find(ledgerQuery)
          .populate('driver', 'name employeeId phone')
          .sort({ transactionDate: -1 });
        break;

      case 'advance':
        // Driver Advance Report
        reportData = await DriverLedgerEntry.find({
          ...filter,
          entryType: 'advance',
          transactionDate: { $gte: startDate, $lt: endDate },
        }).populate('driver', 'name employeeId phone');
        break;

      case 'expense':
        // Driver Expense Report (Loading, Unloading, Kharchi, other)
        reportData = await DriverLedgerEntry.find({
          ...filter,
          entryType: { $in: ['loading_charges', 'unloading_charges', 'kharchi', 'other_expense'] },
          transactionDate: { $gte: startDate, $lt: endDate },
        }).populate('driver', 'name employeeId phone');
        break;

      case 'salary_payable':
      case 'outstanding':
      default:
        // Outstanding Balance Report / Salary Payable Report (uses monthly headers, 0 chunk reads!)
        const [allDrivers, allLedgerHeaders] = await Promise.all([
          Driver.find({ isActive: true }),
          DriverLedgerEntry.getMonthHeaders(),
        ]);
        const balanceMap = {};
        allLedgerHeaders.forEach((lh) => {
          Object.entries(lh.driverTotals || {}).forEach(([dId, tot]) => {
            if (!balanceMap[dId]) {
              balanceMap[dId] = { outstanding: 0, loading: 0, unloading: 0, kharchi: 0, advance: 0, other: 0 };
            }
            balanceMap[dId].outstanding += (Number(tot.totalCredits) || 0) - (Number(tot.totalDebits) || 0);
            const bt = tot.byEntryType || {};
            balanceMap[dId].loading += Number(bt.loading_charges) || 0;
            balanceMap[dId].unloading += Number(bt.unloading_charges) || 0;
            balanceMap[dId].kharchi += Number(bt.kharchi) || 0;
            balanceMap[dId].advance += Number(bt.advance) || 0;
            balanceMap[dId].other += Number(bt.other_expense) || 0;
          });
        });

        reportData = allDrivers.map(d => {
          const stats = balanceMap[d._id.toString()] || { outstanding: 0, loading: 0, unloading: 0, kharchi: 0, advance: 0, other: 0 };
          return {
            driver: {
              _id: d._id,
              name: d.name,
              employeeId: d.employeeId,
              phone: d.phone,
              salary: d.salary,
            },
            outstandingBalance: stats.outstanding,
            loadingTotal: stats.loading,
            unloadingTotal: stats.unloading,
            kharchiTotal: stats.kharchi,
            advanceTotal: stats.advance,
            otherTotal: stats.other,
          };
        });
        break;
    }

    res.status(200).json({
      success: true,
      reportType,
      month,
      year,
      count: reportData.length,
      data: reportData,
    });
  } catch (err) {
    next(err);
  }
};
