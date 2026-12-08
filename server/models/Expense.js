const { FirestoreModel, nextCounter } = require('./firestoreHelper');

const Expense = new FirestoreModel('expenses', {
  mode: 'monthly',
  idPrefix: 'exp',
  dateFields: ['expenseDate', 'createdAt'],
  beforeCreate: async (data) => {
    data.totalAmount = (Number(data.amount) || 0) + (Number(data.gstAmount) || 0);
    if (!data.expenseNumber) {
      const seq = await nextCounter('expenses');
      data.expenseNumber = `JBR-EXP-${String(seq).padStart(5, '0')}`;
    }
    return data;
  },
  beforeUpdate: async (data, existing) => {
    const amount = data.amount !== undefined ? Number(data.amount) : (Number(existing.amount) || 0);
    const gstAmount = data.gstAmount !== undefined ? Number(data.gstAmount) : (Number(existing.gstAmount) || 0);
    data.totalAmount = amount + gstAmount;
    return data;
  },
  buildMonthSummary: (records) => {
    let totalAmount = 0;
    const categoryTotals = {};
    const byVehicle = {};
    for (const e of records) {
      const amt = Number(e.totalAmount ?? e.amount) || 0;
      totalAmount += amt;
      const cat = e.category || 'other';
      categoryTotals[cat] = (categoryTotals[cat] || 0) + amt;

      const vId = typeof e.linkedVehicle === 'object' ? (e.linkedVehicle?._id || e.linkedVehicle?.id) : e.linkedVehicle;
      if (vId) {
        if (!byVehicle[vId]) byVehicle[vId] = {};
        byVehicle[vId][cat] = (byVehicle[vId][cat] || 0) + amt;
      }
    }
    return { totalAmount, categoryTotals, byVehicle };
  },
});

module.exports = Expense;
