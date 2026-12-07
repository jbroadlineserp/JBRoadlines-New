/**
 * ────────────────────────────────────────────────────────────────────────────
 *  JB Roadlines ERP — Comprehensive GST Calculator
 *  Indian Transport & Logistics (SAC Code: 9965)
 * ────────────────────────────────────────────────────────────────────────────
 *
 *  Rules & References:
 *   - CGST Act 2017 / IGST Act 2017
 *   - Notification No. 11/2017-CT(R) — SAC 9965 for freight transport
 *   - Notification No. 13/2017-CT(R) — RCM on GTA services
 *   - GTA Reverse Charge: recipient liable if they are registered
 *     (except: individual/HUF not registered, or composition dealer)
 *
 *  Transport Services SAC Codes:
 *   996511 — Road transport of goods (general)
 *   996512 — Road transport of goods (refrigerated)
 *   996521 — Coastal / ocean freight
 *   996601 — Rental of road vehicles with operator
 *
 *  Standard Rates under Forward Charge:
 *   - 5%  (2.5% CGST + 2.5% SGST) — no ITC
 *   - 12% (6% CGST + 6% SGST)     — with ITC
 *
 *  Under RCM (Reverse Charge Mechanism):
 *   - Transport service by GTA to registered recipient: recipient pays GST
 *   - GTA issues invoice WITHOUT GST; recipient self-invoices under RCM
 */

// ═══════════════════════════════════════════════════════════════════════════
//  Indian State Codes (first 2 digits of GSTIN)
// ═══════════════════════════════════════════════════════════════════════════
const STATE_CODES = {
  '01': 'Jammu & Kashmir',   '02': 'Himachal Pradesh',
  '03': 'Punjab',            '04': 'Chandigarh',
  '05': 'Uttarakhand',       '06': 'Haryana',
  '07': 'Delhi',             '08': 'Rajasthan',
  '09': 'Uttar Pradesh',     '10': 'Bihar',
  '11': 'Sikkim',            '12': 'Arunachal Pradesh',
  '13': 'Nagaland',          '14': 'Manipur',
  '15': 'Mizoram',           '16': 'Tripura',
  '17': 'Meghalaya',         '18': 'Assam',
  '19': 'West Bengal',       '20': 'Jharkhand',
  '21': 'Odisha',            '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',    '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli & Daman & Diu',
  '27': 'Maharashtra',       '28': 'Andhra Pradesh (old)',
  '29': 'Karnataka',         '30': 'Goa',
  '31': 'Lakshadweep',       '32': 'Kerala',
  '33': 'Tamil Nadu',        '34': 'Puducherry',
  '35': 'Andaman & Nicobar', '36': 'Telangana',
  '37': 'Andhra Pradesh',    '38': 'Ladakh',
  '97': 'Other Territory',
};

// ═══════════════════════════════════════════════════════════════════════════
//  SAC Code Reference
// ═══════════════════════════════════════════════════════════════════════════
const GTA_SAC_CODES = {
  '996511': { description: 'Road transport services of goods — general', rates: [5, 12] },
  '996512': { description: 'Road transport services of goods — refrigerated', rates: [5, 12] },
  '996521': { description: 'Coastal and transoceanic freight transport', rates: [5] },
  '996601': { description: 'Rental services of road vehicles with operator', rates: [18] },
};

/**
 * Small transporter exemption threshold (turnover in ₹).
 * Notifications 7/2017 & 32/2017: Transporters with aggregate turnover
 * below ₹20 lakh (₹10 lakh for special category states) are exempt
 * from GST registration. However, RCM still applies.
 */
const SMALL_TRANSPORTER_THRESHOLD = 2000000; // ₹20 Lakh

// ═══════════════════════════════════════════════════════════════════════════
//  CORE: Comprehensive GST Calculation
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Calculate GST for a transport/freight service.
 *
 * @param {Object}   params
 * @param {number}   params.freight        — Base freight amount (₹)
 * @param {string}   params.fromState      — Origin state code (2-digit, e.g. "27")
 * @param {string}   params.toState        — Destination state code (2-digit)
 * @param {string}   [params.customerGST]  — Customer GSTIN (null = unregistered)
 * @param {boolean}  [params.isRCM]        — Force reverse charge?
 * @param {number}   [params.gstRate]      — GST rate % (default: 18)
 * @param {boolean}  [params.withITC]      — Customer claiming ITC? (default: false)
 * @param {number}   [params.annualTurnover] — Company's annual turnover (for exemption check)
 * @param {string}   [params.sacCode]      — SAC code (default: "996511")
 *
 * @returns {{
 *   subtotal: number,
 *   taxableValue: number,
 *   cgst: number,
 *   sgst: number,
 *   igst: number,
 *   totalGst: number,
 *   totalAmount: number,
 *   roundOff: number,
 *   isRCM: boolean,
 *   isExempt: boolean,
 *   supplyType: 'intrastate'|'interstate',
 *   sacCode: string,
 *   gstRate: number,
 *   rcmNote: string,
 *   breakdown: string
 * }}
 */
const calculateGSTComprehensive = ({
  freight = 0,
  fromState = '',
  toState = '',
  customerGST = null,
  isRCM = false,
  gstRate = 18,
  withITC = false,
  annualTurnover = Infinity,
  sacCode = '996511',
}) => {
  const result = {
    subtotal: parseFloat((freight || 0).toFixed(2)),
    taxableValue: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    totalGst: 0,
    totalAmount: 0,
    roundOff: 0,
    isRCM: false,
    isExempt: false,
    supplyType: 'intrastate',
    sacCode,
    gstRate: parseInt(gstRate),
    rcmNote: '',
    breakdown: '',
  };

  // ── Validate ──────────────────────────────────────────────────────────────
  if (isNaN(result.subtotal) || result.subtotal <= 0) {
    result.rcmNote = 'Invalid or zero freight amount.';
    return result;
  }

  // ── Determine supply type ─────────────────────────────────────────────────
  const fromCode = String(fromState).trim().padStart(2, '0');
  const toCode = String(toState).trim().padStart(2, '0');

  if (fromCode && toCode && fromCode !== toCode) {
    result.supplyType = 'interstate';
  } else {
    result.supplyType = 'intrastate';
  }

  // ── Small transporter exemption ───────────────────────────────────────────
  if (annualTurnover < SMALL_TRANSPORTER_THRESHOLD) {
    result.isExempt = true;
    result.taxableValue = result.subtotal;
    result.totalAmount = result.subtotal;
    result.rcmNote = 'Exempt: Transporter turnover below ₹20 Lakh threshold (Notif. 7/2017).';
    result.breakdown = `Small transporter exemption applied. Turnover: ₹${annualTurnover.toLocaleString('en-IN')}`;
    return result;
  }

  // ── Determine RCM applicability ──────────────────────────────────────────
  // RCM applies to GTA services when:
  //  1. Supplier is a GTA (Goods Transport Agency)
  //  2. Recipient is a registered person (has valid GSTIN)
  //  3. Recipient is NOT a composition dealer (unless specified)
  // Exceptions: RCM does NOT apply if the GTA charges GST under forward charge
  //   (by opting for 12% rate with ITC per Notif. 20/2017)

  const customerIsRegistered = customerGST && validateGSTIN(customerGST);
  const effectiveRCM = isRCM || (customerIsRegistered && !withITC);

  if (effectiveRCM) {
    result.isRCM = true;
    result.taxableValue = result.subtotal;
    result.totalAmount = result.subtotal;
    result.rcmNote = 'RCM Applicable: Recipient liable to pay GST under Reverse Charge (Notif. 13/2017-CT(R)). GST not charged on invoice.';
    result.breakdown = `RCM — Recipient (${customerGST || 'registered'}) to self-invoice GST at ${gstRate}%.`;
    return result;
  }

  // ── Forward Charge: Calculate GST ─────────────────────────────────────────
  result.taxableValue = result.subtotal;
  const rate = parseInt(gstRate);

  if (result.supplyType === 'interstate') {
    // IGST only
    result.igst = parseFloat(((result.subtotal * rate) / 100).toFixed(2));
    result.totalGst = result.igst;
  } else {
    // CGST + SGST (half rate each)
    const halfRate = rate / 2;
    result.cgst = parseFloat(((result.subtotal * halfRate) / 100).toFixed(2));
    result.sgst = parseFloat(((result.subtotal * halfRate) / 100).toFixed(2));
    result.totalGst = parseFloat((result.cgst + result.sgst).toFixed(2));
  }

  // ── Round off as per GST rules (nearest rupee, half-up) ──────────────────
  const unrounded = result.subtotal + result.totalGst;
  result.totalAmount = parseFloat(unrounded.toFixed(2));
  result.roundOff = 0;

  const gstType = result.supplyType === 'interstate'
    ? `IGST @${rate}%`
    : `CGST @${rate / 2}% + SGST @${rate / 2}%`;

  result.rcmNote = 'Forward Charge: GST charged by supplier.';
  result.breakdown = `Forward Charge — ${gstType} on ₹${result.subtotal.toFixed(2)}`;
  return result;
};

// ═══════════════════════════════════════════════════════════════════════════
//  SIMPLE: Legacy-compatible GST calculation
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Calculate GST amounts for a given base amount.
 * @param {number} amount     - Pre-tax amount
 * @param {number} rate       - GST rate as percentage (e.g. 18 for 18%)
 * @param {string} supplyType - 'intrastate' | 'interstate'
 * @returns {{ cgst, sgst, igst, totalGst }}
 */
const calculateGST = (amount, rate = 18, supplyType = 'intrastate') => {
  const taxableAmount = parseFloat(amount);
  const gstRate = parseFloat(rate);

  if (isNaN(taxableAmount) || isNaN(gstRate)) {
    return { cgst: 0, sgst: 0, igst: 0, totalGst: 0 };
  }

  if (supplyType === 'interstate') {
    const igst = parseFloat(((taxableAmount * gstRate) / 100).toFixed(2));
    return { cgst: 0, sgst: 0, igst, totalGst: igst };
  }

  const halfRate = gstRate / 2;
  const cgst = parseFloat(((taxableAmount * halfRate) / 100).toFixed(2));
  const sgst = parseFloat(((taxableAmount * halfRate) / 100).toFixed(2));
  return { cgst, sgst, igst: 0, totalGst: cgst + sgst };
};

/**
 * Reverse-calculate GST (get pre-tax from GST-inclusive amount).
 */
const reverseCalculateGST = (inclusiveAmount, rate = 18) => {
  const base = parseFloat(((inclusiveAmount * 100) / (100 + rate)).toFixed(2));
  const gstAmount = parseFloat((inclusiveAmount - base).toFixed(2));
  return { baseAmount: base, gstAmount };
};

/**
 * Get recommended GTA rate.
 * @param {boolean} withITC
 */
const getGTARate = (withITC = false) => (withITC ? 12 : 5);

/**
 * Validate GSTIN format.
 */
const validateGSTIN = (gstin) => {
  const pattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  return pattern.test(String(gstin || '').toUpperCase());
};

/**
 * Extract state code from GSTIN (first 2 digits).
 */
const getStateCodeFromGSTIN = (gstin) => {
  if (!gstin) return null;
  return String(gstin).substring(0, 2);
};

/**
 * Get state name from code.
 */
const getStateNameFromCode = (code) => {
  const c = String(code).padStart(2, '0');
  return STATE_CODES[c] || 'Unknown';
};

/**
 * Determine supply type from state codes.
 * @returns {'intrastate' | 'interstate'}
 */
const getSupplyType = (fromStateCode, toStateCode) => {
  if (!fromStateCode || !toStateCode) return 'intrastate';
  return String(fromStateCode) === String(toStateCode) ? 'intrastate' : 'interstate';
};

/**
 * Determine if RCM applies to a GTA service.
 * @param {Object} supplier   — { gstin, annualTurnover }
 * @param {Object} recipient  — { gstin, isCompositionDealer }
 * @param {boolean} supplierOptedForwardCharge — GTA opted for 12% forward charge?
 */
const shouldApplyRCM = (supplier, recipient, supplierOptedForwardCharge = false) => {
  // If supplier opted for forward charge (12% with ITC), RCM doesn't apply
  if (supplierOptedForwardCharge) return false;

  // If recipient is not registered, RCM doesn't apply
  if (!recipient.gstin || !validateGSTIN(recipient.gstin)) return false;

  // Composition dealers are NOT liable under RCM
  if (recipient.isCompositionDealer) return false;

  return true;
};

/**
 * Generate HSN-wise summary for GST return (GSTR-1).
 */
const generateGSTSummary = (invoices) => {
  const summary = {};
  for (const inv of invoices) {
    const key = `${inv.sacCode || '996511'}_${inv.gstRate}_${inv.supplyType}`;
    if (!summary[key]) {
      summary[key] = {
        sacCode: inv.sacCode || '996511',
        gstRate: inv.gstRate || 18,
        supplyType: inv.supplyType || 'intrastate',
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        invoiceCount: 0,
      };
    }
    summary[key].taxableValue += inv.subTotal || 0;
    summary[key].cgst += inv.totalCgst || 0;
    summary[key].sgst += inv.totalSgst || 0;
    summary[key].igst += inv.totalIgst || 0;
    summary[key].invoiceCount += 1;
  }
  return Object.values(summary);
};

module.exports = {
  // Core
  calculateGSTComprehensive,
  calculateGST,
  reverseCalculateGST,

  // Rates & Codes
  GTA_SAC_CODES,
  getGTARate,
  STATE_CODES,

  // Validation
  validateGSTIN,
  getStateCodeFromGSTIN,
  getStateNameFromCode,

  // Logic
  getSupplyType,
  shouldApplyRCM,

  // Reporting
  generateGSTSummary,
  SMALL_TRANSPORTER_THRESHOLD,
};
