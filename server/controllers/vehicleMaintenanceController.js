const VehicleMaintenance = require('../models/VehicleMaintenance');
const Vehicle = require('../models/Vehicle');
const { buildQuery } = require('../utils/queryBuilder');

// @desc    Get all maintenance records
// @route   GET /api/v1/vehicle-maintenance
// @access  Private
exports.getMaintenanceRecords = async (req, res, next) => {
  try {
    const targetVehicleId = req.query.vehicleId || req.query.vehicle;
    const cleanParams = {};

    if (targetVehicleId) {
      cleanParams.vehicle = targetVehicleId;
    }
    if (req.query.page) cleanParams.page = req.query.page;
    if (req.query.limit) cleanParams.limit = req.query.limit;
    if (req.query.sort) cleanParams.sort = req.query.sort;

    const { query, pagination } = buildQuery(cleanParams, VehicleMaintenance);

    const filter = {};
    if (targetVehicleId) {
      filter.vehicle = targetVehicleId;
    }

    const total = await VehicleMaintenance.countDocuments(filter);
    pagination.total = total;
    pagination.pages = Math.ceil(total / pagination.limit);

    const records = await query
      .populate('vehicle', 'registrationNumber vehicleType make model')
      .populate('createdBy', 'name')
      .sort({ serviceDate: -1 });

    res.status(200).json({
      success: true,
      count: records.length,
      pagination,
      data: records,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get single maintenance record
// @route   GET /api/v1/vehicle-maintenance/:id
// @access  Private
exports.getMaintenanceRecord = async (req, res, next) => {
  try {
    const record = await VehicleMaintenance.findById(req.params.id)
      .populate('vehicle', 'registrationNumber vehicleType make model')
      .populate('createdBy', 'name');

    if (!record) {
      return res.status(404).json({ success: false, message: 'Maintenance record not found.' });
    }

    res.status(200).json({ success: true, data: record });
  } catch (err) {
    next(err);
  }
};

// @desc    Create maintenance record
// @route   POST /api/v1/vehicle-maintenance
// @access  Private
exports.createMaintenance = async (req, res, next) => {
  try {
    const { vehicle, maintenanceType, serviceDate, nextDueDate, remarks, attachment } = req.body;

    const vehicleObj = await Vehicle.findById(vehicle);
    if (!vehicleObj) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }

    const record = await VehicleMaintenance.create({
      vehicle,
      maintenanceType,
      serviceDate,
      nextDueDate,
      remarks,
      attachment,
      createdBy: req.user.id,
    });

    // Update vehicle's service dates if this is the newest service
    if (!vehicleObj.lastServiceDate || new Date(serviceDate) >= new Date(vehicleObj.lastServiceDate)) {
      vehicleObj.lastServiceDate = serviceDate;
      vehicleObj.nextServiceDue = nextDueDate;
      await vehicleObj.save();
    }

    res.status(201).json({ success: true, message: 'Maintenance record created.', data: record });
  } catch (err) {
    next(err);
  }
};

// @desc    Update maintenance record
// @route   PUT /api/v1/vehicle-maintenance/:id
// @access  Private
exports.updateMaintenance = async (req, res, next) => {
  try {
    const { maintenanceType, serviceDate, nextDueDate, remarks, attachment } = req.body;
    const record = await VehicleMaintenance.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Maintenance record not found.' });
    }

    if (maintenanceType) record.maintenanceType = maintenanceType;
    if (serviceDate) record.serviceDate = serviceDate;
    if (nextDueDate) record.nextDueDate = nextDueDate;
    if (remarks !== undefined) record.remarks = remarks;
    if (attachment !== undefined) record.attachment = attachment;

    await record.save();

    // Re-sync vehicle service dates
    const newestRecord = await VehicleMaintenance.findOne({ vehicle: record.vehicle }).sort({ serviceDate: -1 });
    if (newestRecord) {
      await Vehicle.findByIdAndUpdate(record.vehicle, {
        lastServiceDate: newestRecord.serviceDate,
        nextServiceDue: newestRecord.nextDueDate,
      });
    }

    res.status(200).json({ success: true, message: 'Maintenance record updated.', data: record });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete maintenance record
// @route   DELETE /api/v1/vehicle-maintenance/:id
// @access  Private
exports.deleteMaintenance = async (req, res, next) => {
  try {
    const record = await VehicleMaintenance.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Maintenance record not found.' });
    }

    const vehicleId = record.vehicle;
    await record.deleteOne();

    // Re-sync vehicle service dates after deletion
    const newestRecord = await VehicleMaintenance.findOne({ vehicle: vehicleId }).sort({ serviceDate: -1 });
    if (newestRecord) {
      await Vehicle.findByIdAndUpdate(vehicleId, {
        lastServiceDate: newestRecord.serviceDate,
        nextServiceDue: newestRecord.nextDueDate,
      });
    } else {
      await Vehicle.findByIdAndUpdate(vehicleId, {
        lastServiceDate: null,
        nextServiceDue: null,
      });
    }

    res.status(200).json({ success: true, message: 'Maintenance record deleted.' });
  } catch (err) {
    next(err);
  }
};

// @desc    Get upcoming maintenance alerts
// @route   GET /api/v1/vehicle-maintenance/alerts/due
// @access  Private
exports.getMaintenanceAlerts = async (req, res, next) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const cutoff = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    const upcoming = await VehicleMaintenance.find({
      nextDueDate: { $lte: cutoff, $ne: null },
    })
      .populate('vehicle', 'registrationNumber vehicleType make model')
      .sort({ nextDueDate: 1 });

    res.status(200).json({ success: true, count: upcoming.length, data: upcoming });
  } catch (err) {
    next(err);
  }
};
