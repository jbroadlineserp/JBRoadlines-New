const { FirestoreModel } = require('./firestoreHelper');

const MileageLog = new FirestoreModel('mileageLogs', {
  mode: 'monthly',
  idPrefix: 'mil',
  dateFields: ['date', 'createdAt'],
  buildMonthSummary: (records) => {
    const byVehicle = {};
    for (const l of records) {
      const vId = typeof l.vehicle === 'object' ? (l.vehicle?._id || l.vehicle?.id) : l.vehicle;
      if (!vId) continue;
      if (!byVehicle[vId]) {
        byVehicle[vId] = { totalKm: 0, totalFuelLitres: 0, totalCost: 0, logCount: 0 };
      }
      byVehicle[vId].totalKm += Number(l.kmTravelled) || 0;
      byVehicle[vId].totalFuelLitres += Number(l.fuelLitres) || 0;
      byVehicle[vId].totalCost += Number(l.totalCost) || 0;
      byVehicle[vId].logCount += 1;
    }
    return { byVehicle };
  },
});

module.exports = MileageLog;
