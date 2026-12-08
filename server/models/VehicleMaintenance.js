const { FirestoreModel } = require('./firestoreHelper');

const VehicleMaintenance = new FirestoreModel('vehicleMaintenances', {
  mode: 'entityGrouped',
  idPrefix: 'maint',
  entityField: 'vehicle',
  mapField: 'records',
});

module.exports = VehicleMaintenance;
