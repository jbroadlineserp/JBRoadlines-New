const { FirestoreModel, nextCounter } = require('./firestoreHelper');

const CCLedgerEntry = new FirestoreModel('ccLedgerEntries', {
  mode: 'monthly',
  idPrefix: 'cc',
  dateFields: ['transactionDate', 'createdAt'],
  beforeCreate: async (data) => {
    if (!data.entryNumber) {
      const seq = await nextCounter('ccLedgerEntries');
      data.entryNumber = `JBR-CC-${String(seq).padStart(6, '0')}`;
    }
    const txDate = data.transactionDate || data.createdAt || new Date();
    const d = new Date(txDate);
    if (!isNaN(d.getTime())) {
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
      if (!isNaN(d.getTime())) {
        const m = d.getMonth() + 1;
        const y = d.getFullYear();
        data.financialMonth = m;
        data.fiscalYear = m >= 4 ? `${y}-${(y + 1).toString().slice(2)}` : `${y - 1}-${y.toString().slice(2)}`;
      }
    }
    return data;
  },
  buildMonthSummary: (records, monthKey) => {
    let totalDebit = 0;
    let totalCredit = 0;
    const [yStr, mStr] = monthKey.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const fiscalYear = m >= 4 ? `${y}-${String(y + 1).slice(2)}` : `${y - 1}-${String(y).slice(2)}`;
    for (const e of records) {
      totalDebit += Number(e.debitAmount) || 0;
      totalCredit += Number(e.creditAmount) || 0;
    }
    return { fiscalYear, totalDebit, totalCredit };
  },
});

module.exports = CCLedgerEntry;
