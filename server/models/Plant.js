const { FirestoreModel } = require('./firestoreHelper');

const Plant = new FirestoreModel('plants', {
  mode: 'shardedMaster',
  idPrefix: 'plant',
  virtuals: {
    companyName: (doc) => doc.name || null,
  },
});

module.exports = Plant;
