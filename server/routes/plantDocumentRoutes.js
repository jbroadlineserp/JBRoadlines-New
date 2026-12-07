const express = require('express');
const router = express.Router();
const {
  getPlantDocuments,
  createPlantDocument,
  deletePlantDocument,
} = require('../controllers/plantDocumentController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.route('/')
  .get(getPlantDocuments)
  .post(authorize('admin', 'superadmin', 'manager'), createPlantDocument);

router.route('/:id')
  .delete(authorize('admin', 'superadmin'), deletePlantDocument);

module.exports = router;
