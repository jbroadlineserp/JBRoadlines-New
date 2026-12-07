const { FirestoreModel } = require('./firestoreHelper');

const Invoice = new FirestoreModel('invoices', {
  beforeCreate: async (data, id) => {
    if (!data.invoiceNumber) {
      let isIOCL = false;
      let vendorCode = '11036986';

      if (data.customer) {
        const Customer = require('./Customer');
        const customerObj = await Customer.findById(data.customer);
        if (customerObj) {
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
        const ioclCount = await Invoice.countDocuments({ customer: data.customer });
        const seq = String(ioclCount + 1).padStart(2, '0');
        data.invoiceNumber = `IOCL/${vendorCode}${mm}${yy}${seq}`;
      } else {
        const count = await Invoice.countDocuments();
        const fy = (() => {
          const date = data.invoiceDate ? new Date(data.invoiceDate) : new Date();
          const y = date.getFullYear();
          const m = date.getMonth();
          const start = m >= 3 ? y : y - 1;
          const end = start + 1;
          return `${String(start).slice(-2)}-${String(end).slice(-2)}`;
        })();
        data.invoiceNumber = `JBR/INV/${fy}/${String(count + 1).padStart(5, '0')}`;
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

    const grandTotal = data.grandTotal || 0;
    const amountPaid = data.amountPaid || 0;
    data.balanceDue = grandTotal - amountPaid;

    return data;
  },
  beforeUpdate: async (data, existing) => {
    const grandTotal = data.grandTotal !== undefined ? data.grandTotal : (existing.grandTotal || 0);
    const amountPaid = data.amountPaid !== undefined ? data.amountPaid : (existing.amountPaid || 0);
    data.balanceDue = grandTotal - amountPaid;
    return data;
  },
});

module.exports = Invoice;
