const express = require('express');
const router = express.Router();
const {
  getLedger,
  getLedgerEntry,
  createLedgerEntry,
  updateLedgerEntry,
  getProfitLoss,
  getTrialBalance,
  getFinanceSummary,
  getCashflow,
  getTopCustomers,
  getVehiclePerformance,
  getRevenueReports,
  getVehicleProfitability,
  deleteVehicleProfitability,
  getManualRevenues,
  createManualRevenue,
  deleteManualRevenue,
  deleteLedgerEntry,
  bulkDeleteLedgerEntries,
} = require('../controllers/financeController');
const { protect, authorize } = require('../middleware/auth');
const { validate, ledgerEntryValidator, mongoIdValidator } = require('../validators/validators');

router.use(protect);
router.use(authorize('admin', 'superadmin', 'accountant', 'manager'));

// Dashboard-style endpoints
router.get('/summary',             getFinanceSummary);
router.get('/cashflow',            getCashflow);
router.get('/top-customers',       getTopCustomers);
router.get('/vehicle-performance', getVehiclePerformance);
router.get('/revenue-reports',     getRevenueReports);
router.get('/vehicle-profitability', getVehicleProfitability);
router.delete('/vehicle-profitability/:vehicleId', deleteVehicleProfitability);

// Manual revenue (Gain / Loss) endpoints
router.route('/manual-revenue')
  .get(getManualRevenues)
  .post(createManualRevenue);
router.delete('/manual-revenue/:id', deleteManualRevenue);

// Existing finance endpoints
router.get('/profit-loss',    getProfitLoss);
router.get('/trial-balance',  getTrialBalance);
router.post('/bulk-delete',   bulkDeleteLedgerEntries);
router.use('/cc-ledger',      require('./ccLedgerRoutes'));

router.route('/')
  .get(getLedger)
  .post(ledgerEntryValidator, validate, createLedgerEntry);

router.route('/:id')
  .get(mongoIdValidator, validate, getLedgerEntry)
  .put(mongoIdValidator, validate, updateLedgerEntry)
  .delete(mongoIdValidator, validate, deleteLedgerEntry);

module.exports = router;
