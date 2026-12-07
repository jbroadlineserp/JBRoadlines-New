const express = require('express');
const router = express.Router();
const {
  getFleetAverageReport,
  getMileageLogs,
  getMileageLog,
  createMileageLog,
  updateMileageLog,
  deleteMileageLog,
} = require('../controllers/mileageController');
const { protect, authorize } = require('../middleware/auth');
const { validate, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.get('/report/fleet-summary', getFleetAverageReport);

router.route('/')
  .get(getMileageLogs)
  .post(authorize('admin', 'superadmin', 'manager', 'dispatcher'), createMileageLog);

router.route('/:id')
  .get(mongoIdValidator, validate, getMileageLog)
  .put(authorize('admin', 'superadmin', 'manager', 'dispatcher'), mongoIdValidator, validate, updateMileageLog)
  .delete(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, deleteMileageLog);

module.exports = router;

