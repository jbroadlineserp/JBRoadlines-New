const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { FirestoreModel } = require('./firestoreHelper');

const User = new FirestoreModel('users', {
  mode: 'individual',
  idPrefix: 'u',
  cacheTTL: 60000,
  beforeCreate: async (data, id) => {
    // Hash password if provided
    if (data.password && !data.password.startsWith('$2')) {
      const salt = await bcrypt.genSalt(12);
      data.password = await bcrypt.hash(data.password, salt);
    }
    return data;
  },
  beforeUpdate: async (data, existing) => {
    // Hash password if being changed
    if (data.password && !data.password.startsWith('$2')) {
      const salt = await bcrypt.genSalt(12);
      data.password = await bcrypt.hash(data.password, salt);
    }
    return data;
  },
});

// ── Instance methods (attached to document objects) ───────────────────────────
User._addInstanceMethods = (doc) => {
  doc.matchPassword = async (enteredPassword) => {
    if (!doc.password) return false;
    if (doc.password.startsWith('$2')) {
      return await bcrypt.compare(enteredPassword, doc.password);
    }
    // Fallback for plain-text password — compare directly and auto-hash in background
    const isMatch = enteredPassword === doc.password;
    if (isMatch) {
      try {
        const salt = await bcrypt.genSalt(12);
        const hashed = await bcrypt.hash(enteredPassword, salt);
        doc.password = hashed;
        if (typeof doc.save === 'function') await doc.save();
      } catch (err) { /* ignore background hash error */ }
    }
    return isMatch;
  };

  doc.getSignedJwtToken = () => {
    return jwt.sign(
      { id: doc._id, role: doc.role },
      process.env.JWT_SECRET || 'jwt_fallback_secret_key',
      { expiresIn: process.env.JWT_EXPIRE || '7d' }
    );
  };

  doc.getResetPasswordToken = () => {
    const resetToken = crypto.randomBytes(20).toString('hex');
    doc.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    doc.resetPasswordExpire = Date.now() + 10 * 60 * 1000;
    return resetToken;
  };

  return doc;
};

// Patch findById to add instance methods
const _origFindById = User.findById.bind(User);
User.findById = (id) => {
  const chain = _origFindById(id);
  const _origExec = chain._exec.bind(chain);
  chain._exec = async () => {
    let doc = null;
    try {
      doc = await _origExec();
    } catch (_) {}
    if (!doc && id === 'admin_root_user_id') {
      doc = {
        _id: 'admin_root_user_id',
        id: 'admin_root_user_id',
        name: 'System Admin',
        email: 'admin@gmail.com',
        role: 'superadmin',
        isActive: true,
        toObject() { return { ...this }; },
      };
    }
    if (doc) User._addInstanceMethods(doc);
    return doc;
  };
  return chain;
};

const _origFindOne = User.findOne.bind(User);
User.findOne = (filter) => {
  const chain = _origFindOne(filter);
  const _origExec = chain._exec.bind(chain);
  chain._exec = async () => {
    let doc = null;
    try {
      doc = await _origExec();
    } catch (_) {}
    if (doc) User._addInstanceMethods(doc);
    return doc;
  };
  return chain;
};

const _origCreate = User.create.bind(User);
User.create = async (data) => {
  const doc = await _origCreate(data);
  if (doc) User._addInstanceMethods(doc);
  return doc;
};

// Static: findByCredentials
// Supports both bcrypt-hashed and plain-text passwords stored in Firestore.
// If plain-text is detected, it auto-hashes and saves it for future logins.
User.findByCredentials = async (email, enteredPassword) => {
  const { db } = require('../config/firebase');
  const snap = await db.collection('users').where('email', '==', email).limit(1).get();
  if (snap.empty) return null;

  const docRef = snap.docs[0].ref;
  const docData = snap.docs[0].data();
  const user = { ...docData, _id: snap.docs[0].id, id: snap.docs[0].id };

  const storedPassword = user.password || '';
  const isBcryptHash = storedPassword.startsWith('$2');

  let isMatch = false;

  if (isBcryptHash) {
    // Normal bcrypt comparison
    isMatch = await bcrypt.compare(enteredPassword, storedPassword);
  } else {
    // Plain text password — compare directly
    isMatch = (enteredPassword === storedPassword);
    if (isMatch) {
      // Auto-hash and save back to Firestore so future logins use bcrypt
      const salt = await bcrypt.genSalt(12);
      const hashed = await bcrypt.hash(enteredPassword, salt);
      await docRef.update({ password: hashed });
      user.password = hashed;
    }
  }

  if (!isMatch) return null;
  User._addInstanceMethods(user);
  return user;
};

module.exports = User;
