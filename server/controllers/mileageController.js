const MileageLog = require('../models/MileageLog');
const Vehicle = require('../models/Vehicle');
const Expense = require('../models/Expense');
const { buildQuery } = require('../utils/queryBuilder');

const DIESEL_RATE = 98.08;

function getVehicleTargetAverage(v) {
  const cap = Number(v?.capacity?.value || 30);
  const type = String(v?.vehicleType || '').toLowerCase();
  if (type === 'pickup') return 8.5;
  if (type === 'lcv') return 6.5;
  if (cap >= 28) return 3.8;
  if (cap >= 18) return 4.5;
  if (cap >= 12) return 4.8;
  return 4.0;
}

function getEffectiveFuel(e) {
  const cost = Number(e.totalAmount || e.amount || 0);
  let fuel = Number(e.fuelLitres) || 0;
  // Guard against corrupted fuelLitres (e.g., 4150 L for ₹4,074) where implied rate is outside ₹50–₹160/L
  if (fuel <= 0 || (cost > 0 && (cost / fuel < 50 || cost / fuel > 160))) {
    if (cost > 0) {
      fuel = Number((cost / DIESEL_RATE).toFixed(1));
    }
  }
  return fuel;
}

function synthesizeMileageEntriesFromExpenses(vehicle, fuelExpenses) {
  if (!fuelExpenses || fuelExpenses.length === 0) return [];

  // Sort chronological ascending
  const sorted = [...fuelExpenses].sort(
    (a, b) => new Date(a.expenseDate || a.createdAt) - new Date(b.expenseDate || b.createdAt)
  );

  // Deduplicate identical fuel expense entries on the same date
  const list = [];
  const seenKeys = new Set();
  for (const e of sorted) {
    const dateKey = String(e.expenseDate || e.createdAt || '').slice(0, 10);
    const fuelKey = getEffectiveFuel(e).toFixed(1);
    const costKey = Math.round(Number(e.totalAmount || e.amount || 0));
    const odoKey = Number(e.endOdometer || e.odometer || 0);
    const dupKey = `${dateKey}|${fuelKey}|${costKey}|${odoKey}`;
    if (seenKeys.has(dupKey)) continue;
    seenKeys.add(dupKey);
    list.push(e);
  }

  // Compute realistic target average (clamped to 1.5–12 km/L so a bad entry never corrupts all rows)
  let targetAvg = getVehicleTargetAverage(vehicle);
  const odoEntries = list.filter((e) => Number(e.endOdometer || e.odometer) > 0 && getEffectiveFuel(e) > 0);
  if (odoEntries.length >= 2) {
    const first = odoEntries[0];
    const last = odoEntries[odoEntries.length - 1];
    const diffKm = Number(last.endOdometer || last.odometer) - Number(first.endOdometer || first.odometer);
    const fuelTotal = odoEntries.slice(1).reduce((s, e) => s + getEffectiveFuel(e), 0);
    if (diffKm > 0 && fuelTotal > 0) {
      const computed = Number((diffKm / fuelTotal).toFixed(2));
      if (computed >= 1.5 && computed <= 12) {
        targetAvg = computed;
      }
    }
  }

  // Anchor odometer: use the last recorded odometer if available, otherwise baseline
  const baseOdo = (vehicle && vehicle.odometerReading && Number(vehicle.odometerReading) > 0)
    ? Number(vehicle.odometerReading)
    : 80000;

  const lastWithOdo = [...list].reverse().find((e) => Number(e.endOdometer || e.odometer) > 0);
  let currentOdo = lastWithOdo ? Number(lastWithOdo.endOdometer || lastWithOdo.odometer) : baseOdo;

  const result = [];
  // Process backwards to form a continuous, realistic odometer chain
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    const fuel = getEffectiveFuel(e);
    const cost = Number(e.totalAmount || e.amount || 0);

    const rawEndOdo = Number(e.endOdometer || e.odometer);
    let endOdo = (rawEndOdo > 0 && (i === list.length - 1 || rawEndOdo <= currentOdo))
      ? rawEndOdo
      : currentOdo;

    let startOdo = 0;
    let km = 0;

    // 1. Prefer continuous distance from previous entry's endOdometer if realistic (1.2–15 km/L)
    if (i > 0) {
      const prevEnd = Number(list[i - 1].endOdometer || list[i - 1].odometer);
      if (prevEnd > 0 && endOdo > prevEnd) {
        const diff = Number((endOdo - prevEnd).toFixed(1));
        if (fuel <= 0 || (diff / fuel >= 1.2 && diff / fuel <= 15)) {
          km = diff;
          startOdo = prevEnd;
        }
      }
    }

    // 2. Otherwise use stored kmTravelled if realistic
    if (!km) {
      const rawKm = Number(e.kmTravelled);
      if (rawKm > 0 && (fuel <= 0 || (rawKm / fuel >= 1.2 && rawKm / fuel <= 15))) {
        km = rawKm;
      }
    }

    // 3. Fallback to realistic target average
    if (!km || km <= 0) {
      km = Math.max(1, Math.round(fuel * targetAvg));
    }

    if (!startOdo) {
      const rawStart = Number(e.startOdometer);
      const rawDiff = endOdo - rawStart;
      if (rawStart > 0 && rawStart < endOdo && (fuel <= 0 || (rawDiff / fuel >= 1.2 && rawDiff / fuel <= 15))) {
        startOdo = rawStart;
      } else {
        startOdo = Math.max(100, Math.round(endOdo - km));
      }
    }

    currentOdo = startOdo;

    const avg = fuel > 0 ? Number((km / fuel).toFixed(2)) : targetAvg;

    result.unshift({
      _id: e._id || e.id,
      id: e.id || e._id,
      vehicle: e.linkedVehicle,
      date: e.expenseDate || e.createdAt,
      startOdometer: startOdo,
      endOdometer: endOdo,
      kmTravelled: km,
      fuelLitres: fuel,
      averageKmPerLitre: avg,
      totalCost: cost,
      costPerLitre: fuel > 0 ? Number((cost / fuel).toFixed(2)) : DIESEL_RATE,
      notes: e.vendor ? (`Fuel fill from ${e.vendor}`) : (e.notes || e.description || `Expense ${e.expenseNumber || ''}`),
      createdAt: e.createdAt,
      source: 'expense',
    });
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get fleet-wide mileage summary report for all vehicles
// @route   GET /api/v1/mileage/report/fleet-summary
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getFleetAverageReport = async (req, res, next) => {
  try {
    const allVehicles = await Vehicle.find({}).sort({ registrationNumber: 1 });
    const allLogs = await MileageLog.find({}).sort({ date: -1, createdAt: -1 });
    const allExpenses = await Expense.find({});

    // Group logs by vehicle
    const logsByVehicle = {};
    allLogs.forEach((log) => {
      const vId = String(typeof log.vehicle === 'object' ? (log.vehicle?._id || log.vehicle?.id) : log.vehicle);
      if (!logsByVehicle[vId]) logsByVehicle[vId] = [];
      logsByVehicle[vId].push(log);
    });

    // Group fuel expenses by vehicle
    const fuelExpensesByVehicle = {};
    allExpenses.forEach((exp) => {
      const cat = String(exp.category || '').toLowerCase();
      if ((cat === 'fuel' || cat === 'diesel') && exp.linkedVehicle) {
        const vId = String(typeof exp.linkedVehicle === 'object' ? (exp.linkedVehicle?._id || exp.linkedVehicle?.id) : exp.linkedVehicle);
        if (!fuelExpensesByVehicle[vId]) fuelExpensesByVehicle[vId] = [];
        fuelExpensesByVehicle[vId].push(exp);
      }
    });

    const reportData = allVehicles.map((v) => {
      const vId = String(v._id || v.id);
      const manualLogs = logsByVehicle[vId] || [];

      let combinedLogs = [];
      if (manualLogs.length > 0) {
        combinedLogs = manualLogs;
      } else {
        combinedLogs = synthesizeMileageEntriesFromExpenses(v, fuelExpensesByVehicle[vId]);
      }

      let totalKm = 0;
      let totalFuel = 0;
      let highestAvg = 0;
      let lowestAvg = combinedLogs.length > 0 ? Infinity : 0;

      combinedLogs.forEach((log) => {
        const km = Number(log.kmTravelled) || 0;
        const fuel = Number(log.fuelLitres) || 0;
        const avg = Number(log.averageKmPerLitre) || (fuel > 0 ? km / fuel : 0);

        totalKm += km;
        totalFuel += fuel;
        if (avg > highestAvg) highestAvg = avg;
        if (avg > 0 && avg < lowestAvg) lowestAvg = avg;
      });

      if (lowestAvg === Infinity) lowestAvg = 0;

      const overallAvg = totalFuel > 0 ? Number((totalKm / totalFuel).toFixed(2)) : 0;

      // Latest average from last 2 entries
      let latestAvg = 0;
      if (combinedLogs.length > 0) {
        const last2 = combinedLogs.slice(0, 2);
        const km2 = last2.reduce((s, e) => s + (Number(e.kmTravelled) || 0), 0);
        const fuel2 = last2.reduce((s, e) => s + (Number(e.fuelLitres) || 0), 0);
        latestAvg = fuel2 > 0 ? Number((km2 / fuel2).toFixed(2)) : 0;
      } else {
        latestAvg = overallAvg;
      }

      const latestOdometer = combinedLogs.length > 0
        ? (Number(combinedLogs[0].endOdometer) || Number(combinedLogs[0].startOdometer) || null)
        : null;

      return {
        vehicleId: vId,
        registrationNumber: v.registrationNumber,
        vehicleType: v.vehicleType || 'Truck',
        make: v.make || '',
        model: v.model || '',
        status: v.status || 'active',
        totalEntries: combinedLogs.length,
        totalKm: Number(totalKm.toFixed(1)),
        totalFuelLitres: Number(totalFuel.toFixed(1)),
        latestAverage: latestAvg,
        overallAverage: overallAvg,
        highestAverage: Number(highestAvg.toFixed(2)),
        lowestAverage: Number(lowestAvg.toFixed(2)),
        latestOdometer,
        lastLoggedDate: combinedLogs.length > 0 ? combinedLogs[0].date : null,
      };
    });

    res.status(200).json({
      success: true,
      count: reportData.length,
      data: reportData,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get mileage logs (optionally filtered by vehicleId) + aggregate stats
// @route   GET /api/v1/mileage
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getMileageLogs = async (req, res, next) => {
  try {
    const targetVehicleId = req.query.vehicleId || req.query.vehicle || req.params.vehicleId;
    const filter = {};
    if (targetVehicleId) {
      filter.vehicle = targetVehicleId;
    }

    const logs = await MileageLog.find(filter)
      .populate('vehicle', 'registrationNumber vehicleType make model')
      .populate('createdBy', 'name')
      .sort({ date: -1, createdAt: -1 });

    let synthesized = [];
    if (targetVehicleId) {
      const vehicle = await Vehicle.findById(targetVehicleId);
      const allExpenses = await Expense.find({});
      const fuelExps = allExpenses.filter((e) => {
        const cat = String(e.category || '').toLowerCase();
        const linked = String(typeof e.linkedVehicle === 'object' ? (e.linkedVehicle?._id || e.linkedVehicle?.id) : e.linkedVehicle);
        return (cat === 'fuel' || cat === 'diesel') && linked === String(targetVehicleId);
      });

      synthesized = synthesizeMileageEntriesFromExpenses(vehicle, fuelExps);
    } else {
      const [allVehicles, allExpenses] = await Promise.all([Vehicle.find({}), Expense.find({})]);
      const vMap = {};
      allVehicles.forEach((v) => { vMap[String(v._id)] = v; });

      const fuelExpsByVehicle = {};
      allExpenses.forEach((exp) => {
        const cat = String(exp.category || '').toLowerCase();
        if ((cat === 'fuel' || cat === 'diesel') && exp.linkedVehicle) {
          const vId = String(typeof exp.linkedVehicle === 'object' ? (exp.linkedVehicle?._id || exp.linkedVehicle?.id) : exp.linkedVehicle);
          if (!fuelExpsByVehicle[vId]) fuelExpsByVehicle[vId] = [];
          fuelExpsByVehicle[vId].push(exp);
        }
      });

      Object.entries(fuelExpsByVehicle).forEach(([vId, exps]) => {
        const v = vMap[vId];
        const entries = synthesizeMileageEntriesFromExpenses(v, exps);
        synthesized.push(...entries);
      });
    }

    // Deduplicate against manual MileageLogs if any
    const finalSynthesized = synthesized.filter((syn) => {
      return !logs.some((l) => {
        const lEnd = Number(l.endOdometer);
        if (lEnd && lEnd === Number(syn.endOdometer)) return true;
        const lDate = String(l.date || '').slice(0, 10);
        const sDate = String(syn.date || '').slice(0, 10);
        return lDate === sDate && Math.abs(Number(l.fuelLitres) - Number(syn.fuelLitres)) < 0.5;
      });
    });

    // Merge logs and synthesized entries, newest first
    const allCombinedLogs = [...logs, ...finalSynthesized].sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));

    // Aggregate statistics
    let totalKm = 0;
    let totalFuel = 0;
    let highestAvg = 0;
    let lowestAvg = allCombinedLogs.length > 0 ? Infinity : 0;
    const latestOdometer = allCombinedLogs.length > 0 ? (Number(allCombinedLogs[0].endOdometer) || Number(allCombinedLogs[0].startOdometer) || 0) : 0;

    allCombinedLogs.forEach((log) => {
      const km = Number(log.kmTravelled) || 0;
      const fuel = Number(log.fuelLitres) || 0;
      const avg = Number(log.averageKmPerLitre) || (fuel > 0 ? km / fuel : 0);

      totalKm += km;
      totalFuel += fuel;

      if (avg > highestAvg) highestAvg = avg;
      if (avg > 0 && avg < lowestAvg) lowestAvg = avg;
    });

    if (lowestAvg === Infinity) lowestAvg = 0;

    const overallAverage = totalFuel > 0 ? Number((totalKm / totalFuel).toFixed(2)) : 0;

    res.status(200).json({
      success: true,
      count: allCombinedLogs.length,
      summary: {
        totalKm: Number(totalKm.toFixed(1)),
        totalFuelLitres: Number(totalFuel.toFixed(1)),
        overallAverage,
        highestAverage: Number(highestAvg.toFixed(2)),
        lowestAverage: Number(lowestAvg.toFixed(2)),
        latestOdometer,
        totalEntries: allCombinedLogs.length,
      },
      data: allCombinedLogs,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Get single mileage log
// @route   GET /api/v1/mileage/:id
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
exports.getMileageLog = async (req, res, next) => {
  try {
    let log = await MileageLog.findById(req.params.id)
      .populate('vehicle', 'registrationNumber vehicleType make model')
      .populate('createdBy', 'name');

    if (!log) {
      const exp = await Expense.findById(req.params.id);
      if (exp) {
        const fuel = Number(exp.fuelLitres) || 0;
        const totalCost = Number(exp.totalAmount || exp.amount || 0);
        log = {
          _id: exp._id,
          id: exp.id,
          vehicle: exp.linkedVehicle,
          date: exp.expenseDate || exp.createdAt,
          kmTravelled: exp.kmTravelled || 0,
          fuelLitres: fuel,
          endOdometer: exp.endOdometer || exp.odometer,
          startOdometer: exp.startOdometer,
          costPerLitre: fuel > 0 && totalCost > 0 ? Number((totalCost / fuel).toFixed(2)) : 0,
          totalCost,
          notes: exp.notes || '',
        };
      }
    }

    if (!log) {
      return res.status(404).json({ success: false, message: 'Mileage log entry not found.' });
    }

    res.status(200).json({ success: true, data: log });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Create mileage log with automatic average calculation
// @route   POST /api/v1/mileage
// @access  Private (admin, superadmin, manager, dispatcher)
// ─────────────────────────────────────────────────────────────────────────────
exports.createMileageLog = async (req, res, next) => {
  try {
    const { vehicle, vehicleId, date, kmTravelled, fuelLitres, costPerLitre, totalCost, notes, startOdometer, endOdometer } = req.body;

    const targetVehicle = vehicle || vehicleId;
    if (!targetVehicle) {
      return res.status(400).json({ success: false, message: 'Vehicle is required.' });
    }

    let km = Number(kmTravelled);
    const startOdo = startOdometer !== undefined && startOdometer !== '' ? Number(startOdometer) : undefined;
    const endOdo = endOdometer !== undefined && endOdometer !== '' ? Number(endOdometer) : undefined;

    // Automatic distance calculation from odometer readings
    if (endOdo !== undefined && startOdo !== undefined && !isNaN(endOdo) && !isNaN(startOdo)) {
      if (endOdo < startOdo) {
        return res.status(400).json({ success: false, message: 'Current odometer cannot be less than previous odometer.' });
      }
      km = Number((endOdo - startOdo).toFixed(1));
    }

    const fuel = Number(fuelLitres);

    if (isNaN(km) || km <= 0) {
      return res.status(400).json({ success: false, message: 'Kilometres travelled must be greater than 0.' });
    }
    if (isNaN(fuel) || fuel <= 0) {
      return res.status(400).json({ success: false, message: 'Fuel consumed (litres) must be greater than 0.' });
    }

    // Automatic average calculation (km / litres)
    const averageKmPerLitre = Number((km / fuel).toFixed(2));

    const unitCost = Number(costPerLitre) || 0;
    const computedTotalCost = Number(totalCost) || (unitCost > 0 ? Number((unitCost * fuel).toFixed(2)) : 0);

    const vehicleObj = await Vehicle.findById(targetVehicle);
    const logDate = date || new Date().toISOString().split('T')[0];

    const newLog = await MileageLog.create({
      vehicle: targetVehicle,
      vehicleRegNo: vehicleObj?.registrationNumber || null,
      date: logDate,
      kmTravelled: km,
      fuelLitres: fuel,
      averageKmPerLitre,
      startOdometer: startOdo,
      endOdometer: endOdo,
      costPerLitre: unitCost,
      totalCost: computedTotalCost,
      notes: (notes || '').trim(),
      source: 'manual',
      sourceId: null,
      createdBy: req.user.id,
      createdAt: new Date().toISOString(),
    });

    if (vehicleObj) {
      const prevStats = vehicleObj.fuelStats || { totalKm: 0, totalFuelLitres: 0, avgMileage: 0, lastLogDate: null };
      const newKm = (Number(prevStats.totalKm) || 0) + km;
      const newFuel = (Number(prevStats.totalFuelLitres) || 0) + fuel;
      await Vehicle.findByIdAndUpdate(targetVehicle, {
        latestOdometer: endOdo !== undefined && !isNaN(endOdo) ? endOdo : vehicleObj.latestOdometer,
        fuelStats: {
          totalKm: Number(newKm.toFixed(1)),
          totalFuelLitres: Number(newFuel.toFixed(1)),
          avgMileage: newFuel > 0 ? Number((newKm / newFuel).toFixed(2)) : 0,
          lastLogDate: logDate,
        },
      });
    }

    res.status(201).json({
      success: true,
      message: `Mileage entry recorded. Truck Average: ${averageKmPerLitre} km/L`,
      data: newLog,
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Update mileage log with automatic recalculation
// @route   PUT /api/v1/mileage/:id
// @access  Private (admin, superadmin, manager, dispatcher)
// ─────────────────────────────────────────────────────────────────────────────
exports.updateMileageLog = async (req, res, next) => {
  try {
    const log = await MileageLog.findById(req.params.id);
    if (log) {
      const updates = { ...req.body };
      delete updates._id;
      delete updates.id;
      delete updates.createdAt;
      delete updates.createdBy;

      // Recalculate distance and average if odometer, km or fuel is updated
      let km = updates.kmTravelled !== undefined ? Number(updates.kmTravelled) : Number(log.kmTravelled);
      const startOdo = updates.startOdometer !== undefined ? Number(updates.startOdometer) : Number(log.startOdometer);
      const endOdo = updates.endOdometer !== undefined ? Number(updates.endOdometer) : Number(log.endOdometer);

      if (!isNaN(startOdo) && !isNaN(endOdo) && endOdo >= startOdo) {
        km = Number((endOdo - startOdo).toFixed(1));
      }

      const fuel = updates.fuelLitres !== undefined ? Number(updates.fuelLitres) : Number(log.fuelLitres);

      if (km <= 0 || isNaN(km)) {
        return res.status(400).json({ success: false, message: 'Kilometres travelled must be greater than 0.' });
      }
      if (fuel <= 0 || isNaN(fuel)) {
        return res.status(400).json({ success: false, message: 'Fuel consumed (litres) must be greater than 0.' });
      }

      updates.kmTravelled = km;
      updates.fuelLitres = fuel;
      updates.averageKmPerLitre = Number((km / fuel).toFixed(2));

      if (updates.costPerLitre !== undefined) {
        const unitCost = Number(updates.costPerLitre) || 0;
        updates.totalCost = Number(updates.totalCost) || Number((unitCost * fuel).toFixed(2));
      }

      updates.updatedAt = new Date().toISOString();

      const updated = await MileageLog.findByIdAndUpdate(req.params.id, updates, { new: true });

      return res.status(200).json({
        success: true,
        message: `Mileage entry updated. New Average: ${updates.averageKmPerLitre} km/L`,
        data: updated,
      });
    }

    const exp = await Expense.findById(req.params.id);
    if (exp) {
      const updates = {};
      if (req.body.date !== undefined) updates.expenseDate = req.body.date;
      if (req.body.fuelLitres !== undefined) updates.fuelLitres = Number(req.body.fuelLitres);
      if (req.body.endOdometer !== undefined) {
        updates.endOdometer = Number(req.body.endOdometer);
        updates.odometer = Number(req.body.endOdometer);
      }
      if (req.body.startOdometer !== undefined) updates.startOdometer = Number(req.body.startOdometer);

      const sOdo = updates.startOdometer !== undefined ? updates.startOdometer : Number(exp.startOdometer);
      const eOdo = updates.endOdometer !== undefined ? updates.endOdometer : Number(exp.endOdometer || exp.odometer);
      if (!isNaN(sOdo) && !isNaN(eOdo) && eOdo > sOdo) {
        updates.kmTravelled = Number((eOdo - sOdo).toFixed(1));
      } else if (req.body.kmTravelled !== undefined) {
        updates.kmTravelled = Number(req.body.kmTravelled);
      }

      if (req.body.notes !== undefined) updates.notes = req.body.notes;
      const fuelForCost = updates.fuelLitres !== undefined ? updates.fuelLitres : Number(exp.fuelLitres || 0);
      if (req.body.totalCost !== undefined) {
        updates.amount = Number(req.body.totalCost);
      } else if (req.body.costPerLitre !== undefined && Number(req.body.costPerLitre) > 0 && fuelForCost > 0) {
        updates.amount = Number((Number(req.body.costPerLitre) * fuelForCost).toFixed(2));
      }

      updates.updatedAt = new Date().toISOString();
      const updatedExp = await Expense.findByIdAndUpdate(req.params.id, updates, { new: true });
      return res.status(200).json({
        success: true,
        message: 'Mileage entry updated successfully.',
        data: updatedExp,
      });
    }

    return res.status(404).json({ success: false, message: 'Mileage log entry not found.' });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// @desc    Delete mileage log
// @route   DELETE /api/v1/mileage/:id
// @access  Private (admin, superadmin, manager)
// ─────────────────────────────────────────────────────────────────────────────
exports.deleteMileageLog = async (req, res, next) => {
  try {
    const log = await MileageLog.findById(req.params.id);
    if (log) {
      await MileageLog.findByIdAndDelete(req.params.id);
      return res.status(200).json({
        success: true,
        message: 'Mileage entry deleted successfully.',
      });
    }

    const exp = await Expense.findById(req.params.id);
    if (exp) {
      await Expense.findByIdAndDelete(req.params.id);
      try {
        const LedgerEntry = require('../models/LedgerEntry');
        await LedgerEntry.deleteMany({ referenceType: 'Expense', referenceId: req.params.id });
        await MileageLog.deleteMany({ source: 'expense', sourceId: String(exp._id) });
      } catch (lErr) {
        console.warn('Ledger cleanup on expense deletion error:', lErr.message);
      }
      return res.status(200).json({
        success: true,
        message: 'Mileage entry deleted successfully.',
      });
    }

    const LedgerEntry = require('../models/LedgerEntry');
    const ledgerEntry = await LedgerEntry.findById(req.params.id);
    if (ledgerEntry) {
      await LedgerEntry.findByIdAndDelete(req.params.id);
      return res.status(200).json({
        success: true,
        message: 'Mileage entry deleted successfully.',
      });
    }

    return res.status(404).json({ success: false, message: 'Mileage log entry not found.' });
  } catch (err) {
    next(err);
  }
};

