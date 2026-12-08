const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') });



let db;
let bucket;
let initialized = false;

const initFirebase = () => {
  if (initialized) return { db, bucket };

  try {
    let serviceAccount;

    const parseCredential = (raw) => {
      const trimmed = raw.trim();
      if (trimmed.startsWith('{')) return JSON.parse(trimmed);
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
      return JSON.parse(decoded);
    };

    // 1. Render Secret File (no size limit) — recommended for Render deployments
    const secretPath = process.env.FIREBASE_SECRET_FILE || '/etc/secrets/firebase-service-account.json';
    if (fs.existsSync(secretPath)) {
      serviceAccount = JSON.parse(fs.readFileSync(secretPath, 'utf8'));

    // 2. Individual env vars (split to avoid size limits)
    } else if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY && process.env.FIREBASE_CLIENT_EMAIL) {
      serviceAccount = {
        type: 'service_account',
        project_id: process.env.FIREBASE_PROJECT_ID,
        private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID || '',
        private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        client_email: process.env.FIREBASE_CLIENT_EMAIL,
        client_id: process.env.FIREBASE_CLIENT_ID || '',
        auth_uri: 'https://accounts.google.com/o/oauth2/auth',
        token_uri: 'https://oauth2.googleapis.com/token',
        auth_provider_x509_cert_url: 'https://www.googleapis.com/oauth2/v1/certs',
        client_x509_cert_url: process.env.FIREBASE_CERT_URL || '',
      };

    // 3. Base64 env var
    } else if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
      serviceAccount = parseCredential(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64);

    // 4. Raw JSON env var
    } else if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      serviceAccount = parseCredential(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);

    // 5. Local file fallback (development)
    } else {
      const localPath = path.resolve(__dirname, 'firebase-service-account.json');
      if (!fs.existsSync(localPath)) {
        throw new Error(
          'Missing Firebase Admin SDK service account credentials. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY (or FIREBASE_SERVICE_ACCOUNT_JSON) in .env, or place firebase-service-account.json in server/config/.'
        );
      }
      serviceAccount = require(localPath);
    }

    // Fix private key formatting if loaded as escaped string
    if (serviceAccount.private_key) {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }

    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET || 'jb-roadlines.firebasestorage.app',
      });
    }

    db = admin.firestore();
    bucket = admin.storage().bucket();
    initialized = true;

    console.log('✅  Firebase Admin SDK initialized'.green || '✅  Firebase Admin SDK initialized');
    console.log(`   Firestore: project=${serviceAccount.project_id}`.cyan || `   Firestore: project=${serviceAccount.project_id}`);

    return { db, bucket };
  } catch (err) {
    console.error('❌  Firebase initialization failed:', err.message);
    throw err;
  }
};

const { db: firestore, bucket: storageBucket } = initFirebase();

module.exports = { db: firestore, bucket: storageBucket, admin };
