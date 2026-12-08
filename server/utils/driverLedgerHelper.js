const DriverLedgerEntry = require('../models/DriverLedgerEntry');
const { trackDriverMonth } = require('./summaryManager');

const CATEGORY_MAP = {
  'loading_charges': 'loading_charges',
  'unloading_charges': 'unloading_charges',
  'kharchi': 'kharchi',
  'driver_advance': 'advance',
  'driver_salary': 'payout',
  'driver_incentive': 'payout',
};

function parseHelperDate(val) {
  if (!val) return new Date();
  if (val instanceof Date) return isNaN(val.getTime()) ? new Date() : val;
  if (typeof val === 'object') {
    if (typeof val.toDate === 'function') {
      try {
        const d = val.toDate();
        if (d instanceof Date && !isNaN(d.getTime())) return d;
      } catch (_) {}
    }
    const secs = val._seconds ?? val.seconds;
    if (typeof secs === 'number') {
      const d = new Date(secs * 1000);
      if (!isNaN(d.getTime())) return d;
    }
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

exports.syncExpenseToDriverLedger = async (expense, action, createdById) => {
  try {
    if (action === 'delete') {
      await DriverLedgerEntry.deleteMany({ referenceType: 'Expense', referenceId: expense._id });
      return;
    }

    if (!expense.linkedDriver) {
      // If it was linked before but now unlinked, delete it
      await DriverLedgerEntry.deleteMany({ referenceType: 'Expense', referenceId: expense._id });
      return;
    }

    const driverCategories = [
      'loading_charges', 'unloading_charges', 'kharchi', 'driver_advance',
      'driver_salary', 'driver_incentive', 'other', 'miscellaneous'
    ];

    if (!driverCategories.includes(expense.category)) {
      // If category is not relevant for driver ledger, delete if exists
      await DriverLedgerEntry.deleteMany({ referenceType: 'Expense', referenceId: expense._id });
      return;
    }

    const entryType = CATEGORY_MAP[expense.category] || 'other_expense';
    let type = 'debit'; // advances/expenses/payouts are debits to driver

    const payload = {
      driver: expense.linkedDriver,
      driverName: expense.linkedDriverName || null,
      transactionDate: parseHelperDate(expense.expenseDate || expense.createdAt),
      entryType,
      amount: expense.totalAmount || expense.amount,
      type,
      description: expense.description || `${expense.category.replace(/_/g, ' ')} expense`,
      referenceType: 'Expense',
      referenceId: expense._id,
      referenceNumber: expense.expenseNumber,
    };

    if (createdById) payload.createdBy = createdById;

    // Check if entry already exists for this expense
    const existing = await DriverLedgerEntry.findOne({ referenceType: 'Expense', referenceId: expense._id });
    if (existing) {
      await DriverLedgerEntry.findByIdAndUpdate(existing._id, payload);
    } else {
      await DriverLedgerEntry.create(payload);
    }
    await trackDriverMonth(expense.linkedDriver, 'activeLedgerMonths', payload.transactionDate);
  } catch (err) {
    console.error('Error syncing expense to driver ledger:', err);
  }
};

exports.syncTripExpenseToDriverLedger = async (trip, expenseItem, action, createdById) => {
  try {
    const tripId = trip._id;
    const driverId = trip.driver;
    const expenseId = expenseItem._id;

    if (action === 'delete') {
      await DriverLedgerEntry.deleteMany({ referenceType: 'Trip', referenceId: tripId, referenceNumber: `expense-${expenseId}` });
      return;
    }

    // Map trip expense types to driver ledger entry types
    const TRIP_EXPENSE_MAP = {
      'loading_unloading': 'loading_charges',
      'driver_allowance': 'kharchi',
      'loading_charges': 'loading_charges',
      'unloading_charges': 'unloading_charges',
      'kharchi': 'kharchi',
      'driver_advance': 'advance',
      'other': 'other_expense',
    };

    const entryType = TRIP_EXPENSE_MAP[expenseItem.type];
    if (!entryType) {
      // not a driver expense
      return;
    }

    const payload = {
      driver: driverId,
      driverName: trip.driverName || null,
      transactionDate: parseHelperDate(expenseItem.paidAt || trip.scheduledDeparture || trip.createdAt),
      entryType,
      amount: expenseItem.amount,
      type: 'debit',
      description: expenseItem.description || `${expenseItem.type.replace(/_/g, ' ')} trip expense`,
      referenceType: 'Trip',
      referenceId: tripId,
      referenceNumber: `expense-${expenseId}`,
    };

    if (createdById) payload.createdBy = createdById;

    // Check if entry already exists
    const existing = await DriverLedgerEntry.findOne({ referenceType: 'Trip', referenceId: tripId, referenceNumber: `expense-${expenseId}` });
    if (existing) {
      await DriverLedgerEntry.findByIdAndUpdate(existing._id, payload);
    } else {
      await DriverLedgerEntry.create(payload);
    }
    await trackDriverMonth(driverId, 'activeLedgerMonths', payload.transactionDate);
  } catch (err) {
    console.error('Error syncing trip expense to driver ledger:', err);
  }
};

exports.deleteTripLedgerEntries = async (tripId) => {
  try {
    await DriverLedgerEntry.deleteMany({ referenceType: 'Trip', referenceId: tripId });
  } catch (err) {
    console.error('Error deleting trip ledger entries:', err);
  }
};
