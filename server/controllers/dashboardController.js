const Trip = require('../models/Trip');
const Vehicle = require('../models/Vehicle');
const Driver = require('../models/Driver');
const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const Expense = require('../models/Expense');

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get ERP Dashboard summary
// @route   GET /api/v1/dashboard
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getDashboard = async (req, res, next) => {
  try {
    const now = new Date();
    let startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // If current calendar month has no trips, fallback to latest month containing trips
    const countThisMonth = await Trip.countDocuments({ scheduledDeparture: { $gte: startOfMonth } });
    if (countThisMonth === 0) {
      const [latestTrip] = await Trip.find().sort({ scheduledDeparture: -1 }).limit(1);
      if (latestTrip && (latestTrip.scheduledDeparture || latestTrip.createdAt)) {
        const lDate = new Date(latestTrip.scheduledDeparture || latestTrip.createdAt);
        if (!isNaN(lDate.getTime())) {
          startOfMonth = new Date(lDate.getFullYear(), lDate.getMonth(), 1);
        }
      }
    }

    const startOfYear = new Date(now.getFullYear(), 3, 1); // April 1 (Indian FY)
    if (startOfYear > now) startOfYear.setFullYear(now.getFullYear() - 1);

    const allVehicles = await Vehicle.find({ isActive: true });
    const totalVehicles = allVehicles.length;
    const activeVehicles = allVehicles.filter(v => ['active', 'idle', 'available'].includes(v.status)).length;
    const vehiclesInTransit = allVehicles.filter(v => ['in_transit', 'on-trip'].includes(v.status)).length;
    const vehiclesMaintenance = allVehicles.filter(v => v.status === 'maintenance').length;
    const vehiclesIdle = allVehicles.filter(v => ['idle', 'available'].includes(v.status)).length;

    const thirtyDaysAhead = Date.now() + 30 * 86400000;
    const docKeys = [
      'rc', 'insurance', 'fitness', 'pollution', 'permit',
      'nationalPermit', 'statePermit', 'roadTax', 'lifetimeTax',
      'cll', 'loanClosing', 'cylinderInsurance', 'speedGovernor', 'absCertificate'
    ];
    const expiringDocs = allVehicles.filter(v => {
      if (!v.documents) return false;
      return docKeys.some(type => {
        const exp = v.documents[type]?.expiryDate;
        if (!exp) return false;
        const expTime = new Date(exp).getTime();
        return !isNaN(expTime) && expTime <= thirtyDaysAhead;
      });
    }).length;

    const [
      // ── Trips ─────────────────────────────────────────────────────────────
      tripsThisMonth,
      tripsInTransit,
      tripsCompleted,
      // ── Financials ────────────────────────────────────────────────────────
      revenueThisMonth,
      expensesThisMonth,
      outstandingInvoices,
      // ── Entities ──────────────────────────────────────────────────────────
      totalDrivers,
      totalCustomers,
      // ── Monthly Revenue Chart (last 6 months) ───────────────────────────────
      monthlyRevenue,
      // ── Top 5 Customers (by trip freight revenue) ──────────────────────────
      topCustomers,
      // ── Recent Trips ───────────────────────────────────────────────────────
      recentTrips,
      // ── Vehicle Status Breakdown ───────────────────────────────────────────
      vehicleStatusBreakdown,
      // ── Plant Wise Fleet & Loading Amount ──────────────────────────────────
      plantWiseFleet,
    ] = await Promise.all([
      Trip.countDocuments({ scheduledDeparture: { $gte: startOfMonth } }),
      Trip.countDocuments({ status: 'in_transit' }),
      Trip.countDocuments({ status: 'completed', actualArrival: { $gte: startOfMonth } }),

      // Revenue from completed trips this month (freight amounts)
      Trip.aggregate([
        { $match: { status: 'completed', scheduledDeparture: { $gte: startOfMonth } } },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$freight.amount', 0] } } } },
      ]),

      Expense.aggregate([
        { $match: { expenseDate: { $gte: startOfMonth } } },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$totalAmount', '$amount'] } } } },
      ]),

      Invoice.aggregate([
        { $match: { status: { $in: ['sent', 'partially_paid', 'overdue'] } } },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$balanceDue', 0] } }, count: { $sum: 1 } } },
      ]),

      Driver.countDocuments({ isActive: true }),
      Customer.countDocuments({ isActive: true }),

      // Monthly Revenue Chart (last 6 months)
      Trip.aggregate([
        {
          $match: {
            scheduledDeparture: { $gte: new Date(now.getFullYear(), now.getMonth() - 5, 1) },
            status: 'completed',
          },
        },
        {
          $group: {
            _id: { year: { $year: '$scheduledDeparture' }, month: { $month: '$scheduledDeparture' } },
            revenue: { $sum: { $ifNull: ['$freight.amount', 0] } },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
      ]),

      // Top 5 Customers (by trip freight revenue)
      Trip.aggregate([
        {
          $match: {
            status: { $in: ['completed', 'in_transit', 'unloading'] },
            customer: { $exists: true, $ne: null },
          },
        },
        {
          $group: {
            _id: '$customer',
            totalRevenue: { $sum: { $ifNull: ['$freight.amount', 0] } },
            tripCount: { $sum: 1 },
          },
        },
        { $sort: { totalRevenue: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: 'customers',
            localField: '_id',
            foreignField: '_id',
            as: 'customer',
          },
        },
        { $unwind: { path: '$customer', preserveNullAndEmptyArrays: false } },
        {
          $project: {
            _id: 1,
            totalRevenue: 1,
            tripCount: 1,
            invoiceCount: '$tripCount',
            'customer.companyName': 1,
            'customer.category': 1,
          },
        },
      ]),

      // Recent Trips
      Trip.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('vehicle', 'registrationNumber')
        .populate('driver', 'name')
        .populate('customer', 'companyName')
        .select('tripNumber origin destination status scheduledDeparture freight.amount'),

      // Vehicle Status Breakdown
      Vehicle.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),

      // Plant Wise Fleet & Loading Amount
      Trip.aggregate([
        {
          $match: {
            status: { $in: ['scheduled', 'loading', 'in_transit', 'unloading'] },
            pickupPlant: { $exists: true, $nin: [null, ''] },
          },
        },
        {
          $group: {
            _id: '$pickupPlant',
            plantId: { $first: '$pickupPlantId' },
            tripCount: { $sum: 1 },
            loadingAmount: { $sum: { $ifNull: ['$freight.amount', 0] } },
            vehicles: { $addToSet: '$vehicle' },
          },
        },
        {
          $project: {
            _id: 0,
            plant: '$_id',
            plantId: 1,
            tripCount: 1,
            loadingAmount: 1,
            vehicleCount: { $size: '$vehicles' },
          },
        },
        { $sort: { loadingAmount: -1 } },
      ]),
    ]);

    res.status(200).json({
      success: true,
      data: {
        fleet: {
          total: totalVehicles,
          active: activeVehicles,
          inTransit: vehiclesInTransit,
          maintenance: vehiclesMaintenance,
          idle: vehiclesIdle,
          statusBreakdown: vehicleStatusBreakdown,
        },
        trips: { thisMonth: tripsThisMonth, inTransit: tripsInTransit, completed: tripsCompleted },
        finance: {
          revenueThisMonth: revenueThisMonth[0]?.total || 0,
          expensesThisMonth: expensesThisMonth[0]?.total || 0,
          netProfitThisMonth: (revenueThisMonth[0]?.total || 0) - (expensesThisMonth[0]?.total || 0),
          outstandingAmount: outstandingInvoices[0]?.total || 0,
          outstandingCount: outstandingInvoices[0]?.count || 0,
        },
        entities: { drivers: totalDrivers, customers: totalCustomers },
        alerts: { expiringDocuments: expiringDocs },
        charts: { monthlyRevenue },
        topCustomers,
        recentTrips,
        plantWiseFleet,
      },
    });
  } catch (err) {
    next(err);
  }
};

