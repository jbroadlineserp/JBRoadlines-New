const { FirestoreModel } = require('./firestoreHelper');

const Enquiry = new FirestoreModel('enquiries', {
  mode: 'individual',
  idPrefix: 'enq',
});

module.exports = Enquiry;
