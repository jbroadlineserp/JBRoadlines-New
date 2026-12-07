const { body, param, query, validationResult } = require('express-validator');

// ── Validation result extractor ───────────────────────────────────────────────
exports.validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMessages = errors.array().map((e) => e.msg).filter(Boolean);
    const message = errorMessages.length > 0 ? errorMessages.join('; ') : 'Validation failed.';
    return res.status(422).json({
      success: false,
      message,
      errors: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

// ── Auth validators ───────────────────────────────────────────────────────────
exports.registerValidator = [
  body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 60 }),
  body('email').isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('role').optional().isIn(['admin', 'manager', 'accountant', 'dispatcher', 'driver', 'viewer'])
    .withMessage('Invalid role'),
  body('phone').optional().matches(/^[6-9]\d{9}$/).withMessage('Invalid Indian mobile number'),
];

exports.loginValidator = [
  body('email').isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
];

exports.changePasswordValidator = [
  body('currentPassword').notEmpty().withMessage('Current password is required'),
  body('newPassword').isLength({ min: 6 }).withMessage('New password must be at least 6 characters'),
];

exports.forgotPasswordValidator = [
  body('email').isEmail().withMessage('Valid email is required').normalizeEmail(),
];

exports.resetPasswordValidator = [
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
];

// ── Vehicle validators ────────────────────────────────────────────────────────
exports.vehicleValidator = [
  body('registrationNumber').trim().notEmpty().withMessage('Registration number is required').toUpperCase(),
  body('vehicleType').isIn(['truck', 'trailer', 'tanker', 'mini-truck', 'container', 'pickup', 'lcv', 'other'])
    .withMessage('Invalid vehicle type'),
  body('make').trim().notEmpty().withMessage('Make is required'),
  body('model').trim().notEmpty().withMessage('Model is required'),
  body('year').isInt({ min: 1990, max: new Date().getFullYear() + 1 }).withMessage('Invalid year'),
  body('capacity.value').optional().isNumeric().withMessage('Capacity value must be a number'),
  body('fuelType').optional().isIn(['diesel', 'petrol', 'cng', 'electric', 'hybrid'])
    .withMessage('Invalid fuel type'),
  body('status').optional().isIn(['active', 'in_transit', 'maintenance', 'idle', 'retired', 'available', 'on-trip', 'inactive'])
    .withMessage('Invalid status'),
];

// ── Driver validators ─────────────────────────────────────────────────────────
exports.driverValidator = [
  body('name').trim().notEmpty().withMessage('Driver name is required'),
  body('phone').matches(/^[6-9]\d{9}$/).withMessage('Invalid Indian mobile number'),
  body('licenseNumber').trim().notEmpty().withMessage('License number is required').toUpperCase(),
  body('licenseType').isIn(['LMV', 'HMV', 'HPMV', 'HGMV', 'Transport']).withMessage('Invalid license type'),
  body('licenseExpiryDate').isISO8601().withMessage('Valid license expiry date is required'),
  body('email').optional().isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('employmentType').optional().isIn(['permanent', 'contractual', 'temporary'])
    .withMessage('Invalid employment type'),
  body('status').optional().isIn(['available', 'on_trip', 'on-trip', 'on_leave', 'inactive', 'active'])
    .withMessage('Invalid status'),
];

// ── Customer validators ───────────────────────────────────────────────────────
exports.customerValidator = [
  body('companyName').trim().notEmpty().withMessage('Company name is required'),
  body('phone').trim().notEmpty().withMessage('Phone is required'),
  body('gstin').optional({ checkFalsy: true }).matches(
    /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/
  ).withMessage('Invalid GSTIN'),
  body('email').optional({ checkFalsy: true }).isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('category').optional().isIn(['regular', 'premium', 'occasional', 'new', 'blacklisted'])
    .withMessage('Invalid category'),
  body('paymentTerms').optional({ checkFalsy: true }).isInt({ min: 0 }).withMessage('Payment terms must be a positive number'),
  body('creditLimit').optional({ checkFalsy: true }).isNumeric().withMessage('Credit limit must be a number'),
];

// ── Trip validators ───────────────────────────────────────────────────────────
exports.tripValidator = [
  body('vehicle').optional({ checkFalsy: true }).isString().trim(),
  body('driver').optional({ checkFalsy: true }).isString().trim(),
  body('customer').optional({ checkFalsy: true }).isString().trim(),
  body('origin.city').optional({ checkFalsy: true }).trim(),
  body('destination.city').optional({ checkFalsy: true }).trim(),
  body('scheduledDeparture').optional({ checkFalsy: true }).isISO8601().withMessage('Valid departure date is required'),
  body('cargo.weight').optional().isNumeric().withMessage('Cargo weight must be a number'),
  body('cargo.value').optional().isNumeric().withMessage('Cargo value must be a number'),
  body('distanceKm').optional().isNumeric().withMessage('Distance must be a number'),
  body('freight.amount').optional().isNumeric().withMessage('Freight amount must be a number'),
  body('freight.advancePaid').optional().isNumeric().withMessage('Advance paid must be a number'),
  body('freight.paymentMode').optional().isIn(['cash', 'bank_transfer', 'cheque', 'upi', 'credit'])
    .withMessage('Invalid payment mode'),
];

exports.tripStatusValidator = [
  body('status').isIn(['scheduled', 'loading', 'in_transit', 'unloading', 'completed', 'cancelled', 'delayed'])
    .withMessage('Invalid trip status'),
  body('cancellationReason').optional().trim(),
  body('actualDeparture').optional().isISO8601().withMessage('Invalid date'),
  body('actualArrival').optional().isISO8601().withMessage('Invalid date'),
  body('actualKm').optional().isNumeric().withMessage('Actual KM must be a number'),
];

exports.tripExpenseValidator = [
  body('type').isIn([
    'fuel', 'diesel', 'toll', 'driver_allowance', 'loading_unloading', 'repair', 'other',
    'bank_emi', 'loading_charges', 'unloading_charges', 'kharchi', 'lump_sum', 'cap_short',
    'driver_advance', 'driver_salary', 'driver_incentive', 'miscellaneous'
  ]).withMessage('Invalid expense type'),
  body('amount').isNumeric().withMessage('Amount must be a number').custom(v => v > 0)
    .withMessage('Amount must be positive'),
  body('description').optional().trim(),
  body('paidAt').optional().isISO8601().withMessage('Invalid payment date'),
];

// ── Invoice validators ────────────────────────────────────────────────────────
exports.invoiceValidator = [
  body('customer').optional({ checkFalsy: true }).isString().trim(),
  body('lineItems').isArray({ min: 1 }).withMessage('At least one line item is required'),
  body('lineItems.*.description').trim().notEmpty().withMessage('Line item description required'),
  body('lineItems.*.quantity').isNumeric().withMessage('Line item quantity must be numeric'),
  body('lineItems.*.rate').isNumeric().withMessage('Line item rate must be numeric'),
  body('supplyType').optional().isIn(['intrastate', 'interstate']).withMessage('Invalid supply type'),
  body('invoiceType').optional().isIn(['tax_invoice', 'proforma', 'credit_note', 'debit_note'])
    .withMessage('Invalid invoice type'),
  body('invoiceDate').optional().isISO8601().withMessage('Invalid invoice date'),
  body('dueDate').optional().isISO8601().withMessage('Invalid due date'),
  body('trips').optional().isArray().withMessage('Trips must be an array of IDs'),
];

exports.invoiceStatusValidator = [
  body('status').isIn(['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'cancelled'])
    .withMessage('Invalid invoice status'),
];

exports.paymentValidator = [
  body('amount').isNumeric().withMessage('Amount must be a number').custom(v => v > 0)
    .withMessage('Amount must be positive'),
  body('mode').optional().isIn(['cash', 'bank_transfer', 'cheque', 'upi', 'credit'])
    .withMessage('Invalid payment mode'),
  body('paymentDate').optional().isISO8601().withMessage('Invalid payment date'),
  body('reference').optional().trim(),
  body('notes').optional().trim(),
];

// ── Expense validators ────────────────────────────────────────────────────────
exports.expenseValidator = [
  body('category').isIn([
    'fuel', 'toll', 'driver_salary', 'driver_allowance', 'vehicle_maintenance',
    'vehicle_repair', 'tyre', 'insurance_premium', 'rto_tax', 'permit_fees',
    'loading_unloading', 'office_rent', 'office_supplies', 'salary', 'miscellaneous', 'other',
    'diesel', 'driver_incentive', 'bank_emi', 'loading_charges', 'unloading_charges',
    'kharchi', 'lump_sum', 'cap_short', 'driver_advance',
  ]).withMessage('Invalid expense category'),
  body('amount').isNumeric().withMessage('Amount must be a number').custom(v => Number(v) > 0)
    .withMessage('Amount must be positive'),
  body('expenseDate').isISO8601().withMessage('Valid expense date is required'),
  body('description').optional({ checkFalsy: true, nullable: true }).trim(),
  body('paymentMode').optional({ checkFalsy: true, nullable: true }).isIn([
    'cash', 'bank_transfer', 'cheque', 'upi', 'credit_card', 'petty_cash', 'ccms', 'net_banking', 'other'
  ]).withMessage('Invalid payment mode'),
  body('linkedTrip').optional({ checkFalsy: true, nullable: true }).isString().trim(),
  body('linkedVehicle').optional({ checkFalsy: true, nullable: true }).isString().trim(),
  body('linkedDriver').optional({ checkFalsy: true, nullable: true }).isString().trim(),
];

// ── Finance / Ledger validators ───────────────────────────────────────────────
exports.ledgerEntryValidator = [
  body('entryType').isIn(['income', 'expense', 'payment_received', 'payment_made', 'journal', 'adjustment'])
    .withMessage('Invalid entry type'),
  body('debitAccount').optional({ checkFalsy: true }).isString().trim(),
  body('creditAccount').optional({ checkFalsy: true }).isString().trim(),
  body('amount').isNumeric().withMessage('Amount must be a number').custom(v => v >= 0)
    .withMessage('Amount must be non-negative'),
  body('description').trim().notEmpty().withMessage('Description is required'),
  body('transactionDate').optional().isISO8601().withMessage('Invalid transaction date'),
  body('paymentMode').optional().isIn(['cash', 'bank_transfer', 'cheque', 'upi', 'other'])
    .withMessage('Invalid payment mode'),
];

// ── User validators ───────────────────────────────────────────────────────────
exports.userUpdateValidator = [
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('email').optional().isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('phone').optional().matches(/^[6-9]\d{9}$/).withMessage('Invalid Indian mobile number'),
  body('role').optional().isIn(['superadmin', 'admin', 'manager', 'accountant', 'dispatcher', 'driver', 'viewer'])
    .withMessage('Invalid role'),
];

exports.profileUpdateValidator = [
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('phone').optional().matches(/^[6-9]\d{9}$/).withMessage('Invalid Indian mobile number'),
];

// ── ID param validator (supports UUIDs, Mongo ObjectIds, & custom string IDs) ─
exports.mongoIdValidator = [
  param('id').trim().notEmpty().withMessage('Invalid ID format'),
];
