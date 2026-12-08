const PlantDocument = require('../models/PlantDocument');
const { bucket } = require('../config/firebase');

// @desc    Get all documents for a plant
// @route   GET /api/v1/plant-documents?plantId=xxx
// @access  Private
exports.getPlantDocuments = async (req, res, next) => {
  try {
    const { plantId } = req.query;
    if (!plantId) {
      return res.status(400).json({ success: false, message: 'plantId query parameter is required.' });
    }
    const docs = await PlantDocument.find({ plantId }).sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: docs.length, data: docs });
  } catch (err) {
    next(err);
  }
};

// @desc    Create (save metadata for) a plant document
// @route   POST /api/v1/plant-documents
// @access  Private (admin, superadmin, manager)
exports.createPlantDocument = async (req, res, next) => {
  try {
    const { plantId, plantName, startDate, endDate, fileUrl, originalName, fileSize } = req.body;

    if (!plantId || !fileUrl || !startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: 'plantId, fileUrl, startDate and endDate are required.',
      });
    }

    const doc = await PlantDocument.create({
      plantId,
      plantName: plantName || '',
      startDate,
      endDate,
      fileUrl,
      originalName: originalName || 'document',
      fileSize: fileSize || 0,
      uploadedBy: req.user.id,
      createdAt: new Date(),
    });

    res.status(201).json({ success: true, message: 'Document saved successfully.', data: doc });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete a plant document (metadata + Firebase Storage file)
// @route   DELETE /api/v1/plant-documents/:id
// @access  Private (admin, superadmin)
exports.deletePlantDocument = async (req, res, next) => {
  try {
    const doc = await PlantDocument.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found.' });
    }

    // Attempt to delete the file from Firebase Storage
    if (doc.fileUrl) {
      try {
        const BUCKET_NAME = process.env.FIREBASE_STORAGE_BUCKET || 'jb-roadlines.firebasestorage.app';
        const BASE_URL = `https://storage.googleapis.com/${BUCKET_NAME}/`;
        if (doc.fileUrl.startsWith(BASE_URL)) {
          const storagePath = doc.fileUrl.replace(BASE_URL, '');
          const fileRef = bucket.file(storagePath);
          const [exists] = await fileRef.exists();
          if (exists) await fileRef.delete();
        }
      } catch (storageErr) {
        // Log but don't fail — metadata deletion should still succeed
        console.error('Storage delete warning:', storageErr.message);
      }
    }

    await PlantDocument.findByIdAndDelete(req.params.id);

    res.status(200).json({ success: true, message: 'Document deleted successfully.' });
  } catch (err) {
    next(err);
  }
};
