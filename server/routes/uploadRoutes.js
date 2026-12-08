const express = require('express');
const router = express.Router();
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { upload } = require('../middleware/upload');
const { protect } = require('../middleware/auth');
const { bucket } = require('../config/firebase');

router.use(protect);

// ── Single file upload ────────────────────────────────────────────────────────
router.post('/single/:folder/:subfolder?', (req, res, next) => {
  req.uploadFolder = req.params.subfolder 
    ? `${req.params.folder}/${req.params.subfolder}` 
    : req.params.folder;
  next();
}, upload.single('file'), async (req, res, next) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded.' });
  }

  try {
    const ext = path.extname(req.file.originalname).toLowerCase();
    const filename = `${uuidv4()}${ext}`;
    const storagePath = `${req.uploadFolder}/${filename}`;
    const fileRef = bucket.file(storagePath);

    await fileRef.save(req.file.buffer, {
      metadata: {
        contentType: req.file.mimetype,
        metadata: { originalName: req.file.originalname },
      },
    });

    // Make file publicly accessible
    await fileRef.makePublic();
    const bucketName = process.env.FIREBASE_STORAGE_BUCKET || 'jb-roadlines.firebasestorage.app';
    const fileUrl = `https://storage.googleapis.com/${bucketName}/${storagePath}`;
    res.status(200).json({
      success: true,
      data: { fileUrl, originalName: req.file.originalname, size: req.file.size }
    });
  } catch (err) {
    next(err);
  }
});

// ── Multiple files upload ─────────────────────────────────────────────────────
router.post('/multiple/:folder/:subfolder?', (req, res, next) => {
  req.uploadFolder = req.params.subfolder 
    ? `${req.params.folder}/${req.params.subfolder}` 
    : req.params.folder;
  next();
}, upload.array('files', 5), async (req, res, next) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ success: false, message: 'No files uploaded.' });
  }

  try {
    const files = [];
    const bucketName = process.env.FIREBASE_STORAGE_BUCKET || 'jb-roadlines.firebasestorage.app';
    for (const f of req.files) {
      const ext = path.extname(f.originalname).toLowerCase();
      const filename = `${uuidv4()}${ext}`;
      const storagePath = `${req.uploadFolder}/${filename}`;
      const fileRef = bucket.file(storagePath);

      await fileRef.save(f.buffer, {
        metadata: {
          contentType: f.mimetype,
          metadata: { originalName: f.originalname },
        },
      });

      // Make file publicly accessible
      await fileRef.makePublic();
      files.push({
        fileUrl: `https://storage.googleapis.com/${bucketName}/${storagePath}`,
        originalName: f.originalname,
        size: f.size,
      });
    }

    res.status(200).json({ success: true, count: files.length, data: files });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
