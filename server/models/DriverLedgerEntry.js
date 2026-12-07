const { FirestoreModel } = require('./firestoreHelper');

const DriverLedgerEntry = new FirestoreModel('driverLedgerEntries');

module.exports = DriverLedgerEntry;
