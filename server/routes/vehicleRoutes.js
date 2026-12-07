const express = require('express');
const router = express.Router();
const {
  getVehicles,
  getVehicle,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  getVehicleTrips,
  getVehicleMaintenance,
  getExpiringDocuments,
} = require('../controllers/vehicleController');
const { protect, authorize } = require('../middleware/auth');
const { validate, vehicleValidator, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.get('/alerts/expiring', getExpiringDocuments);
router.route('/')
  .get(getVehicles)
  .post(authorize('admin', 'superadmin', 'manager'), vehicleValidator, validate, createVehicle);

router.route('/:id')
  .get(mongoIdValidator, validate, getVehicle)
  .put(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, updateVehicle)
  .delete(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, deleteVehicle);

router.get('/:id/trips', mongoIdValidator, validate, getVehicleTrips);
router.get('/:id/maintenance', mongoIdValidator, validate, getVehicleMaintenance);

module.exports = router;
