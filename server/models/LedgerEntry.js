const { FirestoreModel, nextCounter } = require('./firestoreHelper');

const LedgerEntry = new FirestoreModel('ledgerEntries', {
  mode: 'monthly',
  idPrefix: 'led',
  dateFields: ['transactionDate', 'createdAt'],
  beforeCreate: async (data) => {
    if (!data.entryNumber) {
      const seq = await nextCounter('ledgerEntries');
      data.entryNumber = `JBR-JNL-${String(seq).padStart(6, '0')}`;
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
    const incomeByAccount = {};
    const expenseByAccount = {};
    const [yStr, mStr] = monthKey.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const fiscalYear = m >= 4 ? `${y}-${String(y + 1).slice(2)}` : `${y - 1}-${String(y).slice(2)}`;

    for (const e of records) {
      const amt = Number(e.amount) || 0;
      totalDebit += Number(e.debitAmt) || 0;
      totalCredit += Number(e.creditAmt) || 0;
      if (['income', 'payment_received'].includes(e.entryType)) {
        const acct = e.creditAccount || 'General Income';
        incomeByAccount[acct] = (incomeByAccount[acct] || 0) + amt;
      } else if (['expense', 'payment_made'].includes(e.entryType)) {
        const acct = e.debitAccount || 'General Expense';
        expenseByAccount[acct] = (expenseByAccount[acct] || 0) + amt;
      }
    }
    return { fiscalYear, totalDebit, totalCredit, incomeByAccount, expenseByAccount };
  },
});

module.exports = LedgerEntry;
