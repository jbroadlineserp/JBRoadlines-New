const { FirestoreModel } = require('./firestoreHelper');

const PlantDocument = new FirestoreModel('plantDocuments', {});

module.exports = PlantDocument;
