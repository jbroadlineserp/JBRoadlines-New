const { FirestoreModel, nextCounter } = require('./firestoreHelper');

const Driver = new FirestoreModel('drivers', {
  mode: 'shardedMaster',
  idPrefix: 'drv',
  virtuals: {
    licenseDaysLeft: (doc) => {
      if (!doc.licenseExpiryDate) return null;
      const expiry = new Date(doc.licenseExpiryDate).getTime();
      return Math.ceil((expiry - Date.now()) / (1000 * 60 * 60 * 24));
    },
    aadhaarNumber: (doc) => {
      return doc.documents?.aadhar?.number || null;
    },
  },
  beforeCreate: async (data) => {
    if (!data.employeeId) {
      const seq = await nextCounter('drivers');
      data.employeeId = `JBR-DRV-${String(seq).padStart(4, '0')}`;
    }
    if (!Array.isArray(data.activeLedgerMonths)) data.activeLedgerMonths = [];
    if (!Array.isArray(data.activeTripMonths)) data.activeTripMonths = [];
    return data;
  },
});

module.exports = Driver;
