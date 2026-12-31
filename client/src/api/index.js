import api from './axiosInstance';

export const authAPI = {
  register:       (data)        => api.post('/auth/register', data),
  login:          (data)        => api.post('/auth/login', data),
  logout:         ()            => api.post('/auth/logout'),
  getMe:          ()            => api.get('/auth/me'),
  updatePassword: (data)        => api.put('/auth/updatepassword', data),
  forgotPassword: (email)       => api.post('/auth/forgotpassword', { email }),
  resetPassword:  (token, data) => api.put(`/auth/resetpassword/${token}`, data),
};

export const vehicleAPI = {
  getAll:            (params) => api.get('/vehicles', { params }),
  getById:           (id)     => api.get(`/vehicles/${id}`),
  create:            (data)   => api.post('/vehicles', data),
  update:            (id, data) => api.put(`/vehicles/${id}`, data),
  delete:            (id)     => api.delete(`/vehicles/${id}`),
  getTrips:          (id, params) => api.get(`/vehicles/${id}/trips`, { params }),
  getMaintenance:    (id, params) => api.get(`/vehicles/${id}/maintenance`, { params }),
  getExpiringDocs:   (days)   => api.get('/vehicles/alerts/expiring', { params: { days } }),
};

export const driverAPI = {
  getAll:             (params) => api.get('/drivers', { params }),
  getById:            (id)     => api.get(`/drivers/${id}`),
  create:             (data)   => api.post('/drivers', data),
  update:             (id, data) => api.put(`/drivers/${id}`, data),
  delete:             (id)     => api.delete(`/drivers/${id}`),
  getTrips:           (id, params) => api.get(`/drivers/${id}/trips`, { params }),
  getEarnings:        (id, params) => api.get(`/drivers/${id}/earnings`, { params }),
  getExpiringLicenses:(days)   => api.get('/drivers/alerts/expiring-licenses', { params: { days } }),
};

export const tripAPI = {
  getAll:        (params)    => api.get('/trips', { params }),
  getById:       (id)        => api.get(`/trips/${id}`),
  create:        (data)      => api.post('/trips', data),
  update:        (id, data)  => api.put(`/trips/${id}`, data),
  updateStatus:  (id, data)  => api.put(`/trips/${id}/status`, data),
  delete:        (id)        => api.delete(`/trips/${id}`),
  bulkDelete:    (ids)       => api.post('/trips/bulk-delete', { ids }),
  addExpense:    (id, data)  => api.post(`/trips/${id}/expenses`, data),
  getByCustomer: (customerId, params) => api.get('/trips', { params: { ...params, customer: customerId } }),
  exportPlantTruckDetailsPDF: (date, plant) => api.get('/trips/export/plant-truck-details', { params: { date, plant }, responseType: 'blob' }),
};

export const customerAPI = {
  getAll:         (params)   => api.get('/customers', { params }),
  getById:        (id)       => api.get(`/customers/${id}`),
  create:         (data)     => api.post('/customers', data),
  update:         (id, data) => api.put(`/customers/${id}`, data),
  delete:         (id)       => api.delete(`/customers/${id}`),
  getInvoices:    (id, params) => api.get(`/customers/${id}/invoices`, { params }),
  getLedger:      (id, params) => api.get(`/customers/${id}/ledger`, { params }),
  getOutstanding: (id)       => api.get(`/customers/${id}/outstanding`),
};

export const invoiceAPI = {
  getAll:            (params)   => api.get('/invoices', { params }),
  getById:           (id)       => api.get(`/invoices/${id}`),
  create:            (data)     => api.post('/invoices', data),
  bulkGenerate:      (data)     => api.post('/invoices/bulk-generate', data),
  generateFromTrip:  (tripId, data = {}) => api.post(`/invoices/generate/${tripId}`, data),
  recordPayment:     (id, data) => api.post(`/invoices/${id}/payment`, data),
  getPDF:            (id)       => api.get(`/invoices/${id}/pdf`, { responseType: 'blob' }),
  delete:            (id)       => api.delete(`/invoices/${id}`),
};

export const financeAPI = {
  getLedger:      (params)  => api.get('/finance', { params }),
  getLedgerEntry: (id)      => api.get(`/finance/${id}`),
  createEntry:    (data)    => api.post('/finance', data),
  updateEntry:    (id, data)=> api.put(`/finance/${id}`, data),
  deleteEntry:    (id)      => api.delete(`/finance/${id}`),
  bulkDeleteEntries: (ids)  => api.post('/finance/bulk-delete', { ids }),
  getProfitLoss:  (params)  => api.get('/finance/profit-loss', { params }),
  getTrialBalance:(params)  => api.get('/finance/trial-balance', { params }),
  getSummary:     (params)  => api.get('/finance/summary', { params }),
  getCashflow:    (params)  => api.get('/finance/cashflow', { params }),
  getTopCustomers:(params)  => api.get('/finance/top-customers', { params }),
  getVehiclePerformance: (params) => api.get('/finance/vehicle-performance', { params }),
  getRevenueReports: (params) => api.get('/finance/revenue-reports', { params }),
  getVehicleProfitability: (params) => api.get('/finance/vehicle-profitability', { params }),
  deleteVehicleProfitability: (vehicleId) => api.delete(`/finance/vehicle-profitability/${vehicleId}`),
  getManualRevenues: (params) => api.get('/finance/manual-revenue', { params }),
  createManualRevenue: (data) => api.post('/finance/manual-revenue', data),
  deleteManualRevenue: (id) => api.delete(`/finance/manual-revenue/${id}`),
};

export const ccLedgerAPI = {
  getLedger:          (params)   => api.get('/finance/cc-ledger', { params }),
  getLedgerEntry:     (id)       => api.get(`/finance/cc-ledger/${id}`),
  createEntry:        (data)     => api.post('/finance/cc-ledger', data),
  updateEntry:        (id, data) => api.put(`/finance/cc-ledger/${id}`, data),
  deleteEntry:        (id)       => api.delete(`/finance/cc-ledger/${id}`),
  bulkDeleteEntries:  (ids)      => api.post('/finance/cc-ledger/bulk-delete', { ids }),
};

export const expenseAPI = {
  getAll:     (params)   => api.get('/expenses', { params }),
  getById:    (id)       => api.get(`/expenses/${id}`),
  create:     (data)     => api.post('/expenses', data),
  update:     (id, data) => api.put(`/expenses/${id}`, data),
  delete:     (id)       => api.delete(`/expenses/${id}`),
  bulkDelete: (ids)      => api.post('/expenses/bulk-delete', { ids }),
  getSummary: (params)   => api.get('/expenses/summary', { params }),
};

export const dashboardAPI = {
  getSummary: () => api.get('/dashboard'),
};

export const uploadAPI = {
  single:   (folder, file) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post(`/upload/single/${folder}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  multiple: (folder, files) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    return api.post(`/upload/multiple/${folder}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};

export const alertAPI = {
  getVehicleExpiring: (days = 30) =>
    api.get('/vehicles/alerts/expiring', { params: { days }, __silentNetwork: true }),
  getDriverExpiring: (days = 30) =>
    api.get('/drivers/alerts/expiring-licenses', { params: { days }, __silentNetwork: true }),
};

export const userAPI = {
  getAll:          ()        => api.get('/users'),
  getById:         (id)      => api.get(`/users/${id}`),
  updateMe:        (data)    => api.put('/users/me', data),
  update:          (id, data)=> api.put(`/users/${id}`, data),
  toggleStatus:    (id)      => api.patch(`/users/${id}/toggle-status`),
};

export const plantAPI = {
  getAll: (params) => api.get('/plants', { params }),
  create: (data) => api.post('/plants', data),
  update: (id, data) => api.put(`/plants/${id}`, data),
  delete: (id) => api.delete(`/plants/${id}`),
  assignVehicles: (plantId, vehicleIds) => api.put(`/plants/${plantId}/assign-vehicles`, { vehicleIds }),
};

export const plantDocumentAPI = {
  getByPlant: (plantId) => api.get('/plant-documents', { params: { plantId } }),
  create:     (data)    => api.post('/plant-documents', data),
  delete:     (id)      => api.delete(`/plant-documents/${id}`),
};


export const freightMasterAPI = {
  getAll: (params) => api.get('/freight-master', { params }),
  create: (data) => api.post('/freight-master', data),
  update: (id, data) => api.put(`/freight-master/${id}`, data),
  delete: (id) => api.delete(`/freight-master/${id}`),
  getAuditLogs: () => api.get('/freight-master/audit-logs'),
};

export const driverLedgerAPI = {
  getDashboardSummary: (params) => api.get('/drivers-ledger/dashboard-summary', { params }),
  getReports:          (params) => api.get('/drivers-ledger/reports', { params }),
  getLedger:           (driverId, params) => api.get(`/drivers-ledger/${driverId}/ledger`, { params }),
  createLedgerEntry:   (driverId, data) => api.post(`/drivers-ledger/${driverId}/ledger`, data),
  getSettlements:      (driverId) => api.get(`/drivers-ledger/${driverId}/settlements`),
  calculateSettlement: (driverId, params) => api.get(`/drivers-ledger/${driverId}/settle/calculate`, { params }),
  postSettlement:      (driverId, data) => api.post(`/drivers-ledger/${driverId}/settle/post`, data),
};

export const vehicleMaintenanceAPI = {
  getAll:      (params) => api.get('/vehicle-maintenance', { params }),
  getById:     (id)     => api.get(`/vehicle-maintenance/${id}`),
  create:      (data)   => api.post('/vehicle-maintenance', data),
  update:      (id, data) => api.put(`/vehicle-maintenance/${id}`, data),
  delete:      (id)     => api.delete(`/vehicle-maintenance/${id}`),
  getAlerts:   (days)   => api.get('/vehicle-maintenance/alerts/due', { params: { days } }),
};

export const driverAttendanceAPI = {
  mark:        (data)   => api.post('/driver-attendance/mark', data),
  saveMonthly: (data)   => api.post('/driver-attendance/monthly', data),
  getAll:      (params) => api.get('/driver-attendance', { params }),
  getSummary:  (params) => api.get('/driver-attendance/summary', { params }),
  getTodayStatus: ()   => api.get('/driver-attendance/today-status'),
};

export const mileageAPI = {
  getAll:               (params) => api.get('/mileage', { params }),
  getByVehicle:         (vehicleId) => api.get('/mileage', { params: { vehicleId } }),
  getById:              (id)     => api.get(`/mileage/${id}`),
  create:               (data)   => api.post('/mileage', data),
  update:               (id, data) => api.put(`/mileage/${id}`, data),
  delete:               (id)     => api.delete(`/mileage/${id}`),
  getFleetSummaryReport:()       => api.get('/mileage/report/fleet-summary'),
};
