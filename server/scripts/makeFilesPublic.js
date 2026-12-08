/**
 * makeFilesPublic.js
 * Run once: makes all existing files in Firebase Storage publicly accessible
 * and updates Firestore document URLs to use the public Firebase Storage CDN URL.
 *
 * Usage: node server/scripts/makeFilesPublic.js
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { db, bucket, admin } = require('../config/firebase');

const BUCKET_NAME = process.env.FIREBASE_STORAGE_BUCKET || 'jb-roadlines.firebasestorage.app';
const BASE_URL = `https://storage.googleapis.com/${BUCKET_NAME}`;

// Collections that have document URL fields to update
const COLLECTIONS_WITH_URLS = [
  {
    collection: 'vehicles',
    urlFields: [
      'documents.rc.url',
      'documents.insurance.url',
      'documents.fitness.url',
      'documents.pollution.url',
      'documents.permit.url',
      'documents.roadTax.url',
    ],
  },
  {
    collection: 'drivers',
    urlFields: [
      'documents.license.url',
      'documents.aadhar.url',
      'documents.pan.url',
      'profileImage',
      'photo',
    ],
  },
];

function getNestedValue(obj, path) {
  return path.split('.').reduce((acc, key) => (acc ? acc[key] : undefined), obj);
}

function setNestedValue(obj, path, value) {
  const keys = path.split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (!cur[keys[i]]) return;
    cur = cur[keys[i]];
  }
  cur[keys[keys.length - 1]] = value;
}

function convertUrl(url) {
  if (!url || typeof url !== 'string') return null;
  // Already a Firebase Storage public URL
  if (url.startsWith('https://storage.googleapis.com/') || url.startsWith('https://firebasestorage.googleapis.com/')) return url;
  // Convert /uploads/... to Firebase Storage public URL
  if (url.startsWith('/uploads/')) {
    const storagePath = url.replace('/uploads/', '');
    return `${BASE_URL}/${storagePath}`;
  }
  return null;
}

async function makeAllFilesPublic() {
  console.log('📦 Making all Firebase Storage files publicly accessible...');
  try {
    const [files] = await bucket.getFiles();
    console.log(`Found ${files.length} files in storage`);
    let successCount = 0;
    for (const file of files) {
      try {
        await file.makePublic();
        successCount++;
      } catch (err) {
        console.warn(`  ⚠️  Could not make public: ${file.name} — ${err.message}`);
      }
    }
    console.log(`✅ Made ${successCount}/${files.length} files public`);
  } catch (err) {
    console.error('❌ Failed to list files:', err.message);
  }
}

async function updateFirestoreUrls() {
  console.log('\n🔄 Updating Firestore document URLs to public Firebase Storage URLs...');

  for (const { collection, urlFields } of COLLECTIONS_WITH_URLS) {
    console.log(`\n  Collection: ${collection}`);
    const snap = await db.collection(collection).get();
    let updatedCount = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const updates = {};
      let hasUpdate = false;

      for (const field of urlFields) {
        const currentUrl = getNestedValue(data, field);
        const newUrl = convertUrl(currentUrl);
        if (newUrl && newUrl !== currentUrl) {
          // Build dot-notation update key for Firestore
          updates[field] = newUrl;
          hasUpdate = true;
          console.log(`    ${docSnap.id}: ${field}: ${currentUrl} → ${newUrl}`);
        }
      }

      if (hasUpdate) {
        await docSnap.ref.update(updates);
        updatedCount++;
      }
    }
    console.log(`  Updated ${updatedCount} documents in ${collection}`);
  }
}

async function main() {
  try {
    await makeAllFilesPublic();
    await updateFirestoreUrls();
    console.log('\n🎉 Done! All files are now public and Firestore URLs updated.');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err);
    process.exit(1);
  }
}

main();
