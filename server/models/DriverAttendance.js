const { FirestoreModel } = require('./firestoreHelper');

const DriverAttendance = new FirestoreModel('driverAttendances', {
  mode: 'attendance',
  idPrefix: 'att',
});

module.exports = DriverAttendance;
