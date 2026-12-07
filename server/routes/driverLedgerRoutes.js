const express = require('express');
const router = express.Router();
const {
  getDriverLedger,
  createManualLedgerEntry,
  getDriverSettlements,
  calculateMonthlySettlement,
  postMonthlySettlement,
  getDriverDashboardSummary,
  getDriverReports,
} = require('../controllers/driverLedgerController');
const { protect, authorize } = require('../middleware/auth');

// Protect all routes
router.use(protect);

// Dashboard and Reports (Available to admin, accountant, manager)
router.get('/dashboard-summary', authorize('admin', 'superadmin', 'accountant', 'manager'), getDriverDashboardSummary);
router.get('/reports', authorize('admin', 'superadmin', 'accountant', 'manager'), getDriverReports);

// Ledger details
router.route('/:driverId/ledger')
  .get(getDriverLedger)
  .post(authorize('admin', 'superadmin', 'accountant', 'manager'), createManualLedgerEntry);

// Settlements
router.route('/:driverId/settlements')
  .get(getDriverSettlements);

router.get('/:driverId/settle/calculate', authorize('admin', 'superadmin', 'accountant', 'manager'), calculateMonthlySettlement);
router.post('/:driverId/settle/post', authorize('admin', 'superadmin', 'accountant', 'manager'), postMonthlySettlement);

module.exports = router;
