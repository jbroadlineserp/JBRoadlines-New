/**
 * JB Roadlines ERP — Database Seeder
 *
 * Usage:  node scripts/seed.js          (seed fresh data)
 *         node scripts/seed.js --drop   (drop existing collections first)
 *
 * Seeds:
 *   • 1 admin user
 *   • 5 sample vehicles
 *   • 5 sample drivers
 *   • 10 sample customers
 *   • 20 sample trips (across different statuses)
 */

const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const colors = require('colors');

// ── Load .env from server directory ────────────────────────────────────────
const envPath = path.resolve(__dirname, '..', '.env');
dotenv.config({ path: envPath });

// ── Models ──────────────────────────────────────────────────────────────────
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Driver = require('../models/Driver');
const Customer = require('../models/Customer');
const Trip = require('../models/Trip');
const Expense = require('../models/Expense');
const Invoice = require('../models/Invoice');
const LedgerEntry = require('../models/LedgerEntry');
const Plant = require('../models/Plant');
const FreightMaster = require('../models/FreightMaster');
const { calculateGSTComprehensive } = require('../utils/gstCalculator');

// ═══════════════════════════════════════════════════════════════════════════
// ▓▓▓  SAMPLE DATA  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
// ═══════════════════════════════════════════════════════════════════════════

const users = [
  {
    name: 'Admin User',
    email: 'admin@jbroadlines.com',
    password: 'Admin@123',
    role: 'admin',
    phone: '9876543210',
    isActive: true,
  },
  {
    name: 'Rajesh Manager',
    email: 'manager@jbroadlines.com',
    password: 'Manager@123',
    role: 'manager',
    phone: '9876543211',
    isActive: true,
  },
  {
    name: 'Priya Accountant',
    email: 'accountant@jbroadlines.com',
    password: 'Accountant@123',
    role: 'accountant',
    phone: '9876543212',
    isActive: true,
  },
  {
    name: 'Suresh Dispatcher',
    email: 'dispatcher@jbroadlines.com',
    password: 'Dispatcher@123',
    role: 'dispatcher',
    phone: '9876543213',
    isActive: true,
  },
];

const vehicles = [
  { registrationNumber: 'GJ-06-GH-8779', vehicleType: 'truck', make: 'Tata', model: 'Signa 4825.T', year: 2022, capacity: { value: 30, unit: 'tons' }, fuelType: 'diesel', status: 'available', odometerReading: 98400, documents: { insurance: { policyNumber: 'INS-8779', provider: 'HDFC Ergo', expiryDate: new Date('2027-04-15') }, rc: { number: 'RC-GJ06-8779', expiryDate: new Date('2032-04-01') }, fitness: { certificateNumber: 'FIT-8779', expiryDate: new Date('2027-04-20') } } },
  { registrationNumber: 'GJ-06-GH-8959', vehicleType: 'truck', make: 'Tata', model: 'Signa 4825.T', year: 2022, capacity: { value: 30, unit: 'tons' }, fuelType: 'diesel', status: 'available', odometerReading: 104200, documents: { insurance: { policyNumber: 'INS-8959', provider: 'HDFC Ergo', expiryDate: new Date('2027-04-15') }, rc: { number: 'RC-GJ06-8959', expiryDate: new Date('2032-04-01') }, fitness: { certificateNumber: 'FIT-8959', expiryDate: new Date('2027-04-20') } } },
  { registrationNumber: 'GJ-06-GH-8898', vehicleType: 'truck', make: 'Tata', model: 'Signa 4825.T', year: 2022, capacity: { value: 30, unit: 'tons' }, fuelType: 'diesel', status: 'available', odometerReading: 89700, documents: { insurance: { policyNumber: 'INS-8898', provider: 'HDFC Ergo', expiryDate: new Date('2027-04-15') }, rc: { number: 'RC-GJ06-8898', expiryDate: new Date('2032-04-01') }, fitness: { certificateNumber: 'FIT-8898', expiryDate: new Date('2027-04-20') } } },
  { registrationNumber: 'GJ-06-GH-8678', vehicleType: 'truck', make: 'Tata', model: 'Signa 4825.T', year: 2022, capacity: { value: 30, unit: 'tons' }, fuelType: 'diesel', status: 'available', odometerReading: 112100, documents: { insurance: { policyNumber: 'INS-8678', provider: 'HDFC Ergo', expiryDate: new Date('2027-04-15') }, rc: { number: 'RC-GJ06-8678', expiryDate: new Date('2032-04-01') }, fitness: { certificateNumber: 'FIT-8678', expiryDate: new Date('2027-04-20') } } },
  { registrationNumber: 'GJ-06-GH-8907', vehicleType: 'truck', make: 'Tata', model: 'Signa 4825.T', year: 2022, capacity: { value: 30, unit: 'tons' }, fuelType: 'diesel', status: 'available', odometerReading: 94300, documents: { insurance: { policyNumber: 'INS-8907', provider: 'HDFC Ergo', expiryDate: new Date('2027-04-15') }, rc: { number: 'RC-GJ06-8907', expiryDate: new Date('2032-04-01') }, fitness: { certificateNumber: 'FIT-8907', expiryDate: new Date('2027-04-20') } } },

];

const drivers = [
  // No seed data — drivers are added through the application
];

const customers = [
  { companyName: 'Reliance Logistics Ltd', contactPerson: 'Mukesh Patel', phone: '9811100001', email: 'logistics@reliance.com', gstin: '27AAAAA1111A1Z1', billingAddress: { street: 'Dhirubhai Ambani Knowledge City', city: 'Mumbai', state: 'Maharashtra', pincode: '400070', country: 'India' }, category: 'premium', creditLimit: 1000000, paymentTerms: 30 },
  { companyName: 'Tata Steel Supply Chain', contactPerson: 'Anita Desai', phone: '9811100002', email: 'scm@tatasteel.com', gstin: '20AAAAA2222B2Z2', billingAddress: { street: 'Bistupur', city: 'Jamshedpur', state: 'Jharkhand', pincode: '831001', country: 'India' }, category: 'premium', creditLimit: 800000, paymentTerms: 45 },
  { companyName: 'Amul Dairy Co-op', contactPerson: 'Verghese Kurien', phone: '9811100003', email: 'purchase@amul.com', gstin: '24AAAAA3333C3Z3', billingAddress: { street: 'Amul Dairy Road', city: 'Anand', state: 'Gujarat', pincode: '388001', country: 'India' }, category: 'regular', creditLimit: 500000, paymentTerms: 30 },
  { companyName: 'Infosys Campus Logistics', contactPerson: 'Sudha Murthy', phone: '9811100004', email: 'facility@infosys.com', gstin: '29AAAAA4444D4Z4', billingAddress: { street: 'Electronics City Phase 1', city: 'Bengaluru', state: 'Karnataka', pincode: '560100', country: 'India' }, category: 'regular', creditLimit: 600000, paymentTerms: 30 },
  { companyName: 'Mahindra Auto Parts', contactPerson: 'Pawan Goenka', phone: '9811100005', email: 'parts@mahindra.com', gstin: '27AAAAA5555E5Z5', billingAddress: { street: 'MIDC Industrial Area', city: 'Nashik', state: 'Maharashtra', pincode: '422007', country: 'India' }, category: 'regular', creditLimit: 400000, paymentTerms: 30 },
  { companyName: 'Flipkart Warehousing', contactPerson: 'Binny Bansal', phone: '9811100006', email: 'wh@flipkart.com', gstin: '29AAAAA6666F6Z6', billingAddress: { street: 'Outer Ring Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560103', country: 'India' }, category: 'premium', creditLimit: 1200000, paymentTerms: 60 },
  { companyName: 'Adani Ports & SEZ', contactPerson: 'Karan Adani', phone: '9811100007', email: 'ops@adaniports.com', gstin: '24AAAAA7777G7Z7', billingAddress: { street: 'Adani House, SG Highway', city: 'Ahmedabad', state: 'Gujarat', pincode: '380009', country: 'India' }, category: 'premium', creditLimit: 1500000, paymentTerms: 45 },
  { companyName: 'Haldiram Snacks Pvt Ltd', contactPerson: 'Shiv Agarwal', phone: '9811100008', email: 'dispatch@haldiram.com', gstin: '08AAAAA8888H8Z8', billingAddress: { street: 'Bikaner Road', city: 'Nagaur', state: 'Rajasthan', pincode: '341001', country: 'India' }, category: 'regular', creditLimit: 300000, paymentTerms: 15 },
  { companyName: 'Asian Paints Distribution', contactPerson: 'Deepak Satwalekar', phone: '9811100009', email: 'dist@asianpaints.com', gstin: '27AAAAA9999I9Z9', billingAddress: { street: 'LBS Marg', city: 'Thane', state: 'Maharashtra', pincode: '400604', country: 'India' }, category: 'occasional', creditLimit: 250000, paymentTerms: 30 },
  { companyName: 'L&T Construction Equip', contactPerson: 'SN Subrahmanyan', phone: '9811100010', email: 'procure@lntecc.com', gstin: '33AAAAA1010J1Z0', billingAddress: { street: 'Mount Road', city: 'Chennai', state: 'Tamil Nadu', pincode: '600002', country: 'India' }, category: 'regular', creditLimit: 700000, paymentTerms: 60 },
];

const plantsData = [
  { name: 'Sanand Plant' },
  { name: 'Halol Plant' },
  { name: 'Hazira Plant' },
  { name: 'Gandhar Plant' },
  { name: 'Ahmedabad Plant' }
];

const sanandDestinations = [
  // Page 1
  { destinationName: 'A S C GAS', km: 0, freight342: 4625, freight525: 0 },
  { destinationName: 'A.A. ZAZAM GAS', km: 362, freight342: 16260, freight525: 0 },
  { destinationName: 'A.K. GAS', km: 0, freight342: 4625, freight525: 0 },
  { destinationName: 'A.P.KATOSON', km: 138, freight342: 7303, freight525: 0 },
  { destinationName: 'AASHIRVAD GAS', km: 0, freight342: 6053, freight525: 8055 },
  { destinationName: 'AHAMDABAD COOP STORE', km: 0, freight342: 5545, freight525: 7548 },
  { destinationName: 'AKASH INDANE GRAMIN', km: 274, freight342: 12740, freight525: 0 },
  { destinationName: 'AKSHAR GAS', km: 234, freight342: 11142, freight525: 14655 },
  { destinationName: 'AMBIKA GAS', km: 0, freight342: 4425, freight525: 0 },
  { destinationName: 'ARAVALI GAS', km: 565, freight342: 24571, freight525: 35190 },
  { destinationName: 'ARBUDA GAS', km: 395, freight342: 17713, freight525: 22995 },
  { destinationName: 'ARJUN GAS', km: 0, freight342: 3625, freight525: 5112 },
  { destinationName: 'ASC(EKLING) UDAIPUR', km: 555, freight342: 0, freight525: 31185 },
  { destinationName: 'BARMER GAS', km: 754, freight342: 32188, freight525: 41370 },
  { destinationName: 'BHAL INDANE .', km: 178, freight342: 8903, freight525: 0 },
  { destinationName: 'BHAVANI INDINE', km: 224, freight342: 10741, freight525: 14106 },
  { destinationName: 'BHAVYA GRAMIN', km: 351, freight342: 15820, freight525: 0 },
  { destinationName: 'BHOOMIKA INDANE VIJAPUR', km: 167, freight342: 0, freight525: 11255 },
  { destinationName: 'BINDI GAS', km: 192, freight342: 9406, freight525: 0 },
  { destinationName: 'BRAHMANI INDANE', km: 247, freight342: 11661, freight525: 0 },
  { destinationName: 'BRIGHT GAS', km: 0, freight342: 5745, freight525: 7670 },
  { destinationName: 'CAROL GAS', km: 0, freight342: 5345, freight525: 7294 },
  { destinationName: 'CHOTHAN GAS', km: 736, freight342: 0, freight525: 40450 },
  { destinationName: 'DEEP GAS', km: 77, freight342: 4865, freight525: 6685 },
  { destinationName: 'DHANERA INDINE', km: 401, freight342: 0, freight525: 23133 },
  { destinationName: 'DHRUMIN GAS', km: 8, freight342: 2106, freight525: 0 },
  { destinationName: 'GANDHINAGAR CANT GAS', km: 0, freight342: 4304, freight525: 0 },
  { destinationName: 'GAUTAMDEEP,INDANE', km: 255, freight342: 11433, freight525: 0 },
  { destinationName: 'GOLDEN KATAR GAS', km: 0, freight342: 4625, freight525: 0 },
  { destinationName: 'GORI GAS', km: 37, freight342: 3265, freight525: 0 },
  { destinationName: 'H.S. GAS', km: 0, freight342: 4625, freight525: 0 },
  { destinationName: 'HARDIK GAS', km: 0, freight342: 5640, freight525: 0 },
  { destinationName: 'HARSIDHI GAS', km: 47, freight342: 3552, freight525: 5110 },

  // Page 2
  { destinationName: 'HETVI INDANE', km: 190, freight342: 9350, freight525: 0 },
  { destinationName: 'HINGLAJ GRAMIN INDANE', km: 451, freight342: 19306, freight525: 0 },
  { destinationName: 'INDU GRAMIN', km: 667, freight342: 28640, freight525: 0 },
  { destinationName: 'JAI MEENA INDANE', km: 409, freight342: 18278, freight525: 0 },
  { destinationName: 'JALARAM GAS', km: 262, freight342: 12261, freight525: 16077 },
  { destinationName: 'JANAK GAS', km: 239, freight342: 11341, freight525: 14910 },
  { destinationName: 'JASHODA INDANE', km: 563, freight342: 24488, freight525: 31595 },
  { destinationName: 'JAY MADI GRAMIN', km: 380, freight342: 16910, freight525: 0 },
  { destinationName: 'JAY MAHAKAL GAS', km: 139, freight342: 7343, freight525: 0 },
  { destinationName: 'JAY SHREE RAM DAHEGAM', km: 147, freight342: 6310, freight525: 9155 },
  { destinationName: 'JAYVIR GRAMIN', km: 301, freight342: 13820, freight525: 0 },
  { destinationName: 'JIVAN JYOTI GAS', km: 0, freight342: 6305, freight525: 9100 },
  { destinationName: 'JYOTI GRAMIN', km: 212, freight342: 10262, freight525: 0 },
  { destinationName: 'KALPESH INDANE BARMER', km: 572, freight342: 24850, freight525: 0 },
  { destinationName: 'KRITHIKA INDANE', km: 0, freight342: 3265, freight525: 0 },
  { destinationName: 'KRUSHNA KRUPA GAS', km: 126, freight342: 6823, freight525: 9118 },
  { destinationName: 'L.B. SANESDA GAS', km: 388, freight342: 17298, freight525: 0 },
  { destinationName: 'L.H. AMBAJI INDINE', km: 375, freight342: 16402, freight525: 21397 },
  { destinationName: 'L.R. ADRAJ', km: 0, freight342: 4065, freight525: 0 },
  { destinationName: 'LILADHARI INDANE', km: 545, freight342: 23762, freight525: 0 },
  { destinationName: 'LIMDI GAS', km: 190, freight342: 9383, freight525: 0 },
  { destinationName: 'MAFAK GRAMIN', km: 229, freight342: 10942, freight525: 0 },
  { destinationName: 'MAHALAXMI GAS', km: 109, freight342: 6145, freight525: 0 },
  { destinationName: 'MAHI INDANE SITAPUR RAJSTHAN', km: 189, freight342: 8473, freight525: 0 },
  { destinationName: 'MANGALAM GRAMIN', km: 441, freight342: 19568, freight525: 0 },
  { destinationName: 'MATANGI GAS', km: 151, freight342: 7675, freight525: 0 },
  { destinationName: 'MAYUR INDANE', km: 249, freight342: 11911, freight525: 0 },
  { destinationName: 'MEENA GRAMIN', km: 331, freight342: 15020, freight525: 0 },
  { destinationName: 'MIRA GAS', km: 321, freight342: 14620, freight525: 19057 },
  { destinationName: 'MITUL GAS', km: 79, freight342: 4954, freight525: 6786 },
  { destinationName: 'MODASA GAS', km: 276, freight342: 12821, freight525: 0 },
  { destinationName: 'MONALISA GAS', km: 0, freight342: 4825, freight525: 0 },
  { destinationName: 'MOUNT GAS', km: 451, freight342: 19592, freight525: 0 },
  { destinationName: 'MUNIKRUPA INDANE', km: 0, freight342: 2870, freight525: 0 },
  { destinationName: 'NABH GAS GANDHINAGAR', km: 0, freight342: 5585, freight525: 0 },
  { destinationName: 'NAVODAY GAS', km: 295, freight342: 13578, freight525: 0 },
  { destinationName: 'NIKI INDANE', km: 708, freight342: 30394, freight525: 38578 },
  { destinationName: 'NILAY INDANE', km: 200, freight342: 9781, freight525: 12855 },
  { destinationName: 'NILKANTH GAS', km: 0, freight342: 4025, freight525: 0 },
  { destinationName: 'NIMISH GAS', km: 287, freight342: 0, freight525: 17346 },
  { destinationName: 'NISURG GAS', km: 189, freight342: 9343, freight525: 12230 },
  { destinationName: 'NITTAL INDINE', km: 246, freight342: 11628, freight525: 15265 },

  // Page 3
  { destinationName: 'OM INDINE', km: 236, freight342: 11095, freight525: 0 },
  { destinationName: 'P.C. BROTHERS', km: 196, freight342: 9622, freight525: 12435 },
  { destinationName: 'PAHADNATH INDANE', km: 409, freight342: 18138, freight525: 0 },
  { destinationName: 'PANCHVATI GAS', km: 0, freight342: 5640, freight525: 9020 },
  { destinationName: 'PARUL GAS', km: 288, freight342: 13536, freight525: 14351 },
  { destinationName: 'PARV GAS', km: 234, freight342: 10930, freight525: 0 },
  { destinationName: 'PASHUPATI GAS', km: 571, freight342: 25603, freight525: 35561 },
  { destinationName: 'PORVI GAS', km: 0, freight342: 4425, freight525: 5975 },
  { destinationName: 'PRANJAL GAS', km: 0, freight342: 4745, freight525: 6513 },
  { destinationName: 'PUSHKAR INDANE', km: 56, freight342: 4025, freight525: 0 },
  { destinationName: 'R.C.VARETHA', km: 265, freight342: 12165, freight525: 0 },
  { destinationName: 'R.H. MORVADA GAS', km: 351, freight342: 15633, freight525: 0 },
  { destinationName: 'RADHA KRISHNA GRAMIN', km: 150, freight342: 6739, freight525: 0 },
  { destinationName: 'RAJMIN GAS', km: 0, freight342: 5656, freight525: 0 },
  { destinationName: 'RUSHIL INDANE', km: 47, freight342: 3635, freight525: 0 },
  { destinationName: 'SAHIL GAS', km: 0, freight342: 3225, freight525: 0 },
  { destinationName: 'SAMRAT GAS SANCHOR', km: 483, freight342: 21262, freight525: 0 },
  { destinationName: 'SANCHORE GAS', km: 488, freight342: 21211, freight525: 27755 },
  { destinationName: 'SANDO INDANE', km: 208, freight342: 10102, freight525: 0 },
  { destinationName: 'SANTOSH GAS', km: 0, freight342: 4185, freight525: 0 },
  { destinationName: 'SATYAM INDANE', km: 0, freight342: 4505, freight525: 0 },
  { destinationName: 'SEEMA PRAHARI GAS', km: 344, freight342: 15540, freight525: 0 },
  { destinationName: 'SHAHID VIJAY GAS', km: 188, freight342: 9250, freight525: 0 },
  { destinationName: 'SHAMLIYA INDINE', km: 262, freight342: 12260, freight525: 16076 },
  { destinationName: 'SHARDA INDANE', km: 173, freight342: 8601, freight525: 0 },
  { destinationName: 'SHIV INDANE', km: 122, freight342: 6663, freight525: 0 },
  { destinationName: 'SHIVKRUPA INDANE', km: 6, freight342: 2026, freight525: 0 },
  { destinationName: 'SHREE HARI INDANE', km: 221, freight342: 9904, freight525: 0 },
  { destinationName: 'SHRI GANGNATH', km: 0, freight342: 5145, freight525: 0 },
  { destinationName: 'SHRI NATHJI GRAMIN', km: 460, freight342: 20335, freight525: 0 },
  { destinationName: 'SHRI SHIVAM', km: 643, freight342: 27713, freight525: 0 },
  { destinationName: 'SHRIJI INDANE', km: 142, freight342: 7463, freight525: 9982 },
  { destinationName: 'SHUBHLAXMI INDINE', km: 0, freight342: 3500, freight525: 5060 },
  { destinationName: 'SIDDHESHVARI GRAMIN', km: 131, freight342: 7023, freight525: 0 },
  { destinationName: 'SIMRAN GAS', km: 165, freight342: 8383, freight525: 0 },
  { destinationName: 'SIROHI INDANE', km: 391, freight342: 17551, freight525: 22790 },
  { destinationName: 'SONAL INDANE', km: 86, freight342: 5225, freight525: 0 },
  { destinationName: 'SRPF-GR-2 ECCS AHEMDABAD', km: 0, freight342: 5105, freight525: 0 },
  { destinationName: 'SURYA INDINE', km: 433, freight342: 0, freight525: 24940 },
  { destinationName: 'TAPSVI GAS', km: 180, freight342: 8983, freight525: 11777 },
  { destinationName: 'THAR GAS', km: 750, freight342: 0, freight525: 41165 },
  { destinationName: 'TOMAR GAS', km: 0, freight342: 6545, freight525: 8817 },

  // Page 4
  { destinationName: 'UDAIPUR GAS', km: 566, freight342: 24608, freight525: 0 },
  { destinationName: 'UDAY GAS', km: 0, freight342: 5105, freight525: 0 },
  { destinationName: 'UJALA GAS', km: 0, freight342: 4577, freight525: 5873 },
  { destinationName: 'UNIK INDANE', km: 0, freight342: 4585, freight525: 0 },
  { destinationName: 'UNITY GAS', km: 0, freight342: 3442, freight525: 4858 },
  { destinationName: 'UPASNA GAS', km: 0, freight342: 4425, freight525: 0 },
  { destinationName: 'UPSANA GAS', km: 0, freight342: 4425, freight525: 6127 },
  { destinationName: 'UTKARSH GAS', km: 0, freight342: 4425, freight525: 6126 },
  { destinationName: 'V.A.HADAD INDANE', km: 373, freight342: 16699, freight525: 0 },
  { destinationName: 'VAIBHAV GAS', km: 0, freight342: 3665, freight525: 5105 },
  { destinationName: 'VALLABH INDANE', km: 424, freight342: 18496, freight525: 0 },
  { destinationName: 'VARSHA INDINE', km: 0, freight342: 4425, freight525: 6126 },
  { destinationName: 'VIHAL GAS', km: 239, freight342: 11325, freight525: 0 },
  { destinationName: 'VIHAR ENTERPRICE', km: 0, freight342: 4105, freight525: 5688 },
  { destinationName: 'VIHAR ENTERPRISE', km: 0, freight342: 4105, freight525: 0 },
  { destinationName: 'VIJAYASAR GRAMIN GAS', km: 339, freight342: 15340, freight525: 0 },
  { destinationName: 'VISHAL GAS', km: 0, freight342: 5585, freight525: 7600 },
  { destinationName: 'VISHWAS INDANE', km: 227, freight342: 10861, freight525: 0 },
  { destinationName: 'YOGIRAJ INDANE', km: 245, freight342: 11581, freight525: 0 },
  { destinationName: 'ZEEL INDANE GRAMIN', km: 184, freight342: 8249, freight525: 0 },
  { destinationName: 'DHANLAYMI INDANE', km: 600, freight342: 26903, freight525: 0 },
  { destinationName: 'BEKARIYA I. UDAIPUR', km: 524, freight342: 23548, freight525: 0 },
  { destinationName: 'HARIOM INDANE', km: 153, freight342: 6860, freight525: 0 },
  { destinationName: 'HARIOM INDANE A.J.', km: 531, freight342: 0, freight525: 32989 }
];

const tripStatuses = ['scheduled', 'loading', 'in_transit', 'unloading', 'completed', 'completed', 'completed', 'cancelled'];

const generateTrips = (vehicleIds, driverIds, customerIds, createdById, plants, freightRates) => {
  const trips = [];
  for (let i = 0; i < 20; i++) {
    const vIdx   = i % vehicleIds.length;
    const dIdx   = i % driverIds.length;
    const cIdx   = i % customerIds.length;
    const sIdx   = i % tripStatuses.length;

    // Pick a plant round-robin
    const plant = plants[i % plants.length];
    // Find all rates for this plant
    const plantRates = freightRates.filter(r => r.pickupPlant.toString() === plant._id.toString());
    // Pick a rate from plantRates, fallback if none
    const rate = plantRates.length > 0
      ? plantRates[i % plantRates.length]
      : freightRates[i % freightRates.length];

    // Determine quantity and freight amount
    const qtyType = i % 3 === 0 ? '342' : i % 3 === 1 ? '525' : 'custom';
    let qty = 342;
    let freight = rate.freight342 || 15000;
    if (qtyType === '525') {
      qty = 525;
      freight = rate.freight525 || 20000;
    } else if (qtyType === 'custom') {
      qty = 400;
      freight = Math.round(qty * ((rate.freight342 || 15000) / 342));
    }

    // fallback if freight is 0
    if (!freight) {
      freight = qty === 525 ? (rate.freight342 * 1.5 || 20000) : (rate.freight525 / 1.5 || 15000);
      freight = Math.round(freight);
    }

    const advance = Math.round(freight * (0.1 + Math.random() * 0.4));
    const distKm  = rate.km || 100;

    const depDate = new Date();
    depDate.setDate(depDate.getDate() - (20 - i) * 3);

    const status = tripStatuses[sIdx];
    const actualDep  = status !== 'scheduled' ? new Date(depDate.getTime() + 2 * 3600000) : null;
    const actualArr  = ['completed', 'unloading'].includes(status)
      ? new Date(depDate.getTime() + (Math.round(distKm / 40) * 3600000))
      : null;

    const date = new Date();
    const ym = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`;
    const tripNumber = `JBR-TRIP-${ym}-${String(i + 1).padStart(4, '0')}`;

    trips.push({
      tripNumber,
      vehicle: vehicleIds[vIdx],
      driver: driverIds[dIdx],
      customer: customerIds[cIdx],
      pickupPlant: plant.name,
      pickupPlantId: plant._id,
      destinationAgency: rate.destinationName,
      destinationAgencyId: rate._id,
      origin: { city: plant.name.replace(' Plant', ''), state: plant.state || 'Gujarat', address: plant.address || 'Pickup Station' },
      destination: { city: rate.destinationName, state: '', address: 'Delivery Depot' },
      cargo: { description: 'LPG Cylinders', quantity: qty, quantityUnit: 'cylinders' },
      scheduledDeparture: depDate,
      actualDeparture: actualDep,
      actualArrival: actualArr,
      distanceKm: distKm,
      actualKm: status === 'completed' ? distKm + Math.floor(Math.random() * 50) : null,
      status: status,
      freight: { amount: freight, advancePaid: advance, balanceDue: freight - advance, paymentMode: 'bank_transfer' },
      createdBy: createdById,
    });
  }
  // Make first 2 trips also have expenses
  if (trips.length >= 2) {
    trips[0].expenses = [
      { type: 'fuel', amount: 8500, description: 'Diesel fill — HP Pump', paidAt: new Date() },
      { type: 'toll', amount: 1200, description: 'NH-48 Toll Plaza', paidAt: new Date() },
    ];
    trips[1].expenses = [
      { type: 'fuel', amount: 7200, description: 'Diesel refill', paidAt: new Date() },
      { type: 'driver_allowance', amount: 500, description: 'Food allowance', paidAt: new Date() },
    ];
  }
  return trips;
};

// ═══════════════════════════════════════════════════════════════════════════
// ▓▓▓  SEED FUNCTION  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
// ═══════════════════════════════════════════════════════════════════════════

async function seed() {
  try {
    // ── Connect to DB ──────────────────────────────────────────────────────
    console.log('\n🔌  Connecting to MongoDB...'.yellow);
    await mongoose.connect(process.env.MONGO_URI, { dbName: 'jb_roadlines_erp' });
    console.log('✅  MongoDB connected.'.green);

    // ── Drop existing collections if --drop flag ────────────────────────────
    const shouldDrop = process.argv.includes('--drop');
    if (shouldDrop) {
      console.log('\n🗑️   Dropping existing collections...'.red);
      const collections = ['users', 'vehicles', 'drivers', 'customers', 'trips', 'expenses', 'invoices', 'ledgerentries', 'plants', 'freightmasters', 'freightauditlogs'];
      for (const col of collections) {
        const exists = (await mongoose.connection.db.listCollections({ name: col }).toArray()).length > 0;
        if (exists) {
          await mongoose.connection.db.dropCollection(col);
          console.log(`   ✓ Dropped '${col}'`.gray);
        }
      }
    }

    // ── Check if data already exists ───────────────────────────────────────
    const existingUsers = await User.countDocuments();
    if (existingUsers > 0 && !shouldDrop) {
      console.log('\n⚠️   Data already exists!'.yellow);
      console.log('   Use --drop flag to remove existing data before seeding.'.gray);
      console.log('   Example: node scripts/seed.js --drop\n'.gray);
      process.exit(0);
    }

    // ── 1. Seed Users ──────────────────────────────────────────────────────
    console.log('\n👤  Seeding users...'.cyan);
    const createdUsers = await User.create(users);
    const userId = createdUsers[0]._id; // Use first user (admin) as creator
    console.log(`   ✓ ${createdUsers.length} users created`.green);
    createdUsers.forEach((u) =>
      console.log(`     • ${u.email} (${u.role})`.gray)
    );

    // ── Seed Pickup Plants ──────────────────────────────────────────────────
    console.log('\n🌿  Seeding Pickup Plants...'.cyan);
    const plantsWithCreator = plantsData.map(p => ({ ...p, createdBy: userId, updatedBy: userId }));
    const createdPlants = await Plant.insertMany(plantsWithCreator);
    console.log(`   ✓ Created ${createdPlants.length} plants.`.green);

    const sanandPlant = createdPlants.find(p => p.name === 'Sanand Plant');
    const halolPlant = createdPlants.find(p => p.name === 'Halol Plant');
    const haziraPlant = createdPlants.find(p => p.name === 'Hazira Plant');
    const gandharPlant = createdPlants.find(p => p.name === 'Gandhar Plant');
    const ahmedabadPlant = createdPlants.find(p => p.name === 'Ahmedabad Plant');

    // ── Seed Freight Master Rates ────────────────────────────────────────────
    console.log('\n🚛  Seeding Freight Master Rates...'.cyan);
    const ratesWithCreator = sanandDestinations.map(d => ({
      ...d,
      pickupPlant: sanandPlant._id,
      createdBy: userId,
      updatedBy: userId
    }));
    const createdSanandRates = await FreightMaster.insertMany(ratesWithCreator);
    console.log(`   ✓ Created ${createdSanandRates.length} rates under Sanand Plant.`.green);

    const otherPlantsRates = [
      { destinationName: 'MUMBAI GAS', pickupPlant: halolPlant._id, km: 450, freight342: 18000, freight525: 24000, createdBy: userId, updatedBy: userId },
      { destinationName: 'PUNE INDANE', pickupPlant: halolPlant._id, km: 520, freight342: 21000, freight525: 27500, createdBy: userId, updatedBy: userId },
      { destinationName: 'DELHI AGENCY', pickupPlant: haziraPlant._id, km: 1100, freight342: 45000, freight525: 58000, createdBy: userId, updatedBy: userId },
      { destinationName: 'SURAT LOCAL', pickupPlant: haziraPlant._id, km: 0, freight342: 3000, freight525: 4200, createdBy: userId, updatedBy: userId },
      { destinationName: 'BARODA TRADERS', pickupPlant: gandharPlant._id, km: 90, freight342: 5500, freight525: 7500, createdBy: userId, updatedBy: userId },
      { destinationName: 'Mumbai Agency', pickupPlant: ahmedabadPlant._id, km: 550, freight342: 150000, freight525: 200000, createdBy: userId, updatedBy: userId }
    ];
    const createdOtherRates = await FreightMaster.insertMany(otherPlantsRates);
    console.log(`   ✓ Created ${createdOtherRates.length} mock rates under other plants.`.green);

    const allRates = [...createdSanandRates, ...createdOtherRates];
    const ahmedabadRate = createdOtherRates.find(r => r.pickupPlant.toString() === ahmedabadPlant._id.toString() && r.destinationName === 'Mumbai Agency');

    // ── 2. Seed Vehicles ──────────────────────────────────────────────────
    console.log('\n🚛  Seeding vehicles...'.cyan);
    const vehiclesWithCreator = vehicles.map((v) => ({ ...v, createdBy: userId }));
    const createdVehicles = await Vehicle.insertMany(vehiclesWithCreator);
    const vehicleIds = createdVehicles.map((v) => v._id);
    console.log(`   ✓ ${createdVehicles.length} vehicles created`.green);
    createdVehicles.forEach((v) =>
      console.log(`     • ${v.registrationNumber} — ${v.make} ${v.model} [${v.status}]`.gray)
    );

    // ── 3. Seed Drivers ───────────────────────────────────────────────────
    console.log('\n🧑‍✈️  Seeding drivers...'.cyan);
    const driversWithCreator = drivers.map((d) => ({
      ...d,
      createdBy: userId,
      currentVehicle: vehicleIds[0], // assign first vehicle temporarily
    }));
    const createdDrivers = await Driver.insertMany(driversWithCreator);
    const driverIds = createdDrivers.map((d) => d._id);
    console.log(`   ✓ ${createdDrivers.length} drivers created`.green);
    createdDrivers.forEach((d) =>
      console.log(`     • ${d.name} — ${d.licenseNumber} [${d.status}]`.gray)
    );

    // ── 4. Seed Customers ─────────────────────────────────────────────────
    console.log('\n🏢  Seeding customers...'.cyan);
    const customersWithCreator = customers.map((c, idx) => ({ 
      ...c, 
      createdBy: userId,
      customerId: `JBR-CUST-${String(idx + 1).padStart(4, '0')}`
    }));
    const createdCustomers = await Customer.insertMany(customersWithCreator);
    const customerIds = createdCustomers.map((c) => c._id);
    console.log(`   ✓ ${createdCustomers.length} customers created`.green);
    createdCustomers.forEach((c) =>
      console.log(`     • ${c.companyName} [${c.category}] — ${c.customerId}`.gray)
    );

    // ── 5. Seed Trips ─────────────────────────────────────────────────────
    console.log('\n🗺️   Seeding trips...'.cyan);
    const tripData = generateTrips(vehicleIds, driverIds, customerIds, userId, createdPlants, allRates);
    const createdTrips = await Trip.insertMany(tripData);
    console.log(`   ✓ ${createdTrips.length} trips created`.green);
    createdTrips.forEach((t) =>
      console.log(`     • ${t.tripNumber}  ${t.origin.city} → ${t.destination.city}  [${t.status}]  ₹${t.freight.amount}`.gray)
    );

    // ── 6. Seed Gujarati Ledger Reference Data (April 2026) ──────────────────
    console.log('\n📖  Seeding Gujarati Ledger Reference Data for April 2026...'.cyan);
    const gujaratiData = [
      { reg: 'GJ-06-GH-8779', revenue: 188898, expenses: { diesel: 58948, kharchi: 19000, loading_charges: 9900, bank_emi: 14500, lump_sum: 11750, cap_short: 2849 } },
      { reg: 'GJ-06-GH-8959', revenue: 138880, expenses: { diesel: 46033, kharchi: 15880, loading_charges: 7700, bank_emi: 11600, lump_sum: 9160, cap_short: 2059 } },
      { reg: 'GJ-06-GH-8898', revenue: 214847, expenses: { diesel: 63112, kharchi: 19000, loading_charges: 11000, bank_emi: 16300, lump_sum: 13400, cap_short: 3042 } },
      { reg: 'GJ-06-GH-8678', revenue: 123939, expenses: { diesel: 40220, kharchi: 5740, loading_charges: 5500, bank_emi: 8000, lump_sum: 5600, cap_short: 2381 } },
      { reg: 'GJ-06-GH-8907', revenue: 133412, expenses: { diesel: 39368, kharchi: 19000, loading_charges: 9900, bank_emi: 14400, lump_sum: 10800, cap_short: 2230 } }
    ];

    let gTripsCount = 0;
    let gExpensesCount = 0;

    for (const data of gujaratiData) {
      const vDoc = await Vehicle.findOne({ registrationNumber: data.reg });
      if (!vDoc) continue;

      const tripNum = `JBR-TRIP-202604-${data.reg.split('-').pop()}`;
      const trip = await Trip.create({
        tripNumber: tripNum,
        vehicle: vDoc._id,
        driver: driverIds[Math.floor(Math.random() * driverIds.length)],
        customer: customerIds[Math.floor(Math.random() * customerIds.length)],
        pickupPlant: ahmedabadPlant.name,
        pickupPlantId: ahmedabadPlant._id,
        destinationAgency: ahmedabadRate.destinationName,
        destinationAgencyId: ahmedabadRate._id,
        origin: { city: 'Ahmedabad', state: 'Gujarat' },
        destination: { city: 'Mumbai', state: 'Maharashtra' },
        cargo: { description: 'Chemicals / General Freight', weight: 25, weightUnit: 'tons' },
        scheduledDeparture: new Date('2026-04-15T09:00:00Z'),
        actualDeparture: new Date('2026-04-15T11:00:00Z'),
        actualArrival: new Date('2026-04-17T18:00:00Z'),
        distanceKm: 550,
        actualKm: 560,
        status: 'completed',
        freight: { amount: data.revenue, advancePaid: data.expenses.kharchi, balanceDue: data.revenue - data.expenses.kharchi, paymentMode: 'bank_transfer' },
        createdBy: userId
      });
      gTripsCount++;

      for (const [cat, amt] of Object.entries(data.expenses)) {
        await Expense.create({
          category: cat,
          amount: amt,
          totalAmount: amt,
          expenseDate: new Date('2026-04-20T10:00:00Z'),
          linkedVehicle: vDoc._id,
          linkedTrip: trip._id,
          description: `April 2026 operational cost: ${cat}`,
          approvalStatus: 'approved',
          createdBy: userId
        });
        gExpensesCount++;
      }
    }
    console.log(`   ✓ ${gTripsCount} Gujarati reference trips created`.green);
    console.log(`   ✓ ${gExpensesCount} Gujarati reference expenses created`.green);

    // ── 7. Seed Invoices & Ledger Entries ─────────────────────────────────────
    console.log('\n🧾  Seeding invoices and ledger entries...'.cyan);
    
    // Get all trips we just created
    const allTrips = await Trip.find().populate('customer');
    
    let invoicesCreated = 0;
    let ledgerEntriesCreated = 0;
    
    // We will generate invoices for all completed and unloading trips
    const billableTrips = allTrips.filter(t => ['completed', 'unloading'].includes(t.status));
    
    for (let idx = 0; idx < billableTrips.length; idx++) {
      const trip = billableTrips[idx];
      const customer = trip.customer;
      if (!customer) continue;
      
      const freightAmount = trip.freight?.amount || 0;
      const fromState = trip.origin?.state || '';
      const toState = trip.destination?.state || '';
      const customerGST = customer.gstin || null;
      
      // Determine invoice status, amount paid, and invoice/due dates
      let status = 'sent';
      let amountPaid = 0;
      
      // Rotate statuses for a realistic variety
      if (idx % 4 === 0) {
        status = 'paid';
      } else if (idx % 4 === 1) {
        status = 'partially_paid';
        amountPaid = trip.freight?.advancePaid || Math.round(freightAmount * 0.3);
      } else if (idx % 4 === 2) {
        status = 'sent';
      } else {
        status = 'overdue';
      }
      
      const gstResult = calculateGSTComprehensive({
        freight: freightAmount,
        fromState,
        toState,
        customerGST,
        isRCM: false,
        gstRate: 18,
        withITC: false,
        sacCode: '996511',
      });
      
      if (status === 'paid') {
        amountPaid = gstResult.totalAmount;
      }
      
      const balanceDue = gstResult.totalAmount - amountPaid;
      
      // Dates
      const invoiceDate = new Date(trip.scheduledDeparture);
      let dueDate = new Date(invoiceDate);
      dueDate.setDate(dueDate.getDate() + (customer.paymentTerms || 30));
      
      // For overdue invoices, force the due date to be in the past relative to now
      if (status === 'overdue') {
        dueDate = new Date();
        dueDate.setDate(dueDate.getDate() - 10); // 10 days overdue
      }
      
      const lineItems = [{
        description: `Freight charges — ${trip.origin?.city || 'Origin'} to ${trip.destination?.city || 'Destination'}`,
        hsnSacCode: '996511',
        quantity: 1,
        unit: 'trip',
        rate: freightAmount,
        amount: freightAmount,
        gstRate: 18,
        cgst: gstResult.cgst,
        sgst: gstResult.sgst,
        igst: gstResult.igst,
        totalWithGst: gstResult.totalAmount,
      }];
      
      // Build invoice number manually to guarantee uniqueness and format consistency
      const fy = (() => {
        const d = new Date(invoiceDate);
        const y = d.getFullYear();
        const m = d.getMonth();
        const start = m >= 3 ? y : y - 1;
        const end = start + 1;
        return `${String(start).slice(-2)}-${String(end).slice(-2)}`;
      })();
      const invoiceNumber = `JBR/INV/${fy}/${String(idx + 1).padStart(5, '0')}`;
      
      const invoice = await Invoice.create({
        invoiceNumber,
        customer: customer._id,
        trip: trip._id,
        invoiceType: 'tax_invoice',
        supplyType: gstResult.supplyType,
        placeOfSupply: toState || customer.billingAddress?.state || '',
        reverseCharge: gstResult.isRCM,
        lineItems,
        subTotal: gstResult.subtotal,
        totalCgst: gstResult.cgst,
        totalSgst: gstResult.sgst,
        totalIgst: gstResult.igst,
        totalGst: gstResult.totalGst,
        grandTotal: gstResult.totalAmount,
        roundOff: gstResult.roundOff,
        amountPaid,
        balanceDue,
        status,
        invoiceDate,
        dueDate,
        billerDetails: {
          name:      process.env.COMPANY_NAME || 'J. B. ROADLINES',
          gstin:     process.env.COMPANY_GSTIN || '24AAKFJ1232B1Z1',
          address:   process.env.COMPANY_ADDRESS || '',
          stateCode: process.env.COMPANY_STATE_CODE || '24',
          pan:       process.env.COMPANY_PAN || 'AAKFJ1232B',
        },
        recipientDetails: {
          name:      customer.companyName,
          gstin:     customer.gstin || '',
          address:   [customer.billingAddress?.street, customer.billingAddress?.city, customer.billingAddress?.state, customer.billingAddress?.pincode].filter(Boolean).join(', '),
          stateCode: customer.billingAddress?.state || '',
        },
        payments: status === 'paid' ? [{
          amount: amountPaid,
          paymentDate: invoiceDate,
          mode: 'bank_transfer',
          notes: 'Full payment received at seeding'
        }] : status === 'partially_paid' ? [{
          amount: amountPaid,
          paymentDate: invoiceDate,
          mode: 'bank_transfer',
          notes: 'Advance payment received at seeding'
        }] : [],
        createdBy: userId,
      });
      
      invoicesCreated++;
      
      // Update trip link
      await Trip.findByIdAndUpdate(trip._id, { invoice: invoice._id });
      
      // Update customer outstanding and total business
      await Customer.findByIdAndUpdate(customer._id, {
        $inc: { outstandingBalance: balanceDue, totalBusiness: gstResult.totalAmount },
      });
      
      // Create Ledger Entry for Income
      await LedgerEntry.create({
        entryType: 'income',
        debitAccount: 'Accounts Receivable',
        creditAccount: 'Freight Income',
        amount: gstResult.totalAmount,
        description: `Invoice ${invoice.invoiceNumber} raised for ${customer.companyName}`,
        referenceType: 'Invoice',
        referenceId: invoice._id,
        referenceNumber: invoice.invoiceNumber,
        party: customer._id,
        transactionDate: invoiceDate,
        createdBy: userId,
      });
      ledgerEntriesCreated++;
      
      // Create Ledger Entry for Payment if any
      if (amountPaid > 0) {
        await LedgerEntry.create({
          entryType: 'payment_received',
          debitAccount: 'Bank / Cash',
          creditAccount: 'Accounts Receivable',
          amount: amountPaid,
          description: `Payment received for invoice ${invoice.invoiceNumber}`,
          referenceType: 'Invoice',
          referenceId: invoice._id,
          referenceNumber: invoice.invoiceNumber,
          party: customer._id,
          paymentMode: 'bank_transfer',
          transactionDate: invoiceDate,
          createdBy: userId,
        });
        ledgerEntriesCreated++;
      }
    }
    
    console.log(`   ✓ ${invoicesCreated} invoices created`.green);
    console.log(`   ✓ ${ledgerEntriesCreated} ledger entries created`.green);

    // ── Summary ───────────────────────────────────────────────────────────
    console.log('\n' + '═'.repeat(60).green);
    console.log('✅  SEEDING COMPLETE!'.green.bold);
    console.log('═'.repeat(60).green);
    console.log(`   Users:     ${createdUsers.length}`.cyan);
    console.log(`   Vehicles:  ${createdVehicles.length}`.cyan);
    console.log(`   Drivers:   ${createdDrivers.length}`.cyan);
    console.log(`   Customers: ${createdCustomers.length}`.cyan);
    console.log(`   Trips:     ${createdTrips.length}`.cyan);
    console.log(`   Invoices:  ${invoicesCreated}`.cyan);
    console.log('\n   Login Credentials:'.yellow);
    console.log('   ─────────────────────────────────────────────────────────');
    createdUsers.forEach((u) => {
      const pwd = users.find(usr => usr.email === u.email)?.password;
      console.log(`   ${u.role.padEnd(12)} ${u.email.padEnd(35)} ${pwd}`.yellow);
    });
    console.log('═'.repeat(60).green + '\n');

    process.exit(0);
  } catch (error) {
    console.error('\n❌  Seed failed:'.red.bold);
    console.error(error);
    process.exit(1);
  }
}

seed();
