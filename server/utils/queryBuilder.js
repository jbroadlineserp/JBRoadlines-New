/**
 * Advanced query builder for Mongoose — supports filtering, sorting,
 * field selection, pagination, and search.
 */

/**
 * Build a Mongoose query with advanced features from req.query.
 * @param {Object} reqQuery - Express req.query object
 * @param {Model}  Model    - Mongoose model
 * @returns {{ query: Query, pagination: Object }}
 */
const buildQuery = (reqQuery, Model) => {
  const queryObj = { ...reqQuery };

  // ── Fields to exclude from filter ─────────────────────────────────────────
  const excludedFields = ['page', 'sort', 'limit', 'fields', 'search', 'dateFrom', 'dateTo'];
  excludedFields.forEach((f) => delete queryObj[f]);

  // ── Advanced filtering: convert operators ──────────────────────────────────
  let queryStr = JSON.stringify(queryObj);
  queryStr = queryStr.replace(/\b(gt|gte|lt|lte|in|nin)\b/g, (match) => `$${match}`);
  const filter = JSON.parse(queryStr);

  // ── Date range filtering ──────────────────────────────────────────────────
  if (reqQuery.dateFrom || reqQuery.dateTo) {
    const mn = (Model.modelName || '').toLowerCase();
    let dateField = 'transactionDate';
    if (mn === 'trip' || mn === 'trips') dateField = 'scheduledDeparture';
    else if (mn === 'expense' || mn === 'expenses') dateField = 'expenseDate';
    else if (mn === 'invoice' || mn === 'invoices') dateField = 'invoiceDate';

    filter[dateField] = filter[dateField] || {};
    if (reqQuery.dateFrom) {
      filter[dateField].$gte = new Date(reqQuery.dateFrom);
    }
    if (reqQuery.dateTo) {
      const toDate = new Date(reqQuery.dateTo);
      toDate.setHours(23, 59, 59, 999);
      filter[dateField].$lte = toDate;
    }
  }

  // ── Text search ──────────────────────────────────────────────────────────
  if (reqQuery.search) {
    const searchRegex = new RegExp(reqQuery.search, 'i');
    const mn = (Model.modelName || '').toLowerCase();
    if (mn === 'vehicle' || mn === 'vehicles') {
      filter.$or = [
        { registrationNumber: searchRegex },
        { make: searchRegex },
        { model: searchRegex }
      ];
    } else if (mn === 'driver' || mn === 'drivers') {
      filter.$or = [
        { name: searchRegex },
        { phone: searchRegex },
        { licenseNumber: searchRegex }
      ];
    } else if (mn === 'ledgerentries' || mn === 'ledgerentry') {
      filter.$or = [
        { description: searchRegex },
        { narration: searchRegex },
        { debitAccount: searchRegex },
        { creditAccount: searchRegex },
        { referenceNumber: searchRegex }
      ];
    } else if (mn === 'customer' || mn === 'customers') {
      filter.$or = [
        { companyName: searchRegex },
        { name: searchRegex },
        { phone: searchRegex },
        { email: searchRegex }
      ];
    } else {
      filter.$or = [
        { name: searchRegex },
        { description: searchRegex },
        { title: searchRegex }
      ];
    }
  }

  let query = Model.find(filter);

  // ── Sort ─────────────────────────────────────────────────────────────────
  if (reqQuery.sort) {
    const sortBy = reqQuery.sort.split(',').join(' ');
    query = query.sort(sortBy);
  } else {
    query = query.sort('-createdAt');
  }

  // ── Field selection ───────────────────────────────────────────────────────
  if (reqQuery.fields) {
    const fields = reqQuery.fields.split(',').join(' ');
    query = query.select(fields);
  }

  // ── Pagination ────────────────────────────────────────────────────────────
  const page  = parseInt(reqQuery.page, 10)  || 1;
  const limit = parseInt(reqQuery.limit, 10) || 20;
  const skip  = (page - 1) * limit;
  query = query.skip(skip).limit(limit);

  const pagination = { page, limit, skip };

  return { query, pagination };
};

module.exports = { buildQuery };
