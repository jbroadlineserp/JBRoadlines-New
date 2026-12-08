const { FirestoreModel } = require('./firestoreHelper');

const PlantDocument = new FirestoreModel('plantDocuments', {
  mode: 'entityGrouped',
  idPrefix: 'pdoc',
  entityField: 'plantId',
  mapField: 'documents',
});

module.exports = PlantDocument;
