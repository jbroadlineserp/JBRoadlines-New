const express = require('express');
const router = express.Router();
const {
  markDailyAttendance,
  getAttendance,
  getMonthlySummary,
  saveMonthlyAttendance,
  getTodayAttendanceStatus,
} = require('../controllers/driverAttendanceController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.get('/today-status', getTodayAttendanceStatus);
router.post('/mark', authorize('admin', 'superadmin', 'manager', 'accountant'), markDailyAttendance);
router.post('/monthly', authorize('admin', 'superadmin', 'manager', 'accountant'), saveMonthlyAttendance);
router.get('/', getAttendance);
router.get('/summary', getMonthlySummary);

module.exports = router;
