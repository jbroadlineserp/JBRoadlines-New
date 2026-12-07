const express = require('express');
const router = express.Router();
const { getPlants, createPlant, updatePlant, deletePlant, assignVehicles } = require('../controllers/plantController');
const { protect, authorize } = require('../middleware/auth');
const { validate, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.route('/')
  .get(getPlants)
  .post(authorize('admin', 'superadmin'), createPlant);

router.route('/:id')
  .put(authorize('admin', 'superadmin'), mongoIdValidator, validate, updatePlant)
  .delete(authorize('admin', 'superadmin'), mongoIdValidator, validate, deletePlant);

router.route('/:id/assign-vehicles')
  .put(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, assignVehicles);

module.exports = router;
