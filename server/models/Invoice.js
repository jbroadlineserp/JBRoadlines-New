const { FirestoreModel, nextCounter } = require('./firestoreHelper');

const Invoice = new FirestoreModel('invoices', {
  mode: 'monthly',
  idPrefix: 'inv',
  inlineFirst: true,
  dateFields: ['invoiceDate', 'createdAt'],
  beforeCreate: async (data) => {
    if (!data.invoiceNumber) {
      let isIOCL = false;
      let vendorCode = '11036986';

      if (data.customer) {
        const Customer = require('./Customer');
        const customerObj = await Customer.findById(data.customer);
        if (customerObj) {
          if (!data.customerName) data.customerName = customerObj.companyName || null;
          const nameUpper = (customerObj.companyName || '').toUpperCase();
          if (nameUpper.includes('INDIAN OIL') || nameUpper.includes('IOCL')) {
            isIOCL = true;
            const notes = customerObj.notes || '';
            const match = notes.match(/Vendor\s*Code\s*:\s*(\d+)/i);
            if (match && match[1]) {
              vendorCode = match[1];
            }
          }
        }
      }

      if (isIOCL) {
        const invDate = data.invoiceDate ? new Date(data.invoiceDate) : new Date();
        const mm = String(invDate.getMonth() + 1).padStart(2, '0');
        const yy = String(invDate.getFullYear()).slice(-2);
        const seqNum = await nextCounter('invoices', `byIoclCustomer.${data.customer}`);
        const seq = String(seqNum).padStart(2, '0');
        data.invoiceNumber = `IOCL/${vendorCode}${mm}${yy}${seq}`;
      } else {
        const date = data.invoiceDate ? new Date(data.invoiceDate) : new Date();
        const y = date.getFullYear();
        const m = date.getMonth();
        const start = m >= 3 ? y : y - 1;
        const end = start + 1;
        const fy = `${String(start).slice(-2)}-${String(end).slice(-2)}`;
        const seqNum = await nextCounter('invoices', `byFy.${fy}`);
        data.invoiceNumber = `JBR/INV/${fy}/${String(seqNum).padStart(5, '0')}`;
      }
    }

    if (data.lineItems && data.lineItems.length > 0 && data.invoiceNumber) {
      const parts = data.invoiceNumber.split('/');
      const suffix = parts[parts.length - 1];
      data.lineItems.forEach((item) => {
        if (item.description) {
          item.description = item.description
            .replace(/\{\{INVOICE_NUMBER\}\}/g, data.invoiceNumber)
            .replace(/\{\{INVOICE_NUMBER_SUFFIX\}\}/g, suffix);
        }
      });
    }

    const grandTotal = Number(data.grandTotal) || 0;
    const amountPaid = Number(data.amountPaid) || 0;
    data.balanceDue = grandTotal - amountPaid;

    return data;
  },
  beforeUpdate: async (data, existing) => {
    const grandTotal = data.grandTotal !== undefined ? Number(data.grandTotal) : (Number(existing.grandTotal) || 0);
    const amountPaid = data.amountPaid !== undefined ? Number(data.amountPaid) : (Number(existing.amountPaid) || 0);
    data.balanceDue = grandTotal - amountPaid;
    return data;
  },
  buildMonthSummary: (records) => {
    let totalBilled = 0;
    let totalCollected = 0;
    const byStatus = {};
    for (const inv of records) {
      const gt = Number(inv.grandTotal) || 0;
      const ap = Number(inv.amountPaid) || 0;
      totalBilled += gt;
      totalCollected += ap;
      const st = inv.status || 'draft';
      if (!byStatus[st]) byStatus[st] = { count: 0, total: 0 };
      byStatus[st].count += 1;
      byStatus[st].total += gt;
    }
    return { totalBilled, totalCollected, byStatus };
  },
});

module.exports = Invoice;
