const { FirestoreModel } = require('./firestoreHelper');

const Vehicle = new FirestoreModel('vehicles', {
  mode: 'shardedMaster',
  idPrefix: 'veh',
  virtuals: {
    insuranceDaysLeft: (doc) => {
      const expiry = doc.documents?.insurance?.expiryDate;
      if (!expiry) return null;
      const diff = new Date(expiry).getTime() - Date.now();
      return Math.ceil(diff / (1000 * 60 * 60 * 24));
    },
    cylinderInsuranceDaysLeft: (doc) => {
      const expiry = doc.documents?.cylinderInsurance?.expiryDate;
      if (!expiry) return null;
      const diff = new Date(expiry).getTime() - Date.now();
      return Math.ceil(diff / (1000 * 60 * 60 * 24));
    },
    registrationExpiry: (doc) => doc.documents?.rc?.expiryDate || null,
    insuranceExpiry: (doc) => doc.documents?.insurance?.expiryDate || null,
    fitnessExpiry: (doc) => doc.documents?.fitness?.expiryDate || null,
    permitExpiry: (doc) => doc.documents?.permit?.expiryDate || null,
    cylinderInsuranceExpiry: (doc) => doc.documents?.cylinderInsurance?.expiryDate || null,
  },
});

module.exports = Vehicle;
