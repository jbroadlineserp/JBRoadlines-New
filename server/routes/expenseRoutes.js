const express = require('express');
const router = express.Router();
const { getExpenses, getExpense, createExpense, updateExpense, deleteExpense, bulkDeleteExpenses, getExpenseSummary } = require('../controllers/expenseController');
const { protect, authorize } = require('../middleware/auth');
const { validate, expenseValidator, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.get('/summary', getExpenseSummary);
router.post('/bulk-delete', authorize('admin', 'superadmin', 'accountant', 'manager'), bulkDeleteExpenses);

router.route('/')
  .get(getExpenses)
  .post(expenseValidator, validate, createExpense);

router.route('/:id')
  .get(mongoIdValidator, validate, getExpense)
  .put(authorize('admin', 'superadmin', 'accountant', 'manager'), mongoIdValidator, validate, updateExpense)
  .delete(authorize('admin', 'superadmin', 'accountant', 'manager'), mongoIdValidator, validate, deleteExpense);

module.exports = router;
