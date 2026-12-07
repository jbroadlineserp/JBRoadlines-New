const { FirestoreModel } = require('./firestoreHelper');

const VehicleMaintenance = new FirestoreModel('vehicleMaintenances');

module.exports = VehicleMaintenance;
