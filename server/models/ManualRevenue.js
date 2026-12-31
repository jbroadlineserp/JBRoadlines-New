const { FirestoreModel, nextCounter } = require('./firestoreHelper');

const ManualRevenue = new FirestoreModel('manualRevenues', {
  mode: 'monthly',
  idPrefix: 'mrev',
  dateFields: ['date', 'createdAt'],
  beforeCreate: async (data) => {
    if (!data.entryNumber) {
      const seq = await nextCounter('manualRevenues');
      data.entryNumber = `JBR-REV-${String(seq).padStart(5, '0')}`;
    }
    return data;
  },
});

module.exports = ManualRevenue;
