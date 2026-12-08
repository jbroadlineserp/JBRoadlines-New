const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const LedgerEntry = require('../models/LedgerEntry');
const { buildQuery } = require('../utils/queryBuilder');
const { getSummaryDoc, refreshDashboardSummary } = require('../utils/summaryManager');

exports.getCustomers = async (req, res, next) => {
  try {
    const { query, pagination } = buildQuery(req.query, Customer);
    const customers = await query.sort({ companyName: 1 });
    res.status(200).json({ success: true, count: customers.length, pagination, data: customers });
  } catch (err) { next(err); }
};

exports.getCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) return res.status(404).json({ success: false, message: 'Customer not found.' });
    res.status(200).json({ success: true, data: customer });
  } catch (err) { next(err); }
};

exports.createCustomer = async (req, res, next) => {
  try {
    req.body.createdBy = req.user.id;
    const customer = await Customer.create(req.body);
    await refreshDashboardSummary();
    res.status(201).json({ success: true, message: 'Customer added.', data: customer });
  } catch (err) { next(err); }
};

exports.updateCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!customer) return res.status(404).json({ success: false, message: 'Customer not found.' });
    res.status(200).json({ success: true, message: 'Customer updated.', data: customer });
  } catch (err) { next(err); }
};

exports.deleteCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!customer) return res.status(404).json({ success: false, message: 'Customer not found.' });
    await refreshDashboardSummary();
    res.status(200).json({ success: true, message: 'Customer deactivated.' });
  } catch (err) { next(err); }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get all invoices for a customer
// @route   GET /api/v1/customers/:id/invoices
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getCustomerInvoices = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ success: false, message: 'Customer not found.' });
    }

    const { query, pagination } = buildQuery(req.query, Invoice);
    const invFilter = { customer: req.params.id };
    if (!req.query.from && !req.query.to && Array.isArray(customer.activeInvoiceMonths) && customer.activeInvoiceMonths.length > 0) {
      invFilter._monthKeys = customer.activeInvoiceMonths;
    }
    query.where(invFilter);

    const invoices = await query
      .populate('trip', 'tripNumber origin destination')
      .sort({ invoiceDate: -1 });

    res.status(200).json({
      success: true,
      count: invoices.length,
      pagination,
      data: invoices,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get ledger entries for a customer
// @route   GET /api/v1/customers/:id/ledger
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getCustomerLedger = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ success: false, message: 'Customer not found.' });
    }

    const { query, pagination } = buildQuery(req.query, LedgerEntry);
    const ledFilter = { party: req.params.id };
    if (!req.query.from && !req.query.to && Array.isArray(customer.activeLedgerMonths) && customer.activeLedgerMonths.length > 0) {
      ledFilter._monthKeys = customer.activeLedgerMonths;
    }
    query.where(ledFilter);

    const entries = await query
      .populate('createdBy', 'name')
      .sort({ transactionDate: -1 });

    // Calculate running balance
    let runningBalance = 0;
    const entriesWithBalance = entries.map((entry) => {
      if (['income', 'payment_received'].includes(entry.entryType)) {
        runningBalance += entry.amount;
      } else {
        runningBalance -= entry.amount;
      }
      return { ...entry.toObject(), runningBalance };
    });

    res.status(200).json({
      success: true,
      count: entriesWithBalance.length,
      pagination,
      data: entriesWithBalance,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get outstanding balance details for a customer
// @route   GET /api/v1/customers/:id/outstanding
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getCustomerOutstanding = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ success: false, message: 'Customer not found.' });
    }

    const outstandingDoc = await getSummaryDoc('outstandingInvoices', { invoices: {} });
    const outstandingInvoices = Object.values(outstandingDoc.invoices || {})
      .filter((inv) => String(inv.customer) === String(req.params.id))
      .sort((a, b) => new Date(b.dueDate || 0) - new Date(a.dueDate || 0));

    const totalOutstanding = outstandingInvoices.reduce((sum, inv) => sum + inv.balanceDue, 0);
    const overdueInvoices = outstandingInvoices.filter(
      (inv) => inv.dueDate && new Date(inv.dueDate) < new Date()
    );

    res.status(200).json({
      success: true,
      data: {
        customer: {
          _id: customer._id,
          companyName: customer.companyName,
          creditLimit: customer.creditLimit,
          outstandingBalance: customer.outstandingBalance,
          paymentTerms: customer.paymentTerms,
        },
        totalOutstanding,
        overdueAmount: overdueInvoices.reduce((sum, inv) => sum + inv.balanceDue, 0),
        overdueCount: overdueInvoices.length,
        withinCreditLimit: totalOutstanding <= (customer.creditLimit || Infinity),
        invoices: outstandingInvoices,
      },
    });
  } catch (err) {
    next(err);
  }
};
