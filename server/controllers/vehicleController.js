const Vehicle = require('../models/Vehicle');
const Trip = require('../models/Trip');
const Expense = require('../models/Expense');
const Plant = require('../models/Plant');
const Driver = require('../models/Driver');
const { buildQuery } = require('../utils/queryBuilder');
const { bustFinanceCache } = require('./financeController');
const { refreshDashboardSummary } = require('../utils/summaryManager');

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get all vehicles (paginated, filterable)
// @route   GET /api/v1/vehicles
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getVehicles = async (req, res, next) => {
  try {
    const queryParams = { isActive: true, ...req.query };
    const { query, pagination } = buildQuery(queryParams, Vehicle);

    const total = await query.model.countDocuments(query.getFilter());
    pagination.total = total;
    pagination.pages = Math.ceil(total / pagination.limit);

    const vehicles = await query.populate('currentDriver', 'name phone licenseNumber').populate('assignedPlant', 'name plantCode');

    res.status(200).json({
      success: true,
      count: vehicles.length,
      pagination,
      data: vehicles,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get single vehicle
// @route   GET /api/v1/vehicles/:id
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getVehicle = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id).populate('currentDriver', 'name phone').populate('assignedPlant', 'name plantCode');
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }
    res.status(200).json({ success: true, data: vehicle });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Create vehicle
// @route   POST /api/v1/vehicles
// @access  Private (admin, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.createVehicle = async (req, res, next) => {
  try {
    req.body.createdBy = req.user.id;
    req.body.isActive = true;
    if (req.body.currentLocation) {
      const plant = await Plant.findOne({ name: { $regex: new RegExp(`^${req.body.currentLocation.trim()}$`, 'i') } });
      if (plant) {
        req.body.assignedPlant = plant._id;
        req.body.currentLocation = plant.name;
      } else {
        req.body.assignedPlant = null;
      }
    } else if (req.body.assignedPlant) {
      const plant = await Plant.findById(req.body.assignedPlant);
      if (plant) {
        req.body.currentLocation = plant.name;
      }
    } else {
      req.body.assignedPlant = null;
    }
    const vehicle = await Vehicle.create(req.body);
    await refreshDashboardSummary();
    if (typeof bustFinanceCache === 'function') bustFinanceCache();
    res.status(201).json({ success: true, message: 'Vehicle added successfully.', data: vehicle });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Update vehicle
// @route   PUT /api/v1/vehicles/:id
// @access  Private (admin, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.updateVehicle = async (req, res, next) => {
  try {
    if (req.body.currentLocation !== undefined || req.body.assignedPlant !== undefined) {
      if (req.body.currentLocation) {
        const plant = await Plant.findOne({ name: { $regex: new RegExp(`^${req.body.currentLocation.trim()}$`, 'i') } });
        if (plant) {
          req.body.assignedPlant = plant._id;
          req.body.currentLocation = plant.name;
        } else if (req.body.assignedPlant) {
          const plantById = await Plant.findById(req.body.assignedPlant);
          if (plantById) req.body.currentLocation = plantById.name;
        } else {
          req.body.assignedPlant = null;
        }
      } else if (req.body.assignedPlant) {
        const plant = await Plant.findById(req.body.assignedPlant);
        if (plant) {
          req.body.currentLocation = plant.name;
        } else {
          req.body.assignedPlant = null;
          req.body.currentLocation = '';
        }
      } else {
        req.body.assignedPlant = null;
        req.body.currentLocation = '';
      }
    }

    // ── Bidirectional driver↔vehicle sync ─────────────────────────────────
    if (req.body.currentDriver !== undefined) {
      const existingVehicle = await Vehicle.findById(req.params.id);
      const oldDriverId = existingVehicle?.currentDriver;
      const newDriverId = req.body.currentDriver || null;

      // Clear currentVehicle on the previously-assigned driver (if changed)
      if (oldDriverId && String(oldDriverId) !== String(newDriverId)) {
        await Driver.findByIdAndUpdate(oldDriverId, { $set: { currentVehicle: null } });
      }
      // Set currentVehicle on the newly-assigned driver and denormalize currentDriverName
      if (newDriverId) {
        const drv = await Driver.findById(newDriverId);
        if (drv) req.body.currentDriverName = drv.name || null;
        await Driver.findByIdAndUpdate(newDriverId, { $set: { currentVehicle: req.params.id } });
      } else {
        req.body.currentDriverName = null;
      }
    }

    const vehicle = await Vehicle.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }
    await refreshDashboardSummary();
    if (typeof bustFinanceCache === 'function') bustFinanceCache();
    res.status(200).json({ success: true, message: 'Vehicle updated.', data: vehicle });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Delete (soft) vehicle
// @route   DELETE /api/v1/vehicles/:id
// @access  Private (admin)
// ─────────────────────────────────────────────────────────────────────────────
exports.deleteVehicle = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findByIdAndUpdate(
      req.params.id,
      { isActive: false },
      { new: true }
    );
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }
    await refreshDashboardSummary();
    res.status(200).json({ success: true, message: 'Vehicle deactivated.' });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get trips for a specific vehicle
// @route   GET /api/v1/vehicles/:id/trips
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getVehicleTrips = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }

    const { query, pagination } = buildQuery(req.query, Trip);
    query.where({ vehicle: req.params.id });

    const trips = await query
      .populate('driver', 'name phone licenseNumber')
      .populate('customer', 'companyName contactPerson')
      .sort({ scheduledDeparture: -1 });

    res.status(200).json({
      success: true,
      count: trips.length,
      pagination,
      data: trips,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get maintenance history for a vehicle
// @route   GET /api/v1/vehicles/:id/maintenance
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getVehicleMaintenance = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }

    const { query, pagination } = buildQuery(req.query, Expense);
    query.where({
      linkedVehicle: req.params.id,
      category: { $in: ['vehicle_maintenance', 'vehicle_repair', 'tyre'] },
    });

    const maintenance = await query
      .populate('linkedTrip', 'tripNumber')
      .populate('paidBy', 'name')
      .sort({ expenseDate: -1 });

    res.status(200).json({
      success: true,
      count: maintenance.length,
      pagination,
      data: maintenance,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get vehicles with expiring documents (next 30 days)
// @route   GET /api/v1/vehicles/alerts/expiring
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getExpiringDocuments = async (req, res, next) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const cutoff = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    const docTypes = [
      'rc', 'insurance', 'fitness', 'pollution', 'permit',
      'nationalPermit', 'statePermit', 'roadTax', 'lifetimeTax',
      'cll', 'loanClosing', 'cylinderInsurance', 'speedGovernor', 'absCertificate'
    ];

    const orConditions = docTypes.map((type) => ({
      [`documents.${type}.expiryDate`]: { $lte: cutoff, $ne: null }
    }));

    const vehicles = await Vehicle.find({
      isActive: true,
      $or: orConditions,
    }).select('registrationNumber vehicleType documents make model');

    res.status(200).json({ success: true, count: vehicles.length, data: vehicles });
  } catch (err) {
    next(err);
  }
};
