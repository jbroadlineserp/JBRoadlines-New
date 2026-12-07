const express = require('express');
const router = express.Router();
const {
  getCustomers,
  getCustomer,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  getCustomerInvoices,
  getCustomerLedger,
  getCustomerOutstanding,
} = require('../controllers/customerController');
const { protect, authorize } = require('../middleware/auth');
const { validate, customerValidator, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.route('/')
  .get(getCustomers)
  .post(authorize('admin', 'superadmin', 'manager'), customerValidator, validate, createCustomer);

router.route('/:id')
  .get(mongoIdValidator, validate, getCustomer)
  .put(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, updateCustomer)
  .delete(authorize('admin', 'superadmin', 'manager'), mongoIdValidator, validate, deleteCustomer);

router.get('/:id/invoices', mongoIdValidator, validate, getCustomerInvoices);
router.get('/:id/ledger', mongoIdValidator, validate, getCustomerLedger);
router.get('/:id/outstanding', mongoIdValidator, validate, getCustomerOutstanding);

module.exports = router;
