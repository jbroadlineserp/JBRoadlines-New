const express = require('express');
const router = express.Router();
const { getRates, createRate, updateRate, deleteRate, getAuditLogs } = require('../controllers/freightMasterController');
const { protect, authorize } = require('../middleware/auth');
const { validate, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.get('/audit-logs', authorize('admin', 'superadmin'), getAuditLogs);

router.route('/')
  .get(getRates)
  .post(authorize('admin', 'superadmin'), createRate);

router.route('/:id')
  .put(authorize('admin', 'superadmin'), mongoIdValidator, validate, updateRate)
  .delete(authorize('admin', 'superadmin'), mongoIdValidator, validate, deleteRate);

module.exports = router;
