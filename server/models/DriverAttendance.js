const { FirestoreModel } = require('./firestoreHelper');

const DriverAttendance = new FirestoreModel('driverAttendances');

module.exports = DriverAttendance;
