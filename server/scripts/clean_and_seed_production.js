/**
 * JB Roadlines ERP — Production Database Cleanup & Seed Script
 *
 * Usage:  node scripts/clean_and_seed_production.js
 *
 * This script:
 *   1. Drops all operational/transactional data (trips, invoices, expenses, ledgers, etc.)
 *   2. Drops and re-seeds master data (users, vehicles, drivers, customers, plants, freightmaster)
 *   3. Seeds the 48 ACTUAL vehicles from "VEHICLE NUBER.pdf" with real document dates
 *
 * PRESERVES:  Nothing from old demo/seed data
 * RE-SEEDS:   Users (admin accounts), Vehicles (48 real), Plants (5), Freight Rates, Agencies (Customers), Drivers
 */

const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const colors = require('colors');

// ── Load .env from server directory ────────────────────────────────────────
const envPath = path.resolve(__dirname, '..', '.env');
dotenv.config({ path: envPath });

// ── Models ──────────────────────────────────────────────────────────────────
const User        = require('../models/User');
const Vehicle     = require('../models/Vehicle');
const Driver      = require('../models/Driver');
const Customer    = require('../models/Customer');
const Trip        = require('../models/Trip');
const Expense     = require('../models/Expense');
const Invoice     = require('../models/Invoice');
const LedgerEntry = require('../models/LedgerEntry');
const Plant       = require('../models/Plant');
const FreightMaster  = require('../models/FreightMaster');

// ── Try to load optional models (may not exist in all setups) ──────────────
let DriverLedgerEntry, DriverSettlement, DriverAttendance, VehicleMaintenance, Attachment, FreightAuditLog;
try { DriverLedgerEntry = require('../models/DriverLedgerEntry'); } catch(e) {}
try { DriverSettlement  = require('../models/DriverSettlement');  } catch(e) {}
try { DriverAttendance  = require('../models/DriverAttendance');  } catch(e) {}
try { VehicleMaintenance= require('../models/VehicleMaintenance');} catch(e) {}
try { Attachment        = require('../models/Attachment');        } catch(e) {}
try { FreightAuditLog   = require('../models/FreightAuditLog');   } catch(e) {}

// ═══════════════════════════════════════════════════════════════════════════
// ▓▓▓  HELPERS  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Parse date string "DD-MM-YYYY" → JS Date or null
 */
function parseDate(str) {
  if (!str || !str.trim()) return null;
  const s = str.trim();
  // Reject clearly bogus/placeholder values
  if (/^\*+$/.test(s)) return null;
  if (s.toUpperCase() === 'FREE') return null;
  if (s.toUpperCase() === 'NO') return null;
  if (s.toUpperCase() === 'LTT') return null;
  // Match DD-MM-YYYY
  const m = s.match(/^(\d{1,2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const mon = parseInt(m[2], 10) - 1; // 0-indexed
  const yr  = parseInt(m[3], 10);
  // Basic sanity check: year should be reasonable
  if (yr < 2020 || yr > 2050) return null;
  const d = new Date(Date.UTC(yr, mon, day));
  return d;
}

/**
 * Normalize a raw registration number from PDF to standard "GJ-04-AW-7335" format
 */
function normalizeReg(raw) {
  // Remove spaces
  let r = raw.replace(/\s+/g, '').toUpperCase();
  // Insert dashes in the right places
  // Pattern: 2 letters + 2 digits + 1-2 letters + 4 digits
  const m = r.match(/^([A-Z]{2})(\d{2})([A-Z]{1,2})(\d{4})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}-${m[4]}`;
  return r; // return as-is if doesn't match expected pattern
}

// ═══════════════════════════════════════════════════════════════════════════
// ▓▓▓  MASTER DATA  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
// ═══════════════════════════════════════════════════════════════════════════

// ── Users ──────────────────────────────────────────────────────────────────
const users = [
  { name: 'Admin User',        email: 'admin@jbroadlines.com',       password: 'Admin@123',       role: 'admin',      phone: '9876543210', isActive: true },
  { name: 'Rajesh Manager',    email: 'manager@jbroadlines.com',     password: 'Manager@123',     role: 'manager',    phone: '9876543211', isActive: true },
  { name: 'Priya Accountant',  email: 'accountant@jbroadlines.com',  password: 'Accountant@123',  role: 'accountant', phone: '9876543212', isActive: true },
  { name: 'Suresh Dispatcher', email: 'dispatcher@jbroadlines.com',  password: 'Dispatcher@123',  role: 'dispatcher', phone: '9876543213', isActive: true },
];

// ── Plants ─────────────────────────────────────────────────────────────────
const plantsData = [
  { name: 'Sanand Plant' },
  { name: 'Halol Plant'  },
  { name: 'Hazira Plant' },
  { name: 'Gandhar Plant'},
  { name: 'Ahmedabad Plant' },
];

// ── Agencies (Customers) ───────────────────────────────────────────────────
const customers = [
  { companyName: 'Reliance Logistics Ltd',    contactPerson: 'Mukesh Patel',      phone: '9811100001', email: 'logistics@reliance.com',   gstin: '27AAAAA1111A1Z1', billingAddress: { street: 'Dhirubhai Ambani Knowledge City', city: 'Mumbai',     state: 'Maharashtra', pincode: '400070', country: 'India' }, category: 'premium',    creditLimit: 1000000, paymentTerms: 30 },
  { companyName: 'Tata Steel Supply Chain',   contactPerson: 'Anita Desai',       phone: '9811100002', email: 'scm@tatasteel.com',         gstin: '20AAAAA2222B2Z2', billingAddress: { street: 'Bistupur',                          city: 'Jamshedpur', state: 'Jharkhand',   pincode: '831001', country: 'India' }, category: 'premium',    creditLimit: 800000,  paymentTerms: 45 },
  { companyName: 'Amul Dairy Co-op',          contactPerson: 'Verghese Kurien',   phone: '9811100003', email: 'purchase@amul.com',         gstin: '24AAAAA3333C3Z3', billingAddress: { street: 'Amul Dairy Road',                    city: 'Anand',      state: 'Gujarat',     pincode: '388001', country: 'India' }, category: 'regular',    creditLimit: 500000,  paymentTerms: 30 },
  { companyName: 'Infosys Campus Logistics',  contactPerson: 'Sudha Murthy',      phone: '9811100004', email: 'facility@infosys.com',      gstin: '29AAAAA4444D4Z4', billingAddress: { street: 'Electronics City Phase 1',          city: 'Bengaluru',  state: 'Karnataka',   pincode: '560100', country: 'India' }, category: 'regular',    creditLimit: 600000,  paymentTerms: 30 },
  { companyName: 'Mahindra Auto Parts',       contactPerson: 'Pawan Goenka',      phone: '9811100005', email: 'parts@mahindra.com',        gstin: '27AAAAA5555E5Z5', billingAddress: { street: 'MIDC Industrial Area',              city: 'Nashik',     state: 'Maharashtra', pincode: '422007', country: 'India' }, category: 'regular',    creditLimit: 400000,  paymentTerms: 30 },
  { companyName: 'Flipkart Warehousing',      contactPerson: 'Binny Bansal',      phone: '9811100006', email: 'wh@flipkart.com',           gstin: '29AAAAA6666F6Z6', billingAddress: { street: 'Outer Ring Road',                    city: 'Bengaluru',  state: 'Karnataka',   pincode: '560103', country: 'India' }, category: 'premium',    creditLimit: 1200000, paymentTerms: 60 },
  { companyName: 'Adani Ports & SEZ',         contactPerson: 'Karan Adani',       phone: '9811100007', email: 'ops@adaniports.com',        gstin: '24AAAAA7777G7Z7', billingAddress: { street: 'Adani House, SG Highway',            city: 'Ahmedabad',  state: 'Gujarat',     pincode: '380009', country: 'India' }, category: 'premium',    creditLimit: 1500000, paymentTerms: 45 },
  { companyName: 'Haldiram Snacks Pvt Ltd',   contactPerson: 'Shiv Agarwal',      phone: '9811100008', email: 'dispatch@haldiram.com',     gstin: '08AAAAA8888H8Z8', billingAddress: { street: 'Bikaner Road',                       city: 'Nagaur',     state: 'Rajasthan',   pincode: '341001', country: 'India' }, category: 'regular',    creditLimit: 300000,  paymentTerms: 15 },
  { companyName: 'Asian Paints Distribution', contactPerson: 'Deepak Satwalekar', phone: '9811100009', email: 'dist@asianpaints.com',      gstin: '27AAAAA9999I9Z9', billingAddress: { street: 'LBS Marg',                           city: 'Thane',      state: 'Maharashtra', pincode: '400604', country: 'India' }, category: 'occasional', creditLimit: 250000,  paymentTerms: 30 },
  { companyName: 'L&T Construction Equip',    contactPerson: 'SN Subrahmanyan',   phone: '9811100010', email: 'procure@lntecc.com',        gstin: '33AAAAA1010J1Z0', billingAddress: { street: 'Mount Road',                         city: 'Chennai',    state: 'Tamil Nadu',  pincode: '600002', country: 'India' }, category: 'regular',    creditLimit: 700000,  paymentTerms: 60 },
];

// ── Drivers ────────────────────────────────────────────────────────────────
const drivers = [
  // No seed data — drivers are added through the application
];

// ═══════════════════════════════════════════════════════════════════════════
// ▓▓▓  48 ACTUAL VEHICLES (from VEHICLE NUBER.pdf)  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
// Columns from PDF:
//   ROAD TEX | PUC | FITNESS | VEHICLE INSURANCE | CLL | GUJARAT PERMIT | NATIONAL PERMIT | LOAN CLOSING
// LTT in ROAD TEX = Lifetime Tax (no expiry)
// "FREE" in LOAN CLOSING = fully paid off (no EMI)
// "NO" in NATIONAL PERMIT = no national permit
// "*" / "***" / "**" = not available / not applicable
// ═══════════════════════════════════════════════════════════════════════════
const vehicleRawData = [
  // reg,               roadTex,      puc,          fitness,      insurance,    cll,          gujaratPermit, nationalPermit, loanClosing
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

/**
 * Build vehicle documents object from raw row
 * Row: [reg, roadTex, puc, fitness, insurance, cll, gujaratPermit, nationalPermit, loanClosing]
 */
function buildVehicle(row, userId) {
  const [rawReg, roadTex, puc, fitness, insurance, cll, gujaratPermit, nationalPermit, loanClosing] = row;

  const reg = normalizeReg(rawReg);

  // Road Tax: LTT = lifetime, otherwise set expiry date
  const isLTT = roadTex === 'LTT';
  const roadTaxExpiry = isLTT ? null : parseDate(roadTex);

  // Loan closing
  const loanDate = parseDate(loanClosing);
  const isLoanFree = (loanClosing || '').toUpperCase() === 'FREE';

  // National permit
  const natPermitDate = parseDate(nationalPermit);

  const docs = {
    rc: {
      number: `RC-${reg}`,
    },
    pollution: {
      expiryDate: parseDate(puc),
    },
    fitness: {
      expiryDate: parseDate(fitness),
    },
    insurance: {
      expiryDate: parseDate(insurance),
    },
    cll: {
      expiryDate: parseDate(cll),
    },
    statePermit: {
      expiryDate: parseDate(gujaratPermit),
    },
  };

  // Add national permit only if it has a real date
  if (natPermitDate) {
    docs.nationalPermit = { expiryDate: natPermitDate };
  }

  // Road tax
  if (!isLTT && roadTaxExpiry) {
    docs.roadTax = { expiryDate: roadTaxExpiry };
  } else if (isLTT) {
    docs.lifetimeTax = { number: 'LTT' };
  }

  // Loan closing date
  const emiEndDate = loanDate;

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
    ...(emiEndDate && !isLoanFree ? { emiEndDate } : {}),
    createdBy: userId,
  };
}

// ── Sanand Freight Master Rates (sample set for freight master) ────────────
const sanandDestinations = [
  { destinationName: 'A S C GAS', km: 0, freight342: 4625, freight525: 0 },
  { destinationName: 'AASHIRVAD GAS', km: 0, freight342: 6053, freight525: 8055 },
  { destinationName: 'AKSHAR GAS', km: 234, freight342: 11142, freight525: 14655 },
  { destinationName: 'ARAVALI GAS', km: 565, freight342: 24571, freight525: 35190 },
  { destinationName: 'ARBUDA GAS', km: 395, freight342: 17713, freight525: 22995 },
  { destinationName: 'BARMER GAS', km: 754, freight342: 32188, freight525: 41370 },
  { destinationName: 'BHAVANI INDINE', km: 224, freight342: 10741, freight525: 14106 },
  { destinationName: 'DEEP GAS', km: 77, freight342: 4865, freight525: 6685 },
  { destinationName: 'JALARAM GAS', km: 262, freight342: 12261, freight525: 16077 },
  { destinationName: 'JANAK GAS', km: 239, freight342: 11341, freight525: 14910 },
  { destinationName: 'JASHODA INDANE', km: 563, freight342: 24488, freight525: 31595 },
  { destinationName: 'JAY SHREE RAM DAHEGAM', km: 147, freight342: 6310, freight525: 9155 },
  { destinationName: 'KRUSHNA KRUPA GAS', km: 126, freight342: 6823, freight525: 9118 },
  { destinationName: 'LIMDI GAS', km: 190, freight342: 9383, freight525: 0 },
  { destinationName: 'MIRA GAS', km: 321, freight342: 14620, freight525: 19057 },
  { destinationName: 'NISURG GAS', km: 189, freight342: 9343, freight525: 12230 },
  { destinationName: 'NITTAL INDINE', km: 246, freight342: 11628, freight525: 15265 },
  { destinationName: 'SANCHORE GAS', km: 488, freight342: 21211, freight525: 27755 },
  { destinationName: 'SIROHI INDANE', km: 391, freight342: 17551, freight525: 22790 },
  { destinationName: 'TAPSVI GAS', km: 180, freight342: 8983, freight525: 11777 },
  { destinationName: 'UDAIPUR GAS', km: 566, freight342: 24608, freight525: 0 },
  { destinationName: 'NIKI INDANE', km: 708, freight342: 30394, freight525: 38578 },
  { destinationName: 'NILAY INDANE', km: 200, freight342: 9781, freight525: 12855 },
  { destinationName: 'SHRIJI INDANE', km: 142, freight342: 7463, freight525: 9982 },
  { destinationName: 'YOGIRAJ INDANE', km: 245, freight342: 11581, freight525: 0 },
];

// ═══════════════════════════════════════════════════════════════════════════
// ▓▓▓  MAIN FUNCTION  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
// ═══════════════════════════════════════════════════════════════════════════
async function cleanAndSeed() {
  try {
    // ── Connect ────────────────────────────────────────────────────────────
    console.log('\n🔌  Connecting to MongoDB...'.yellow);
    await mongoose.connect(process.env.MONGO_URI, { dbName: 'jb_roadlines_erp' });
    console.log('✅  MongoDB connected.'.green);

    // ── Step 1: Drop all operational/transactional collections ─────────────
    console.log('\n🗑️   Step 1: Dropping operational data collections...'.red);
    const opCollections = [
      'trips', 'invoices', 'expenses', 'ledgerentries',
      'driverledgerentries', 'driversettlements', 'driverattendances',
      'vehiclemaintenances', 'attachments', 'freightauditlogs',
    ];
    for (const col of opCollections) {
      try {
        const exists = (await mongoose.connection.db.listCollections({ name: col }).toArray()).length > 0;
        if (exists) {
          await mongoose.connection.db.dropCollection(col);
          console.log(`   ✓ Dropped '${col}'`.gray);
        } else {
          console.log(`   – '${col}' does not exist, skipping`.gray);
        }
      } catch (e) {
        console.log(`   ⚠ Could not drop '${col}': ${e.message}`.yellow);
      }
    }

    // ── Step 2: Clear master data collections (will re-seed fresh) ─────────
    console.log('\n🗑️   Step 2: Clearing master data collections...'.red);
    const masterCollections = ['users', 'vehicles', 'drivers', 'customers', 'plants', 'freightmasters'];
    for (const col of masterCollections) {
      try {
        const exists = (await mongoose.connection.db.listCollections({ name: col }).toArray()).length > 0;
        if (exists) {
          await mongoose.connection.db.dropCollection(col);
          console.log(`   ✓ Cleared '${col}'`.gray);
        } else {
          console.log(`   – '${col}' does not exist, skipping`.gray);
        }
      } catch (e) {
        console.log(`   ⚠ Could not clear '${col}': ${e.message}`.yellow);
      }
    }

    // ── Step 3: Seed Users ─────────────────────────────────────────────────
    console.log('\n👤  Step 3: Seeding users...'.cyan);
    const createdUsers = await User.create(users);
    const userId = createdUsers[0]._id;
    console.log(`   ✓ ${createdUsers.length} users created`.green);
    createdUsers.forEach(u =>
      console.log(`     • ${u.email} (${u.role})`.gray)
    );

    // ── Step 4: Seed Plants ────────────────────────────────────────────────
    console.log('\n🌿  Step 4: Seeding pickup plants...'.cyan);
    const plantsWithCreator = plantsData.map(p => ({ ...p, createdBy: userId, updatedBy: userId }));
    const createdPlants = await Plant.insertMany(plantsWithCreator);
    console.log(`   ✓ ${createdPlants.length} plants created`.green);
    createdPlants.forEach(p => console.log(`     • ${p.name}`.gray));

    // ── Step 5: Seed Freight Master Rates ──────────────────────────────────
    console.log('\n📋  Step 5: Seeding freight master rates...'.cyan);
    const sanandPlant = createdPlants.find(p => p.name === 'Sanand Plant');
    const halolPlant  = createdPlants.find(p => p.name === 'Halol Plant');
    const haziraPlant = createdPlants.find(p => p.name === 'Hazira Plant');
    const gandharPlant= createdPlants.find(p => p.name === 'Gandhar Plant');
    const amdPlant    = createdPlants.find(p => p.name === 'Ahmedabad Plant');

    const sanandRates = sanandDestinations.map(d => ({
      ...d, pickupPlant: sanandPlant._id, createdBy: userId, updatedBy: userId,
    }));
    const otherRates = [
      { destinationName: 'MUMBAI GAS',     pickupPlant: halolPlant._id,  km: 450,  freight342: 18000, freight525: 24000,  createdBy: userId, updatedBy: userId },
      { destinationName: 'PUNE INDANE',    pickupPlant: halolPlant._id,  km: 520,  freight342: 21000, freight525: 27500,  createdBy: userId, updatedBy: userId },
      { destinationName: 'DELHI AGENCY',   pickupPlant: haziraPlant._id, km: 1100, freight342: 45000, freight525: 58000,  createdBy: userId, updatedBy: userId },
      { destinationName: 'SURAT LOCAL',    pickupPlant: haziraPlant._id, km: 0,    freight342: 3000,  freight525: 4200,   createdBy: userId, updatedBy: userId },
      { destinationName: 'BARODA TRADERS', pickupPlant: gandharPlant._id,km: 90,   freight342: 5500,  freight525: 7500,   createdBy: userId, updatedBy: userId },
      { destinationName: 'MUMBAI DEPOT',   pickupPlant: amdPlant._id,    km: 550,  freight342: 20000, freight525: 27000,  createdBy: userId, updatedBy: userId },
    ];
    const allRates = await FreightMaster.insertMany([...sanandRates, ...otherRates]);
    console.log(`   ✓ ${allRates.length} freight master rates created`.green);

    // ── Step 6: Seed 48 Actual Vehicles ───────────────────────────────────
    console.log('\n🚛  Step 6: Seeding 48 actual vehicles from VEHICLE NUBER.pdf...'.cyan);
    const vehicleDocs = vehicleRawData.map(row => buildVehicle(row, userId));
    const createdVehicles = await Vehicle.insertMany(vehicleDocs);
    console.log(`   ✓ ${createdVehicles.length} vehicles created`.green);
    createdVehicles.forEach(v =>
      console.log(`     • ${v.registrationNumber}  fitness=${v.documents.fitness?.expiryDate?.toISOString().slice(0,10) || 'N/A'}  insurance=${v.documents.insurance?.expiryDate?.toISOString().slice(0,10) || 'N/A'}`.gray)
    );

    // ── Step 7: Seed Drivers ───────────────────────────────────────────────
    console.log('\n🧑‍✈️  Step 7: Seeding drivers...'.cyan);
    const driversWithCreator = drivers.map(d => ({ ...d, createdBy: userId }));
    const createdDrivers = await Driver.insertMany(driversWithCreator);
    console.log(`   ✓ ${createdDrivers.length} drivers created`.green);
    createdDrivers.forEach(d =>
      console.log(`     • ${d.name} — ${d.licenseNumber} [${d.status}]`.gray)
    );

    // ── Step 8: Seed Agencies (Customers) ─────────────────────────────────
    console.log('\n🏢  Step 8: Seeding agencies (customers)...'.cyan);
    const customersWithCreator = customers.map((c, idx) => ({
      ...c,
      createdBy: userId,
      customerId: `JBR-CUST-${String(idx + 1).padStart(4, '0')}`,
      outstandingBalance: 0,
      totalBusiness: 0,
    }));
    const createdCustomers = await Customer.insertMany(customersWithCreator);
    console.log(`   ✓ ${createdCustomers.length} agencies created`.green);
    createdCustomers.forEach(c =>
      console.log(`     • ${c.companyName} [${c.category}]`.gray)
    );

    // ── Summary ────────────────────────────────────────────────────────────
    console.log('\n' + '═'.repeat(65).green);
    console.log('✅  PRODUCTION SEEDING COMPLETE!'.green.bold);
    console.log('═'.repeat(65).green);
    console.log(`   Users:         ${createdUsers.length}`.cyan);
    console.log(`   Plants:        ${createdPlants.length}`.cyan);
    console.log(`   Freight Rates: ${allRates.length}`.cyan);
    console.log(`   Vehicles:      ${createdVehicles.length}`.cyan);
    console.log(`   Drivers:       ${createdDrivers.length}`.cyan);
    console.log(`   Agencies:      ${createdCustomers.length}`.cyan);
    console.log(`   Trips:         0 (clean start for live operations)`.cyan);
    console.log(`   Invoices:      0 (clean start for live operations)`.cyan);
    console.log('\n   Login Credentials:'.yellow);
    console.log('   ' + '─'.repeat(60));
    users.forEach(u =>
      console.log(`   ${u.role.padEnd(12)} ${u.email.padEnd(38)} ${u.password}`.yellow)
    );
    console.log('═'.repeat(65).green + '\n');

    process.exit(0);
  } catch (error) {
    console.error('\n❌  Production seed failed:'.red.bold);
    console.error(error);
    process.exit(1);
  }
}

cleanAndSeed();
