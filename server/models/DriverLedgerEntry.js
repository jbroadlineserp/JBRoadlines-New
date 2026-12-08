const { FirestoreModel } = require('./firestoreHelper');

const DriverLedgerEntry = new FirestoreModel('driverLedgerEntries', {
  mode: 'monthly',
  idPrefix: 'dle',
  dateFields: ['transactionDate', 'createdAt'],
  buildMonthSummary: (records) => {
    const driverTotals = {};
    for (const r of records) {
      const dId = typeof r.driver === 'object' ? (r.driver?._id || r.driver?.id) : r.driver;
      if (!dId) continue;
      if (!driverTotals[dId]) {
        driverTotals[dId] = { totalCredits: 0, totalDebits: 0, byEntryType: {} };
      }
      const amt = Number(r.amount) || 0;
      if (r.type === 'credit') driverTotals[dId].totalCredits += amt;
      else driverTotals[dId].totalDebits += amt;
      if (r.entryType) {
        driverTotals[dId].byEntryType[r.entryType] = (driverTotals[dId].byEntryType[r.entryType] || 0) + amt;
      }
    }
    return { driverTotals };
  },
});

module.exports = DriverLedgerEntry;
