const DriverAttendance = require('../models/DriverAttendance');
const Driver = require('../models/Driver');
const mongoose = require('mongoose');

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
    const { date, attendanceList } = req.body; // attendanceList: [{ driverId, status: 'present'/'absent' }]
    if (!date || !attendanceList || !Array.isArray(attendanceList)) {
      return res.status(400).json({ success: false, message: 'Date and attendanceList are required.' });
    }

    const targetDate = getMidnightDate(date);

    await Promise.all(attendanceList.map(async (item) => {
      const existing = await DriverAttendance.findOne({ driver: item.driverId, date: targetDate });
      if (existing) {
        await DriverAttendance.findByIdAndUpdate(existing._id, {
          $set: { status: item.status, markedBy: req.user.id },
        });
      } else {
        await DriverAttendance.create({
          driver: item.driverId,
          date: targetDate,
          status: item.status,
          markedBy: req.user.id,
        });
      }
    }));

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

// @desc    Get monthly summary (working days) for all active drivers
// @route   GET /api/v1/driver-attendance/summary
// @access  Private
exports.getMonthlySummary = async (req, res, next) => {
  try {
    const month = parseInt(req.query.month) || new Date().getMonth() + 1; // 1-12
    const year = parseInt(req.query.year) || new Date().getFullYear();

    const startDate = new Date(Date.UTC(year, month - 1, 1));
    const endDate = new Date(Date.UTC(year, month, 1));

    const allDrivers = await Driver.find({})
      .select('name employeeId phone status documents assignedPlant currentVehicle isActive')
      .populate('currentVehicle', 'currentLocation assignedPlant plant');

    const drivers = (allDrivers || []).filter(d => d.isActive !== false);

    // Aggregate total days present and absent in the month
    const stats = await DriverAttendance.aggregate([
      {
        $match: {
          date: { $gte: startDate, $lt: endDate },
        },
      },
      {
        $group: {
          _id: { driver: '$driver', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]);

    const statsMap = {};
    stats.forEach((stat) => {
      const dId = stat._id?.driver ? stat._id.driver.toString() : '';
      if (!dId) return;
      if (!statsMap[dId]) {
        statsMap[dId] = { present: 0, absent: 0, half_day: 0, paid_leave: 0 };
      }
      statsMap[dId][stat._id.status] = stat.count;
    });

    const summary = drivers.map((d) => {
      const dId = d._id.toString();
      const driverStats = statsMap[dId] || { present: 0, absent: 0, half_day: 0, paid_leave: 0 };
      const resolvedPlant = d.assignedPlant || 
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
        presentDays: driverStats.present,
        absentDays: driverStats.absent,
        halfDays: driverStats.half_day || 0,
        paidLeaveDays: driverStats.paid_leave || 0,
        totalWorkingDays: driverStats.present + (driverStats.paid_leave || 0) + ((driverStats.half_day || 0) * 0.5),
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
    const { month, year, records } = req.body; // records: [{ driverId, presentDays, absentDays, halfDays }]
    if (!month || !year || !records || !Array.isArray(records)) {
      return res.status(400).json({ success: false, message: 'Month, year, and records are required.' });
    }

    const m = parseInt(month, 10);
    const y = parseInt(year, 10);
    const totalDaysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const startDate = new Date(Date.UTC(y, m - 1, 1));
    const endDate = new Date(Date.UTC(y, m, 1));

    for (const item of records) {
      const { driverId, presentDays = 0, absentDays = 0, halfDays = 0 } = item;
      if (!driverId) continue;

      const pDays = Math.max(0, parseInt(presentDays, 10) || 0);
      const hDays = Math.max(0, parseInt(halfDays, 10) || 0);
      const aDays = Math.max(0, parseInt(absentDays, 10) || 0);

      // Fetch existing records for this driver in this month to avoid duplicates
      const existingRecords = await DriverAttendance.find({
        driver: driverId,
        date: { $gte: startDate, $lt: endDate }
      });
      const existingDateMap = new Map();
      existingRecords.forEach(r => {
        const dObj = new Date(r.date);
        const dayNum = dObj.getUTCDate();
        existingDateMap.set(dayNum, r);
      });

      // Distribute statuses across the days of the month
      const dayStatuses = [];
      for (let day = 1; day <= totalDaysInMonth; day++) {
        if (day <= pDays) {
          dayStatuses.push({ day, status: 'present' });
        } else if (day <= pDays + hDays) {
          dayStatuses.push({ day, status: 'half_day' });
        } else if (day <= pDays + hDays + aDays) {
          dayStatuses.push({ day, status: 'absent' });
        } else {
          dayStatuses.push({ day, status: 'absent' });
        }
      }

      // Upsert into DriverAttendance
      for (const { day, status } of dayStatuses) {
        const dayDate = new Date(Date.UTC(y, m - 1, day));
        const existing = existingDateMap.get(day);
        if (existing) {
          await DriverAttendance.findByIdAndUpdate(existing._id, {
            $set: { status, markedBy: req.user.id }
          });
        } else {
          await DriverAttendance.create({
            driver: driverId,
            date: dayDate,
            status,
            markedBy: req.user.id
          });
        }
      }
    }

    res.status(200).json({ success: true, message: 'Monthly attendance updated successfully.' });
  } catch (err) {
    next(err);
  }
};

// @desc    Get status of today's driver attendance
// @route   GET /api/v1/driver-attendance/today-status
// @access  Private
exports.getTodayAttendanceStatus = async (req, res, next) => {
  try {
    const today = getMidnightDate(new Date());
    const allDrivers = await Driver.find({});
    const activeDrivers = (allDrivers || []).filter(d => d.isActive !== false);

    const todayRecords = await DriverAttendance.find({ date: today });
    const markedDriverIds = new Set(todayRecords.map(r => String(typeof r.driver === 'object' ? r.driver._id : r.driver)));

    const totalDrivers = activeDrivers.length;
    const markedCount = activeDrivers.filter(d => markedDriverIds.has(String(d._id || d.id))).length;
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
