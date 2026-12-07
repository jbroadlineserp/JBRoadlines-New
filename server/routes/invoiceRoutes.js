const express = require('express');
const router = express.Router();
const {
  getInvoices,
  getInvoice,
  createInvoice,
  generateInvoiceFromTrip,
  updateInvoiceStatus,
  getOutstandingInvoices,
  recordPayment,
  downloadInvoicePDF,
  bulkGenerateInvoices,
  deleteInvoice,
} = require('../controllers/invoiceController');
const { protect, authorize } = require('../middleware/auth');
const { validate, invoiceValidator, invoiceStatusValidator, paymentValidator, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.get('/outstanding', getOutstandingInvoices);
router.post('/bulk-generate', authorize('admin', 'superadmin', 'accountant', 'manager'), bulkGenerateInvoices);
router.post('/generate/:tripId', authorize('admin', 'superadmin', 'accountant', 'manager'), generateInvoiceFromTrip);

router.route('/')
  .get(getInvoices)
  .post(authorize('admin', 'superadmin', 'accountant', 'manager'), invoiceValidator, validate, createInvoice);

router.route('/:id')
  .get(mongoIdValidator, validate, getInvoice)
  .delete(authorize('admin', 'superadmin', 'accountant', 'manager'), mongoIdValidator, validate, deleteInvoice);

router.get('/:id/pdf', mongoIdValidator, validate, downloadInvoicePDF);
router.put('/:id/status', authorize('admin', 'superadmin', 'accountant', 'manager'), mongoIdValidator, validate, invoiceStatusValidator, validate, updateInvoiceStatus);
router.post('/:id/payment', authorize('admin', 'superadmin', 'accountant', 'manager'), mongoIdValidator, validate, paymentValidator, validate, recordPayment);

module.exports = router;
