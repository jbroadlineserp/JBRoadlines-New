const express = require('express');
const router = express.Router();
const {
  getDrivers,
  getDriver,
  createDriver,
  updateDriver,
  deleteDriver,
  getDriverTrips,
  getDriverEarnings,
  getExpiringLicenses,
} = require('../controllers/driverController');
const { protect, authorize } = require('../middleware/auth');
const { validate, driverValidator, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.get('/alerts/expiring-licenses', getExpiringLicenses);
router.route('/')
  .get(getDrivers)
  .post(authorize('admin', 'superadmin', 'accountant', 'manager'), driverValidator, validate, createDriver);

router.route('/:id')
  .get(mongoIdValidator, validate, getDriver)
  .put(authorize('admin', 'superadmin', 'accountant', 'manager'), mongoIdValidator, validate, updateDriver)
  .delete(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, deleteDriver);

router.get('/:id/trips', mongoIdValidator, validate, getDriverTrips);
router.get('/:id/earnings', mongoIdValidator, validate, getDriverEarnings);

module.exports = router;
