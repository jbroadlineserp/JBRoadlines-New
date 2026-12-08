const Trip = require('../models/Trip');
const Vehicle = require('../models/Vehicle');
const Driver = require('../models/Driver');
const Customer = require('../models/Customer');
const { getSummaryDoc, refreshDashboardSummary } = require('../utils/summaryManager');

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get ERP Dashboard summary (reads systemSummaries/* + 1 vehicle shard)
// @route   GET /api/v1/dashboard
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getDashboard = async (req, res, next) => {
  try {
    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let [dashboardDoc, activeTripsDoc, outstandingDoc, allVehicles] = await Promise.all([
      getSummaryDoc('dashboard', null),
      getSummaryDoc('activeTrips', { trips: {} }),
      getSummaryDoc('outstandingInvoices', { totalOutstanding: 0, count: 0, invoices: {} }),
      Vehicle.find({ isActive: true }),
    ]);

    if (!dashboardDoc || !dashboardDoc.fleet) {
      dashboardDoc = (await refreshDashboardSummary()) || {
        fleet: { total: 0, active: 0, inTransit: 0, maintenance: 0, idle: 0, statusBreakdown: {} },
        entities: { drivers: 0, customers: 0 },
        monthlyMetrics: {},
        topCustomers: {},
        plantWiseActive: {},
        recentTripIds: [],
      };
    }

    // Live 30-day document expiry count from the single vehicle shard (never goes stale)
    const thirtyDaysAhead = Date.now() + 30 * 86400000;
    const docKeys = [
      'rc', 'insurance', 'fitness', 'pollution', 'permit',
      'nationalPermit', 'statePermit', 'roadTax', 'lifetimeTax',
      'cll', 'loanClosing', 'cylinderInsurance', 'speedGovernor', 'absCertificate',
    ];
    const expiringDocs = allVehicles.filter((v) => {
      if (!v.documents) return false;
      return docKeys.some((type) => {
        const exp = v.documents[type]?.expiryDate;
        if (!exp) return false;
        const expTime = new Date(exp).getTime();
        return !isNaN(expTime) && expTime <= thirtyDaysAhead;
      });
    }).length;

    const monthlyMetrics = dashboardDoc.monthlyMetrics || {};
    const availableMonths = Object.keys(monthlyMetrics).sort();
    const activeMonthKey = monthlyMetrics[currentMonthKey]
      ? currentMonthKey
      : (availableMonths[availableMonths.length - 1] || currentMonthKey);

    const activeMonthStats = monthlyMetrics[activeMonthKey] || {
      tripCount: 0,
      completedCount: 0,
      revenue: 0,
      expenses: 0,
    };

    const activeTripsList = Object.values(activeTripsDoc.trips || {});
    const tripsInTransit = activeTripsList.filter((t) => t.status === 'in_transit').length;

    // Build last 6 months chart from dashboardDoc.monthlyMetrics (0 extra DB reads!)
    const monthlyRevenue = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth() + 1;
      const mk = `${y}-${String(m).padStart(2, '0')}`;
      const mData = monthlyMetrics[mk];
      if (mData) {
        monthlyRevenue.push({
          _id: { year: y, month: m },
          revenue: Number(mData.revenue) || 0,
          count: Number(mData.completedCount || mData.tripCount) || 0,
        });
      }
    }

    // Top 5 customers from dashboardDoc.topCustomers (0 extra DB reads!)
    const topCustomers = Object.entries(dashboardDoc.topCustomers || {})
      .map(([_id, c]) => ({
        _id,
        totalRevenue: Number(c.totalRevenue) || 0,
        tripCount: Number(c.tripCount) || 0,
        invoiceCount: Number(c.tripCount) || 0,
        customer: {
          companyName: c.companyName || 'Customer',
          category: c.category || 'regular',
        },
      }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue)
      .slice(0, 5);

    // Recent 5 trips (reads only the newest month chunk)
    const recentTripsRaw = await Trip.find()
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('vehicle', 'registrationNumber')
      .populate('driver', 'name')
      .populate('customer', 'companyName')
      .select('tripNumber origin destination status scheduledDeparture freight.amount');

    // Vehicle status breakdown from live shard
    const statusMap = {};
    let activeCount = 0;
    let inTransitCount = 0;
    let maintenanceCount = 0;
    let idleCount = 0;
    for (const v of allVehicles) {
      const st = v.status || 'available';
      statusMap[st] = (statusMap[st] || 0) + 1;
      if (['active', 'idle', 'available'].includes(st)) activeCount++;
      if (['in_transit', 'on-trip'].includes(st)) inTransitCount++;
      if (st === 'maintenance') maintenanceCount++;
      if (['idle', 'available'].includes(st)) idleCount++;
    }
    const vehicleStatusBreakdown = Object.entries(statusMap).map(([_id, count]) => ({ _id, count }));

    // Plant-wise active fleet from systemSummaries/activeTrips
    const plantMap = {};
    for (const t of activeTripsList) {
      if (!t.pickupPlant) continue;
      if (!plantMap[t.pickupPlant]) {
        plantMap[t.pickupPlant] = {
          plant: t.pickupPlant,
          plantId: t.pickupPlantId || null,
          tripCount: 0,
          loadingAmount: 0,
          vehicles: new Set(),
        };
      }
      plantMap[t.pickupPlant].tripCount += 1;
      plantMap[t.pickupPlant].loadingAmount += Number(t.freightAmount) || 0;
      if (t.vehicle) plantMap[t.pickupPlant].vehicles.add(t.vehicle);
    }
    const plantWiseFleet = Object.values(plantMap)
      .map((p) => ({
        plant: p.plant,
        plantId: p.plantId,
        tripCount: p.tripCount,
        loadingAmount: p.loadingAmount,
        vehicleCount: p.vehicles.size,
      }))
      .sort((a, b) => b.loadingAmount - a.loadingAmount);

    const revMonth = Number(activeMonthStats.revenue) || 0;
    const expMonth = Number(activeMonthStats.expenses) || 0;

    res.status(200).json({
      success: true,
      data: {
        fleet: {
          total: allVehicles.length,
          active: activeCount,
          inTransit: inTransitCount,
          maintenance: maintenanceCount,
          idle: idleCount,
          statusBreakdown: vehicleStatusBreakdown,
        },
        trips: {
          thisMonth: Number(activeMonthStats.tripCount) || 0,
          inTransit: tripsInTransit,
          completed: Number(activeMonthStats.completedCount) || 0,
        },
        finance: {
          revenueThisMonth: revMonth,
          expensesThisMonth: expMonth,
          netProfitThisMonth: revMonth - expMonth,
          outstandingAmount: Number(outstandingDoc.totalOutstanding) || 0,
          outstandingCount: Number(outstandingDoc.count) || 0,
        },
        entities: {
          drivers: Number(dashboardDoc.entities?.drivers) || (await Driver.countDocuments()),
          customers: Number(dashboardDoc.entities?.customers) || (await Customer.countDocuments()),
        },
        alerts: { expiringDocuments: expiringDocs },
        charts: { monthlyRevenue },
        topCustomers,
        recentTrips: recentTripsRaw,
        plantWiseFleet,
      },
    });
  } catch (err) {
    next(err);
  }
};
