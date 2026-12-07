/**
 * Global Express error handler.
 * Must be registered last — after all routes.
 */
const errorHandler = (err, req, res, next) => {
  let error = { ...err };
  error.message = err.message;
  error.statusCode = err.statusCode || 500;

  // ── Log in development ─────────────────────────────────────────────────────
  if (process.env.NODE_ENV === 'development') {
    console.error('💥 Error:', err.stack);
  }

  // ── Mongoose: Bad ObjectId ──────────────────────────────────────────────────
  if (err.name === 'CastError') {
    error.message = `Resource not found. Invalid ID: ${err.value}`;
    error.statusCode = 404;
  }

  // ── Mongoose: Duplicate Key ─────────────────────────────────────────────────
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue)[0];
    error.message = `Duplicate field value: '${err.keyValue[field]}' already exists for '${field}'.`;
    error.statusCode = 409;
  }

  // ── Mongoose: Validation Error ──────────────────────────────────────────────
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    error.message = messages.join('. ');
    error.statusCode = 422;
  }

  // ── JWT Errors ──────────────────────────────────────────────────────────────
  if (err.name === 'JsonWebTokenError') {
    error.message = 'Invalid token. Please log in again.';
    error.statusCode = 401;
  }
  if (err.name === 'TokenExpiredError') {
    error.message = 'Session expired. Please log in again.';
    error.statusCode = 401;
  }

  // ── Multer: File size error ──────────────────────────────────────────────────
  if (err.code === 'LIMIT_FILE_SIZE') {
    error.message = `File too large. Maximum allowed size is ${process.env.MAX_FILE_SIZE / 1024 / 1024}MB.`;
    error.statusCode = 413;
  }

  res.status(error.statusCode).json({
    success: false,
    message: error.message || 'Internal Server Error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

module.exports = errorHandler;
