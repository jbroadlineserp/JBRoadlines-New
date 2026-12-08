const { FirestoreModel } = require('./firestoreHelper');

const FreightAuditLog = new FirestoreModel('freightAuditLogs', {
  mode: 'monthly',
  idPrefix: 'fal',
  dateFields: ['timestamp', 'createdAt'],
});

module.exports = FreightAuditLog;
