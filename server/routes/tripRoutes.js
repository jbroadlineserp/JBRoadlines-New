const express = require('express');
const router = express.Router();
const {
  getTrips,
  getTrip,
  createTrip,
  updateTrip,
  updateTripStatus,
  deleteTrip,
  bulkDeleteTrips,
  addTripExpense,
  exportPlantTruckDetailsPDF,
} = require('../controllers/tripController');
const { protect, authorize } = require('../middleware/auth');
const { validate, tripValidator, tripStatusValidator, tripExpenseValidator, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.post('/bulk-delete', authorize('admin', 'superadmin', 'manager'), bulkDeleteTrips);
router.get('/export/plant-truck-details', exportPlantTruckDetailsPDF);

router.route('/')
  .get(getTrips)
  .post(authorize('admin', 'superadmin', 'manager', 'dispatcher'), tripValidator, validate, createTrip);

router.route('/:id')
  .get(mongoIdValidator, validate, getTrip)
  .put(authorize('admin', 'superadmin', 'manager', 'dispatcher'), mongoIdValidator, validate, updateTrip)
  .delete(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, deleteTrip);

router.put('/:id/status', authorize('admin', 'superadmin', 'manager', 'dispatcher'), mongoIdValidator, validate, tripStatusValidator, validate, updateTripStatus);
router.post('/:id/expenses', authorize('admin', 'superadmin', 'manager', 'accountant'), mongoIdValidator, validate, tripExpenseValidator, validate, addTripExpense);

module.exports = router;
