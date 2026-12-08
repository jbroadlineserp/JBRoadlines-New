const { FirestoreModel } = require('./firestoreHelper');

const FreightMaster = new FirestoreModel('freightMasters', {
  mode: 'entityGrouped',
  idPrefix: 'fm',
  entityField: 'pickupPlant',
  mapField: 'rates',
  indexDocName: 'freightRates',
});

module.exports = FreightMaster;
