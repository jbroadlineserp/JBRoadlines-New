const { FirestoreModel } = require('./firestoreHelper');

const DriverSettlement = new FirestoreModel('driverSettlements', {
  mode: 'monthly',
  idPrefix: 'settle',
  inlineFirst: true,
  keyByField: 'driver',
  dateFields: ['createdAt'],
});

module.exports = DriverSettlement;
