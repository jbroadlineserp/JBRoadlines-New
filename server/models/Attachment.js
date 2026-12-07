const { bucket } = require('../config/firebase');

/**
 * Attachment compatibility helper for Firebase Storage.
 * Replaces the old MongoDB binary Buffer model.
 */
class Attachment {
  static async findOne({ filename }) {
    try {
      let file = bucket.file(filename);
      let [exists] = await file.exists();

      // Fallback: check inside "attachments/" folder (used for old migrated MongoDB files)
      if (!exists && filename.includes('/')) {
        const baseName = filename.split('/').pop();
        file = bucket.file(`attachments/${baseName}`);
        [exists] = await file.exists();
      }

      if (!exists) return null;
      const [metadata] = await file.getMetadata();
      const [buffer] = await file.download();
      return {
        filename,
        originalname: metadata.metadata?.originalname || filename,
        mimetype: metadata.contentType || 'application/octet-stream',
        data: buffer,
        size: metadata.size,
      };
    } catch (err) {
      return null;
    }
  }

  static async create({ filename, originalname, mimetype, data, size }) {
    const file = bucket.file(filename);
    await file.save(data, {
      metadata: {
        contentType: mimetype,
        metadata: { originalname },
      },
    });
    return { filename, originalname, mimetype, size };
  }
}

module.exports = Attachment;
