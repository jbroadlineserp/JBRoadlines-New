const FreightMaster = require('../models/FreightMaster');
const FreightAuditLog = require('../models/FreightAuditLog');
const Plant = require('../models/Plant');

// ── In-Memory Cache for Freight Rates ───────────────────────────────────────
const _rateCache = new Map();
const _CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function _getRateCache(key) {
  const entry = _rateCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    _rateCache.delete(key);
    return null;
  }
  return entry.data;
}

function _setRateCache(key, data) {
  _rateCache.set(key, { data, expiry: Date.now() + _CACHE_TTL });
}

function clearRateCache() {
  _rateCache.clear();
}

// @desc    Get all freight rates
// @route   GET /api/v1/freight-master
// @access  Private
exports.getRates = async (req, res, next) => {
  try {
    const cacheKey = `rates:${req.query.all || ''}:${req.query.pickupPlant || ''}`;
    const cached = _getRateCache(cacheKey);
    if (cached) return res.status(200).json(cached);

    const filter = {};
    
    // Non-admins only see active rates
    if (req.query.all !== 'true') {
      filter.isActive = true;
    }

    if (req.query.pickupPlant) {
      filter.pickupPlant = req.query.pickupPlant;
    }

    const rates = await FreightMaster.find(filter)
      .populate('pickupPlant', 'name')
      .sort({ destinationName: 1 });

    const response = { success: true, count: rates.length, data: rates };
    _setRateCache(cacheKey, response);
    res.status(200).json(response);
  } catch (err) {
    next(err);
  }
};

// @desc    Create a freight rate
// @route   POST /api/v1/freight-master
// @access  Private (admin, superadmin)
exports.createRate = async (req, res, next) => {
  try {
    const { destinationName, pickupPlant, km, freight342, freight525, loadingAmount, unloadingAmount, unloadingAmount342, unloadingAmount525, rate14_2kg, rate5kg, rate10kg, rate19kg, customFreight525 } = req.body;

    if (!destinationName || !pickupPlant || km === undefined || freight342 === undefined || freight525 === undefined) {
      return res.status(400).json({ success: false, message: 'All fields are required: destinationName, pickupPlant, km, freight342, freight525.' });
    }

    // Check if plant exists
    const plant = await Plant.findById(pickupPlant);
    if (!plant) {
      return res.status(404).json({ success: false, message: 'Pickup plant not found.' });
    }

    // Check for duplicates
    const exists = await FreightMaster.findOne({
      destinationName: { $regex: new RegExp(`^${destinationName.trim()}$`, 'i') },
      pickupPlant,
    });
    if (exists) {
      return res.status(400).json({ success: false, message: 'This destination rate already exists for the selected pickup plant.' });
    }

    const u342 = unloadingAmount342 !== undefined ? Number(unloadingAmount342) : (unloadingAmount !== undefined ? Number(unloadingAmount) : 0);
    const u525 = unloadingAmount525 !== undefined ? Number(unloadingAmount525) : (unloadingAmount !== undefined ? Number(unloadingAmount) : 0);

    const rate = await FreightMaster.create({
      destinationName: destinationName.trim(),
      pickupPlant,
      pickupPlantName: plant.name || '',
      km,
      freight342,
      freight525,
      // customFreight525 is a separate optional override; does NOT affect freight342/freight525 master values
      customFreight525: customFreight525 || 0,
      loadingAmount: loadingAmount || 0,
      unloadingAmount: u342 || u525 || 0,
      unloadingAmount342: u342,
      unloadingAmount525: u525,
      rate14_2kg: rate14_2kg || 0,
      rate5kg: rate5kg || 0,
      rate10kg: rate10kg || 0,
      rate19kg: rate19kg || 0,
      createdBy: req.user.id,
      updatedBy: req.user.id,
    });

    const populatedRate = await rate.populate('pickupPlant', 'name');

    clearRateCache();
    res.status(201).json({ success: true, message: 'Freight rate created successfully.', data: populatedRate });
  } catch (err) {
    next(err);
  }
};

// @desc    Update a freight rate (with audit logging)
// @route   PUT /api/v1/freight-master/:id
// @access  Private (admin, superadmin)
exports.updateRate = async (req, res, next) => {
  try {
    const rate = await FreightMaster.findById(req.params.id);
    if (!rate) {
      return res.status(404).json({ success: false, message: 'Freight rate entry not found.' });
    }

    const fieldsToTrack = ['destinationName', 'pickupPlant', 'km', 'freight342', 'freight525', 'customFreight525', 'loadingAmount', 'unloadingAmount', 'unloadingAmount342', 'unloadingAmount525', 'rate14_2kg', 'rate5kg', 'rate10kg', 'rate19kg', 'isActive'];
    let changed = false;

    for (const field of fieldsToTrack) {
      if (req.body[field] !== undefined) {
        let prevVal = rate[field];
        let newVal = req.body[field];

        // Normalise strings or ObjectId strings
        const prevStr = prevVal !== null && prevVal !== undefined ? String(prevVal) : '';
        const newStr = newVal !== null && newVal !== undefined ? String(newVal) : '';

        if (prevStr !== newStr) {
          // Log changes
          await FreightAuditLog.create({
            freightMaster: rate._id,
            plantId: rate.pickupPlant || null,
            destinationName: rate.destinationName || '',
            plantName: rate.pickupPlantName || '',
            changedField: field,
            previousValue: prevVal,
            newValue: newVal,
            userName: req.user.name || req.user.email,
            updatedBy: req.user.id,
            timestamp: new Date(),
          });

          rate[field] = newVal;
          changed = true;
        }
      }
    }

    if (changed) {
      rate.updatedBy = req.user.id;
      await rate.save();
    }

    const populatedRate = await rate.populate('pickupPlant', 'name');
    clearRateCache();
    res.status(200).json({ success: true, message: 'Freight rate updated successfully.', data: populatedRate });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete (deactivate) a freight rate
// @route   DELETE /api/v1/freight-master/:id
// @access  Private (admin, superadmin)
exports.deleteRate = async (req, res, next) => {
  try {
    const rate = await FreightMaster.findById(req.params.id);
    if (!rate) {
      return res.status(404).json({ success: false, message: 'Freight rate not found.' });
    }

    // Toggle active status
    const previousStatus = rate.isActive;
    rate.isActive = !rate.isActive;
    rate.updatedBy = req.user.id;

    // Log the status toggle
    await FreightAuditLog.create({
      freightMaster: rate._id,
      plantId: rate.pickupPlant || null,
      destinationName: rate.destinationName || '',
      plantName: rate.pickupPlantName || '',
      changedField: 'isActive',
      previousValue: previousStatus,
      newValue: rate.isActive,
      userName: req.user.name || req.user.email,
      updatedBy: req.user.id,
      timestamp: new Date(),
    });

    await rate.save();
    clearRateCache();

    res.status(200).json({
      success: true,
      message: `Rate ${rate.isActive ? 'activated' : 'deactivated'} successfully.`,
      data: rate,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get Freight rate changes audit logs
// @route   GET /api/v1/freight-master/audit-logs
// @access  Private (admin, superadmin)
exports.getAuditLogs = async (req, res, next) => {
  try {
    const logs = await FreightAuditLog.find()
      .populate({
        path: 'freightMaster',
        select: 'destinationName pickupPlant',
        populate: { path: 'pickupPlant', select: 'name' }
      })
      .populate('updatedBy', 'name email')
      .sort({ timestamp: -1 })
      .limit(100);

    res.status(200).json({ success: true, count: logs.length, data: logs });
  } catch (err) {
    next(err);
  }
};
