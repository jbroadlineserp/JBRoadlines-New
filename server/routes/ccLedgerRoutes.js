const express = require('express');
const router = express.Router();
const {
  getCCLedger,
  getCCLedgerEntry,
  createCCLedgerEntry,
  updateCCLedgerEntry,
  deleteCCLedgerEntry,
  bulkDeleteCCLedgerEntries,
} = require('../controllers/ccLedgerController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.use(authorize('admin', 'superadmin', 'accountant', 'manager'));

router.post('/bulk-delete', bulkDeleteCCLedgerEntries);

router.route('/')
  .get(getCCLedger)
  .post(createCCLedgerEntry);

router.route('/:id')
  .get(getCCLedgerEntry)
  .put(updateCCLedgerEntry)
  .delete(deleteCCLedgerEntry);

module.exports = router;
