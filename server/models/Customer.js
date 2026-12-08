const { FirestoreModel, nextCounter } = require('./firestoreHelper');

const Customer = new FirestoreModel('customers', {
  mode: 'shardedMaster',
  idPrefix: 'cust',
  beforeCreate: async (data) => {
    if (!data.customerId) {
      const seq = await nextCounter('customers');
      data.customerId = `JBR-CUST-${String(seq).padStart(4, '0')}`;
    }
    if (!Array.isArray(data.activeInvoiceMonths)) data.activeInvoiceMonths = [];
    if (!Array.isArray(data.activeLedgerMonths)) data.activeLedgerMonths = [];
    return data;
  },
});

module.exports = Customer;
