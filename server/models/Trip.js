const { FirestoreModel } = require('./firestoreHelper');

const Trip = new FirestoreModel('trips', {
  virtuals: {
    totalExpenses: (doc) => {
      return (doc.expenses || []).reduce((sum, e) => sum + (e.amount || 0), 0);
    },
    netProfit: (doc) => {
      const totalExp = (doc.expenses || []).reduce((sum, e) => sum + (e.amount || 0), 0);
      return (doc.freight?.amount || 0) - totalExp;
    },
  },
  beforeCreate: async (data, id) => {
    if (!data.tripNumber) {
      const count = await Trip.countDocuments();
      const date = new Date();
      const ym = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`;
      data.tripNumber = `JBR-TRIP-${ym}-${String(count + 1).padStart(4, '0')}`;
    }
    return data;
  },
});

module.exports = Trip;
