const { FirestoreModel } = require('./firestoreHelper');

const CCLedgerEntry = new FirestoreModel('ccLedgerEntries', {
  beforeCreate: async (data, id) => {
    if (!data.entryNumber) {
      const count = await CCLedgerEntry.countDocuments();
      data.entryNumber = `JBR-CC-${String(count + 1).padStart(6, '0')}`;
    }
    if (data.transactionDate) {
      const d = new Date(data.transactionDate);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      data.financialMonth = m;
      data.fiscalYear = m >= 4 ? `${y}-${(y + 1).toString().slice(2)}` : `${y - 1}-${y.toString().slice(2)}`;
    }
    return data;
  },
  beforeUpdate: async (data, existing) => {
    const txDate = data.transactionDate || existing.transactionDate;
    if (txDate) {
      const d = new Date(txDate);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      data.financialMonth = m;
      data.fiscalYear = m >= 4 ? `${y}-${(y + 1).toString().slice(2)}` : `${y - 1}-${y.toString().slice(2)}`;
    }
    return data;
  },
});

module.exports = CCLedgerEntry;
