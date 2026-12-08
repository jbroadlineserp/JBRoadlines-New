const { FirestoreModel, nextCounter } = require('./firestoreHelper');
const { getMonthKey } = require('./firestoreQueryUtils');

const Trip = new FirestoreModel('trips', {
  mode: 'monthly',
  idPrefix: 'trip',
  dateFields: ['scheduledDeparture', 'createdAt'],
  virtuals: {
    totalExpenses: (doc) => {
      return (doc.expenses || []).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    },
    netProfit: (doc) => {
      const totalExp = (doc.expenses || []).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      return (Number(doc.freight?.amount) || 0) - totalExp;
    },
  },
  beforeCreate: async (data) => {
    if (!data.tripNumber) {
      const ym = getMonthKey(data.scheduledDeparture || data.createdAt, true).replace('-', '');
      const seq = await nextCounter('trips', `byMonth.${ym}`);
      data.tripNumber = `JBR-TRIP-${ym}-${String(seq).padStart(4, '0')}`;
    }
    return data;
  },
  buildMonthSummary: (records) => {
    const stats = {
      totalFreight: 0,
      totalExpenses: 0,
      byStatus: {},
      byPlant: {},
      byCustomer: {},
      byDriver: {},
      byVehicle: {},
    };

    for (const t of records) {
      const st = t.status || 'scheduled';
      stats.byStatus[st] = (stats.byStatus[st] || 0) + 1;
      if (st === 'cancelled') continue;

      const freightAmt = Number(t.freight?.amount) || 0;
      stats.totalFreight += freightAmt;
      const expSum = (t.expenses || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);
      stats.totalExpenses += expSum;

      if (t.pickupPlant) {
        if (!stats.byPlant[t.pickupPlant]) {
          stats.byPlant[t.pickupPlant] = { plantId: t.pickupPlantId || null, tripCount: 0, freightAmount: 0 };
        }
        stats.byPlant[t.pickupPlant].tripCount += 1;
        stats.byPlant[t.pickupPlant].freightAmount += freightAmt;
      }

      const cId = typeof t.customer === 'object' ? (t.customer?._id || t.customer?.id) : t.customer;
      if (cId) {
        if (!stats.byCustomer[cId]) {
          stats.byCustomer[cId] = { companyName: t.customerName || '', tripCount: 0, freightAmount: 0 };
        }
        stats.byCustomer[cId].tripCount += 1;
        stats.byCustomer[cId].freightAmount += freightAmt;
      }

      const dId = typeof t.driver === 'object' ? (t.driver?._id || t.driver?.id) : t.driver;
      if (dId) {
        if (!stats.byDriver[dId]) {
          stats.byDriver[dId] = { tripCount: 0, totalKm: 0 };
        }
        stats.byDriver[dId].tripCount += 1;
        stats.byDriver[dId].totalKm += Number(t.actualKm) || Number(t.distanceKm) || 0;
      }

      const vId = typeof t.vehicle === 'object' ? (t.vehicle?._id || t.vehicle?.id) : t.vehicle;
      if (vId) {
        if (!stats.byVehicle[vId]) {
          stats.byVehicle[vId] = { tripCount: 0, freightAmount: 0, loadingAmount: 0, unloadingAmount: 0 };
        }
        stats.byVehicle[vId].tripCount += 1;
        stats.byVehicle[vId].freightAmount += freightAmt;
        stats.byVehicle[vId].loadingAmount += Number(t.loadingAmount) || 0;
        stats.byVehicle[vId].unloadingAmount += Number(t.unloadingAmount) || 0;
      }
    }

    return { stats };
  },
});

module.exports = Trip;
