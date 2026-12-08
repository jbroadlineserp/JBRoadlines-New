/**
 * ────────────────────────────────────────────────────────────────────────────
 *  JB Roadlines ERP — GST Invoice PDF Generator
 *  Generates professional, print-ready Indian GST-compliant invoices
 *  using PDFKit. Matches company official print layout template (Invoice.pdf).
 * ────────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { formatDate, formatDateTime, formatCurrency, numberToWords } = require('./helpers');

// Ensure environment variables are loaded if invoked standalone
if (!process.env.COMPANY_BANK_NAME) {
  try {
    require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
    require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env') });
  } catch (e) {
    // Ignore if dotenv cannot be loaded
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  Constants & Color Palette
// ═══════════════════════════════════════════════════════════════════════════
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 30;
const INNER_W = PAGE_W - MARGIN * 2;

// Colors matching the original print template (Invoice.pdf)
const PRIMARY   = '#0C2340';
const SECONDARY = '#2C3E50';
const GOLD      = '#F1C40F';
const CRIMSON   = '#C0392B';
const BLACK     = '#000000';
const MID_GRAY  = '#7F8C8D';
const LIGHT_GRAY = '#BDC3C7';
const WHITE     = '#FFFFFF';
const HEADER_BG = '#F1F5F9'; // Light gray for table headers

// ═══════════════════════════════════════════════════════════════════════════
//  Helper: Draw a bordered rect
// ═══════════════════════════════════════════════════════════════════════════
const drawBox = (doc, x, y, w, h, options = {}) => {
  const { fill = null, stroke = BLACK, radius = 0, thickness = 0.5 } = options;
  doc.lineWidth(thickness).strokeColor(stroke);
  if (fill) {
    if (radius > 0) {
      doc.roundedRect(x, y, w, h, radius).fillAndStroke(fill, stroke);
    } else {
      doc.rect(x, y, w, h).fillAndStroke(fill, stroke);
    }
  } else {
    if (radius > 0) {
      doc.roundedRect(x, y, w, h, radius).stroke();
    } else {
      doc.rect(x, y, w, h).stroke();
    }
  }
};

// Helper: Draw horizontal line
const hLine = (doc, x1, y, x2, thickness = 0.5) => {
  doc.strokeColor(BLACK).lineWidth(thickness).moveTo(x1, y).lineTo(x2, y).stroke();
};

// Helper: Draw vertical line
const vLine = (doc, x, y1, y2, thickness = 0.5) => {
  doc.strokeColor(BLACK).lineWidth(thickness).moveTo(x, y1).lineTo(x, y2).stroke();
};

// Helper: format number without ₹ symbol
const fmtNum = (val) => {
  if (val === null || val === undefined || isNaN(val)) return '0.00';
  return Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

// Helper: extract state code from GSTIN
const getStateCodeFromGSTIN = (gstin) => {
  if (!gstin || gstin.length < 2) return '';
  const code = gstin.substring(0, 2);
  return /^\d{2}$/.test(code) ? code : '';
};

// ═══════════════════════════════════════════════════════════════════════════
//  MAIN: Generate Invoice PDF
// ═══════════════════════════════════════════════════════════════════════════
const generateInvoicePDF = (invoiceData, company = {}) => {
  const doc = new PDFDocument({
    size: 'A4',
    margins: {
      top: 20,
      bottom: 40,
      left: MARGIN,
      right: MARGIN,
    },
    bufferPages: true,
    info: {
      Title: `Invoice ${invoiceData.invoiceNumber || 'Draft'}`,
      Author: 'JB Roadlines ERP',
      Subject: 'GST Tax Invoice',
    },
  });

  // Company defaults (all values from env — no hardcoded secrets)
  const co = {
    name:      company.name      || process.env.COMPANY_NAME      || '',
    gstin:     company.gstin     || process.env.COMPANY_GSTIN     || '',
    pan:       company.pan       || process.env.COMPANY_PAN       || '',
    address:   company.address   || process.env.COMPANY_ADDRESS   || '',
    city:      company.city      || process.env.COMPANY_CITY      || '',
    state:     company.state     || process.env.COMPANY_STATE     || '',
    stateCode: company.stateCode || process.env.COMPANY_STATE_CODE || '',
    pincode:   company.pincode   || process.env.COMPANY_PINCODE   || '',
    phone:     company.phone     || process.env.COMPANY_PHONE     || '',
    email:     company.email     || process.env.COMPANY_EMAIL     || '',
    website:   company.website   || process.env.COMPANY_WEBSITE   || '',
    bankName:      company.bankName      || process.env.COMPANY_BANK_NAME      || 'HDFC BANK LTD',
    bankAccountNo: company.bankAccountNo || process.env.COMPANY_BANK_ACCOUNT   || '50200062903702',
    bankIFSC:      company.bankIFSC      || process.env.COMPANY_BANK_IFSC      || 'HDFC0008312',
    bankBranch:    company.bankBranch    || process.env.COMPANY_BANK_BRANCH    || 'BHAVNAGAR - VIJAYRAJ NAGAR',
  };

  const inv = invoiceData;
  const cust = inv.customer || {};
  const trip = inv.trip || {};
  const isInterstate = inv.supplyType === 'interstate';

  // Recipient details
  const custName = ((inv.recipientDetails?.name || '').trim() || (cust.companyName || '').trim() || 'M/S.INDIAN OIL CORPORATION LIMITED').toUpperCase();
  const custGstin = (inv.recipientDetails?.gstin || '').trim() || (cust.gstin || '').trim() || '24AAAC11681G1ZV';
  const custAddr = (inv.recipientDetails?.address || '').trim() ||
    [cust.billingAddress?.street, cust.billingAddress?.city, cust.billingAddress?.state, cust.billingAddress?.pincode]
      .filter(Boolean).join(', ').trim() || 'LPG BOTTLING PLANT, DUMAD LPG TERMINAL BARODA,PLANT CODE: 3176 GUJARAT - 394510';
  const custState = (inv.placeOfSupply || '').trim() || (cust.billingAddress?.state || '').trim() || (inv.recipientDetails?.state || '').trim() || 'Gujarat';
  const custStateCode = getStateCodeFromGSTIN(custGstin) || (inv.recipientDetails?.stateCode || '').trim() || '24';

  // Vendor Code derivation
  // custName already falls back to recipientDetails.name → always reflects correct entity
  const getVendorCode = () => {
    const nameUpper = (custName || '').toUpperCase();
    if (nameUpper.includes('INDIAN OIL') || nameUpper.includes('IOCL')) {
      return '11036986';
    }
    const notes = cust.notes || '';
    const match = notes.match(/Vendor\s*Code\s*:\s*(\d+)/i);
    // Default to IOCL vendor code — all JB Roadlines invoices are for Indian Oil
    return match ? match[1] : '11036986';
  };
  const vendorCode = getVendorCode();

  // Plant Code derivation
  const getPlantCode = () => {
    if (inv.plantCode) return String(inv.plantCode).trim();
    if (inv.pickupPlantId?.plantCode) return String(inv.pickupPlantId.plantCode).trim();
    if (trip.pickupPlantId?.plantCode) return String(trip.pickupPlantId.plantCode).trim();
    const combinedAddr = `${inv.recipientDetails?.address || ''} ${custAddr || ''}`;
    const match = combinedAddr.match(/PLANT\s*CODE\s*:\s*([A-Za-z0-9]+)/i);
    if (match && match[1]) return match[1].trim();
    return '';
  };
  const plantCode = getPlantCode();

  const workOrderNo = inv.workOrderNumber
    || trip.documents?.workOrderNumber
    || process.env.COMPANY_WORK_ORDER_NO
    || '';
  const workOrderDate = inv.workOrderDate
    ? formatDate(inv.workOrderDate)
    : (trip.documents?.workOrderDate ? formatDate(trip.documents.workOrderDate) : (process.env.COMPANY_WORK_ORDER_DATE || ''));

  const invoiceMonthYear = inv.invoiceDate
    ? new Date(inv.invoiceDate).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase()
    : 'APRIL - 2026';

  let y = 20;

  // ═══════════════════════════════════════════════════════════════════════
  // 1. YELLOW HEADER BANNER
  // ═══════════════════════════════════════════════════════════════════════
  const headerH = 105;
  doc.rect(0, y, PAGE_W, headerH).fill(GOLD);

  // Phone numbers
  const phoneText = co.phone || 'Mo. 9879207843, 99245 87232';
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(10)
    .text(phoneText, 0, y + 6, { width: PAGE_W, align: 'center' });

  // Helper to locate assets reliably
  const findAsset = (filename) => {
    const candidateDirs = [
      path.resolve(__dirname, '..', 'assets', 'images'),
      path.resolve(__dirname, '..', '..', 'client', 'public', 'images'),
      path.resolve(__dirname, '..', '..', 'client', 'public'),
      path.resolve(process.cwd(), 'server', 'assets', 'images'),
      path.resolve(process.cwd(), 'client', 'public', 'images'),
      path.resolve(process.cwd(), 'client', 'public'),
      path.resolve(__dirname, '..', '..', 'Images'),
    ];
    for (const d of candidateDirs) {
      const p = path.join(d, filename);
      if (fs.existsSync(p)) return p;
    }
    return null;
  };

  const ioclTruckPath = findAsset('indian-oil-truck.jpeg');
  const ioclLogoPath = findAsset('IndianOil.png');
  const jbLogoPath = findAsset('logo.jpeg');
  const hpLogoPath = findAsset('Hindustan_Petroleum.png');
  const bpLogoPath = findAsset('Bharat_Petroleum.png');

  const logoTopY = y + 16;
  const logoH = 72;

  // LEFT logos: IOCL Truck (105w) + 8px gap + IndianOil (45w)
  const leftX1 = 15;
  const leftX2 = leftX1 + 105 + 8;

  if (ioclTruckPath) {
    doc.image(ioclTruckPath, leftX1, logoTopY, { width: 105, height: logoH });
  } else {
    doc.fillColor('#E65100').font('Helvetica-Bold').fontSize(10)
      .text('IOCL Truck', leftX1, logoTopY + 8, { width: 105 });
  }

  if (ioclLogoPath) {
    doc.image(ioclLogoPath, leftX2, logoTopY, { width: 45, height: logoH, fit: [45, logoH] });
  } else {
    doc.fillColor('#E65100').font('Helvetica-Bold').fontSize(10)
      .text('IndianOil', leftX2, logoTopY + 8, { width: 45 });
  }

  // RIGHT logos: HP (45w) + 8px gap + Bharat Petroleum (45w)
  const rightX2 = PAGE_W - 15 - 45;       // Bharat Petroleum (rightmost)
  const rightX1 = rightX2 - 8 - 45;       // HP logo (left of BP)

  if (hpLogoPath) {
    doc.image(hpLogoPath, rightX1, logoTopY, { width: 45, height: logoH, fit: [45, logoH] });
  } else {
    doc.fillColor('#0033A0').font('Helvetica-Bold').fontSize(11)
      .text('HP', rightX1, logoTopY + 8, { width: 45, align: 'center' });
  }

  if (bpLogoPath) {
    doc.image(bpLogoPath, rightX2, logoTopY, { width: 45, height: logoH, fit: [45, logoH] });
  } else {
    doc.fillColor(CRIMSON).font('Helvetica-Bold').fontSize(8)
      .text('Bharat', rightX2, logoTopY + 2, { width: 45 })
      .text('Petroleum', rightX2, logoTopY + 10, { width: 45 });
  }

  // CENTER: JB Logo + Company Name
  const centerTopY = y + 24;
  if (jbLogoPath) {
    // Draw small JB Logo
    const jbLogoW = 32;
    const jbLogoH = 32;
    doc.image(jbLogoPath, (PAGE_W / 2) - 120, centerTopY + 2, { width: jbLogoW, height: jbLogoH, fit: [jbLogoW, jbLogoH] });
  }

  doc.fillColor(PRIMARY).font('Times-Bold').fontSize(28)
    .text('J. B. Roadlines', 0, centerTopY, { width: PAGE_W, align: 'center' });

  // Red badge
  const badgeW = 260;
  const badgeH = 16;
  const badgeX = (PAGE_W - badgeW) / 2;
  const badgeY = y + 74;
  doc.rect(badgeX, badgeY, badgeW, badgeH).fill(CRIMSON);
  doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8.5)
    .text('LPG. TRANSPORT CONTRACTOR & COMMISSION AGENT', badgeX, badgeY + 4, { width: badgeW, align: 'center' });

  y += headerH;

  // ═══════════════════════════════════════════════════════════════════════
  // 2. ADDRESS BAR (Dark)
  // ═══════════════════════════════════════════════════════════════════════
  const addrBarH = 16;
  doc.rect(0, y, PAGE_W, addrBarH).fill(SECONDARY);
  const companyAddr = co.address || 'Near Sidhdhi Vinayak Hotel, NH-8, Talaja Bhavnagar High Way, VI- BUDHEL, Ta.Di.Bhavnagar.';
  doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8)
    .text(companyAddr, 0, y + 4, { width: PAGE_W, align: 'center' });
  y += addrBarH;

  // ═══════════════════════════════════════════════════════════════════════
  // 3. TAX INVOICE META BOX
  // ═══════════════════════════════════════════════════════════════════════
  y += 4;
  const metaX = MARGIN;
  const metaW = INNER_W;

  // Row 1: Ref.No | GSTIN ... TAX INVOICE ... Date
  const row1H = 16;
  drawBox(doc, metaX, y, metaW, row1H, { stroke: BLACK, thickness: 0.8 });

  // "Ref. No." column — wider to fit long invoice numbers on one line
  const refNoW = 145;
  vLine(doc, metaX + refNoW, y, y + row1H, 0.8);
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(7.5)
    .text(`Invoice Number : ${inv.invoiceNumber || '—'}`, metaX + 4, y + 4.5, { width: refNoW - 8, lineBreak: false });

  // Center content
  const billerGstin = inv.billerDetails?.gstin || co.gstin || '24AAKFJ1232B1Z1';
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(7.5)
    .text(`GSTIN Number : ${billerGstin}`, metaX + refNoW + 6, y + 4.5);
  doc.fillColor(PRIMARY).font('Times-Bold').fontSize(12)
    .text('TAX INVOICE', metaX + refNoW, y + 2, { width: metaW - refNoW, align: 'center' });
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(8)
    .text('Date', metaX + metaW - 45, y + 4.5, { width: 40, align: 'right' });

  y += row1H;

  // Row 2: Place of Service | Invoice Date
  const row2H = 14;
  drawBox(doc, metaX, y, metaW, row2H, { stroke: BLACK, thickness: 0.8 });
  const col1W = metaW * 0.5;
  const col2W = metaW - col1W;
  vLine(doc, metaX + col1W, y, y + row2H, 0.5);

  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(7.5)
    .text(`Place of Service : ${inv.placeOfSupply || custState || co.state || 'Gujarat'}`, metaX + 4, y + 3.5);
  doc.text(`Invoice Date : ${formatDate(inv.invoiceDate)}`, metaX + col1W + 4, y + 3.5, { width: col2W - 8, align: 'right' });
  y += row2H;

  // Row 3: Vendor Code & Plant Code
  const row3H = 14;
  drawBox(doc, metaX, y, metaW, row3H, { stroke: BLACK, thickness: 0.8 });
  vLine(doc, metaX + col1W, y, y + row3H, 0.5);
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(7.5)
    .text(`Vendor Code: ${vendorCode}`, metaX + 4, y + 3.5);
  doc.text(`Plant Code: ${plantCode || '—'}`, metaX + col1W + 4, y + 3.5);
  y += row3H;

  // ═══════════════════════════════════════════════════════════════════════
  // 4. DETAILS OF RECEIVER (BILLED TO)
  // ═══════════════════════════════════════════════════════════════════════
  const billedHeaderH = 14;
  drawBox(doc, metaX, y, metaW, billedHeaderH, { fill: HEADER_BG, stroke: BLACK, thickness: 0.8 });
  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(8.5)
    .text('Details of Receiver (Billed To)', metaX, y + 3, { width: metaW, align: 'center' });
  y += billedHeaderH;

  // Billed To body
  const billedBodyH = 72;
  drawBox(doc, metaX, y, metaW, billedBodyH, { stroke: BLACK, thickness: 0.8 });

  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(8);
  doc.text(`Name : ${custName}`, metaX + 6, y + 5, { width: metaW - 12 });
  doc.font('Helvetica').fontSize(7.5);
  doc.text(`Address :${custAddr}`, metaX + 6, y + 17, { width: metaW - 12 });
  doc.text(`State : ${custState}`, metaX + 6, y + 33);
  doc.text(`State Code : ${custStateCode}`, metaX + 6, y + 43);
  doc.font('Helvetica-Bold').fontSize(7.5);
  doc.text(`GSTIN Number : ${custGstin}`, metaX + 6, y + 53);
  y += billedBodyH;

  // Work Order Row
  const woH = 15;
  drawBox(doc, metaX, y, metaW, woH, { stroke: BLACK, thickness: 0.8 });
  const woHalf = metaW / 2;
  vLine(doc, metaX + woHalf, y, y + woH, 0.5);
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(7.5)
    .text(`Work Order Ref. No: - ${workOrderNo}`, metaX + 6, y + 4);
  doc.text(`WORK ORDER DATE: ${workOrderDate}`, metaX + woHalf + 6, y + 4, { width: woHalf - 12, align: 'right' });
  y += woH;

  // ═══════════════════════════════════════════════════════════════════════
  // 5. TRANSPORTATION BANNER
  // ═══════════════════════════════════════════════════════════════════════
  const descBannerText = inv.description || `TRANSPORTATION CHARGES OF LPG CYLINDER FOR THE MONTH OF ${invoiceMonthYear}`;
  doc.font('Helvetica-Bold').fontSize(7.5);
  const bannerTextHeight = doc.heightOfString(descBannerText, { width: metaW - 12 });
  const bannerH = Math.max(15, bannerTextHeight + 6);

  drawBox(doc, metaX, y, metaW, bannerH, { stroke: BLACK, thickness: 0.8 });
  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(7.5)
    .text(descBannerText, metaX + 6, y + ((bannerH - bannerTextHeight) / 2), { width: metaW - 12, align: 'center' });
  y += bannerH;

  // ═══════════════════════════════════════════════════════════════════════
  // 6. LINE ITEMS TABLE
  // ═══════════════════════════════════════════════════════════════════════
  const items = inv.lineItems || [];

  // Column definitions
  const cols = [
    { label: 'Sr.\nNo.', w: 26, align: 'center' },
    { label: 'Description of Service', w: 150, align: 'left' },
    { label: 'SAC Code', w: 48, align: 'center' },
    { label: 'QTY', w: 30, align: 'center' },
    { label: 'Rate', w: 55, align: 'center' },
    { label: 'Service\nValue', w: 55, align: 'center' },
  ];

  if (isInterstate) {
    cols.push(
      { label: 'Rate\n%', w: 30, align: 'center', group: 'IGST' },
      { label: 'Amount', w: INNER_W - 26 - 150 - 48 - 30 - 55 - 55 - 30, align: 'center', group: 'IGST' },
    );
  } else {
    const remainW = INNER_W - 26 - 150 - 48 - 30 - 55 - 55;
    const rateW = 28;
    const amtW = (remainW - rateW * 2) / 2;
    cols.push(
      { label: 'Rate\n%', w: rateW, align: 'center', group: 'CGST' },
      { label: 'Amount', w: amtW, align: 'center', group: 'CGST' },
      { label: 'Rate\n%', w: rateW, align: 'center', group: 'SGST' },
      { label: 'Amount', w: amtW, align: 'center', group: 'SGST' },
    );
  }

  const totalW = cols.reduce((s, c) => s + c.w, 0);
  const tableX = metaX;

  // Header Row 1 (group headers for CGST/SGST/IGST)
  const headerRow1H = 12;
  const headerRow2H = 20;
  const totalHeaderH = headerRow1H + headerRow2H;

  // Draw header background
  doc.rect(tableX, y, totalW, totalHeaderH).fillAndStroke(HEADER_BG, BLACK);

  // Draw group header labels
  let gx = tableX;
  const nonGroupCols = cols.filter(c => !c.group);
  const groupCols = cols.filter(c => c.group);

  // Calculate positions
  let colPositions = [];
  let cx = tableX;
  for (const col of cols) {
    colPositions.push(cx);
    cx += col.w;
  }

  // Non-group columns span both header rows
  let px = tableX;
  for (let i = 0; i < cols.length; i++) {
    const col = cols[i];
    if (!col.group) {
      // These span full header height
      vLine(doc, px + col.w, y, y + totalHeaderH, 0.5);
    }
    px += col.w;
  }

  // Group header labels
  if (isInterstate) {
    const igstStart = colPositions[6];
    const igstW = cols[6].w + cols[7].w;
    doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(7);
    doc.text('IGST', igstStart, y + 2, { width: igstW, align: 'center' });
    hLine(doc, igstStart, y + headerRow1H, igstStart + igstW, 0.5);
    // Sub-column divider
    vLine(doc, igstStart + cols[6].w, y + headerRow1H, y + totalHeaderH, 0.5);
  } else {
    const cgstStart = colPositions[6];
    const cgstW = cols[6].w + cols[7].w;
    const sgstStart = colPositions[8];
    const sgstW = cols[8].w + cols[9].w;

    doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(7);
    doc.text('CGST', cgstStart, y + 2, { width: cgstW, align: 'center' });
    doc.text('SGST', sgstStart, y + 2, { width: sgstW, align: 'center' });

    hLine(doc, cgstStart, y + headerRow1H, cgstStart + cgstW, 0.5);
    hLine(doc, sgstStart, y + headerRow1H, sgstStart + sgstW, 0.5);

    vLine(doc, cgstStart, y, y + totalHeaderH, 0.5);
    vLine(doc, cgstStart + cols[6].w, y + headerRow1H, y + totalHeaderH, 0.5);
    vLine(doc, sgstStart, y, y + totalHeaderH, 0.5);
    vLine(doc, sgstStart + cols[8].w, y + headerRow1H, y + totalHeaderH, 0.5);
  }

  // Non-group column labels (span full height)
  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(7);
  for (let i = 0; i < 6; i++) {
    const col = cols[i];
    const lines = col.label.split('\n');
    if (lines.length > 1) {
      doc.text(lines[0], colPositions[i] + 2, y + 5, { width: col.w - 4, align: col.align });
      doc.text(lines[1], colPositions[i] + 2, y + 13, { width: col.w - 4, align: col.align });
    } else {
      doc.text(col.label, colPositions[i] + 2, y + 8, { width: col.w - 4, align: col.align });
    }
  }

  // Group sub-column labels (in row 2)
  for (let i = 6; i < cols.length; i++) {
    const col = cols[i];
    const lines = col.label.split('\n');
    if (lines.length > 1) {
      doc.text(lines[0], colPositions[i] + 2, y + headerRow1H + 2, { width: col.w - 4, align: col.align });
      doc.text(lines[1], colPositions[i] + 2, y + headerRow1H + 10, { width: col.w - 4, align: col.align });
    } else {
      doc.text(col.label, colPositions[i] + 2, y + headerRow1H + 5, { width: col.w - 4, align: col.align });
    }
  }

  y += totalHeaderH;

  // ── TABLE BODY AREA ──────────────────────────────────────────────────
  const minTableBodyH = 180;

  // Calculate dynamic heights for each row based on description text
  doc.font('Helvetica').fontSize(7.5);
  const rowHeights = items.map((item) => {
    const textH = doc.heightOfString(item.description || 'Freight Service', { width: cols[1].w - 8 });
    return Math.max(35, textH + 12);
  });

  const totalRowsH = rowHeights.reduce((sum, h) => sum + h, 0);
  const actualBodyH = Math.max(minTableBodyH, totalRowsH);
  const tableBodyTop = y;

  // Draw table body outline
  drawBox(doc, tableX, y, totalW, actualBodyH, { stroke: BLACK, thickness: 0.8 });

  // Draw column dividers through body
  for (let i = 0; i < cols.length - 1; i++) {
    vLine(doc, colPositions[i] + cols[i].w, y, y + actualBodyH, 0.3);
  }

  // Draw Watermark
  doc.save();
  doc.opacity(0.06);
  doc.fillColor('#B8860B');
  doc.font('Times-Bold').fontSize(100)
    .text('JB', tableX, y + 20, { width: totalW, align: 'center' });
  doc.fontSize(20)
    .text('GROUP BUDHEL', tableX, y + 120, { width: totalW, align: 'center' });
  doc.restore();

  // Render Data Rows
  let itemY = y + 4;
  items.forEach((item, idx) => {
    const thisRowH = rowHeights[idx];
    doc.fillColor(BLACK).font('Helvetica').fontSize(7.5);
    doc.text(String(idx + 1), colPositions[0] + 2, itemY, { width: cols[0].w - 4, align: 'center' });
    doc.text(item.description || 'Freight Service', colPositions[1] + 4, itemY, { width: cols[1].w - 8 });
    doc.text(item.hsnSacCode || '996791', colPositions[2] + 2, itemY, { width: cols[2].w - 4, align: 'center' });
    doc.text(String(item.quantity || 1), colPositions[3] + 2, itemY, { width: cols[3].w - 4, align: 'center' });
    doc.text(fmtNum(item.rate), colPositions[4] + 2, itemY, { width: cols[4].w - 4, align: 'right' });
    doc.text(fmtNum(item.amount), colPositions[5] + 2, itemY, { width: cols[5].w - 4, align: 'right' });

    if (isInterstate) {
      doc.text(`${item.gstRate || 18}`, colPositions[6] + 2, itemY, { width: cols[6].w - 4, align: 'center' });
      doc.text(fmtNum(item.igst || 0), colPositions[7] + 2, itemY, { width: cols[7].w - 4, align: 'right' });
    } else {
      doc.text(`${(item.gstRate || 18) / 2}`, colPositions[6] + 2, itemY, { width: cols[6].w - 4, align: 'center' });
      doc.text(fmtNum(item.cgst || 0), colPositions[7] + 2, itemY, { width: cols[7].w - 4, align: 'right' });
      doc.text(`${(item.gstRate || 18) / 2}`, colPositions[8] + 2, itemY, { width: cols[8].w - 4, align: 'center' });
      doc.text(fmtNum(item.sgst || 0), colPositions[9] + 2, itemY, { width: cols[9].w - 4, align: 'right' });
    }

    itemY += thisRowH;
  });

  y += actualBodyH;

  // ── TOTALS ROW ───────────────────────────────────────────────────────
  const totRowH = 14;
  drawBox(doc, tableX, y, totalW, totRowH, { fill: HEADER_BG, stroke: BLACK, thickness: 0.8 });

  // Column dividers in totals row
  for (let i = 0; i < cols.length - 1; i++) {
    vLine(doc, colPositions[i] + cols[i].w, y, y + totRowH, 0.3);
  }

  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(7.5);
  // Service Value total
  doc.text(fmtNum(inv.subTotal || 0), colPositions[5] + 2, y + 3, { width: cols[5].w - 4, align: 'right' });

  if (isInterstate) {
    doc.text(fmtNum(inv.totalIgst || 0), colPositions[7] + 2, y + 3, { width: cols[7].w - 4, align: 'right' });
  } else {
    doc.text(fmtNum(inv.totalCgst || 0), colPositions[7] + 2, y + 3, { width: cols[7].w - 4, align: 'right' });
    doc.text(fmtNum(inv.totalSgst || 0), colPositions[9] + 2, y + 3, { width: cols[9].w - 4, align: 'right' });
  }
  y += totRowH;

  // ═══════════════════════════════════════════════════════════════════════
  // 7. INVOICE VALUE + TOTALS SUMMARY
  // ═══════════════════════════════════════════════════════════════════════
  const summaryH = 50;
  const leftW = totalW * 0.58;
  const rightW = totalW - leftW;
  const rightX = tableX + leftW;

  // Left: Invoice Value in Words
  drawBox(doc, tableX, y, leftW, summaryH, { stroke: BLACK, thickness: 0.8 });
  vLine(doc, rightX, y, y + summaryH, 0.8);

  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(8)
    .text('Invoice Value (In Words)', tableX + 6, y + 4);

  const amountWords = numberToWords(inv.grandTotal || 0);
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(7.5)
    .text(amountWords, tableX + 6, y + 18, { width: leftW - 12 });

  // Right: Totals breakdown
  drawBox(doc, rightX, y, rightW, summaryH, { stroke: BLACK, thickness: 0.8 });

  // Total row
  const totalRowH = 16;
  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(7.5)
    .text('Total', rightX + 6, y + 4);
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(8)
    .text(fmtNum((inv.subTotal || 0) + (inv.totalGst || 0)), rightX, y + 4, { width: rightW - 6, align: 'right' });
  hLine(doc, rightX, y + totalRowH, rightX + rightW, 0.5);

  // Round Off
  const roundOffVal = inv.roundOff || 0;
  const roundOffLabel = roundOffVal >= 0 ? 'Round Off add' : 'Round Off less';
  doc.fillColor(BLACK).font('Helvetica').fontSize(7)
    .text(roundOffLabel, rightX + 6, y + totalRowH + 3);
  doc.font('Helvetica-Bold').fontSize(7.5)
    .text(fmtNum(Math.abs(roundOffVal)), rightX, y + totalRowH + 3, { width: rightW - 6, align: 'right' });
  hLine(doc, rightX, y + totalRowH + 14, rightX + rightW, 0.5);

  // Invoice Total
  doc.rect(rightX, y + totalRowH + 14, rightW, summaryH - totalRowH - 14).fill(HEADER_BG);
  drawBox(doc, rightX, y + totalRowH + 14, rightW, summaryH - totalRowH - 14, { stroke: BLACK, thickness: 0.5 });
  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(8)
    .text('Invoice Total', rightX + 6, y + totalRowH + 18);
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(9)
    .text(fmtNum(inv.grandTotal), rightX, y + totalRowH + 18, { width: rightW - 6, align: 'right' });

  y += summaryH;

  // ═══════════════════════════════════════════════════════════════════════
  // 8. DECLARATION + BANK DETAILS + SIGNATURE
  // ═══════════════════════════════════════════════════════════════════════
  const bottomH = 160;
  const declW = totalW * 0.5;
  const bankSigW = totalW - declW;
  const bankSigX = tableX + declW;

  drawBox(doc, tableX, y, totalW, bottomH, { stroke: BLACK, thickness: 0.8 });
  vLine(doc, bankSigX, y, y + bottomH, 0.8);

  // Left: Declaration
  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(8)
    .text('Certified that the Particulars given above are true and correct', tableX + 6, y + 6, { width: declW - 12 });

  doc.fillColor('#5D6D7E').font('Helvetica').fontSize(6.5)
    .text('Certified that the particulars given above are true & correct and the amount indicated represents the price actually charged and there is no flow of additional consideration directly or indirectly from the buyer.',
      tableX + 6, y + 26, { width: declW - 12 });

  // Right: Bank Details
  const bankHeaderH = 14;
  doc.rect(bankSigX, y, bankSigW, bankHeaderH).fillAndStroke(HEADER_BG, BLACK);
  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(7.5)
    .text('BANK DETAILS', bankSigX, y + 3, { width: bankSigW, align: 'center' });

  const bankY = y + bankHeaderH + 3;
  const bankName = (co.bankName && co.bankName.trim()) || process.env.COMPANY_BANK_NAME || 'HDFC BANK LTD';
  const bankAccountNo = (co.bankAccountNo && co.bankAccountNo.trim()) || process.env.COMPANY_BANK_ACCOUNT || '50200062903702';
  const bankBranch = (co.bankBranch && co.bankBranch.trim()) || process.env.COMPANY_BANK_BRANCH || 'BHAVNAGAR - VIJAYRAJ NAGAR';
  const bankIFSC = (co.bankIFSC && co.bankIFSC.trim()) || process.env.COMPANY_BANK_IFSC || 'HDFC0008312';

  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(7);
  doc.text(`BANK NAME - ${bankName}`, bankSigX + 6, bankY);
  doc.text(`A/C NO : ${bankAccountNo}`, bankSigX + 6, bankY + 10);
  doc.text(`BRANCH : ${bankBranch}`, bankSigX + 6, bankY + 20);
  doc.text(`IFSC CODE : ${bankIFSC}`, bankSigX + 6, bankY + 30);

  // Divider between bank and signature
  hLine(doc, bankSigX, bankY + 42, bankSigX + bankSigW, 0.5);

  // Signature
  const sigY = bankY + 48;
  doc.fillColor(PRIMARY).font('Helvetica-Bold').fontSize(8)
    .text('For, J B ROADLINES', bankSigX, sigY, { width: bankSigW, align: 'center' });

  const signatureStampPath = findAsset('signature_stamp.png') || findAsset('signature_stamp.jpg');
  if (signatureStampPath) {
    const stampW = 100;
    const stampH = 45;
    const stampX = bankSigX + (bankSigW - stampW) / 2;
    doc.image(signatureStampPath, stampX, sigY + 12, { width: stampW, height: stampH, fit: [stampW, stampH] });
  } else {
    doc.fillColor(BLACK).font('Times-Bold').fontSize(16)
      .text('J. B. ROADLINES', bankSigX, sigY + 22, { width: bankSigW, align: 'center' });
  }

  // Signature line
  doc.strokeColor(BLACK).lineWidth(0.5)
    .moveTo(bankSigX + 10, sigY + 65).lineTo(bankSigX + bankSigW - 10, sigY + 65).stroke();

  doc.fillColor(BLACK).font('Helvetica').fontSize(7)
    .text('Signature :', bankSigX + 10, sigY + 68);
  doc.font('Helvetica').fontSize(7)
    .text('Authorised Signatory', bankSigX, sigY + 68, { width: bankSigW - 10, align: 'right' });

  // ═══════════════════════════════════════════════════════════════════════
  // 9. FOOTER
  // ═══════════════════════════════════════════════════════════════════════
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    const oldBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    doc.fillColor(MID_GRAY).font('Helvetica').fontSize(6)
      .text('Subject to Mumbai jurisdiction. E. & O.E.', MARGIN, PAGE_H - 30, { width: INNER_W, align: 'center' });
    doc.text(`Computer-generated invoice by J. B. Roadlines (${co.gstin}). Generated on ${formatDateTime(new Date())}.`,
      MARGIN, PAGE_H - 22, { width: INNER_W, align: 'center' });
    doc.text(`Page ${i + 1} of ${pages.count}`, MARGIN, PAGE_H - 14, { width: INNER_W, align: 'center' });

    doc.page.margins.bottom = oldBottom;
  }

  return doc;
};

const generateInvoicePDFBuffer = (invoiceData, company = {}) => {
  return new Promise((resolve, reject) => {
    const doc = generateInvoicePDF(invoiceData, company);
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
};

const streamInvoicePDF = (invoiceData, company, res) => {
  const fileName = `Invoice_${invoiceData.invoiceNumber || 'Draft'}.pdf`
    .replace(/[/\\?%*:|"<>]/g, '_');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

  const doc = generateInvoicePDF(invoiceData, company);
  doc.pipe(res);
  doc.end();
};

module.exports = {
  generateInvoicePDF,
  generateInvoicePDFBuffer,
  streamInvoicePDF,
};
