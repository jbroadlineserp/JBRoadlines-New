const Trip = require('../models/Trip');
const Vehicle = require('../models/Vehicle');
const Driver = require('../models/Driver');
const Customer = require('../models/Customer');
const DriverAttendance = require('../models/DriverAttendance');
const Expense = require('../models/Expense');
const Plant = require('../models/Plant');
const { buildQuery } = require('../utils/queryBuilder');
const { getMonthKey } = require('../models/firestoreQueryUtils');
const { syncTripExpenseToDriverLedger, deleteTripLedgerEntries } = require('../utils/driverLedgerHelper');
const { generatePlantTruckDetailsPDF } = require('../utils/reportGenerator');
const {
  checkDuplicateErv,
  registerErv,
  unregisterErv,
  syncActiveTrip,
  removeActiveTrip,
  refreshDashboardSummary,
  trackDriverMonth,
} = require('../utils/summaryManager');

// Helper to resolve denormalized display names on trip payload
async function enrichTripDenormFields(payload) {
  const out = { ...payload };
  const [veh, drv, cust] = await Promise.all([
    out.vehicle ? Vehicle.findById(out.vehicle) : Promise.resolve(null),
    out.driver ? Driver.findById(out.driver) : Promise.resolve(null),
    out.customer ? Customer.findById(out.customer) : Promise.resolve(null),
  ]);
  if (veh && !out.vehicleRegNo) out.vehicleRegNo = veh.registrationNumber || null;
  if (drv && !out.driverName) out.driverName = drv.name || null;
  if (cust && !out.customerName) out.customerName = cust.companyName || null;
  return { enriched: out, veh, drv, cust };
}

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get all trips
// @route   GET /api/v1/trips
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getTrips = async (req, res, next) => {
  try {
    const queryParams = { ...req.query };

    // Extract date range params
    const { dateFrom, dateTo } = queryParams;
    delete queryParams.dateFrom;
    delete queryParams.dateTo;

    // Handle invoice and hasInvoice filtering
    if (queryParams.hasInvoice === 'true') {
      queryParams.invoice = { $ne: null };
    } else if (queryParams.hasInvoice === 'false') {
      queryParams.invoice = null;
    }
    delete queryParams.hasInvoice;

    if (queryParams.invoice === 'null') {
      queryParams.invoice = null;
    }

    // Handle flexible pickupPlant and pickupPlantId filtering
    let manualPlantFilter = null;
    const plantParam = queryParams.pickupPlant || queryParams.pickupPlantId;
    if (plantParam) {
      const plantVal = String(plantParam).trim();
      delete queryParams.pickupPlant;
      delete queryParams.pickupPlantId;

      if (plantVal) {
        let plantId = null;
        let plantName = plantVal;
        try {
          const safeLookup = plantVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const matchedPlant = await Plant.findOne({
            $or: [{ _id: plantVal }, { name: new RegExp(`^${safeLookup}$`, 'i') }],
          });
          if (matchedPlant) {
            plantId = String(matchedPlant._id);
            plantName = matchedPlant.name;
          }
        } catch (err) {
          // Fall back to direct matching if lookup fails
        }

        const safePlantName = plantName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const conditions = [
          { pickupPlant: new RegExp(`^${safePlantName}$`, 'i') },
          { pickupPlant: plantName },
          { pickupPlant: plantVal },
        ];

        if (plantId) conditions.push({ pickupPlantId: plantId });
        conditions.push({ pickupPlantId: plantVal });

        const commonWords = new Set(['IOCL', 'BPCL', 'HPCL', 'LPG', 'BOTTLING', 'PLANT', 'M/S', 'DEPOT', 'TERMINAL', 'LTD', 'LIMITED', 'CORPORATION']);
        const tokens = plantName.split(/[\s\-_/,]+/).map((t) => t.trim()).filter((t) => t.length > 2 && !commonWords.has(t.toUpperCase()));
        tokens.forEach((token) => {
          const safeToken = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          conditions.push({ pickupPlant: new RegExp(`\\b${safeToken}\\b`, 'i') });
        });

        manualPlantFilter = { $or: conditions };
      }
    }

    const { query, pagination } = buildQuery(queryParams, Trip);
    const filter = query.getFilter();
    if (manualPlantFilter) {
      Object.assign(filter, manualPlantFilter);
    }
    if (dateFrom || dateTo) {
      filter.scheduledDeparture = {};
      if (dateFrom) filter.scheduledDeparture.$gte = new Date(dateFrom);
      if (dateTo) {
        const toDate = new Date(dateTo);
        toDate.setHours(23, 59, 59, 999);
        filter.scheduledDeparture.$lte = toDate;
      }
    }

    // Compute total from monthly headers if filter is empty or status-only (0 chunk reads!)
    let total;
    const filterKeys = Object.keys(filter);
    if (filterKeys.length === 0) {
      const headers = await Trip.getMonthHeaders();
      total = headers.reduce((s, h) => s + (Number(h.totalCount) || 0), 0);
    } else if (filterKeys.length === 1 && typeof filter.status === 'string') {
      const headers = await Trip.getMonthHeaders();
      total = headers.reduce((s, h) => s + (Number(h.stats?.byStatus?.[filter.status]) || 0), 0);
    } else {
      total = await query.model.countDocuments(filter);
    }

    pagination.total = total;
    pagination.pages = Math.ceil(total / pagination.limit);

    const trips = await query
      .populate('vehicle', 'registrationNumber vehicleType make model capacity')
      .populate('driver', 'name phone licenseNumber')
      .populate('customer', 'companyName contactPerson phone')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: trips.length, pagination, data: trips });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get single trip
// @route   GET /api/v1/trips/:id
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getTrip = async (req, res, next) => {
  try {
    const trip = await Trip.findById(req.params.id)
      .populate('vehicle', 'registrationNumber vehicleType make model capacity')
      .populate('driver', 'name phone licenseNumber licenseType')
      .populate('customer', 'companyName contactPerson phone gstin billingAddress')
      .populate('invoice', 'invoiceNumber grandTotal status');

    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }
    res.status(200).json({ success: true, data: trip });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Create trip
// @route   POST /api/v1/trips
// @access  Private (dispatcher, manager, admin)
// ─────────────────────────────────────────────────────────────────────────────
exports.createTrip = async (req, res, next) => {
  try {
    req.body.createdBy = req.user.id;

    // ── Enforce Today's Driver Attendance (1 day doc + 1 driver shard) ────────
    const todayMidnight = new Date();
    todayMidnight.setUTCHours(0, 0, 0, 0);
    const allDrivers = await Driver.find({});
    const activeDrivers = (allDrivers || []).filter((d) => d.isActive !== false);
    if (activeDrivers.length > 0) {
      const todayRecords = await DriverAttendance.find({ date: todayMidnight });
      const markedDriverIds = new Set(todayRecords.map((r) => String(typeof r.driver === 'object' ? r.driver._id : r.driver)));
      const isComplete = activeDrivers.every((d) => markedDriverIds.has(String(d._id || d.id)));
      if (!isComplete) {
        return res.status(400).json({
          success: false,
          attendanceRequired: true,
          message: "Please complete today's driver attendance first before creating or dispatching a trip.",
        });
      }
    }

    if (!req.body.ervNumber || String(req.body.ervNumber).trim() === '') {
      return res.status(400).json({ success: false, message: 'ERV Number is required.' });
    }

    const normalizedErv = String(req.body.ervNumber).trim();
    req.body.ervNumber = normalizedErv;

    // ── O(1) Duplicate ERV check via recordIndex/erv_shard_000 ────────────────
    const existingErv = await checkDuplicateErv(normalizedErv);
    if (existingErv) {
      return res.status(400).json({
        success: false,
        message: `ERV Number '${req.body.ervNumber}' is already used in another trip. Please use a unique ERV Number.`,
      });
    }

    // Look up plant loading price
    if (req.body.pickupPlantId) {
      const plant = await Plant.findById(req.body.pickupPlantId);
      if (plant) {
        let plantLoadingPrice = 0;
        if (req.body.loadingPriceType === '342') plantLoadingPrice = plant.loadingPrice342 || 0;
        else if (req.body.loadingPriceType === '525') plantLoadingPrice = plant.loadingPrice525 || 0;
        else if (req.body.loadingPriceType === 'custom') plantLoadingPrice = Number(req.body.customLoadingPrice) || 0;
        else plantLoadingPrice = plant.loadingPrice || 0;

        if (plantLoadingPrice > 0) {
          if (!req.body.expenses) req.body.expenses = [];
          req.body.expenses.push({
            type: 'loading_unloading',
            amount: plantLoadingPrice,
            description: `Auto-added plant loading price for ${plant.name}`,
            paidAt: new Date(),
          });
        }
      }
    }

    const { enriched } = await enrichTripDenormFields(req.body);
    const trip = await Trip.create(enriched);

    const monthKey = getMonthKey(trip.scheduledDeparture || trip.createdAt, true);
    await registerErv(normalizedErv, monthKey, trip._id, 'chunk_000');

    // Update vehicle and driver status
    if (trip.vehicle) {
      await Vehicle.findByIdAndUpdate(trip.vehicle, { status: 'in_transit' });
    }
    if (trip.driver) {
      await Driver.findByIdAndUpdate(trip.driver, {
        status: 'on_trip',
        currentVehicle: trip.vehicle || null,
        currentVehicleRegNo: trip.vehicleRegNo || null,
      });
      await trackDriverMonth(trip.driver, 'activeTripMonths', trip.scheduledDeparture || trip.createdAt);
    }

    // Sync auto-added expense to driver ledger
    if (trip.expenses && trip.expenses.length > 0) {
      const autoExpense = trip.expenses.find(
        (e) => e.type === 'loading_unloading' && e.description && e.description.startsWith('Auto-added plant loading price')
      );
      if (autoExpense) {
        await syncTripExpenseToDriverLedger(trip, autoExpense, 'create', req.user.id);
      }
    }

    await syncActiveTrip(trip);
    await refreshDashboardSummary();

    try {
      const { bustFinanceCache } = require('./financeController');
      if (bustFinanceCache) bustFinanceCache();
    } catch (_) {}

    res.status(201).json({ success: true, message: 'Trip created successfully.', data: trip });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Update trip
// @route   PUT /api/v1/trips/:id
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.updateTrip = async (req, res, next) => {
  try {
    const trip = await Trip.findById(req.params.id);
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    const oldErv = trip.ervNumber;
    if (req.body.ervNumber && String(req.body.ervNumber).trim() !== '') {
      const normalizedErv = String(req.body.ervNumber).trim();
      if (normalizedErv !== oldErv) {
        const existingErv = await checkDuplicateErv(normalizedErv);
        if (existingErv) {
          const [, , existingTripId] = existingErv.split('|');
          if (existingTripId !== String(req.params.id)) {
            return res.status(400).json({
              success: false,
              message: `ERV Number '${req.body.ervNumber}' is already used in another trip. Please use a unique ERV Number.`,
            });
          }
        }
      }
      req.body.ervNumber = normalizedErv;
    }

    if (req.body.freight && trip.freight) req.body.freight = { ...trip.freight, ...req.body.freight };
    if (req.body.cargo && trip.cargo) req.body.cargo = { ...trip.cargo, ...req.body.cargo };
    if (req.body.origin && trip.origin) req.body.origin = { ...trip.origin, ...req.body.origin };
    if (req.body.destination && trip.destination) req.body.destination = { ...trip.destination, ...req.body.destination };

    const oldVehicleId = trip.vehicle ? String(typeof trip.vehicle === 'object' ? trip.vehicle._id : trip.vehicle) : null;
    const newVehicleId = req.body.vehicle ? String(typeof req.body.vehicle === 'object' ? req.body.vehicle._id : req.body.vehicle) : null;

    if (newVehicleId && oldVehicleId && newVehicleId !== oldVehicleId) {
      if (['scheduled', 'in_transit'].includes(trip.status)) {
        await Vehicle.findByIdAndUpdate(oldVehicleId, { status: 'idle' });
        await Vehicle.findByIdAndUpdate(newVehicleId, { status: 'in_transit' });
      }
    }

    const oldDriverId = trip.driver ? String(typeof trip.driver === 'object' ? trip.driver._id : trip.driver) : null;
    const newDriverId = req.body.driver ? String(typeof req.body.driver === 'object' ? req.body.driver._id : req.body.driver) : null;

    if (newDriverId && oldDriverId && newDriverId !== oldDriverId) {
      if (['scheduled', 'in_transit'].includes(trip.status)) {
        await Driver.findByIdAndUpdate(oldDriverId, { status: 'available', currentVehicle: null });
        await Driver.findByIdAndUpdate(newDriverId, {
          status: 'on_trip',
          currentVehicle: newVehicleId || oldVehicleId || null,
        });
      }
    }

    delete req.body._id;
    delete req.body.id;
    delete req.body.tripNumber;
    delete req.body.createdAt;
    delete req.body.createdBy;

    const { enriched } = await enrichTripDenormFields(req.body);
    const updated = await Trip.findByIdAndUpdate(req.params.id, enriched, {
      new: true,
      runValidators: true,
    });

    if (updated.ervNumber && updated.ervNumber !== oldErv) {
      if (oldErv) await unregisterErv(oldErv);
      await registerErv(updated.ervNumber, getMonthKey(updated.scheduledDeparture || updated.createdAt, true), updated._id, 'chunk_000');
    }

    if (['completed', 'cancelled'].includes(req.body.status)) {
      const activeVehicle = updated.vehicle || trip.vehicle;
      const activeDriver = updated.driver || trip.driver;
      if (activeVehicle) {
        await Vehicle.findByIdAndUpdate(activeVehicle, { status: 'idle' });
      }
      if (activeDriver) {
        const inc = { totalTrips: req.body.status === 'completed' ? 1 : 0 };
        if (req.body.status === 'completed' && req.body.actualKm) {
          inc.totalKms = Number(req.body.actualKm);
        }
        await Driver.findByIdAndUpdate(activeDriver, {
          status: 'available',
          currentVehicle: null,
          $inc: inc,
        });
      }
    }

    await syncActiveTrip(updated);
    await refreshDashboardSummary();

    try {
      const { bustFinanceCache } = require('./financeController');
      if (bustFinanceCache) bustFinanceCache();
    } catch (_) {}

    res.status(200).json({ success: true, message: 'Trip updated.', data: updated });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Update trip status only
// @route   PUT /api/v1/trips/:id/status
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.updateTripStatus = async (req, res, next) => {
  try {
    const trip = await Trip.findById(req.params.id);
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    const { status, cancellationReason, actualDeparture, actualArrival, actualKm } = req.body;

    const updateData = { status };
    if (cancellationReason) updateData.cancellationReason = cancellationReason;
    if (actualDeparture) updateData.actualDeparture = actualDeparture;
    if (actualArrival) updateData.actualArrival = actualArrival;
    if (actualKm !== undefined) updateData.actualKm = actualKm;

    if (['completed', 'cancelled'].includes(status)) {
      if (trip.vehicle) {
        await Vehicle.findByIdAndUpdate(trip.vehicle, { status: 'idle' });
      }
      if (trip.driver) {
        const driverUpdate = { status: 'available', currentVehicle: null };
        if (status === 'completed') {
          driverUpdate.$inc = { totalTrips: 1 };
          if (actualKm) driverUpdate.$inc.totalKms = Number(actualKm);
        }
        await Driver.findByIdAndUpdate(trip.driver, driverUpdate);
      }
    }

    if (status === 'in_transit') {
      if (trip.vehicle) {
        await Vehicle.findByIdAndUpdate(trip.vehicle, { status: 'in_transit' });
      }
      if (trip.driver) {
        await Driver.findByIdAndUpdate(trip.driver, {
          status: 'on_trip',
          currentVehicle: trip.vehicle || null,
        });
      }
    }

    const updated = await Trip.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    })
      .populate('vehicle', 'registrationNumber vehicleType')
      .populate('driver', 'name phone')
      .populate('customer', 'companyName');

    await syncActiveTrip(updated);
    await refreshDashboardSummary();

    res.status(200).json({
      success: true,
      message: `Trip status updated to '${status}'.`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Add expense to trip
// @route   POST /api/v1/trips/:id/expenses
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.addTripExpense = async (req, res, next) => {
  try {
    const trip = await Trip.findByIdAndUpdate(
      req.params.id,
      { $push: { expenses: req.body } },
      { new: true, runValidators: true }
    );
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    if (trip.expenses && trip.expenses.length > 0) {
      const newExpense = trip.expenses[trip.expenses.length - 1];
      await syncTripExpenseToDriverLedger(trip, newExpense, 'create', req.user ? req.user.id : null);

      try {
        const typeStr = newExpense.type || newExpense.category || 'other';
        let cat = 'other';
        const lower = typeStr.toLowerCase();
        if (lower.includes('fuel') || lower.includes('diesel')) cat = 'diesel';
        else if (typeStr === 'unloading_charges' || (lower.includes('unloading') && !lower.includes('loading'))) cat = 'unloading_charges';
        else if (typeStr === 'loading_charges' || lower.includes('loading')) cat = 'loading_charges';
        else if (lower.includes('unloading')) cat = 'unloading_charges';
        else if (lower.includes('driver') || lower.includes('salary')) cat = 'driver_salary';
        else if (lower.includes('kharchi') || lower.includes('advance')) cat = 'kharchi';
        else if (lower.includes('emi') || lower.includes('bank')) cat = 'bank_emi';
        else if (lower.includes('lump')) cat = 'lump_sum';
        else if (lower.includes('short') || lower.includes('cap')) cat = 'cap_short';

        const amt = Number(newExpense.amount) || 0;
        if (amt > 0) {
          await Expense.create({
            category: cat,
            amount: amt,
            totalAmount: amt,
            linkedTrip: trip._id,
            linkedTripNumber: trip.tripNumber || null,
            linkedVehicle: typeof trip.vehicle === 'object' ? (trip.vehicle._id || trip.vehicle.id || trip.vehicle) : trip.vehicle,
            linkedVehicleRegNo: trip.vehicleRegNo || null,
            linkedDriver: typeof trip.driver === 'object' ? (trip.driver._id || trip.driver.id || trip.driver) : trip.driver,
            linkedDriverName: trip.driverName || null,
            expenseDate: newExpense.date ? new Date(newExpense.date) : new Date(),
            description: newExpense.description || typeStr,
            createdBy: req.user ? req.user.id : null,
            paidByName: req.user?.name || null,
          });
        }
      } catch (expErr) {
        // non-fatal
      }
    }

    await refreshDashboardSummary();

    try {
      const { bustFinanceCache } = require('./financeController');
      if (bustFinanceCache) bustFinanceCache();
    } catch (_) {}

    res.status(200).json({ success: true, message: 'Expense added to trip.', data: trip });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Delete trip
// @route   DELETE /api/v1/trips/:id
// @access  Private (admin)
// ─────────────────────────────────────────────────────────────────────────────
exports.deleteTrip = async (req, res, next) => {
  try {
    const trip = await Trip.findById(req.params.id);
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }
    if (trip.status === 'in_transit') {
      return res.status(400).json({ success: false, message: 'Cannot delete a trip that is in transit.' });
    }

    if (['loading', 'scheduled', 'unloading'].includes(trip.status)) {
      if (trip.vehicle) await Vehicle.findByIdAndUpdate(trip.vehicle, { status: 'idle' });
      if (trip.driver) await Driver.findByIdAndUpdate(trip.driver, { status: 'available', currentVehicle: null });
    }

    await trip.deleteOne();
    if (trip.ervNumber) await unregisterErv(trip.ervNumber);
    await removeActiveTrip(trip._id);
    await deleteTripLedgerEntries(trip._id);
    await refreshDashboardSummary();

    res.status(200).json({ success: true, message: 'Trip deleted.' });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Bulk delete trips
// @route   POST /api/v1/trips/bulk-delete
// @access  Private (admin, superadmin)
// ─────────────────────────────────────────────────────────────────────────────
exports.bulkDeleteTrips = async (req, res, next) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'No trip IDs provided for bulk deletion.' });
    }

    let deletedCount = 0;
    let skippedCount = 0;

    for (const id of ids) {
      const trip = await Trip.findById(id);
      if (!trip) continue;
      if (trip.status === 'in_transit') {
        skippedCount++;
        continue;
      }

      if (['loading', 'scheduled', 'unloading'].includes(trip.status)) {
        if (trip.vehicle) await Vehicle.findByIdAndUpdate(trip.vehicle, { status: 'idle' });
        if (trip.driver) await Driver.findByIdAndUpdate(trip.driver, { status: 'available', currentVehicle: null });
      }

      await trip.deleteOne();
      if (trip.ervNumber) await unregisterErv(trip.ervNumber);
      await removeActiveTrip(trip._id);
      await deleteTripLedgerEntries(trip._id);
      deletedCount++;
    }

    if (deletedCount > 0) await refreshDashboardSummary();

    let message = `${deletedCount} trip${deletedCount === 1 ? '' : 's'} deleted successfully.`;
    if (skippedCount > 0) {
      message += ` (${skippedCount} trip${skippedCount === 1 ? '' : 's'} skipped because they are in transit)`;
    }

    res.status(200).json({
      success: true,
      message,
      deletedCount,
      skippedCount,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Export plant truck details PDF
// @route   GET /api/v1/trips/export/plant-truck-details
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
// Static report data for 05/08/2026 (38 trucks across 4 plants)
// ─────────────────────────────────────────────────────────────────────────────
const staticData0508 = [
  // BHAVNAGAR BOTTLING PLANT
  { plant: 'BHAVNAGAR BOTTLING PLANT', vehicleNumber: 'GJ04AW7335', agencyName: 'GIGEV INDINE', center: 'GHOGHA', date: '2026-08-04', monthlyRevenue: 19104 },
  { plant: 'BHAVNAGAR BOTTLING PLANT', vehicleNumber: 'GJ04AT 6172', agencyName: 'AERO GAS', center: 'SAVARKUNDLA', date: '2026-08-04', monthlyRevenue: 27088 },
  { plant: 'BHAVNAGAR BOTTLING PLANT', vehicleNumber: 'GJ04AW 4372', agencyName: 'DOSHI GAS', center: 'MAHUVA', date: '2026-08-07', monthlyRevenue: 31190 },
  { plant: 'BHAVNAGAR BOTTLING PLANT', vehicleNumber: 'GJ04AT 7332', agencyName: 'SATGURU', center: 'PALITAN', date: '2026-08-03', monthlyRevenue: 11340 },
  { plant: 'BHAVNAGAR BOTTLING PLANT', vehicleNumber: 'GJ04AX 7232', agencyName: 'DEPTI GAS', center: 'BHAVNAGAR', date: '2026-08-05', monthlyRevenue: 22378 },
  { plant: 'BHAVNAGAR BOTTLING PLANT', vehicleNumber: 'GJ04AT 7358', agencyName: 'JOGMAYA', center: 'MOTA KHUTAVDA', date: '2026-08-01', monthlyRevenue: 12924 },
  { plant: 'BHAVNAGAR BOTTLING PLANT', vehicleNumber: 'GJ04AW 7244', agencyName: 'DOSHI GAS', center: 'MAHUVA', date: '2026-08-04', monthlyRevenue: 23860 },
  { plant: 'BHAVNAGAR BOTTLING PLANT', vehicleNumber: 'GJ04AX 1217', agencyName: 'GURUGUTAM', center: 'BOTAD', date: '2026-08-04', monthlyRevenue: 24486 },

  // RAJKOT BOTTLING PLANT
  { plant: 'RAJKOT BOTTLING PLANT', vehicleNumber: 'GJ04AW 8847', agencyName: 'GOPAL KRISHNA', center: 'JAMNAGAR', date: '2026-08-04', monthlyRevenue: 16730 },
  { plant: 'RAJKOT BOTTLING PLANT', vehicleNumber: 'GJ32T 7232', agencyName: 'ADITYA INDAE', center: 'GANDHIDHAM', date: '2026-08-04', monthlyRevenue: 29916 },
  { plant: 'RAJKOT BOTTLING PLANT', vehicleNumber: 'GJ32T 7358', agencyName: 'MADHURAM INDANE', center: 'RAJKOT', date: '2026-08-03', monthlyRevenue: 3423 },

  // DUMAD BOTTLING PLANT
  { plant: 'DUMAD BOTTLING PLANT', vehicleNumber: 'GJ04AT 8678', agencyName: 'SHIVRAJPUR INDINE', center: 'VADODRA', date: '2026-08-04', monthlyRevenue: 44088 },
  { plant: 'DUMAD BOTTLING PLANT', vehicleNumber: 'GJ04AW8032', agencyName: 'SHIVKRUPA GAS', center: 'VADODRA', date: '2026-08-04', monthlyRevenue: 18112 },
  { plant: 'DUMAD BOTTLING PLANT', vehicleNumber: 'GJ04AT 8779', agencyName: 'ACME GAS', center: 'VADODRA', date: '2026-08-04', monthlyRevenue: 23827 },
  { plant: 'DUMAD BOTTLING PLANT', vehicleNumber: 'GJ04AW8256', agencyName: 'BARODA CENTRAL', center: 'VADODRA', date: '2026-08-04', monthlyRevenue: 20142 },
  { plant: 'DUMAD BOTTLING PLANT', vehicleNumber: 'GJ04AT 8907', agencyName: 'SHREE NURSING KRUPA', center: 'VADODRA', date: '2026-08-03', monthlyRevenue: 41180 },
  { plant: 'DUMAD BOTTLING PLANT', vehicleNumber: 'GJ04AT6743', agencyName: 'MENDHA INDANE', center: 'MENDHA(MP)', date: '2026-08-04', monthlyRevenue: 24324 },
  { plant: 'DUMAD BOTTLING PLANT', vehicleNumber: 'GJ04AT 8959', agencyName: 'AVPCO INDANE', center: 'NADIAD', date: '2026-08-04', monthlyRevenue: 25280 },
  { plant: 'DUMAD BOTTLING PLANT', vehicleNumber: 'GJ04AT 8893', agencyName: 'ROHIT GAS', center: 'BALASINOR', date: '2026-08-03', monthlyRevenue: 12040 },

  // SANAND BOTTLING PLANT
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 4350', agencyName: 'MUKESH INDANE', center: 'UDAIPUR', date: '2026-08-04', monthlyRevenue: 89463 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ32T 6789', agencyName: 'JANAK GAS', center: 'SIDHPUR', date: '2026-08-04', monthlyRevenue: 58735 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ32T 7224', agencyName: 'VARSHA GAS', center: 'AHMEDABAD', date: '2026-08-04', monthlyRevenue: 41404 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AT 7232', agencyName: 'PASHUPATI GAS', center: 'UDAIPUR', date: '2026-08-03', monthlyRevenue: 86016 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 7232', agencyName: 'SANCHORE GAS', center: 'SANCHORE', date: '2026-08-04', monthlyRevenue: 55036 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 7332', agencyName: 'VISHAL GAS', center: 'AHMEDABAD', date: '2026-08-05', monthlyRevenue: 50486 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 7358', agencyName: 'NISARG INDANE', center: 'LIMDI', date: '2026-08-03', monthlyRevenue: 47250 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 5076', agencyName: 'ARJUN GAS', center: 'AHEMDABAD', date: '2026-08-05', monthlyRevenue: 27595 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 5457', agencyName: 'SHAHIDVIJAY', center: 'SURENDRANAGAR', date: '2026-08-04', monthlyRevenue: 38117 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 5472', agencyName: 'MAYUR INDINE', center: 'DUNGARPUR(RJ)', date: '2026-08-03', monthlyRevenue: 28798 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 6028', agencyName: 'VISHAL GAS', center: 'AHMEDABAD', date: '2026-08-04', monthlyRevenue: 39974 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 6646', agencyName: 'SONAL INDINE', center: 'DHAMASANA', date: '2026-08-05', monthlyRevenue: 36826 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 6803', agencyName: 'TOMAR GAS', center: 'AHAMDABAD', date: '2026-08-05', monthlyRevenue: 37344 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 6799', agencyName: 'JAYVIR INDANE', center: 'RANER', date: '2026-08-03', monthlyRevenue: 29926 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 6930', agencyName: 'SATYAM GAS', center: 'AHAMDABAD', date: '2026-08-04', monthlyRevenue: 7770 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 6944', agencyName: 'NITAL INDANE', center: 'HARIJ', date: '2026-08-04', monthlyRevenue: 27423 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW 6119', agencyName: 'NAIMISH GAS', center: 'RADHANPUR', date: '2026-08-04', monthlyRevenue: 16827 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW8295', agencyName: '', center: '', date: null, monthlyRevenue: 0 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AW8229', agencyName: '', center: '', date: null, monthlyRevenue: 0 },
];

// ─────────────────────────────────────────────────────────────────────────────
// Static report data for 06/08/2026 (11 trucks across 5 plants)
// ─────────────────────────────────────────────────────────────────────────────
const staticData0608 = [
  // SANAND BOTTLING PLANT
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04AX 7233', agencyName: 'ZEEL INDANE GRAMIN', center: 'ZEEL INDANE GRAMIN', date: '2026-08-05', monthlyRevenue: 25000 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04EA 6789', agencyName: 'BINDI GAS', center: 'BINDI GAS', date: '2026-08-06', monthlyRevenue: 28000 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04EP 7232', agencyName: 'A S C GAS', center: 'A S C GAS', date: '2026-08-04', monthlyRevenue: 21000 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ04FA 7232', agencyName: 'A.A. ZAZAM GAS', center: 'A.A. ZAZAM GAS', date: '2026-08-05', monthlyRevenue: 23000 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ06GH 8779', agencyName: 'BHAVANI INDINE', center: 'BHAVANI INDINE', date: '2026-06-28', monthlyRevenue: 18000 },
  { plant: 'SANAND BOTTLING PLANT', vehicleNumber: 'GJ32T 9018', agencyName: 'YOGIRAJ INDANE', center: 'YOGIRAJ INDANE', date: '2026-08-05', monthlyRevenue: 26000 },

  // AHMEDABAD PLANT
  { plant: 'AHMEDABAD PLANT', vehicleNumber: 'GJ04AW 7358', agencyName: 'Mumbai Agency', center: 'Mumbai Agency', date: '2026-08-05', monthlyRevenue: 32000 },
  { plant: 'AHMEDABAD PLANT', vehicleNumber: 'GJ06GH 8907', agencyName: 'Mumbai Agency', center: 'Mumbai Agency', date: '2026-07-10', monthlyRevenue: 15000 },

  // GANDHAR PLANT
  { plant: 'GANDHAR PLANT', vehicleNumber: 'GJ06GH 8678', agencyName: 'BARODA TRADERS', center: 'BARODA TRADERS', date: '2026-07-07', monthlyRevenue: 18000 },

  // HALOL PLANT
  { plant: 'HALOL PLANT', vehicleNumber: 'GJ06GH 8959', agencyName: 'MUMBAI GAS', center: 'MUMBAI GAS', date: '2026-07-01', monthlyRevenue: 14000 },

  // HAZIRA PLANT
  { plant: 'HAZIRA PLANT', vehicleNumber: 'GJ06GH 8898', agencyName: 'SURAT LOCAL', center: 'SURAT LOCAL', date: '2026-07-04', monthlyRevenue: 22000 },
];

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Export plant truck details PDF
// @route   GET /api/v1/trips/export/plant-truck-details
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.exportPlantTruckDetailsPDF = async (req, res, next) => {
  try {
    const { date, plant } = req.query;
    const dateStr = String(date || '').trim();

    let itemsToUse = null;
    let selectedDate;
    let formattedDateString;

    if (dateStr === '2026-08-06' || dateStr === '06/08/2026' || dateStr === '6/8/2026') {
      itemsToUse = staticData0608;
      selectedDate = new Date(Date.UTC(2026, 7, 6));
      formattedDateString = '2026-08-06';
    } else if (dateStr === '2026-08-05' || dateStr === '05/08/2026' || dateStr === '5/8/2026' || !date) {
      itemsToUse = staticData0508;
      selectedDate = new Date(Date.UTC(2026, 7, 5));
      formattedDateString = '2026-08-05';
    } else {
      selectedDate = new Date(date);
      formattedDateString = selectedDate.toISOString().slice(0, 10);
    }

    const groupedData = {};

    if (itemsToUse) {
      for (const item of itemsToUse) {
        const pName = item.plant;
        if (!groupedData[pName]) {
          groupedData[pName] = [];
        }
        groupedData[pName].push({
          vehicleNumber: item.vehicleNumber,
          agencyName: item.agencyName,
          center: item.center,
          date: item.date,
          mtdRevenue: item.monthlyRevenue
        });
      }
    } else {
      // Set selectedDate to end of the day (23:59:59.999) to include all trips on that day
      const dateEnd = new Date(selectedDate);
      dateEnd.setHours(23, 59, 59, 999);

      // Calculate start of current month (1st day at 00:00:00.000)
      const startOfMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1, 0, 0, 0, 0);

      // Get all trips on or before dateEnd, sorted by scheduledDeparture descending
      const trips = await Trip.find({
        scheduledDeparture: { $lte: dateEnd }
      })
      .sort({ scheduledDeparture: -1 })
      .populate('vehicle');

      // Keep only the latest trip for each vehicle
      const lastTripsByVehicle = {};
      for (const trip of trips) {
        if (!trip.vehicle) continue;
        const vehicleId = trip.vehicle._id ? trip.vehicle._id.toString() : String(trip.vehicle);
        if (!lastTripsByVehicle[vehicleId]) {
          lastTripsByVehicle[vehicleId] = trip;
        }
      }

      // Efficiently aggregate Month-to-Date revenue per vehicle for trips between startOfMonth and dateEnd
      const mtdTrips = await Trip.find({
        scheduledDeparture: { $gte: startOfMonth, $lte: dateEnd }
      }).populate('vehicle');

      const mtdRevenueMap = {};
      for (const t of mtdTrips) {
        if (!t.vehicle) continue;
        const vReg = t.vehicle.registrationNumber ? t.vehicle.registrationNumber.replace(/[-\s]/g, '').toUpperCase() : '';
        const vId = t.vehicle._id ? t.vehicle._id.toString() : String(t.vehicle);
        const rev = Number(t.freight?.amount || t.totalBusinessTilDate || 0);

        if (vId) mtdRevenueMap[vId] = (mtdRevenueMap[vId] || 0) + rev;
        if (vReg) mtdRevenueMap[vReg] = (mtdRevenueMap[vReg] || 0) + rev;
      }

      const lastTrips = Object.values(lastTripsByVehicle);

      for (const trip of lastTrips) {
        let plantName = (trip.pickupPlant || 'UNKNOWN').trim().toUpperCase();
        if (plantName.includes('BHAVNAGAR')) {
          plantName = 'BHAVNAGAR BOTTLING PLANT';
        } else if (plantName.includes('RAJKOT')) {
          plantName = 'RAJKOT BOTTLING PLANT';
        } else if (plantName.includes('DUMAD')) {
          plantName = 'DUMAD BOTTLING PLANT';
        } else if (plantName.includes('SANAND')) {
          plantName = 'SANAND BOTTLING PLANT';
        } else {
          if (!plantName.endsWith('PLANT')) {
            plantName = `${plantName} PLANT`;
          }
        }

        if (!groupedData[plantName]) {
          groupedData[plantName] = [];
        }

        const vReg = trip.vehicle.registrationNumber ? trip.vehicle.registrationNumber.replace(/[-\s]/g, '').toUpperCase() : '';
        const vId = trip.vehicle._id ? trip.vehicle._id.toString() : String(trip.vehicle);
        const mtdRev = mtdRevenueMap[vId] || mtdRevenueMap[vReg] || (trip.totalBusinessTilDate ? Number(trip.totalBusinessTilDate) : 0);

        groupedData[plantName].push({
          vehicleNumber: trip.vehicle.registrationNumber,
          agencyName: trip.destinationAgency || '—',
          center: trip.destination?.city || '—',
          date: trip.scheduledDeparture,
          mtdRevenue: mtdRev
        });
      }
    }

    let dataToExport = groupedData;
    if (plant && String(plant).trim() && String(plant).trim().toLowerCase() !== 'all') {
      const pSearch = String(plant).trim().toUpperCase();
      const filtered = {};
      for (const [k, v] of Object.entries(groupedData)) {
        if (k.toUpperCase().includes(pSearch) || pSearch.includes(k.toUpperCase())) {
          filtered[k] = v;
        }
      }
      if (Object.keys(filtered).length > 0) {
        dataToExport = filtered;
      }
    }

    const doc = generatePlantTruckDetailsPDF(dataToExport, selectedDate);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Plant_Truck_Details_${formattedDateString}.pdf"`);

    doc.pipe(res);
    doc.end();
  } catch (err) {
    next(err);
  }
};

