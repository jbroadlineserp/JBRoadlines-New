const Plant = require('../models/Plant');
const Vehicle = require('../models/Vehicle');

// @desc    Get all plants
// @route   GET /api/v1/plants
// @access  Private
exports.getPlants = async (req, res, next) => {
  try {
    const filter = {};
    // Only return active plants for non-admins to keep it simple,
    // or let everyone see all plants and filter in frontend.
    // Let's support an optional ?all=true parameter.
    if (req.query.all !== 'true') {
      filter.isActive = true;
    }
    
    const plants = await Plant.find(filter).sort({ name: 1 });
    res.status(200).json({ success: true, count: plants.length, data: plants });
  } catch (err) {
    next(err);
  }
};

// @desc    Create a plant
// @route   POST /api/v1/plants
// @access  Private (admin, superadmin)
exports.createPlant = async (req, res, next) => {
  try {
    const { name, address, plantCode, state, stateCode, gstNumber, loadingPrice, loadingPrice342, loadingPrice525, driverLoadingPrice342, driverLoadingPrice525, workOrderNumber, workOrderDate } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, message: 'Plant name is required.' });
    }

    const exists = await Plant.findOne({ name: { $regex: new RegExp(`^${name.trim()}$`, 'i') } });
    if (exists) {
      if (exists.isActive !== false) {
        return res.status(400).json({ success: false, message: 'Plant with this name already exists.' });
      }
      // If an old soft-deleted plant exists in database, permanently remove it to allow re-creation
      await Plant.findByIdAndDelete(exists._id);
    }

    const plant = await Plant.create({
      name: name.trim(),
      address: address?.trim(),
      plantCode: plantCode?.trim(),
      state: state?.trim(),
      stateCode: stateCode?.trim(),
      gstNumber: gstNumber?.trim(),
      workOrderNumber: workOrderNumber?.trim() || '',
      workOrderDate: workOrderDate ? String(workOrderDate).trim() : '',
      loadingPrice: Number(loadingPrice) || 0,
      loadingPrice342: Number(loadingPrice342) || 0,
      loadingPrice525: Number(loadingPrice525) || 0,
      driverLoadingPrice342: Number(driverLoadingPrice342) || 0,
      driverLoadingPrice525: Number(driverLoadingPrice525) || 0,
      isActive: true,
      createdBy: req.user.id,
      updatedBy: req.user.id,
    });

    res.status(201).json({ success: true, message: 'Plant created successfully.', data: plant });
  } catch (err) {
    next(err);
  }
};

// @desc    Update a plant
// @route   PUT /api/v1/plants/:id
// @access  Private (admin, superadmin)
exports.updatePlant = async (req, res, next) => {
  try {
    const { name, address, plantCode, state, stateCode, gstNumber, isActive, loadingPrice, loadingPrice342, loadingPrice525, driverLoadingPrice342, driverLoadingPrice525, workOrderNumber, workOrderDate } = req.body;
    const plant = await Plant.findById(req.params.id);
    if (!plant) {
      return res.status(404).json({ success: false, message: 'Plant not found.' });
    }

    if (name) {
      const exists = await Plant.findOne({
        name: { $regex: new RegExp(`^${name.trim()}$`, 'i') },
        _id: { $ne: req.params.id },
      });
      if (exists) {
        if (exists.isActive !== false) {
          return res.status(400).json({ success: false, message: 'Another plant with this name already exists.' });
        }
        await Plant.findByIdAndDelete(exists._id);
      }
      plant.name = name.trim();
    }

    if (address !== undefined) plant.address = address?.trim();
    if (plantCode !== undefined) plant.plantCode = plantCode?.trim();
    if (state !== undefined) plant.state = state?.trim();
    if (stateCode !== undefined) plant.stateCode = stateCode?.trim();
    if (gstNumber !== undefined) plant.gstNumber = gstNumber?.trim();
    if (workOrderNumber !== undefined) plant.workOrderNumber = workOrderNumber?.trim() || '';
    if (workOrderDate !== undefined) plant.workOrderDate = workOrderDate ? String(workOrderDate).trim() : '';
    if (loadingPrice !== undefined) plant.loadingPrice = Number(loadingPrice) || 0;
    if (loadingPrice342 !== undefined) plant.loadingPrice342 = Number(loadingPrice342) || 0;
    if (loadingPrice525 !== undefined) plant.loadingPrice525 = Number(loadingPrice525) || 0;
    if (driverLoadingPrice342 !== undefined) plant.driverLoadingPrice342 = Number(driverLoadingPrice342) || 0;
    if (driverLoadingPrice525 !== undefined) plant.driverLoadingPrice525 = Number(driverLoadingPrice525) || 0;

    if (isActive !== undefined) {
      plant.isActive = isActive;
    }

    plant.updatedBy = req.user.id;
    await plant.save();

    res.status(200).json({ success: true, message: 'Plant updated successfully.', data: plant });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete a plant permanently from database
// @route   DELETE /api/v1/plants/:id
// @access  Private (admin, superadmin)
exports.deletePlant = async (req, res, next) => {
  try {
    const plant = await Plant.findById(req.params.id);
    if (!plant) {
      return res.status(404).json({ success: false, message: 'Plant not found.' });
    }

    // Permanently remove from database
    await Plant.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'Plant permanently deleted from database.',
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Assign vehicles to a plant
// @route   PUT /api/v1/plants/:id/assign-vehicles
// @access  Private (admin, superadmin, manager)
exports.assignVehicles = async (req, res, next) => {
  try {
    const plantId = req.params.id;
    const { vehicleIds } = req.body;

    if (!Array.isArray(vehicleIds)) {
      return res.status(400).json({ success: false, message: 'vehicleIds must be an array.' });
    }

    const plant = await Plant.findById(plantId);
    if (!plant) {
      return res.status(404).json({ success: false, message: 'Plant not found.' });
    }

    // Clear assignments for vehicles that were assigned to this plant but are no longer selected
    const previouslyAssigned = await Vehicle.find({
      $or: [
        { assignedPlant: plantId },
        { currentLocation: plant.name }
      ]
    });
    const toUnassign = previouslyAssigned.filter(v => !vehicleIds.includes(v._id));
    await Promise.all(
      toUnassign.map(v =>
        Vehicle.findByIdAndUpdate(v._id, { assignedPlant: null, currentLocation: null })
      )
    );

    // Assign selected vehicles to this plant
    if (vehicleIds.length > 0) {
      await Promise.all(
        vehicleIds.map(id =>
          Vehicle.findByIdAndUpdate(id, { assignedPlant: plantId, currentLocation: plant.name })
        )
      );
    }

    res.status(200).json({
      success: true,
      message: 'Vehicles assigned to plant successfully.',
    });
  } catch (err) {
    next(err);
  }
};
