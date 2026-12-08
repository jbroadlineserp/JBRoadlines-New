const express = require('express');
const dotenv = require('dotenv');
const morgan = require('morgan');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
// mongoSanitize removed for Firebase
const rateLimit = require('express-rate-limit');
const hpp = require('hpp');
const path = require('path');
const colors = require('colors');

// ── Load Environment Variables ──────────────────────────────────────────────
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

// ── DB Connection ────────────────────────────────────────────────────────────
const connectDB = require('./config/db');
connectDB();

const ensureDbConnected = (req, res, next) => {
  next();
};

// ── Route Imports ────────────────────────────────────────────────────────────
const authRoutes       = require('./routes/authRoutes');
const userRoutes       = require('./routes/userRoutes');
const vehicleRoutes    = require('./routes/vehicleRoutes');
const driverRoutes     = require('./routes/driverRoutes');
const tripRoutes       = require('./routes/tripRoutes');
const customerRoutes   = require('./routes/customerRoutes');
const financeRoutes    = require('./routes/financeRoutes');
const invoiceRoutes    = require('./routes/invoiceRoutes');
const expenseRoutes    = require('./routes/expenseRoutes');
const dashboardRoutes  = require('./routes/dashboardRoutes');
const uploadRoutes     = require('./routes/uploadRoutes');
const plantRoutes      = require('./routes/plantRoutes');
const freightMasterRoutes = require('./routes/freightMasterRoutes');
const driverLedgerRoutes   = require('./routes/driverLedgerRoutes');
const vehicleMaintenanceRoutes = require('./routes/vehicleMaintenanceRoutes');
const driverAttendanceRoutes = require('./routes/driverAttendanceRoutes');
const enquiryRoutes = require('./routes/enquiryRoutes');
const plantDocumentRoutes = require('./routes/plantDocumentRoutes');
const ccLedgerRoutes = require('./routes/ccLedgerRoutes');
const mileageRoutes  = require('./routes/mileageRoutes');

// ── Error Handler ────────────────────────────────────────────────────────────
const errorHandler = require('./middleware/errorHandler');

// ── App Init ─────────────────────────────────────────────────────────────────
const app = express();
app.set('trust proxy', 1);

// ── CORS ──────────────────────────────────────────────────────────────────────
const defaultClientOrigin = process.env.CLIENT_URL || 'http://localhost:5173';
const allowedProductionOrigins = [
  defaultClientOrigin,
  'https://jbroadlines.vercel.app',
  'https://jbroadlines.onrender.com',
];
const devLanOriginPattern =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/;

app.use(
  cors({
    origin(origin, callback) {
      // Allow requests with no origin (same-origin, curl, mobile apps)
      if (!origin) return callback(null, true);
      // Allow configured production origins
      if (allowedProductionOrigins.includes(origin)) return callback(null, true);
      // Allow Vercel preview/production deployments
      if (origin.endsWith('.vercel.app')) return callback(null, true);
      // In development, allow LAN / localhost origins
      if (process.env.NODE_ENV !== 'production' && devLanOriginPattern.test(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS policy blocked origin: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ── Security: HTTP Headers ────────────────────────────────────────────────────
app.use(
  helmet({
    crossOriginResourcePolicy: false,
  })
);

// ── Rate Limiting ─────────────────────────────────────────────────────────────
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // 1000 requests per 15 min per IP
  message: { success: false, message: 'Too many requests from this IP, please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// Stricter limiter for auth endpoints (prevent brute-force)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30, // 30 auth attempts per 15 min per IP
  message: { success: false, message: 'Too many login attempts. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/v1/auth/', authLimiter);

// ── Body Parsers ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// ── Prevent HPP ──────────────────────────────────────────────
app.use(hpp());

// ── Logger ────────────────────────────────────────────────────────────────────
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else {
  app.use(morgan('combined'));
}

// ── Static Files (Uploads & Images) ───────────────────────────────────────────
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/images', express.static(path.join(__dirname, '..', 'Images')));

// Fallback to database for uploads (supports serverless platforms like Vercel)
const Attachment = require('./models/Attachment');
app.get('/uploads/*', async (req, res, next) => {
  try {
    const filename = req.params[0];
    const attachment = await Attachment.findOne({ filename });
    if (!attachment) {
      return res.status(404).json({ success: false, message: 'File not found.' });
    }
    res.set('Content-Type', attachment.mimetype);
    res.set('Content-Disposition', `inline; filename="${attachment.originalname}"`);
    res.send(attachment.data);
  } catch (err) {
    next(err);
  }
});

// ── Health Check ──────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'JB Roadlines ERP API is running 🚛',
    environment: process.env.NODE_ENV,
    version: '20260803_2333',
    timestamp: new Date().toISOString(),
  });
});

// ── Root Route (API health — moved to /api/health) ──────────────────────────
// The SPA catch-all below now serves index.html for '/'

// ── URL Normalization: Route alias for typo /api/v/ -> /api/v1/ ───────────────
app.use((req, res, next) => {
  if (req.url && req.url.startsWith('/api/v/')) {
    req.url = req.url.replace(/^\/api\/v\//, '/api/v1/');
  } else if (req.url === '/api/v') {
    req.url = '/api/v1';
  }
  next();
});

// ── Mount Routers ─────────────────────────────────────────────────────────────
// Ensure DB is connected before any API request (critical for Vercel serverless)
app.use('/api/v1', ensureDbConnected);
app.use('/api/v1/auth',      authRoutes);
app.use('/api/v1/users',     userRoutes);
app.use('/api/v1/vehicles',  vehicleRoutes);
app.use('/api/v1/drivers',   driverRoutes);
app.use('/api/v1/trips',     tripRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/finance',   financeRoutes);
app.use('/api/v1/invoices',  invoiceRoutes);
app.use('/api/v1/expenses',  expenseRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/upload',    uploadRoutes);
app.use('/api/v1/plants',    plantRoutes);
app.use('/api/v1/freight-master', freightMasterRoutes);
app.use('/api/v1/drivers-ledger',  driverLedgerRoutes);
app.use('/api/v1/vehicle-maintenance', vehicleMaintenanceRoutes);
app.use('/api/v1/driver-attendance', driverAttendanceRoutes);
app.use('/api/v1/enquiries',         enquiryRoutes);
app.use('/api/v1/plant-documents',   plantDocumentRoutes);
app.use('/api/v1/cc-ledger',         ccLedgerRoutes);
app.use('/api/v1/mileage',           mileageRoutes);

// ── Admin: Migration & Visibility Trigger ─────────────────────────────────────
app.get('/api/v1/admin/make-files-public', async (req, res, next) => {
  try {
    const { db, bucket } = require('./config/firebase');
    const BUCKET_NAME = process.env.FIREBASE_STORAGE_BUCKET || 'jb-roadlines.firebasestorage.app';
    const BASE_URL = `https://storage.googleapis.com/${BUCKET_NAME}`;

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

    function convertUrl(url) {
      if (!url || typeof url !== 'string') return null;
      if (url.startsWith('https://storage.googleapis.com/') || url.startsWith('https://firebasestorage.googleapis.com/')) return url;
      if (url.startsWith('/uploads/')) {
        const storagePath = url.replace('/uploads/', '');
        return `${BASE_URL}/${storagePath}`;
      }
      return null;
    }

    // 1. Make all storage files public
    const [files] = await bucket.getFiles();
    let storageCount = 0;
    for (const file of files) {
      try {
        await file.makePublic();
        storageCount++;
      } catch (err) {
        console.warn(`Could not make public: ${file.name} - ${err.message}`);
      }
    }

    // 2. Update Firestore URLs
    const reports = [];
    for (const { collection, urlFields } of COLLECTIONS_WITH_URLS) {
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
            updates[field] = newUrl;
            hasUpdate = true;
          }
        }

        if (hasUpdate) {
          await docSnap.ref.update(updates);
          updatedCount++;
        }
      }
      reports.push({ collection, updatedDocs: updatedCount });
    }

    res.status(200).json({
      success: true,
      message: 'Migration completed successfully!',
      filesMadePublic: `${storageCount}/${files.length}`,
      firestoreReports: reports,
    });
  } catch (err) {
    next(err);
  }
});

// ── Serve Client Static Files (Production) ──────────────────────────────────
const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientDistPath));

// ── SPA Catch-All: serve index.html for non-API routes ──────────────────────
app.get('*', (req, res, next) => {
  // Skip API routes, uploads, and health check
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
    return next();
  }
  res.sendFile(path.join(clientDistPath, 'index.html'));
});

// ── 404 Handler (API routes only) ───────────────────────────────────────────
app.use('/api/*', (req, res, next) => {
  const error = new Error(`Route not found: ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
});

// ── Global Error Handler ──────────────────────────────────────────────────────
app.use(errorHandler);

// ── Start Server ──────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
let server;
if (process.env.VERCEL !== '1') {
  server = app.listen(PORT, () => {
    console.log(
      `\n🚛  JB Roadlines ERP Server`.green.bold +
      ` running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`.cyan
    );
    console.log(`   API Base: http://localhost:${PORT}/api/v1`.cyan);
    console.log(`   Health:   http://localhost:${PORT}/api/health`.cyan);
  });
}

// ── Handle Unhandled Promise Rejections ───────────────────────────────────────
process.on('unhandledRejection', (err) => {
  console.error(`\n[UnhandledRejection] ${err.message}`.red.bold);
  if (err.stack) console.error(err.stack.red);
  // Close server gracefully before exiting
  if (server) {
    server.close(() => {
      console.error('Server closed due to unhandled rejection.'.yellow);
      process.exit(1);
    });
  } else {
    process.exit(1);
  }
  // Force exit after 10 seconds if graceful shutdown hangs
  setTimeout(() => process.exit(1), 10000);
});

// ── Handle Uncaught Exceptions ────────────────────────────────────────────────
process.on('uncaughtException', (err) => {
  console.error(`\n[UncaughtException] ${err.message}`.red.bold);
  if (err.stack) console.error(err.stack.red);
  process.exit(1);
});

// ── Graceful Shutdown on SIGTERM ──────────────────────────────────────────────
process.on('SIGTERM', () => {
  console.log('\n🛑  SIGTERM received. Shutting down gracefully...'.yellow);
  const shutdown = () => {
    console.log('✅  App shutdown complete.'.green);
    process.exit(0);
  };

  if (server) {
    server.close(() => {
      console.log('✅  HTTP server closed.'.green);
      shutdown();
    });
  } else {
    shutdown();
  }
  // Force shutdown after 10 seconds
  setTimeout(() => {
    console.error('❌  Forced shutdown after timeout.'.red);
    process.exit(1);
  }, 10000);
});

module.exports = app;
