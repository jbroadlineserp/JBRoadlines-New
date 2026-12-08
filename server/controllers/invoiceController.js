const Invoice = require('../models/Invoice');
const Trip = require('../models/Trip');
const Customer = require('../models/Customer');
const LedgerEntry = require('../models/LedgerEntry');
const Vehicle = require('../models/Vehicle');
const Driver = require('../models/Driver');
const {
  calculateGST,
  calculateGSTComprehensive,
  getSupplyType,
  getStateCodeFromGSTIN,
  shouldApplyRCM,
} = require('../utils/gstCalculator');
const { buildQuery } = require('../utils/queryBuilder');
const { streamInvoicePDF } = require('../utils/pdfGenerator');
const { getMonthKey } = require('../models/firestoreQueryUtils');
const {
  checkDuplicateInvoiceNumber,
  registerInvoiceNumber,
  unregisterInvoiceNumber,
  syncOutstandingInvoice,
  removeOutstandingInvoice,
  refreshDashboardSummary,
  getSummaryDoc,
  trackCustomerMonth,
} = require('../utils/summaryManager');

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get all invoices
// @route   GET /api/v1/invoices
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getInvoices = async (req, res, next) => {
  try {
    const rawQuery = { ...req.query };
    const manualFilter = {};

    // Search filter: invoiceNumber, recipientDetails.name, recipientDetails.address, recipientDetails.gstin, description
    if (rawQuery.search) {
      const searchRegex = new RegExp(String(rawQuery.search).trim(), 'i');
      manualFilter.$or = [
        { invoiceNumber: searchRegex },
        { 'recipientDetails.name': searchRegex },
        { 'recipientDetails.address': searchRegex },
        { 'recipientDetails.gstin': searchRegex },
        { description: searchRegex }
      ];
      delete rawQuery.search;
    }

    // Parse comma-separated status into $in (e.g. "sent,partially_paid,overdue")
    if (rawQuery.status && rawQuery.status.includes(',')) {
      manualFilter.status = { $in: rawQuery.status.split(',').map((s) => s.trim()) };
      delete rawQuery.status;
    }

    // Parse invoiceDate range params (invoiceDateFrom / invoiceDateTo)
    if (rawQuery.invoiceDateFrom || rawQuery.invoiceDateTo) {
      manualFilter.invoiceDate = {};
      if (rawQuery.invoiceDateFrom) manualFilter.invoiceDate.$gte = new Date(rawQuery.invoiceDateFrom);
      if (rawQuery.invoiceDateTo)   manualFilter.invoiceDate.$lte = new Date(rawQuery.invoiceDateTo);
      delete rawQuery.invoiceDateFrom;
      delete rawQuery.invoiceDateTo;
    }

    // Exclude special query params from filter
    const excludedFields = ['page', 'sort', 'limit', 'fields', 'search'];
    const filterObj = { ...rawQuery };
    excludedFields.forEach((f) => delete filterObj[f]);

    // Combine filter
    const combinedFilter = { ...filterObj, ...manualFilter };

    const page  = parseInt(rawQuery.page,  10) || 1;
    const limit = parseInt(rawQuery.limit, 10) || 15;
    const skip  = (page - 1) * limit;

    const total = await Invoice.countDocuments(combinedFilter);
    const pages = Math.ceil(total / limit) || 1;

    const invoices = await Invoice.find(combinedFilter)
      .populate('customer', 'companyName contactPerson gstin')
      .populate('trip', 'tripNumber origin destination')
      .sort({ createdAt: -1, invoiceDate: -1 })
      .skip(skip)
      .limit(limit);

    res.status(200).json({
      success: true,
      count: invoices.length,
      pagination: { page, limit, skip, total, pages },
      data: invoices,
    });
  } catch (err) {
    next(err);
  }
};


// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get single invoice
// @route   GET /api/v1/invoices/:id
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customer')
      .populate('trip')
      .populate('createdBy', 'name');

    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found.' });
    }

    // Auto-resolve plantCode if not saved
    if (!invoice.plantCode) {
      const Plant = require('../models/Plant');
      const plantName = (invoice.pickupPlant || invoice.plant || invoice.trip?.pickupPlant || '').trim();
      if (plantName) {
        const plantObj = await Plant.findOne({ name: { $regex: new RegExp(`^${plantName}$`, 'i') } });
        if (plantObj?.plantCode) {
          invoice.plantCode = plantObj.plantCode;
        }
      }
      if (!invoice.plantCode && invoice.recipientDetails?.address) {
        const match = invoice.recipientDetails.address.match(/PLANT\s*CODE\s*:\s*([A-Za-z0-9]+)/i);
        if (match && match[1]) {
          invoice.plantCode = match[1].trim();
        }
      }
    }

    res.status(200).json({ success: true, data: invoice });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Create invoice with GST calculation
// @route   POST /api/v1/invoices
// @access  Private (accountant, admin)
// ─────────────────────────────────────────────────────────────────────────────
exports.createInvoice = async (req, res, next) => {
  try {
    const { customer: customerId, lineItems, supplyType, trips, ...rest } = req.body;

    // Clean up empty trip ID to prevent ObjectId casting error
    if (rest.trip === '') {
      delete rest.trip;
    }
    // If no single trip is specified, but trips array is provided, link to the first trip
    if (!rest.trip && trips && trips.length > 0) {
      rest.trip = trips[0];
    }

    // Customer is optional — trips dispatched without a customer still need invoicing
    let cleanCustomerId = (customerId && customerId !== 'null' && customerId !== 'undefined' && String(customerId).trim() !== '') ? customerId : null;
    let customer = null;
    if (cleanCustomerId) {
      customer = await Customer.findById(cleanCustomerId);
    }

    // ── Calculate GST on each line item ───────────────────────────────────────
    let subTotal = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;

    const processedItems = lineItems.map((item) => {
      const amount = item.quantity * item.rate;
      const gst = calculateGST(amount, item.gstRate || 18, supplyType || 'intrastate');
      subTotal += amount;
      totalCgst += gst.cgst;
      totalSgst += gst.sgst;
      totalIgst += gst.igst;
      return { ...item, amount, ...gst, totalWithGst: amount + gst.cgst + gst.sgst + gst.igst };
    });

    const totalGst = totalCgst + totalSgst + totalIgst;
    const grandTotal = parseFloat((subTotal + totalGst).toFixed(2));
    const roundOff = 0;

    // ── Prevent duplicate invoice numbers via recordIndex ─────────────────────
    if (rest.invoiceNumber && String(rest.invoiceNumber).trim() !== '') {
      const existingInv = await checkDuplicateInvoiceNumber(rest.invoiceNumber);
      if (existingInv) {
        return res.status(400).json({
          success: false,
          message: `Invoice number '${rest.invoiceNumber}' is already used. Please use a different invoice number.`,
        });
      }
    }

    const invoice = await Invoice.create({
      ...rest,
      customer: customerId || null,
      customerName: customer?.companyName || rest.recipientDetails?.name || null,
      supplyType: supplyType || 'intrastate',
      lineItems: processedItems,
      trips: trips || [],
      subTotal,
      totalCgst,
      totalSgst,
      totalIgst,
      totalGst,
      grandTotal,
      roundOff,
      balanceDue: grandTotal,
      billerDetails: {
        name:      process.env.COMPANY_NAME,
        gstin:     process.env.COMPANY_GSTIN,
        stateCode: process.env.COMPANY_STATE_CODE,
        pan:       process.env.COMPANY_PAN,
      },
      recipientDetails: (() => {
        // Trust the frontend-provided recipientDetails first.
        // In direct (no-trip) mode the frontend sends plant details here.
        // In trip mode the frontend sends customer details here.
        // Only fall back to server-derived values when the frontend field is absent/empty.
        const fr = rest.recipientDetails || {};
        return {
          name: (fr.name || '').trim()
            || (customer?.companyName || '').trim(),
          gstin: (fr.gstin || '').trim()
            || (customer?.gstin || '').trim(),
          address: (fr.address || '').trim()
            || [customer?.billingAddress?.street, customer?.billingAddress?.city,
                customer?.billingAddress?.state, customer?.billingAddress?.pincode]
               .filter(Boolean).join(', ').trim(),
          state: (fr.state || '').trim()
            || (customer?.billingAddress?.state || '').trim()
            || 'Gujarat',
          stateCode: (fr.stateCode || '').trim()
            || getStateCodeFromGSTIN(customer?.gstin || fr.gstin)
            || '24',
        };
      })(),
      createdBy: req.user.id,
    });

    // ── Link invoice to trips if provided ─────────────────────────────────────
    if (trips && trips.length > 0) {
      await Trip.updateMany({ _id: { $in: trips } }, { $set: { invoice: invoice._id } });
    }

    // ── Update customer outstanding (only if customer exists) ──────────────────
    if (customerId && customer) {
      await Customer.findByIdAndUpdate(customerId, {
        $inc: { outstandingBalance: grandTotal, totalBusiness: grandTotal },
      });
      await trackCustomerMonth(customerId, 'activeInvoiceMonths', invoice.invoiceDate || invoice.createdAt);
    }

    await registerInvoiceNumber(invoice.invoiceNumber, getMonthKey(invoice.invoiceDate || invoice.createdAt, true), invoice._id);
    await syncOutstandingInvoice(invoice);
    await refreshDashboardSummary();

    res.status(201).json({ success: true, message: 'Invoice created.', data: invoice });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Record payment against invoice
// @route   POST /api/v1/invoices/:id/payment
// @access  Private (accountant, admin)
// ─────────────────────────────────────────────────────────────────────────────
exports.recordPayment = async (req, res, next) => {
  try {
    const { amount, paymentDate, mode, reference, notes } = req.body;
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found.' });
    }

    invoice.payments.push({ amount, paymentDate, mode, reference, notes });
    invoice.amountPaid += amount;
    invoice.balanceDue = invoice.grandTotal - invoice.amountPaid;
    invoice.status =
      invoice.balanceDue <= 0
        ? 'paid'
        : invoice.amountPaid > 0
        ? 'partially_paid'
        : invoice.status;

    await invoice.save();
    await syncOutstandingInvoice(invoice);

    // ── Update customer outstanding ────────────────────────────────────────────
    if (invoice.customer) {
      await Customer.findByIdAndUpdate(invoice.customer, {
        $inc: { outstandingBalance: -amount },
      });
    }

    // ── Create ledger entry ────────────────────────────────────────────────────
    await LedgerEntry.create({
      entryType: 'payment_received',
      debitAccount: mode === 'cash' ? 'Cash' : 'Bank',
      creditAccount: 'Accounts Receivable',
      amount,
      debitAmt: 0,
      creditAmt: amount,
      description: `Payment received for invoice ${invoice.invoiceNumber}${reference ? ` (Ref: ${reference})` : ''}`,
      referenceType: 'Invoice',
      referenceId: invoice._id,
      referenceNumber: invoice.invoiceNumber,
      party: invoice.customer || null,
      partyName: invoice.customerName || invoice.recipientDetails?.name || null,
      paymentMode: mode || 'bank_transfer',
      transactionDate: paymentDate ? new Date(paymentDate).toISOString() : new Date().toISOString(),
      createdBy: req.user.id,
      createdByName: req.user.name || null,
    });

    await refreshDashboardSummary();

    res.status(200).json({ success: true, message: 'Payment recorded.', data: invoice });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Auto-generate invoice from trip data with comprehensive GST calculation
// @route   POST /api/v1/invoices/generate/:tripId
// @access  Private (accountant, admin)
// ─────────────────────────────────────────────────────────────────────────────
exports.generateInvoiceFromTrip = async (req, res, next) => {
  try {
    const trip = await Trip.findById(req.params.tripId)
      .populate('customer')
      .populate('vehicle', 'registrationNumber vehicleType')
      .populate('driver', 'name phone licenseNumber');

    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    if (trip.invoice) {
      return res.status(400).json({
        success: false,
        message: `Invoice already exists for this trip: ${trip.invoice}`,
      });
    }

    if (trip.status === 'cancelled') {
      return res.status(400).json({
        success: false,
        message: 'Cannot generate invoice for a cancelled trip.',
      });
    }

    const customer = trip.customer;
    if (!customer) {
      return res.status(404).json({ success: false, message: 'Customer not found for this trip.' });
    }

    // ── Determine GST params from trip data ────────────────────────────────────
    const freightAmount = trip.freight?.amount || req.body.freightAmount || 0;
    const fromState = trip.origin?.state || '';
    const toState = trip.destination?.state || '';
    const customerGST = customer.gstin || null;
    const gstRate = req.body.gstRate || 18;
    const withITC = req.body.withITC || false;
    const isRCM = req.body.isRCM || false;
    const sacCode = req.body.sacCode || req.body.hsnSacCode || '996511';

    // ── Use comprehensive GST calculator ──────────────────────────────────────
    const gstResult = calculateGSTComprehensive({
      freight: freightAmount,
      fromState,
      toState,
      customerGST,
      isRCM,
      gstRate,
      withITC,
      sacCode,
    });

    const lineItems = [{
      description: `Freight charges — ${trip.origin?.city || 'Origin'} to ${trip.destination?.city || 'Destination'}`,
      hsnSacCode: sacCode,
      quantity: 1,
      unit: 'trip',
      rate: freightAmount,
      amount: freightAmount,
      gstRate: isRCM ? 0 : gstRate,
      cgst: gstResult.cgst,
      sgst: gstResult.sgst,
      igst: gstResult.igst,
      totalWithGst: gstResult.totalAmount,
    }];

    const invoice = await Invoice.create({
      customer: customer._id,
      customerName: customer.companyName || null,
      trip: trip._id,
      invoiceType: req.body.invoiceType || 'tax_invoice',
      supplyType: gstResult.supplyType,
      placeOfSupply: toState || customer.billingAddress?.state || '',
      reverseCharge: gstResult.isRCM,
      lineItems,
      subTotal: gstResult.subtotal,
      totalCgst: gstResult.cgst,
      totalSgst: gstResult.sgst,
      totalIgst: gstResult.igst,
      totalGst: gstResult.totalGst,
      grandTotal: gstResult.totalAmount,
      roundOff: gstResult.roundOff,
      balanceDue: gstResult.totalAmount,
      status: gstResult.isRCM ? 'sent' : 'sent',
      invoiceDate: req.body.invoiceDate || new Date(),
      dueDate: req.body.dueDate || new Date(Date.now() + (customer.paymentTerms || 30) * 24 * 60 * 60 * 1000),
      billerDetails: {
        name:      process.env.COMPANY_NAME || 'JB Roadlines',
        gstin:     process.env.COMPANY_GSTIN,
        address:   process.env.COMPANY_ADDRESS || '',
        stateCode: process.env.COMPANY_STATE_CODE || '',
        pan:       process.env.COMPANY_PAN || '',
      },
      recipientDetails: {
        name: (customer.companyName || '').trim() || 'M/S.INDIAN OIL CORPORATION LIMITED',
        gstin: (customer.gstin || '').trim() || '24AAAC11681G1ZV',
        address: [customer.billingAddress?.street, customer.billingAddress?.city, customer.billingAddress?.state, customer.billingAddress?.pincode].filter(Boolean).join(', ').trim() || 'LPG BOTTLING PLANT, DUMAD LPG TERMINAL BARODA,PLANT CODE: 3176 GUJARAT - 394510',
        state: (customer.billingAddress?.state || '').trim() || 'Gujarat',
        stateCode: getStateCodeFromGSTIN(customer.gstin) || '24',
      },
      notes: req.body.notes || `Auto-generated from trip ${trip.tripNumber}. ${gstResult.rcmNote}`,
      termsConditions: req.body.termsConditions ||
        'Payment due within 30 days. Interest @ 18% p.a. on overdue payments. Subject to Mumbai jurisdiction.',
      createdBy: req.user.id,
    });

    // ── Link invoice to trip ──────────────────────────────────────────────────
    await Trip.findByIdAndUpdate(trip._id, { invoice: invoice._id });

    // ── Update customer outstanding ────────────────────────────────────────────
    if (!gstResult.isRCM) {
      await Customer.findByIdAndUpdate(customer._id, {
        $inc: { outstandingBalance: gstResult.totalAmount, totalBusiness: gstResult.totalAmount },
      });
    }
    await trackCustomerMonth(customer._id, 'activeInvoiceMonths', invoice.invoiceDate || invoice.createdAt);
    await registerInvoiceNumber(invoice.invoiceNumber, getMonthKey(invoice.invoiceDate || invoice.createdAt, true), invoice._id);
    await syncOutstandingInvoice(invoice);
    await refreshDashboardSummary();

    // NOTE: Invoice generation does NOT automatically create a General Ledger entry.
    // Only manually posted journal/ledger entries appear in the General Ledger.

    const populated = await Invoice.findById(invoice._id)
      .populate('customer', 'companyName gstin billingAddress')
      .populate('trip', 'tripNumber origin destination vehicle driver freight documents')
      .populate({ path: 'trip', populate: { path: 'vehicle', select: 'registrationNumber vehicleType' } })
      .populate({ path: 'trip', populate: { path: 'driver', select: 'name phone licenseNumber' } });

    // ── Return response with GST breakdown ────────────────────────────────────
    res.status(201).json({
      success: true,
      message: `Invoice ${invoice.invoiceNumber} generated from trip ${trip.tripNumber}.`,
      data: {
        invoice: populated,
        gstBreakdown: gstResult,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Update invoice status only
// @route   PUT /api/v1/invoices/:id/status
// @access  Private (accountant, admin)
// ─────────────────────────────────────────────────────────────────────────────
exports.updateInvoiceStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const invoice = await Invoice.findById(req.params.id);

    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found.' });
    }

    invoice.status = status;

    // ── If marked as paid, auto-record full payment ────────────────────────────
    if (status === 'paid' && invoice.balanceDue > 0) {
      const settledAmount = invoice.balanceDue;
      invoice.payments.push({
        amount: settledAmount,
        paymentDate: new Date(),
        mode: 'bank_transfer',
        notes: 'Auto-settled on status change',
      });
      invoice.amountPaid = invoice.grandTotal;
      invoice.balanceDue = 0;

      // Update customer outstanding
      if (invoice.customer) {
        await Customer.findByIdAndUpdate(invoice.customer, {
          $inc: { outstandingBalance: -settledAmount },
        });
      }
    }

    await invoice.save();
    await syncOutstandingInvoice(invoice);
    await refreshDashboardSummary();

    res.status(200).json({
      success: true,
      message: `Invoice status updated to '${status}'.`,
      data: invoice,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get all outstanding / overdue invoices
// @route   GET /api/v1/invoices/outstanding
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getOutstandingInvoices = async (req, res, next) => {
  try {
    const now = new Date();
    const [outstandingDoc, allCustomers] = await Promise.all([
      getSummaryDoc('outstandingInvoices', { totalOutstanding: 0, count: 0, invoices: {} }),
      Customer.find({}),
    ]);

    const custMap = new Map(allCustomers.map((c) => [String(c._id || c.id), c]));
    const outstanding = Object.values(outstandingDoc.invoices || {})
      .map((inv) => {
        const cust = inv.customer ? custMap.get(String(inv.customer)) : null;
        return {
          ...inv,
          _id: inv.id,
          customer: cust
            ? { _id: cust._id, companyName: cust.companyName, contactPerson: cust.contactPerson, phone: cust.phone, gstin: cust.gstin }
            : (inv.customerName ? { companyName: inv.customerName } : inv.customer),
        };
      })
      .sort((a, b) => new Date(a.dueDate || 0) - new Date(b.dueDate || 0));

    const overdue = outstanding.filter((inv) => inv.dueDate && new Date(inv.dueDate) < now);
    const totalOutstanding = outstanding.reduce((sum, inv) => sum + (Number(inv.balanceDue) || 0), 0);
    const totalOverdue = overdue.reduce((sum, inv) => sum + (Number(inv.balanceDue) || 0), 0);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalOutstanding,
          totalOverdue,
          outstandingCount: outstanding.length,
          overdueCount: overdue.length,
        },
        outstanding,
        overdue,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Download invoice as PDF
// @route   GET /api/v1/invoices/:id/pdf
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.downloadInvoicePDF = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customer')
      .populate({
        path: 'trip',
        populate: [
          { path: 'vehicle', select: 'registrationNumber vehicleType make model' },
          { path: 'driver', select: 'name phone licenseNumber' },
          { path: 'customer', select: 'companyName gstin billingAddress' },
        ],
      })
      .populate('createdBy', 'name');

    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found.' });
    }

    // Build company data from env
    const company = {
      name:      process.env.COMPANY_NAME      || 'JB Roadlines',
      gstin:     process.env.COMPANY_GSTIN     || '',
      pan:       process.env.COMPANY_PAN       || '',
      address:   process.env.COMPANY_ADDRESS   || '',
      city:      process.env.COMPANY_CITY      || '',
      state:     process.env.COMPANY_STATE     || '',
      stateCode: process.env.COMPANY_STATE_CODE || '',
      pincode:   process.env.COMPANY_PINCODE   || '',
      phone:     process.env.COMPANY_PHONE     || '',
      email:     process.env.COMPANY_EMAIL     || '',
      website:   process.env.COMPANY_WEBSITE   || '',
      bankName:      process.env.COMPANY_BANK_NAME    || 'HDFC BANK LTD',
      bankAccountNo: process.env.COMPANY_BANK_ACCOUNT || '50200062903702',
      bankIFSC:      process.env.COMPANY_BANK_IFSC    || 'HDFC0008312',
      bankBranch:    process.env.COMPANY_BANK_BRANCH  || 'BHAVNAGAR - VIJAYRAJ NAGAR',
    };

    // Prepare invoice data for PDF generator
    const invoiceData = {
      ...invoice.toObject(),
      // Ensure trip data is available at top level for PDF
      trip: invoice.trip ? {
        tripNumber: invoice.trip.tripNumber,
        origin: invoice.trip.origin,
        destination: invoice.trip.destination,
        freight: invoice.trip.freight,
        scheduledDeparture: invoice.trip.scheduledDeparture,
        actualArrival: invoice.trip.actualArrival,
        documents: invoice.trip.documents,
        vehicle: invoice.trip.vehicle,
        driver: invoice.trip.driver,
        pickupPlant: invoice.trip.pickupPlant,
        pickupPlantId: invoice.trip.pickupPlantId,
      } : null,
    };

    // Auto-resolve plantCode if not saved
    if (!invoiceData.plantCode) {
      const Plant = require('../models/Plant');
      const plantName = (invoiceData.pickupPlant || invoiceData.plant || invoiceData.trip?.pickupPlant || '').trim();
      if (plantName) {
        const plantObj = await Plant.findOne({ name: { $regex: new RegExp(`^${plantName}$`, 'i') } });
        if (plantObj?.plantCode) {
          invoiceData.plantCode = plantObj.plantCode;
        }
      }
      if (!invoiceData.plantCode && invoiceData.recipientDetails?.address) {
        const match = invoiceData.recipientDetails.address.match(/PLANT\s*CODE\s*:\s*([A-Za-z0-9]+)/i);
        if (match && match[1]) {
          invoiceData.plantCode = match[1].trim();
        }
      }
    }

    // Stream PDF to response
    streamInvoicePDF(invoiceData, company, res);
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Bulk generate invoices by plant or trip list
// @route   POST /api/v1/invoices/bulk-generate
// @access  Private (accountant, admin)
// ─────────────────────────────────────────────────────────────────────────────
exports.bulkGenerateInvoices = async (req, res, next) => {
  try {
    const { pickupPlant, tripIds, invoiceDate, dueDate, reverseCharge } = req.body;

    let query = {
      status: 'completed',
      invoice: null
    };

    if (tripIds && Array.isArray(tripIds) && tripIds.length > 0) {
      query._id = { $in: tripIds };
    } else if (pickupPlant) {
      query.pickupPlant = pickupPlant;
    } else {
      return res.status(400).json({
        success: false,
        message: 'Please provide either tripIds or pickupPlant'
      });
    }

    // Find trips and populate details
    const trips = await Trip.find(query)
      .populate('customer')
      .populate('vehicle', 'registrationNumber vehicleType')
      .populate('driver', 'name phone licenseNumber');

    if (trips.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No completed, unbilled trips found for the given criteria.'
      });
    }

    // Group trips by customer ID
    const tripsByCustomer = {};
    for (const trip of trips) {
      if (!trip.customer) continue;
      const customerId = trip.customer._id.toString();
      if (!tripsByCustomer[customerId]) {
        tripsByCustomer[customerId] = [];
      }
      tripsByCustomer[customerId].push(trip);
    }

    const generatedInvoices = [];

    // Process each customer sequentially to prevent race conditions on invoiceNumber count
    for (const customerId of Object.keys(tripsByCustomer)) {
      const customerTrips = tripsByCustomer[customerId];
      const customer = customerTrips[0].customer;

      const allDates = customerTrips
        .map(t => t.scheduledDeparture ? new Date(t.scheduledDeparture) : null)
        .filter(d => d !== null);
      const overallRefDate = allDates.length > 0 ? new Date(Math.min(...allDates)) : new Date();
      const monthYearLabel = new Date(overallRefDate).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();
      const defaultDescription = `TRANSPORTATION CHARGES OF LPG CYLINDER FOR THE MONTH OF ${monthYearLabel}`;

      // Determine supplyType from customer state code and company state code
      const companyStateCode = process.env.COMPANY_STATE_CODE || '24';
      const customerGST = customer.gstin || '';
      const customerStateCode = customerGST ? customerGST.substring(0, 2) : '';
      const supplyType = (customerStateCode && customerStateCode === companyStateCode) ? 'intrastate' : 'interstate';

      // Default to RCM if customer is registered (has GSTIN) unless reverseCharge is explicitly false
      const isRCM = reverseCharge !== undefined ? reverseCharge : (customerGST ? true : false);

      let subTotal = 0;
      let totalCgst = 0;
      let totalSgst = 0;
      let totalIgst = 0;

      // Group customer trips by pickupPlant
      const tripsByPlant = {};
      for (const tr of customerTrips) {
        const plantName = tr.pickupPlant || 'Unknown';
        if (!tripsByPlant[plantName]) {
          tripsByPlant[plantName] = [];
        }
        tripsByPlant[plantName].push(tr);
      }

      // Generate line items (one consolidated item per plant)
      const lineItems = Object.entries(tripsByPlant).map(([plantName, plantTrips]) => {
        const groupFreightAmount = plantTrips.reduce((sum, tr) => sum + (tr.freight?.amount || 0), 0);

        let cgst = 0;
        let sgst = 0;
        let igst = 0;
        const gstRate = 18;

        if (!isRCM) {
          if (supplyType === 'intrastate') {
            cgst = parseFloat(((groupFreightAmount * (gstRate / 2)) / 100).toFixed(2));
            sgst = parseFloat(((groupFreightAmount * (gstRate / 2)) / 100).toFixed(2));
          } else {
            igst = parseFloat(((groupFreightAmount * gstRate) / 100).toFixed(2));
          }
        }

        const totalWithGst = groupFreightAmount + cgst + sgst + igst;
        subTotal += groupFreightAmount;
        totalCgst += cgst;
        totalSgst += sgst;
        totalIgst += igst;

        const dates = plantTrips
          .map(t => t.scheduledDeparture ? new Date(t.scheduledDeparture) : null)
          .filter(d => d !== null);
        const refDate = dates.length > 0 ? new Date(Math.min(...dates)) : new Date();

        const y = refDate.getFullYear();
        const m = refDate.getMonth();
        const day = refDate.getDate();
        const pad = (n) => String(n).padStart(2, '0');

        let startDate, endDate;
        if (day <= 15) {
          startDate = `01-${pad(m + 1)}-${y}`;
          endDate = `15-${pad(m + 1)}-${y}`;
        } else {
          startDate = `16-${pad(m + 1)}-${y}`;
          const lastDay = new Date(y, m + 1, 0).getDate();
          endDate = `${pad(lastDay)}-${pad(m + 1)}-${y}`;
        }

        const monthsShort = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
        const monthLabel = `${monthsShort[m]}-${y}`;
        const plantUpper = plantName.toUpperCase();

        return {
          description: `${plantUpper} PLANT REIBRUSMENT AS PER MONTH ${monthLabel} FORTNIGHT ${startDate} TO ${endDate} NO- {{INVOICE_NUMBER_SUFFIX}}`,
          hsnSacCode: '996791',
          quantity: 1,
          unit: 'trip',
          rate: groupFreightAmount,
          amount: groupFreightAmount,
          gstRate: isRCM ? 0 : gstRate,
          cgst,
          sgst,
          igst,
          totalWithGst
        };
      });

      const totalGst = totalCgst + totalSgst + totalIgst;
      const grandTotal = parseFloat((subTotal + totalGst).toFixed(2));
      const roundOff = 0;

      // Create Invoice
      const invoice = await Invoice.create({
        customer: customer._id,
        customerName: customer.companyName || null,
        invoiceType: 'tax_invoice',
        description: defaultDescription,
        supplyType,
        placeOfSupply: customer.billingAddress?.city || '',
        reverseCharge: isRCM,
        lineItems,
        subTotal,
        totalCgst,
        totalSgst,
        totalIgst,
        totalGst,
        grandTotal,
        roundOff,
        balanceDue: grandTotal,
        status: 'sent',
        invoiceDate: invoiceDate ? new Date(invoiceDate) : new Date(),
        dueDate: dueDate ? new Date(dueDate) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        billerDetails: {
          name:      process.env.COMPANY_NAME || 'JB Roadlines',
          gstin:     process.env.COMPANY_GSTIN,
          address:   process.env.COMPANY_ADDRESS || '',
          stateCode: process.env.COMPANY_STATE_CODE || '24',
          pan:       process.env.COMPANY_PAN || '',
        },
        recipientDetails: {
          name: (customer.companyName || '').trim() || 'M/S.INDIAN OIL CORPORATION LIMITED',
          gstin: (customer.gstin || '').trim() || '24AAAC11681G1ZV',
          address: [customer.billingAddress?.street, customer.billingAddress?.city, customer.billingAddress?.state, customer.billingAddress?.pincode].filter(Boolean).join(', ').trim() || 'LPG BOTTLING PLANT, DUMAD LPG TERMINAL BARODA,PLANT CODE: 3176 GUJARAT - 394510',
          state: (customer.billingAddress?.state || '').trim() || 'Gujarat',
          stateCode: getStateCodeFromGSTIN(customer.gstin) || '24',
        },
        notes: `Bulk generated for plant: ${pickupPlant || 'Multiple'}`,
        termsConditions: 'GST payable on Reverse Charge (RCM) basis by the recipient if applicable.',
        createdBy: req.user.id,
      });

      // Link invoice to all the trips
      const currentTripIds = customerTrips.map(tr => tr._id);
      await Trip.updateMany({ _id: { $in: currentTripIds } }, { $set: { invoice: invoice._id } });

      // Update customer outstanding
      await Customer.findByIdAndUpdate(customer._id, {
        $inc: { outstandingBalance: grandTotal, totalBusiness: grandTotal },
      });
      await trackCustomerMonth(customer._id, 'activeInvoiceMonths', invoice.invoiceDate || invoice.createdAt);
      await registerInvoiceNumber(invoice.invoiceNumber, getMonthKey(invoice.invoiceDate || invoice.createdAt, true), invoice._id);
      await syncOutstandingInvoice(invoice);

      // NOTE: Invoice generation does NOT automatically create a General Ledger entry.
      // Only manually posted journal/ledger entries appear in the General Ledger.

      generatedInvoices.push({
        invoiceId: invoice._id,
        invoiceNumber: invoice.invoiceNumber,
        customerName: customer.companyName,
        grandTotal
      });
    }

    if (generatedInvoices.length > 0) await refreshDashboardSummary();

    res.status(201).json({
      success: true,
      message: `Successfully generated ${generatedInvoices.length} invoice(s).`,
      data: generatedInvoices
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Delete invoice (reverses financial balances and trip references)
// @route   DELETE /api/v1/invoices/:id
// @access  Private (accountant, admin)
// ─────────────────────────────────────────────────────────────────────────────
exports.deleteInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found.' });
    }

    // 1. Reset all trips linking to this invoice back to unbilled status
    const tripIds = invoice.trips || [];
    if (invoice.trip) tripIds.push(invoice.trip);
    
    await Trip.updateMany(
      { $or: [{ invoice: invoice._id }, { _id: { $in: tripIds } }] },
      { $set: { invoice: null } }
    );

    // 2. Reverse customer outstanding balances
    if (invoice.customer) {
      await Customer.findByIdAndUpdate(invoice.customer, {
        $inc: {
          outstandingBalance: -invoice.grandTotal,
          totalBusiness: -invoice.grandTotal,
        },
      });
    }

    // 3. No automatic ledger entries are created on invoice generation,
    //    so there is nothing invoice-linked to delete from the General Ledger.

    // 4. Delete the invoice document
    await Invoice.findByIdAndDelete(invoice._id);
    if (invoice.invoiceNumber) await unregisterInvoiceNumber(invoice.invoiceNumber);
    await removeOutstandingInvoice(invoice._id);
    await refreshDashboardSummary();

    res.status(200).json({ success: true, message: 'Invoice deleted successfully.' });
  } catch (err) {
    next(err);
  }
};

