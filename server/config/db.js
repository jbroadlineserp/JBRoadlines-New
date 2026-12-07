const { db, bucket } = require('./firebase');

/**
 * Connect/initialize database.
 * With Firebase Admin SDK, initialization happens synchronously on require.
 */
const connectDB = async () => {
  console.log('🟢  Firebase Firestore & Storage initialized.'.green?.bold || '🟢  Firebase Firestore & Storage initialized.');
  return { db, bucket };
};

module.exports = connectDB;
