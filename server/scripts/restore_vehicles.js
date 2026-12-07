/**
 * JB Roadlines ERP — Restore / Upsert 48 Real Vehicles
 *
 * Usage:  node scripts/restore_vehicles.js
 *
 * This script:
 *   - Connects to MongoDB
 *   - Upserts (insert-if-not-exists) all 48 real vehicles from VEHICLE NUBER.pdf
 *   - Does NOT delete or wipe any other data (trips, drivers, customers, etc.)
 *   - Safe to run multiple times — already-existing vehicles are skipped
 */

const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

// Load .env from server directory
const envPath = path.resolve(__dirname, '..', '.env');
dotenv.config({ path: envPath });

const Vehicle = require('../models/Vehicle');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseDate(str) {
  if (!str || !str.trim()) return null;
  const s = str.trim();
  if (/^\*+$/.test(s)) return null;
  if (s.toUpperCase() === 'FREE') return null;
  if (s.toUpperCase() === 'NO') return null;
  if (s.toUpperCase() === 'LTT') return null;
  const m = s.match(/^(\d{1,2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const mon = parseInt(m[2], 10) - 1;
  const yr  = parseInt(m[3], 10);
  if (yr < 2020 || yr > 2050) return null;
  return new Date(Date.UTC(yr, mon, day));
}

function normalizeReg(raw) {
  let r = raw.replace(/\s+/g, '').toUpperCase();
  const m = r.match(/^([A-Z]{2})(\d{2})([A-Z]{1,2})(\d{4})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}-${m[4]}`;
  return r;
}

function buildVehicle(row) {
  const [rawReg, roadTex, puc, fitness, insurance, cll, gujaratPermit, nationalPermit, loanClosing] = row;
  const reg = normalizeReg(rawReg);
  const isLTT = roadTex === 'LTT';
  const roadTaxExpiry = isLTT ? null : parseDate(roadTex);
  const natPermitDate = parseDate(nationalPermit);
  const loanDate = parseDate(loanClosing);
  const isLoanFree = (loanClosing || '').toUpperCase() === 'FREE';

  const docs = {
    rc: { number: `RC-${reg}` },
    pollution: { expiryDate: parseDate(puc) },
    fitness: { expiryDate: parseDate(fitness) },
    insurance: { expiryDate: parseDate(insurance) },
    cll: { expiryDate: parseDate(cll) },
    statePermit: { expiryDate: parseDate(gujaratPermit) },
  };

  if (natPermitDate) docs.nationalPermit = { expiryDate: natPermitDate };

  if (!isLTT && roadTaxExpiry) {
    docs.roadTax = { expiryDate: roadTaxExpiry };
  } else if (isLTT) {
    docs.lifetimeTax = { number: 'LTT' };
  }

  return {
    registrationNumber: reg,
    vehicleType: 'truck',
    make: 'Tata',
    model: 'Signa 4825.T',
    year: 2022,
    capacity: { value: 30, unit: 'tons' },
    fuelType: 'diesel',
    status: 'available',
    isActive: true,
    odometerReading: 0,
    documents: docs,
    ...(loanDate && !isLoanFree ? { emiEndDate: loanDate } : {}),
  };
}

// ─── 48 Real Vehicles (from VEHICLE NUBER.pdf) ────────────────────────────────
// Columns: reg, roadTex, puc, fitness, insurance, cll, gujaratPermit, nationalPermit, loanClosing
const vehicleRawData = [
  ['GJ04AW7335', 'LTT', '15-07-2026', '16-07-2026', '12-07-2026', '16-01-2027', '17-07-2026', 'NO',          '10-07-2028'],
  ['GJ04AT6172', 'LTT', '19-08-2026', '18-09-2026', '04-09-2026', '04-09-2026', '29-04-2031', 'NO',          'FREE'],
  ['GJ04AW4372', 'LTT', '05-04-2027', '30-08-2027', '11-08-2026', '03-09-2026', '13-12-2026', 'NO',          '10-08-2026'],
  ['GJ04AT7332', 'LTT', '12-05-2026', '04-08-2026', '27-10-2026', '19-08-2026', '16-09-2030', 'NO',          'FREE'],
  ['GJ04AX7232', 'LTT', '15-07-2026', '16-07-2027', '12-07-2026', '16-01-2026', '17-07-2028', 'NO',          '10-07-2028'],
  ['GJ04AT7358', 'LTT', '19-08-2026', '07-09-2026', '04-08-2026', '04-09-2026', '16-09-2030', 'NO',          'FREE'],
  ['GJ04AW7244', 'LTT', '15-07-2026', '16-07-2026', '12-07-2026', '16-01-2027', '17-07-2028', 'NO',          '10-07-2028'],
  ['GJ04AW7224', 'LTT', '24-12-2026', '25-12-2027', '22-12-2026', '05-01-2027', '24-08-2026', 'NO',          'FREE'],
  ['GJ04AX1217', 'LTT', '02-06-2026', '02-06-2027', '02-06-2026', '04-09-2026', '02-06-2030', 'NO',          null],
  ['GJ04AT6636', 'LTT', '08-07-2026', '22-07-2026', '10-07-2026', '04-08-2026', '04-02-2031', 'NO',          'FREE'],
  ['GJ04AT6743', '31-03-2027', '02-08-2026', '24-02-2027', '03-02-2027', null,         'NO',          'NO',          'FREE'],
  ['GJ04AT8847', 'LTT', '30-06-2026', '02-10-2027', '01-10-2026', '25-07-2027', '29-09-2027', 'NO',          'FREE'],
  ['GJ32T7232',  'LTT', '30-06-2026', '06-08-2026', '04-07-2026', '25-02-2027', '29-10-2030', 'NO',          'FREE'],
  ['GJ32T7358',  'LTT', '30-06-2026', '06-08-2026', '04-07-2026', '25-02-2027', '19-01-2031', 'NO',          'FREE'],
  ['GJ04AT8678', 'LTT', '30-06-2026', '02-10-2027', '22-09-2026', '31-12-2026', '29-12-2027', '29-12-2026', 'FREE'],
  ['GJ04AT8779', 'LTT', '30-06-2026', '02-10-2027', '22-09-2026', '31-12-2026', '27-02-2029', '27-02-2027', 'FREE'],
  ['GJ04AT8907', 'LTT', '30-06-2026', '02-10-2027', '22-09-2026', '31-12-2026', '29-12-2027', '29-12-2026', 'FREE'],
  ['GJ04AT8959', 'LTT', '30-06-2026', '13-11-2027', '12-11-2026', '31-12-2026', '27-02-2029', '27-02-2027', 'FREE'],
  ['GJ04AT8893', 'LTT', '30-06-2026', '13-11-2027', '12-11-2026', '31-12-2026', '27-02-2029', '27-02-2027', 'FREE'],
  ['GJ04AW8295', 'LTT', '15-01-2027', '29-12-2027', '27-12-2026', '25-01-2027', '09-01-2029', 'NO',          '20-12-2027'],
  ['GJ04AW8229', 'LTT', '15-01-2027', '29-12-2027', '27-12-2026', '06-02-2027', '09-01-2029', 'NO',          '20-12-2027'],
  ['GJ04AW8032', 'LTT', '15-01-2027', '29-12-2027', '27-12-2026', '31-01-2027', '09-01-2029', 'NO',          '20-12-2027'],
  ['GJ04AW8075', 'LTT', '15-01-2027', '29-12-2027', '27-12-2026', '25-01-2027', '09-01-2029', 'NO',          '20-12-2027'],
  ['GJ04AW8256', 'LTT', '15-01-2027', '29-12-2027', '27-12-2026', '31-01-2027', '09-01-2029', 'NO',          '20-12-2027'],
  ['GJ04AW4350', 'LTT', '28-07-2026', '05-09-2027', '11-08-2026', '15-09-2026', '03-10-2026', '03-10-2026', '10-08-2026'],
  ['GJ04AW5076', 'LTT', '02-12-2026', '29-05-2026', '26-05-2026', '30-05-2026', '21-07-2029', '21-07-2026', 'FREE'],
  ['GJ04AW5457', 'LTT', '02-12-2026', '29-05-2026', '26-05-2026', '30-05-2026', '21-07-2029', '21-07-2026', 'FREE'],
  ['GJ04AW5472', 'LTT', '02-12-2026', '12-05-2026', '14-04-2027', '30-05-2026', '21-03-2029', '21-03-2026', 'FREE'],
  ['GJ04AW6028', 'LTT', '24-12-2026', '16-10-2026', '12-10-2026', '24-11-2026', '21-07-2029', '21-07-2026', '15-02-2027'],
  ['GJ04AW6119', 'LTT', '24-12-2026', '16-10-2026', '12-10-2026', '24-11-2026', '21-07-2029', '21-07-2026', '15-02-2027'],
  ['GJ04AW6646', 'LTT', '16-03-2027', '19-03-2027', '17-03-2027', '31-07-2026', '27-08-2028', '27-08-2026', '20-03-2027'],
  ['GJ04AW6799', 'LTT', '16-03-2027', '19-03-2027', '17-03-2027', '31-07-2026', '27-08-2028', '27-08-2026', '20-03-2027'],
  ['GJ04AW6803', 'LTT', '16-03-2027', '19-03-2027', '17-03-2027', '31-07-2026', '20-08-2028', '20-08-2026', '20-03-2027'],
  ['GJ04AW6930', 'LTT', '16-03-2027', '19-03-2027', '17-03-2027', '31-07-2026', '27-08-2028', '27-08-2026', '20-03-2027'],
  ['GJ04AW6944', 'LTT', '16-03-2027', '19-03-2027', '17-03-2027', '31-07-2026', '27-08-2028', '27-08-2026', '20-03-2027'],
  ['GJ32T6789',  'LTT', '30-06-2026', '06-08-2026', '04-07-2026', '25-02-2027', '19-11-2030', '19-11-2026', 'FREE'],
  ['GJ32T7224',  'LTT', '30-06-2026', '06-08-2026', '04-07-2026', '25-02-2027', '19-11-2030', '19-11-2026', 'FREE'],
  ['GJ04AT7232', 'LTT', '15-01-2027', '28-12-2026', '27-12-2026', '21-12-2027', '30-09-2029', '02-04-2027', 'FREE'],
  ['GJ04AW7232', 'LTT', '11-08-2026', '19-08-2027', '31-05-2026', '11-02-2027', '19-06-2029', '19-06-2026', 'FREE'],
  ['GJ04AW7332', 'LTT', '07-04-2027', '07-07-2027', '16-06-2026', '13-07-2026', '29-07-2026', '29-07-2026', '15-06-2026'],
  ['GJ04AW7358', 'LTT', '02-12-2026', '17-12-2027', '03-12-2026', null,         '21-03-2029', '21-03-2026', 'FREE'],
  ['GJ04AX7224', 'LTT', '27-10-2026', '03-11-2026', '18-10-2026', null,         '06-11-2029', '06-11-2026', '20-10-2028'],
  ['GJ04AX5177', 'LTT', '30-01-2027', '29-01-2028', '09-01-2027', null,         '30-01-2031', '30-01-2027', '10-01-2031'],
  ['GJ04AX7233', 'LTT', '19-01-2027', '19-01-2028', '19-01-2027', null,         '28-01-2031', '28-01-2027', '20-01-2031'],
  ['GJ32T9018',  'LTT', '30-06-2026', '06-08-2026', '04-07-2026', '25-02-2027', '16-02-2031', 'NO',          'FREE'],
  ['GJ04EA6789', 'LTT', '18-05-2027', '02-08-2037', '28-06-2026', null,         null,          null,          '06-10-2026'],
  ['GJ04FA7232', 'LTT', '27-02-2041', '27-02-2041', '27-02-2029', null,         null,          null,          '05-03-2031'],
  ['GJ04EP7232', 'LTT', '29-07-2026', '29-07-2040', '29-07-2028', null,         null,          null,          null],
];

// ─── Main ─────────────────────────────────────────────────────────────────────
async function restoreVehicles() {
  try {
    console.log('\n🔌  Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGO_URI, { dbName: 'jb_roadlines_erp' });
    console.log('✅  MongoDB connected.\n');

    const vehicles = vehicleRawData.map(buildVehicle);

    let inserted = 0;
    let skipped  = 0;

    for (const v of vehicles) {
      const exists = await Vehicle.findOne({ registrationNumber: v.registrationNumber });
      if (exists) {
        console.log(`   – Skipped (already exists): ${v.registrationNumber}`);
        skipped++;
      } else {
        await Vehicle.create(v);
        console.log(`   ✓ Inserted: ${v.registrationNumber}`);
        inserted++;
      }
    }

    console.log('\n══════════════════════════════════════════');
    console.log(`✅  Done!`);
    console.log(`   Inserted : ${inserted} vehicles`);
    console.log(`   Skipped  : ${skipped} (already existed)`);
    console.log(`   Total    : ${inserted + skipped} / ${vehicles.length}`);
    console.log('══════════════════════════════════════════\n');

    process.exit(0);
  } catch (err) {
    console.error('\n❌  Failed:', err.message);
    console.error(err);
    process.exit(1);
  }
}

restoreVehicles();
