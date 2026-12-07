const { FirestoreModel } = require('./firestoreHelper');

const Driver = new FirestoreModel('drivers', {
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
  beforeCreate: async (data, id) => {
    if (!data.employeeId) {
      const count = await Driver.countDocuments();
      data.employeeId = `JBR-DRV-${String(count + 1).padStart(4, '0')}`;
    }
    return data;
  },
});

module.exports = Driver;
