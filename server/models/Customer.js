const { FirestoreModel } = require('./firestoreHelper');

const Customer = new FirestoreModel('customers', {
  beforeCreate: async (data, id) => {
    if (!data.customerId) {
      const count = await Customer.countDocuments();
      data.customerId = `JBR-CUST-${String(count + 1).padStart(4, '0')}`;
    }
    return data;
  },
});

module.exports = Customer;
