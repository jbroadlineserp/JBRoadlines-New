const DriverAttendance = require('../models/DriverAttendance');
const Driver = require('../models/Driver');

// Helper to normalize date to UTC midnight
const getMidnightDate = (dateVal) => {
  const d = new Date(dateVal);
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

// @desc    Mark daily attendance for a list of drivers
// @route   POST /api/v1/driver-attendance/mark
// @access  Private
exports.markDailyAttendance = async (req, res, next) => {
  try {
    const { date, attendanceList } = req.body; // attendanceList: [{ driverId, status }]
    if (!date || !attendanceList || !Array.isArray(attendanceList)) {
      return res.status(400).json({ success: false, message: 'Date and attendanceList are required.' });
    }

    const targetDate = getMidnightDate(date);
    const allDrivers = await Driver.find({});
    const driverNameMap = new Map(allDrivers.map((d) => [String(d._id || d.id), d.name]));

    const enriched = attendanceList.map((item) => ({
      ...item,
      driverName: driverNameMap.get(String(item.driverId)) || null,
    }));

    await DriverAttendance.upsertDayAttendanceBatch(
      targetDate,
      enriched,
      req.user.id,
      req.user.name || null
    );

    res.status(200).json({ success: true, message: 'Attendance recorded successfully.' });
  } catch (err) {
    next(err);
  }
};

// @desc    Get attendance records with filters
// @route   GET /api/v1/driver-attendance
// @access  Private
exports.getAttendance = async (req, res, next) => {
  try {
    const { driverId, date, from, to } = req.query;
    const filter = {};

    if (driverId) {
      filter.driver = driverId;
    }

    if (date) {
      filter.date = getMidnightDate(date);
    } else if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = getMidnightDate(from);
      if (to) filter.date.$lte = getMidnightDate(to);
    } else {
      // Default to today to prevent scanning all historical months
      filter.date = getMidnightDate(new Date());
    }

    const records = await DriverAttendance.find(filter)
      .populate('driver', 'name employeeId phone documents')
      .populate('markedBy', 'name')
      .sort({ date: -1 });

    res.status(200).json({ success: true, count: records.length, data: records });
  } catch (err) {
    next(err);
  }
};

// @desc    Get monthly summary (working days) for all active drivers (1 monthly summary read + 1 driver shard read)
// @route   GET /api/v1/driver-attendance/summary
// @access  Private
exports.getMonthlySummary = async (req, res, next) => {
  try {
    const month = parseInt(req.query.month, 10) || new Date().getMonth() + 1;
    const year = parseInt(req.query.year, 10) || new Date().getFullYear();

    const [allDrivers, monthDoc] = await Promise.all([
      Driver.find({})
        .select('name employeeId phone status documents assignedPlant currentVehicle isActive')
        .populate('currentVehicle', 'currentLocation assignedPlant plant'),
      DriverAttendance.getMonthlySummaryDoc(month, year),
    ]);

    const drivers = (allDrivers || []).filter((d) => d.isActive !== false);
    const statsMap = monthDoc?.summary || {};

    const summary = drivers.map((d) => {
      const dId = String(d._id || d.id);
      const driverStats = statsMap[dId] || { present: 0, absent: 0, half_day: 0, paid_leave: 0, totalWorkingDays: 0 };
      const resolvedPlant =
        d.assignedPlant ||
        d.currentVehicle?.currentLocation ||
        d.currentVehicle?.plant ||
        d.currentVehicle?.assignedPlant ||
        '';

      return {
        _id: d._id,
        name: d.name,
        employeeId: d.employeeId,
        phone: d.phone,
        status: d.status,
        documents: d.documents,
        assignedPlant: resolvedPlant,
        presentDays: driverStats.present || 0,
        absentDays: driverStats.absent || 0,
        halfDays: driverStats.half_day || 0,
        paidLeaveDays: driverStats.paid_leave || 0,
        totalWorkingDays:
          driverStats.totalWorkingDays !== undefined
            ? driverStats.totalWorkingDays
            : (driverStats.present || 0) + (driverStats.paid_leave || 0) + (driverStats.half_day || 0) * 0.5,
      };
    });

    res.status(200).json({ success: true, month, year, count: summary.length, data: summary });
  } catch (err) {
    next(err);
  }
};

// @desc    Save/bulk-update monthly attendance for drivers
// @route   POST /api/v1/driver-attendance/monthly
// @access  Private
exports.saveMonthlyAttendance = async (req, res, next) => {
  try {
    const { month, year, records } = req.body;
    if (!month || !year || !records || !Array.isArray(records)) {
      return res.status(400).json({ success: false, message: 'Month, year, and records are required.' });
    }

    const m = parseInt(month, 10);
    const y = parseInt(year, 10);
    const totalDaysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

    const allDrivers = await Driver.find({});
    const driverNameMap = new Map(allDrivers.map((d) => [String(d._id || d.id), d.name]));

    // Group updates by day so each day document is written once instead of driver × day writes
    const byDay = new Map();
    for (const item of records) {
      const { driverId, presentDays = 0, absentDays = 0, halfDays = 0 } = item;
      if (!driverId) continue;
      const pDays = Math.max(0, parseInt(presentDays, 10) || 0);
      const hDays = Math.max(0, parseInt(halfDays, 10) || 0);

      for (let day = 1; day <= totalDaysInMonth; day++) {
        let status = 'absent';
        if (day <= pDays) status = 'present';
        else if (day <= pDays + hDays) status = 'half_day';

        const dayDate = new Date(Date.UTC(y, m - 1, day));
        const dayKey = dayDate.toISOString().slice(0, 10);
        if (!byDay.has(dayKey)) byDay.set(dayKey, []);
        byDay.get(dayKey).push({
          driverId,
          driverName: driverNameMap.get(String(driverId)) || null,
          status,
        });
      }
    }

    for (const [dayKey, dayItems] of byDay.entries()) {
      await DriverAttendance.upsertDayAttendanceBatch(
        new Date(`${dayKey}T00:00:00.000Z`),
        dayItems,
        req.user.id,
        req.user.name || null
      );
    }

    res.status(200).json({ success: true, message: 'Monthly attendance updated successfully.' });
  } catch (err) {
    next(err);
  }
};

// @desc    Get status of today's driver attendance (1 day doc + 1 driver shard)
// @route   GET /api/v1/driver-attendance/today-status
// @access  Private
exports.getTodayAttendanceStatus = async (req, res, next) => {
  try {
    const today = getMidnightDate(new Date());
    const [allDrivers, todayRecords] = await Promise.all([
      Driver.find({}),
      DriverAttendance.find({ date: today }),
    ]);
    const activeDrivers = (allDrivers || []).filter((d) => d.isActive !== false);
    const markedDriverIds = new Set(
      todayRecords.map((r) => String(typeof r.driver === 'object' ? r.driver._id : r.driver))
    );

    const totalDrivers = activeDrivers.length;
    const markedCount = activeDrivers.filter((d) => markedDriverIds.has(String(d._id || d.id))).length;
    const isComplete = totalDrivers > 0 && markedCount >= totalDrivers;

    res.status(200).json({
      success: true,
      date: today.toISOString().split('T')[0],
      isComplete,
      markedCount,
      totalDrivers,
    });
  } catch (err) {
    next(err);
  }
};
