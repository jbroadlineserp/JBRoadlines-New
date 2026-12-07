const { FirestoreModel } = require('./firestoreHelper');

const FreightMaster = new FirestoreModel('freightMasters');

module.exports = FreightMaster;
