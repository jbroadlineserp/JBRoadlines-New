const express = require('express');
const router = express.Router();
const {
  getMaintenanceRecords,
  getMaintenanceRecord,
  createMaintenance,
  updateMaintenance,
  deleteMaintenance,
  getMaintenanceAlerts,
} = require('../controllers/vehicleMaintenanceController');
const { protect, authorize } = require('../middleware/auth');
const { validate, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.get('/alerts/due', getMaintenanceAlerts);

router.route('/')
  .get(getMaintenanceRecords)
  .post(authorize('admin', 'superadmin', 'manager'), createMaintenance);

router.route('/:id')
  .get(mongoIdValidator, validate, getMaintenanceRecord)
  .put(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, updateMaintenance)
  .delete(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, deleteMaintenance);

module.exports = router;
