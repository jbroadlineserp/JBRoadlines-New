const Expense = require('../models/Expense');
const LedgerEntry = require('../models/LedgerEntry');
const MileageLog = require('../models/MileageLog');
const { buildQuery } = require('../utils/queryBuilder');
const { syncExpenseToDriverLedger } = require('../utils/driverLedgerHelper');

// Auto-create a MileageLog from a fuel/diesel expense (using odometer reading or km + litres)
const syncFuelExpenseToMileage = async (expense, userId) => {
  const cat = String(expense.category || '').toLowerCase();
  if (!['fuel', 'diesel'].includes(cat)) return;
  const vehicleId = (expense.linkedVehicle && typeof expense.linkedVehicle === 'object')
    ? (expense.linkedVehicle._id || expense.linkedVehicle.id)
    : expense.linkedVehicle;
  if (!vehicleId) return;

  const fuel = Number(expense.fuelLitres);
  if (!fuel || fuel <= 0) return;

  let km = Number(expense.kmTravelled) || 0;
  let startOdo = (expense.startOdometer !== undefined && expense.startOdometer !== '') ? Number(expense.startOdometer) : undefined;
  let endOdo = (expense.endOdometer !== undefined && expense.endOdometer !== '')
    ? Number(expense.endOdometer)
    : ((expense.odometer !== undefined && expense.odometer !== '') ? Number(expense.odometer) : undefined);

  // If current odometer is provided without a start odometer, auto-lookup the vehicle's last recorded odometer
  if (endOdo !== undefined && !isNaN(endOdo) && (startOdo === undefined || isNaN(startOdo))) {
    try {
      const prevLogs = await MileageLog.find({ vehicle: vehicleId })
        .sort({ date: -1, createdAt: -1 });
      if (prevLogs && prevLogs.length > 0) {
        const lastWithOdo = prevLogs.find(p => p.endOdometer !== undefined || p.startOdometer !== undefined);
        if (lastWithOdo) {
          startOdo = Number(lastWithOdo.endOdometer) || Number(lastWithOdo.startOdometer);
        }
      }
    } catch (lookupErr) {
      console.warn('Odometer auto-lookup failed:', lookupErr.message);
    }
  }

  // Calculate distance if both odometers are available
  if (endOdo !== undefined && startOdo !== undefined && !isNaN(endOdo) && !isNaN(startOdo)) {
    if (endOdo >= startOdo) {
      km = Number((endOdo - startOdo).toFixed(1));
    }
  }

  if (!km || km <= 0) return;

  const averageKmPerLitre = Number((km / fuel).toFixed(2));
  const amount = Number(expense.totalAmount || expense.amount || 0);
  const costPerLitre = fuel > 0 && amount > 0 ? Number((amount / fuel).toFixed(2)) : 0;

  await MileageLog.create({
    vehicle: vehicleId,
    date: expense.expenseDate
      ? new Date(expense.expenseDate).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0],
    fuelLitres: fuel,
    kmTravelled: km,
    averageKmPerLitre,
    startOdometer: startOdo,
    endOdometer: endOdo,
    costPerLitre,
    totalCost: amount,
    notes: expense.description || `Auto-logged from expense ${expense.expenseNumber || ''}`.trim(),
    source: 'expense',
    sourceId: String(expense._id || expense.id),
    createdBy: userId,
    createdAt: new Date().toISOString(),
  });
};

const mapAccountToCategory = (account = '', description = '') => {
  const text = `${account} ${description}`.toLowerCase();
  if (text.includes('fuel') || text.includes('diesel') || text.includes('petrol') || text.includes('cng') || text.includes('gas')) return 'fuel';
  if (text.includes('toll')) return 'toll';
  if (text.includes('driver salary')) return 'driver_salary';
  if (text.includes('allowance') || text.includes('bhatta')) return 'driver_allowance';
  if (text.includes('tyre') || text.includes('tire')) return 'tyre';
  if (text.includes('repair')) return 'vehicle_repair';
  if (text.includes('maintenance') || text.includes('service') || text.includes('oil')) return 'vehicle_maintenance';
  if (text.includes('insurance')) return 'insurance_premium';
  if (text.includes('rto') || text.includes('tax') || text.includes('challan')) return 'rto_tax';
  if (text.includes('permit')) return 'permit_fees';
  if (text.includes('loading')) return 'loading_charges';
  if (text.includes('unloading')) return 'unloading_charges';
  if (text.includes('rent')) return 'office_rent';
  if (text.includes('salary') || text.includes('staff')) return 'salary';
  if (text.includes('kharchi') || text.includes('advance')) return 'kharchi';
  if (text.includes('emi') || text.includes('installment') || text.includes('loan')) return 'bank_emi';
  if (text.includes('cap short') || text.includes('shortage')) return 'cap_short';
  if (text.includes('office') || text.includes('stationery') || text.includes('tea') || text.includes('supplies') || text.includes('food')) return 'office_supplies';
  if (text.includes('lump sum') || text.includes('trip exp')) return 'lump_sum';
  return 'other';
};

const ledgerEntryToExpense = (le) => {
  const debitAccount = le.debitAccount || '';
  const description = le.description || le.narration || '';
  const category = mapAccountToCategory(debitAccount, description);
  const amount = le.debitAmt || le.amount || 0;

  let paymentMode = le.paymentMode;
  if (!paymentMode) {
    const cred = (le.creditAccount || '').toLowerCase();
    if (cred.includes('cash')) paymentMode = 'cash';
    else if (cred.includes('bank') || cred.includes('transfer')) paymentMode = 'bank_transfer';
    else if (cred.includes('upi')) paymentMode = 'upi';
    else if (cred.includes('cheque')) paymentMode = 'cheque';
    else if (cred.includes('ccms')) paymentMode = 'ccms';
    else paymentMode = 'cash';
  }

  let linkedVehicle = le.linkedVehicle || null;
  if (!linkedVehicle && le.vehicleNumber) {
    linkedVehicle = { registrationNumber: le.vehicleNumber };
  }

  const idStr = String(le._id || le.id || '');
  const expNum = le.referenceNumber || le.entryNumber || (idStr ? `LED-${idStr.slice(-6).toUpperCase()}` : 'EXP-LEDGER');

  return {
    _id: idStr,
    id: idStr,
    expenseNumber: expNum,
    expenseDate: le.transactionDate || le.createdAt || new Date(),
    category: category,
    categoryDisplay: debitAccount || category,
    amount: amount,
    totalAmount: amount,
    gstApplicable: false,
    gstRate: 0,
    gstAmount: 0,
    paymentMode: paymentMode,
    linkedVehicle: linkedVehicle,
    vendor: (le.party && typeof le.party === 'object') ? (le.party.companyName || le.party.name) : (le.party || '—'),
    description: description || debitAccount || 'Expense',
    notes: le.narration || '',
    isFromLedger: true,
    createdAt: le.createdAt || le.transactionDate,
    updatedAt: le.updatedAt || le.transactionDate,
  };
};

exports.getExpenses = async (req, res, next) => {
  try {
    const rawQuery = { ...req.query };

    // Extract pagination / sort fields before building filter
    const page  = parseInt(rawQuery.page,  10) || 1;
    const limit = parseInt(rawQuery.limit, 10) || 500;
    const skip  = (page - 1) * limit;
    const sort  = rawQuery.sort;

    // Extract filter criteria
    const searchTerm = (rawQuery.search && rawQuery.search !== 'undefined') ? String(rawQuery.search).toLowerCase() : undefined;
    const requestedCategory = (rawQuery.category && rawQuery.category !== 'undefined') ? String(rawQuery.category).toLowerCase() : undefined;
    const requestedPaymentMode = (rawQuery.paymentMode && rawQuery.paymentMode !== 'undefined') ? String(rawQuery.paymentMode).toLowerCase() : undefined;
    const requestedVehicle = (rawQuery.linkedVehicle && rawQuery.linkedVehicle !== 'undefined') ? String(rawQuery.linkedVehicle) : undefined;

    delete rawQuery.search;
    delete rawQuery.page;
    delete rawQuery.limit;
    delete rawQuery.sort;
    delete rawQuery.fields;
    delete rawQuery.category;
    delete rawQuery.paymentMode;
    delete rawQuery.linkedVehicle;

    // Strip empty / null / undefined query values so they don't corrupt database queries
    Object.keys(rawQuery).forEach((k) => {
      if (rawQuery[k] === '' || rawQuery[k] === undefined || rawQuery[k] === null || rawQuery[k] === 'undefined') {
        delete rawQuery[k];
      }
    });

    // 1. Fetch from Expense collection
    const expensesFromDB = await Expense.find(rawQuery)
      .populate('linkedTrip', 'tripNumber')
      .populate('linkedVehicle', 'registrationNumber')
      .populate('linkedDriver', 'name')
      .populate('paidBy', 'name');

    // 2. Fetch from LedgerEntry collection
    let ledgerEntries = [];
    try {
      ledgerEntries = await LedgerEntry.find({})
        .populate('party', 'companyName')
        .populate('createdBy', 'name');
    } catch (lErr) {
      console.warn('Could not fetch ledger entries for expense merge:', lErr.message);
    }

    // Set of IDs already accounted for in Expense collection
    const existingExpenseIds = new Set();
    expensesFromDB.forEach((e) => {
      existingExpenseIds.add(String(e._id || e.id));
    });

    const ledgerExpenses = [];
    (ledgerEntries || []).forEach((le) => {
      const refId = le.referenceId ? String(le.referenceId) : null;
      if (le.referenceType === 'Expense' && refId && existingExpenseIds.has(refId)) {
        // Skip duplicate: already present in expensesFromDB
        return;
      }
      if (existingExpenseIds.has(String(le._id || le.id))) {
        return;
      }

      // Identify expense ledger entries
      const isExpenseEntry = le.entryType === 'expense' ||
        le.referenceType === 'Expense' ||
        (le.debitAmt > 0 && !['income', 'payment_received'].includes(le.entryType));

      if (isExpenseEntry) {
        ledgerExpenses.push(ledgerEntryToExpense(le));
      }
    });

    // Merge both sources
    let allMerged = [
      ...expensesFromDB.map((e) => (typeof e.toObject === 'function' ? e.toObject() : e)),
      ...ledgerExpenses,
    ];

    // Apply category filter
    if (requestedCategory) {
      allMerged = allMerged.filter((e) => {
        const cat = (e.category || '').toLowerCase();
        return cat === requestedCategory || (requestedCategory === 'fuel' && cat === 'diesel');
      });
    }

    // Apply payment mode filter
    if (requestedPaymentMode) {
      allMerged = allMerged.filter((e) => {
        const mode = (e.paymentMode || '').toLowerCase();
        return mode === requestedPaymentMode;
      });
    }

    // Apply vehicle filter
    if (requestedVehicle) {
      allMerged = allMerged.filter((e) => {
        const vId = typeof e.linkedVehicle === 'object' ? (e.linkedVehicle?._id || e.linkedVehicle?.id) : e.linkedVehicle;
        return String(vId) === requestedVehicle;
      });
    }

    // Apply search filter
    if (searchTerm) {
      allMerged = allMerged.filter((e) => {
        const desc = (e.description || '').toLowerCase();
        const vendor = (e.vendor || '').toLowerCase();
        const num = (e.expenseNumber || '').toLowerCase();
        const notes = (e.notes || '').toLowerCase();
        const cat = (e.category || '').toLowerCase();
        const catDisp = (e.categoryDisplay || '').toLowerCase();
        return desc.includes(searchTerm) || vendor.includes(searchTerm) || num.includes(searchTerm) || notes.includes(searchTerm) || cat.includes(searchTerm) || catDisp.includes(searchTerm);
      });
    }

    // Sort: newest first
    allMerged.sort((a, b) => {
      const dateA = new Date(a.expenseDate || a.transactionDate || a.createdAt || 0).getTime();
      const dateB = new Date(b.expenseDate || b.transactionDate || b.createdAt || 0).getTime();
      return dateB - dateA;
    });

    const totalCount = allMerged.length;
    const paginated = allMerged.slice(skip, skip + limit);

    res.status(200).json({
      success: true,
      count: paginated.length,
      total: totalCount,
      pagination: { page, limit, skip, total: totalCount },
      data: paginated,
    });
  } catch (err) { next(err); }
};

exports.getExpense = async (req, res, next) => {
  try {
    const expense = await Expense.findById(req.params.id)
      .populate('linkedTrip linkedVehicle linkedDriver paidBy approvedBy createdBy');
    if (expense) {
      return res.status(200).json({ success: true, data: expense });
    }

    const ledgerEntry = await LedgerEntry.findById(req.params.id).populate('party createdBy');
    if (ledgerEntry) {
      return res.status(200).json({ success: true, data: ledgerEntryToExpense(ledgerEntry) });
    }

    return res.status(404).json({ success: false, message: 'Expense not found.' });
  } catch (err) { next(err); }
};

exports.createExpense = async (req, res, next) => {
  try {
    req.body.createdBy = req.user.id;
    if (!req.body.paidBy) req.body.paidBy = req.user.id;
    const expense = await Expense.create(req.body);

    // ── Auto-create ledger entry ───────────────────────────────────────────────
    // Fuel/Diesel category and CCMS payment mode should NOT be added to the general ledger
    const isFuelOrCcms = ['fuel', 'diesel'].includes(String(expense.category || '').toLowerCase()) || expense.paymentMode === 'ccms';
    if (!isFuelOrCcms) {
      const isCash = String(expense.paymentMode || '').toLowerCase() === 'cash';
      await LedgerEntry.create({
        entryType: 'expense',
        debitAccount: expense.category.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        creditAccount: isCash ? 'Cash' : 'Bank',
        amount: expense.totalAmount,
        debitAmt: isCash ? 0 : expense.totalAmount, // Cash expense is track record only - not deducted from balance
        creditAmt: 0,
        description: expense.description || `${expense.category} expense`,
        referenceType: 'Expense',
        referenceId: expense._id,
        referenceNumber: expense.expenseNumber,
        paymentMode: expense.paymentMode,
        transactionDate: expense.expenseDate,
        createdBy: req.user.id,
        isCashExpense: isCash,
      });
    }

    // Sync to driver ledger if relevant
    await syncExpenseToDriverLedger(expense, 'create', req.user.id);

    // Auto-create MileageLog for fuel/diesel entries with vehicle + litres + km
    await syncFuelExpenseToMileage(expense, req.user.id);

    res.status(201).json({ success: true, message: 'Expense recorded.', data: expense });
  } catch (err) { next(err); }
};

exports.updateExpense = async (req, res, next) => {
  try {
    const expense = await Expense.findById(req.params.id);
    if (expense) {
      const updated = await Expense.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
      const isFuelOrCcms = ['fuel', 'diesel'].includes(String(updated.category || '').toLowerCase()) || updated.paymentMode === 'ccms';
      if (isFuelOrCcms) {
        await LedgerEntry.deleteMany({ referenceType: 'Expense', referenceId: updated._id });
      } else {
        const isCash = String(updated.paymentMode || '').toLowerCase() === 'cash';
        await LedgerEntry.findOneAndUpdate(
          { referenceType: 'Expense', referenceId: updated._id },
          {
            amount: updated.totalAmount,
            debitAmt: isCash ? 0 : updated.totalAmount,
            creditAccount: isCash ? 'Cash' : 'Bank',
            paymentMode: updated.paymentMode,
            description: updated.description || `${updated.category} expense`,
            transactionDate: updated.expenseDate,
            isCashExpense: isCash,
          }
        );
      }
      await syncExpenseToDriverLedger(updated, 'update', req.user.id);

      // Re-sync MileageLog: delete old auto-generated log and recreate if needed
      try {
        await MileageLog.deleteMany({ source: 'expense', sourceId: String(updated._id) });
        await syncFuelExpenseToMileage(updated, req.user.id);
      } catch (mErr) { console.warn('MileageLog sync on update failed:', mErr.message); }

      return res.status(200).json({ success: true, message: 'Expense updated.', data: updated });
    }

    const ledgerEntry = await LedgerEntry.findById(req.params.id);
    if (ledgerEntry) {
      const updates = {};
      const isCash = String(req.body.paymentMode || ledgerEntry.paymentMode || '').toLowerCase() === 'cash';
      if (req.body.amount !== undefined) {
        updates.amount = Number(req.body.amount);
        updates.debitAmt = isCash ? 0 : Number(req.body.amount);
      } else if (isCash) {
        updates.debitAmt = 0;
      }
      updates.isCashExpense = isCash;
      if (req.body.description !== undefined) updates.description = req.body.description;
      if (req.body.expenseDate !== undefined) updates.transactionDate = new Date(req.body.expenseDate);
      if (req.body.paymentMode !== undefined) updates.paymentMode = req.body.paymentMode;
      const updatedLedger = await LedgerEntry.findByIdAndUpdate(req.params.id, updates, { new: true });
      return res.status(200).json({ success: true, message: 'Expense updated.', data: updatedLedger });
    }

    return res.status(404).json({ success: false, message: 'Expense not found.' });
  } catch (err) { next(err); }
};

exports.deleteExpense = async (req, res, next) => {
  try {
    const expense = await Expense.findById(req.params.id);
    if (expense) {
      await expense.deleteOne();
      // Clean up auto-created LedgerEntry for this expense so ledger balances stay consistent
      await LedgerEntry.deleteMany({ referenceType: 'Expense', referenceId: expense._id });
      // Clean up auto-generated MileageLog for this expense
      try { await MileageLog.deleteMany({ source: 'expense', sourceId: String(expense._id) }); } catch {}
      // Sync to driver ledger (deletes entry if linked)
      await syncExpenseToDriverLedger(expense, 'delete');
      return res.status(200).json({ success: true, message: 'Expense deleted successfully.' });
    }

    // Check if it's a LedgerEntry
    const ledgerEntry = await LedgerEntry.findById(req.params.id);
    if (ledgerEntry) {
      await ledgerEntry.deleteOne();
      return res.status(200).json({ success: true, message: 'Expense deleted successfully.' });
    }

    return res.status(404).json({ success: false, message: 'Expense not found.' });
  } catch (err) { next(err); }
};

exports.bulkDeleteExpenses = async (req, res, next) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'Please provide array of expense IDs to delete.' });
    }

    let deletedCount = 0;
    for (const id of ids) {
      const expense = await Expense.findById(id);
      if (expense) {
        await expense.deleteOne();
        await LedgerEntry.deleteMany({ referenceType: 'Expense', referenceId: expense._id });
        try { await MileageLog.deleteMany({ source: 'expense', sourceId: String(expense._id) }); } catch {}
        await syncExpenseToDriverLedger(expense, 'delete');
        deletedCount++;
        continue;
      }
      const ledgerEntry = await LedgerEntry.findById(id);
      if (ledgerEntry) {
        await ledgerEntry.deleteOne();
        deletedCount++;
      }
    }

    res.status(200).json({
      success: true,
      message: `${deletedCount} expense${deletedCount === 1 ? '' : 's'} deleted successfully.`,
      deletedCount,
    });
  } catch (err) { next(err); }
};

exports.getExpenseSummary = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const match = {};
    if (from || to) {
      match.expenseDate = {};
      if (from) match.expenseDate.$gte = new Date(from);
      if (to) match.expenseDate.$lte = new Date(to);
    }
    const summary = await Expense.aggregate([
      { $match: match },
      { $group: { _id: '$category', total: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } },
    ]);
    res.status(200).json({ success: true, data: summary });
  } catch (err) { next(err); }
};
