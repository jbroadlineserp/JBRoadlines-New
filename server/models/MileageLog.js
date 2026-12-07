const { FirestoreModel } = require('./firestoreHelper');

// Each entry: { vehicleId, date, fuelLitres, kmTravelled, avgKmPerLitre, notes, createdBy, createdAt }
const MileageLog = new FirestoreModel('mileageLogs');

module.exports = MileageLog;

