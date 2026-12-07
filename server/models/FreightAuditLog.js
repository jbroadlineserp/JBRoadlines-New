const { FirestoreModel } = require('./firestoreHelper');

const FreightAuditLog = new FirestoreModel('freightAuditLogs');

module.exports = FreightAuditLog;
