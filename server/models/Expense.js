const { FirestoreModel } = require('./firestoreHelper');

const Expense = new FirestoreModel('expenses', {
  beforeCreate: async (data, id) => {
    data.totalAmount = (data.amount || 0) + (data.gstAmount || 0);
    if (!data.expenseNumber) {
      const count = await Expense.countDocuments();
      data.expenseNumber = `JBR-EXP-${String(count + 1).padStart(5, '0')}`;
    }
    return data;
  },
  beforeUpdate: async (data, existing) => {
    const amount = data.amount !== undefined ? data.amount : (existing.amount || 0);
    const gstAmount = data.gstAmount !== undefined ? data.gstAmount : (existing.gstAmount || 0);
    data.totalAmount = amount + gstAmount;
    return data;
  },
});

module.exports = Expense;
