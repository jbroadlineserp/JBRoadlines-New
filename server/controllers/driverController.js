const Driver = require('../models/Driver');
const Trip = require('../models/Trip');
const DriverAttendance = require('../models/DriverAttendance');
const DriverLedgerEntry = require('../models/DriverLedgerEntry');
const { buildQuery } = require('../utils/queryBuilder');
const { refreshDashboardSummary } = require('../utils/summaryManager');

exports.getDrivers = async (req, res, next) => {
  try {
    req.query.limit = req.query.limit ? parseInt(req.query.limit, 10) : 500;
    const { query, pagination } = buildQuery(req.query, Driver);
    const [drivers, tripHeaders] = await Promise.all([
      query.populate('currentVehicle', 'registrationNumber vehicleType currentLocation assignedPlant plant'),
      Trip.getMonthHeaders(),
    ]);

    // Aggregate driver trip counts and kms directly from monthly trip headers (0 chunk reads!)
    const statsMap = {};
    (tripHeaders || []).forEach((th) => {
      Object.entries(th.stats?.byDriver || {}).forEach(([dId, st]) => {
        if (!statsMap[dId]) statsMap[dId] = { totalTrips: 0, totalKms: 0 };
        statsMap[dId].totalTrips += Number(st.tripCount) || 0;
        statsMap[dId].totalKms += Number(st.totalKm) || 0;
      });
    });

    const data = (drivers || []).map((d) => {
      const dObj = typeof d?.toObject === 'function' ? d.toObject() : { ...d };
      const driverIdStr = String(d?._id || d?.id || '');
      const s = statsMap[driverIdStr] || { totalTrips: dObj.totalTrips || 0, totalKms: dObj.totalKms || 0 };
      dObj.totalTrips = s.totalTrips;
      dObj.totalKms = s.totalKms;

      dObj.assignedPlant =
        dObj.assignedPlant ||
        dObj.currentVehicle?.currentLocation ||
        dObj.currentVehicle?.plant ||
        '';
      return dObj;
    });

    res.status(200).json({ success: true, count: data.length, pagination, data });
  } catch (err) { next(err); }
};

exports.getDriver = async (req, res, next) => {
  try {
    let driver = await Driver.findById(req.params.id).populate('currentVehicle', 'registrationNumber vehicleType make model currentLocation assignedPlant plant');
    if (!driver) return res.status(404).json({ success: false, message: 'Driver not found.' });

    if (!driver.currentVehicle) {
      const Vehicle = require('../models/Vehicle');
      const linkedVehicle = await Vehicle.findOne({ currentDriver: driver._id });
      if (linkedVehicle) {
        await Driver.findByIdAndUpdate(driver._id, {
          $set: { currentVehicle: linkedVehicle._id, currentVehicleRegNo: linkedVehicle.registrationNumber || null },
        });
        driver = await Driver.findById(req.params.id).populate('currentVehicle', 'registrationNumber vehicleType make model currentLocation assignedPlant plant');
      }
    }

    const driverIdStr = String(driver._id || driver.id || req.params.id).trim();
    const [tripHeaders, ledgerHeaders] = await Promise.all([
      Trip.getMonthHeaders(driver.activeTripMonths?.length ? driver.activeTripMonths : null),
      DriverLedgerEntry.getMonthHeaders(driver.activeLedgerMonths?.length ? driver.activeLedgerMonths : null),
    ]);

    let actualTotalTrips = 0;
    let actualTotalKms = 0;
    tripHeaders.forEach((th) => {
      const dStat = th.stats?.byDriver?.[driverIdStr];
      if (dStat) {
        actualTotalTrips += Number(dStat.tripCount) || 0;
        actualTotalKms += Number(dStat.totalKm) || 0;
      }
    });

    let outstandingBalance = 0;
    ledgerHeaders.forEach((lh) => {
      const dTot = lh.driverTotals?.[driverIdStr];
      if (dTot) {
        outstandingBalance += (Number(dTot.totalCredits) || 0) - (Number(dTot.totalDebits) || 0);
      }
    });

    const driverObj = driver.toObject();
    driverObj.assignedPlant =
      driver.assignedPlant ||
      driver.currentVehicle?.currentLocation ||
      driver.currentVehicle?.plant ||
      '';
    driverObj.totalTrips = actualTotalTrips;
    driverObj.totalKms = actualTotalKms;
    driverObj.outstandingBalance = outstandingBalance;

    if (driver.totalTrips !== actualTotalTrips || driver.totalKms !== actualTotalKms || driver.outstandingBalance !== outstandingBalance) {
      await Driver.findByIdAndUpdate(driver._id, {
        $set: { totalTrips: actualTotalTrips, totalKms: actualTotalKms, outstandingBalance },
      });
    }

    res.status(200).json({ success: true, data: driverObj });
  } catch (err) { next(err); }
};

exports.createDriver = async (req, res, next) => {
  try {
    req.body.createdBy = req.user.id;
    const driver = await Driver.create(req.body);
    await refreshDashboardSummary();
    res.status(201).json({ success: true, message: 'Driver added.', data: driver });
  } catch (err) { next(err); }
};

exports.updateDriver = async (req, res, next) => {
  try {
    const driver = await Driver.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!driver) return res.status(404).json({ success: false, message: 'Driver not found.' });
    res.status(200).json({ success: true, message: 'Driver updated.', data: driver });
  } catch (err) { next(err); }
};

exports.deleteDriver = async (req, res, next) => {
  try {
    const driver = await Driver.findByIdAndDelete(req.params.id);
    if (!driver) return res.status(404).json({ success: false, message: 'Driver not found.' });
    await refreshDashboardSummary();
    res.status(200).json({ success: true, message: 'Driver deleted successfully.' });
  } catch (err) { next(err); }
};

exports.getExpiringLicenses = async (req, res, next) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const cutoff = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const drivers = await Driver.find({
      isActive: true,
      licenseExpiryDate: { $lte: cutoff, $ne: null },
    }).select('name phone licenseNumber licenseExpiryDate licenseDaysLeft');
    res.status(200).json({ success: true, count: drivers.length, data: drivers });
  } catch (err) { next(err); }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get all trips for a specific driver
// @route   GET /api/v1/drivers/:id/trips
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getDriverTrips = async (req, res, next) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found.' });
    }

    const { query, pagination } = buildQuery(req.query, Trip);
    query.where({ driver: req.params.id });

    const trips = await query
      .populate('vehicle', 'registrationNumber vehicleType')
      .populate('customer', 'companyName contactPerson')
      .sort({ scheduledDeparture: -1 });

    res.status(200).json({
      success: true,
      count: trips.length,
      pagination,
      data: trips,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get earnings summary for a driver
// @route   GET /api/v1/drivers/:id/earnings
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getDriverEarnings = async (req, res, next) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found.' });
    }

    const { from, to } = req.query;
    const match = { driver: driver._id, status: 'completed' };
    if (from || to) {
      match.actualArrival = {};
      if (from) match.actualArrival.$gte = new Date(from);
      if (to) match.actualArrival.$lte = new Date(to);
    } else if (Array.isArray(driver.activeTripMonths) && driver.activeTripMonths.length > 0) {
      match._monthKeys = driver.activeTripMonths;
    }

    const now = new Date();
    const startDate = from ? new Date(from) : new Date(now.getFullYear(), now.getMonth(), 1);
    const endDate = to ? new Date(to) : new Date();

    const [trips, stats, presentDays] = await Promise.all([
      Trip.find(match)
        .populate('vehicle', 'registrationNumber')
        .select('tripNumber origin destination freight distanceKm actualKm scheduledDeparture actualArrival')
        .sort({ actualArrival: -1 }),
      Trip.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            totalTrips: { $sum: 1 },
            totalDistance: { $sum: '$actualKm' },
            totalFreight: { $sum: '$freight.amount' },
            totalAdvance: { $sum: '$freight.advancePaid' },
          },
        },
      ]),
      DriverAttendance.countDocuments({
        driver: driver._id,
        status: 'present',
        date: { $gte: startDate, $lte: endDate }
      })
    ]);

    const summary = stats[0] || { totalTrips: 0, totalDistance: 0, totalFreight: 0, totalAdvance: 0 };

    // Fallback: If no attendance records marked as present, count unique days on trips
    const uniqueDays = new Set(
      trips
        .map(t => t.actualArrival || t.scheduledDeparture)
        .filter(Boolean)
        .map(d => new Date(d).toISOString().slice(0, 10))
    );
    const workingDays = presentDays > 0 ? presentDays : uniqueDays.size;

    const resolvedPlant = driver.assignedPlant || 
      driver.currentVehicle?.currentLocation || 
      driver.currentVehicle?.plant || 
      '';

    const isSanand = String(resolvedPlant).toLowerCase().includes('sanand');

    const baseSalary = (driver.salary?.base && Number(driver.salary.base) > 0)
      ? Number(driver.salary.base)
      : (isSanand ? 20000 : (Number(driver.salary?.base) || 0));

    const hasExplicitDA = driver.salary?.dailyAllowance !== undefined && driver.salary?.dailyAllowance !== null;
    const hasExplicitPerDay = driver.salary?.perDay !== undefined && driver.salary?.perDay !== null;
    const dailyAllowance = hasExplicitDA
      ? (Number(driver.salary.dailyAllowance) || 0)
      : hasExplicitPerDay
        ? (Number(driver.salary.perDay) || 0)
        : (isSanand ? 100 : 0);

    const salaryPerTrip = (driver.salary?.perTrip || 0) * summary.totalTrips;
    // Calculate salary on a per-day basis for all plants
    const salaryBaseEarned = Math.round((baseSalary / 30) * workingDays);
    const salaryPerDay = dailyAllowance * workingDays;
    const totalEarnings = salaryBaseEarned + salaryPerDay + salaryPerTrip;

    res.status(200).json({
      success: true,
      data: {
        driver: {
          _id: driver._id,
          name: driver.name,
          employeeId: driver.employeeId,
          assignedPlant: resolvedPlant,
          salary: {
            ...driver.salary,
            base: baseSalary,
            dailyAllowance,
            perDay: dailyAllowance,
          },
        },
        summary: {
          ...summary,
          baseSalary,
          baseSalaryEarned,
          dailyAllowance,
          salaryPerTrip,
          workingDays,
          salaryPerDay,
          totalEarnings,
        },
        trips,
      },
    });
  } catch (err) {
    next(err);
  }
};
