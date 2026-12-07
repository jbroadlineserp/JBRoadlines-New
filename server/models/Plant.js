const { FirestoreModel } = require('./firestoreHelper');

const Plant = new FirestoreModel('plants', {
  virtuals: {
    companyName: (doc) => doc.name || null,
  },
});

module.exports = Plant;
