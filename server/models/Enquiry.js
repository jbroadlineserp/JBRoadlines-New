const { FirestoreModel } = require('./firestoreHelper');

const Enquiry = new FirestoreModel('enquiries');

module.exports = Enquiry;
