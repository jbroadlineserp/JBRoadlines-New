const PDFDocument = require('pdfkit');

// Helper to format date as DD/MM/YYYY for title
const formatDateSlash = (date) => {
  if (!date) return '';
  const d = new Date(date);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

// Helper to format date as DD/MM/YYYY for table rows
const formatDateDash = (date) => {
  if (!date) return '';
  const d = new Date(date);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

// Formats vehicle registration number: e.g. GJ04AW7335 -> GJ04AW 7335 (adds space before last 4 digits)
const formatVehicleNumber = (regNum) => {
  if (!regNum) return '';
  const cleaned = regNum.replace(/[-\s]/g, '').toUpperCase();
  if (cleaned.length >= 8) {
    return cleaned.slice(0, -4) + ' ' + cleaned.slice(-4);
  }
  return cleaned;
};

// Theme colors cycling for tables (matches the styling in the PDF screenshot)
const THEME_COLORS = [
  '#0033CC', // Blue
  '#8B4513', // Brown/Rust
  '#1E824C', // Green
  '#0033CC'  // Blue
];

const generatePlantTruckDetailsPDF = (data, reportDate) => {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 30, bottom: 30, left: 30, right: 30 },
    bufferPages: true
  });

  const contentWidth = 535.28; // A4 width (595.28) - margins (60)
  let y = 30;

  // Title on the first page
  const formattedDate = formatDateSlash(reportDate);
  doc.fillColor('#FF0000') // Bright Red
     .font('Helvetica-Bold')
     .fontSize(14)
     .text(`J.B.ROADLINES ALL PLANT TRUCK DETILS OF DATE- ${formattedDate}`, 30, y, {
       width: contentWidth,
       align: 'center'
     });

  y += 25;

  const colWidths = [25, 85, 145, 105, 65, 110]; // total = 535
  const colAligns = ['center', 'left', 'left', 'left', 'center', 'right'];

  const PLANT_ORDER = [
    'BHAVNAGAR BOTTLING PLANT',
    'RAJKOT BOTTLING PLANT',
    'DUMAD BOTTLING PLANT',
    'SANAND BOTTLING PLANT'
  ];

  const sortedEntries = Object.entries(data).sort(([nameA], [nameB]) => {
    const idxA = PLANT_ORDER.indexOf(nameA);
    const idxB = PLANT_ORDER.indexOf(nameB);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return nameA.localeCompare(nameB);
  });

  const SANAND_VEHICLE_ORDER = [
    'GJ04AT8847',
    'GJ04AW4372',
    'GJ04AW4350',
    'GJ04AW7232',
    'GJ04AW7332',
    'GJ04AT7232',
    'GJ04AW7358',
    'GJ32T6789',
    'GJ32T7224',
    'GJ04AW6646',
    'GJ04AW6799',
    'GJ04AW6803',
    'GJ04AW6930',
    'GJ04AW5457',
    'GJ04AW5472',
    'GJ04AX7232',
    'GJ04AW7244',
    'GJ04AW8229',
    'GJ04AW8295'
  ];

  // Iterate over plants
  let plantIndex = 0;
  for (const [plantName, trips] of sortedEntries) {
    if (plantName.toUpperCase().includes('SANAND')) {
      trips.sort((a, b) => {
        const vA = (a.vehicleNumber || '').replace(/[-\s]/g, '').toUpperCase();
        const vB = (b.vehicleNumber || '').replace(/[-\s]/g, '').toUpperCase();
        const idxA = SANAND_VEHICLE_ORDER.indexOf(vA);
        const idxB = SANAND_VEHICLE_ORDER.indexOf(vB);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return (a.vehicleNumber || '').localeCompare(b.vehicleNumber || '');
      });
    } else {
      // Sort trips by vehicle number to make it look organized
      trips.sort((a, b) => (a.vehicleNumber || '').localeCompare(b.vehicleNumber || ''));
    }

    // Measure dynamic row heights for this table
    doc.font('Helvetica').fontSize(8.5);
    const rowHeights = trips.map((trip) => {
      const rawRev = trip.mtdRevenue !== undefined && trip.mtdRevenue !== null
        ? trip.mtdRevenue
        : (trip.monthlyRevenue !== undefined && trip.monthlyRevenue !== null ? trip.monthlyRevenue : 0);
      const formattedMtd = `Rs. ${Number(rawRev).toLocaleString('en-IN')}`;

      const rowData = [
        '99',
        formatVehicleNumber(trip.vehicleNumber),
        trip.agencyName || '—',
        trip.center || '—',
        formatDateDash(trip.date),
        formattedMtd
      ];

      let maxH = 18;
      for (let i = 0; i < rowData.length; i++) {
        const h = doc.heightOfString(rowData[i], { width: colWidths[i] - 8 }) + 8;
        if (h > maxH) maxH = Math.ceil(h);
      }
      return maxH;
    });

    const titleHeight = 20;
    const tableHeaderHeight = 22;
    const totalRowHeight = 18;
    const tableRowsHeight = rowHeights.reduce((sum, h) => sum + h, 0);
    const sectionHeight = titleHeight + tableHeaderHeight + tableRowsHeight + totalRowHeight + 15; // with spacing

    // Check if we need a page break
    if (y + sectionHeight > 780 && plantIndex > 0) {
      doc.addPage();
      y = 30;
    }

    // Draw Plant Section Header
    const indexNum = plantIndex + 1;
    const headingText = `${indexNum}.${plantName.toUpperCase()}`;
    doc.fillColor('#FF0000')
       .font('Helvetica-Bold')
       .fontSize(11)
       .text(headingText, 30, y, { width: contentWidth });

    y += 16;

    const tableHeaderTopY = y;

    // Get color for this table
    const tableColor = THEME_COLORS[plantIndex % THEME_COLORS.length];
    doc.strokeColor(tableColor).lineWidth(0.5);

    // Draw Table Header
    doc.fillColor(tableColor).font('Helvetica-Bold').fontSize(8);
    
    // Draw top horizontal line
    doc.moveTo(30, y).lineTo(30 + contentWidth, y).stroke();

    const headers = ['NO', 'TRUCK NUMBER', 'AGENCY NAME', 'CENTER', 'DATE', 'TILL DATE REVENUE (CURRENT MONTH)'];
    let currentX = 30;
    for (let i = 0; i < headers.length; i++) {
      doc.text(headers[i], currentX + 4, y + 3, {
        width: colWidths[i] - 8,
        align: colAligns[i]
      });
      currentX += colWidths[i];
    }

    y += tableHeaderHeight;
    // Draw line below headers
    doc.moveTo(30, y).lineTo(30 + contentWidth, y).stroke();

    // Draw Table Rows
    let plantTotalRevenue = 0;
    doc.font('Helvetica').fontSize(8.5);
    trips.forEach((trip, rIdx) => {
      const rowH = rowHeights[rIdx];
      const rawRev = trip.mtdRevenue !== undefined && trip.mtdRevenue !== null
        ? trip.mtdRevenue
        : (trip.monthlyRevenue !== undefined && trip.monthlyRevenue !== null ? trip.monthlyRevenue : 0);
      plantTotalRevenue += Number(rawRev || 0);
      const formattedMtd = `Rs. ${Number(rawRev).toLocaleString('en-IN')}`;

      // Row data array
      const rowData = [
        String(rIdx + 1),
        formatVehicleNumber(trip.vehicleNumber),
        trip.agencyName,
        trip.center,
        formatDateDash(trip.date),
        formattedMtd
      ];

      currentX = 30;
      doc.fillColor('#000000');
      for (let i = 0; i < rowData.length; i++) {
        doc.text(rowData[i] || '—', currentX + 4, y + 4, {
          width: colWidths[i] - 8,
          align: colAligns[i]
        });
        currentX += colWidths[i];
      }

      y += rowH;
      // Draw horizontal line below row
      doc.moveTo(30, y).lineTo(30 + contentWidth, y).stroke();
    });

    // Draw Total Row for this plant
    const nonAmountColsWidth = colWidths.slice(0, 5).reduce((sum, w) => sum + w, 0); // 425
    const amountColWidth = colWidths[5]; // 110
    const formattedTotal = `Rs. ${Number(plantTotalRevenue).toLocaleString('en-IN')}`;

    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(8.5);
    // Draw "TOTAL" label aligned to the right of the preceding columns
    doc.text('TOTAL', 30 + 4, y + 4, {
      width: nonAmountColsWidth - 8,
      align: 'right'
    });
    // Draw Total Revenue Amount in the last column
    doc.text(formattedTotal, 30 + nonAmountColsWidth + 4, y + 4, {
      width: amountColWidth - 8,
      align: 'right'
    });

    y += totalRowHeight;
    // Draw horizontal line below total row
    doc.moveTo(30, y).lineTo(30 + contentWidth, y).stroke();

    // Draw vertical lines
    currentX = 30;
    // Draw leftmost vertical line
    doc.moveTo(currentX, tableHeaderTopY).lineTo(currentX, y).stroke();
    // Draw column dividers
    for (let i = 0; i < colWidths.length; i++) {
      currentX += colWidths[i];
      doc.moveTo(currentX, tableHeaderTopY).lineTo(currentX, y).stroke();
    }

    y += 15; // space between plants
    plantIndex++;
  }

  return doc;
};

const generatePlantTruckDetailsPDFBuffer = (data, reportDate) => {
  return new Promise((resolve, reject) => {
    const doc = generatePlantTruckDetailsPDF(data, reportDate);
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
};

module.exports = {
  generatePlantTruckDetailsPDF,
  generatePlantTruckDetailsPDFBuffer
};
