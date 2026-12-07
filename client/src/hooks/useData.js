import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { vehicleAPI, driverAPI, customerAPI, invoiceAPI, expenseAPI, dashboardAPI, financeAPI, ccLedgerAPI, userAPI, tripAPI, alertAPI, plantAPI, plantDocumentAPI, freightMasterAPI, driverLedgerAPI, vehicleMaintenanceAPI, driverAttendanceAPI, mileageAPI } from '@api';
import toast from 'react-hot-toast';

// ── Dashboard ─────────────────────────────────────────────────────────────────
export const useDashboard = () =>
  useQuery({
    queryKey: ['dashboard'],
    queryFn: () => dashboardAPI.getSummary().then((r) => r.data.data),
    staleTime: 60 * 1000,
  });

// ── Finance Summary (for Dashboard KPI cards) ────────────────────────────────
export const useFinanceSummary = (params) =>
  useQuery({
    queryKey: ['finance-summary', params],
    queryFn: () => financeAPI.getSummary(params).then((r) => r.data.data),
    staleTime: 2 * 60 * 1000,
  });

// ── Cashflow (monthly revenue vs expenses) ───────────────────────────────────
export const useCashflow = (params) =>
  useQuery({
    queryKey: ['cashflow', params],
    queryFn: () => financeAPI.getCashflow(params).then((r) => r.data.data),
    staleTime: 5 * 60 * 1000,
  });

// ── Top Customers ────────────────────────────────────────────────────────────
export const useTopCustomers = (params) =>
  useQuery({
    queryKey: ['top-customers', params],
    queryFn: () => financeAPI.getTopCustomers(params).then((r) => r.data.data),
    staleTime: 5 * 60 * 1000,
  });

// ── Vehicle Performance ──────────────────────────────────────────────────────
export const useVehiclePerformance = (params) =>
  useQuery({
    queryKey: ['vehicle-performance', params],
    queryFn: () => financeAPI.getVehiclePerformance(params).then((r) => r.data.data),
    staleTime: 5 * 60 * 1000,
  });

// ── Expiring Documents (for dashboard alerts) ────────────────────────────────
export const useExpiringDocs = (days = 30) =>
  useQuery({
    queryKey: ['expiring-docs', days],
    queryFn: () => vehicleAPI.getExpiringDocs(days).then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });

// ── Vehicles ──────────────────────────────────────────────────────────────────
export const useVehicles = (params) =>
  useQuery({ queryKey: ['vehicles', params], queryFn: () => vehicleAPI.getAll(params).then((r) => r.data), staleTime: 60 * 1000 });

export const useVehicle = (id) =>
  useQuery({ queryKey: ['vehicles', id], queryFn: () => vehicleAPI.getById(id).then((r) => r.data.data), enabled: !!id });

export const useCreateVehicle = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: vehicleAPI.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['vehicles'] }); toast.success('Vehicle added.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to add vehicle.'),
  });
};

export const useUpdateVehicle = (id) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => vehicleAPI.update(id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['vehicles'] }); toast.success('Vehicle updated.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update vehicle.'),
  });
};

export const useVehicleTrips = (id, params, options = {}) =>
  useQuery({
    queryKey: ['vehicle-trips', id, params],
    queryFn: () => vehicleAPI.getTrips(id, params).then((r) => r.data),
    enabled: !!id,
    ...options,
  });

export const useVehicleMaintenance = (id, params, options = {}) =>
  useQuery({
    queryKey: ['vehicle-maintenance', id, params],
    queryFn: () => vehicleAPI.getMaintenance(id, params).then((r) => r.data),
    enabled: !!id,
    ...options,
  });

export const useDeleteVehicle = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => vehicleAPI.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['vehicles'] }); toast.success('Vehicle retired.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to retire vehicle.'),
  });
};

// ── Drivers ───────────────────────────────────────────────────────────────────
export const useDrivers = (params, options = {}) =>
  useQuery({
    queryKey: ['drivers', params],
    queryFn: () => driverAPI.getAll(params).then((r) => r.data),
    staleTime: 60 * 1000,
    ...options,
  });

export const useDriver = (id) =>
  useQuery({ queryKey: ['drivers', id], queryFn: () => driverAPI.getById(id).then((r) => r.data.data), enabled: !!id });

export const useCreateDriver = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: driverAPI.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['drivers'] }); toast.success('Driver added.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to add driver.'),
  });
};

export const useUpdateDriver = (id) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => driverAPI.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['drivers'] });
      qc.invalidateQueries({ queryKey: ['drivers', id] });
      toast.success('Driver updated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update driver.'),
  });
};

export const useDeleteDriver = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => driverAPI.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['drivers'] });
      toast.success('Driver deleted.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete driver.'),
  });
};

export const useDriverTrips = (id, params, options = {}) =>
  useQuery({
    queryKey: ['driver-trips', id, params],
    queryFn: () => driverAPI.getTrips(id, params).then((r) => r.data),
    enabled: !!id,
    ...options,
  });

export const useDriverEarnings = (id, params, options = {}) =>
  useQuery({
    queryKey: ['driver-earnings', id, params],
    queryFn: () => driverAPI.getEarnings(id, params).then((r) => r.data.data),
    enabled: !!id,
    ...options,
  });


// ── Customers ─────────────────────────────────────────────────────────────────
export const useCustomers = (params) =>
  useQuery({ queryKey: ['customers', params], queryFn: () => customerAPI.getAll(params).then((r) => r.data) });

export const useCustomer = (id) =>
  useQuery({ queryKey: ['customers', id], queryFn: () => customerAPI.getById(id).then((r) => r.data.data), enabled: !!id });

export const useCreateCustomer = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: customerAPI.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['customers'] }); toast.success('Customer added.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to add customer.'),
  });
};

export const useUpdateCustomer = (id) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => customerAPI.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['customers', id] });
      toast.success('Customer updated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update customer.'),
  });
};

export const useDeleteCustomer = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => customerAPI.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      toast.success('Customer deactivated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to deactivate customer.'),
  });
};

export const useCustomerTrips = (id, params, options = {}) =>
  useQuery({
    queryKey: ['customer-trips', id, params],
    queryFn: () => tripAPI.getByCustomer(id, params).then((r) => r.data),
    enabled: !!id,
    ...options,
  });

export const useCustomerInvoices = (id, params, options = {}) =>
  useQuery({
    queryKey: ['customer-invoices', id, params],
    queryFn: () => customerAPI.getInvoices(id, params).then((r) => r.data),
    enabled: !!id,
    ...options,
  });

export const useCustomerLedger = (id, params, options = {}) =>
  useQuery({
    queryKey: ['customer-ledger', id, params],
    queryFn: () => customerAPI.getLedger(id, params).then((r) => r.data),
    enabled: !!id,
    ...options,
  });

export const useCustomerOutstanding = (id) =>
  useQuery({
    queryKey: ['customer-outstanding', id],
    queryFn: () => customerAPI.getOutstanding(id).then((r) => r.data.data),
    enabled: !!id,
  });

// ── Invoices ──────────────────────────────────────────────────────────────────
export const useInvoices = (params) =>
  useQuery({ queryKey: ['invoices', params], queryFn: () => invoiceAPI.getAll(params).then((r) => r.data) });

export const useInvoice = (id) =>
  useQuery({ queryKey: ['invoices', id], queryFn: () => invoiceAPI.getById(id).then((r) => r.data.data), enabled: !!id });

export const useCreateInvoice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: invoiceAPI.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['invoices'] }); toast.success('Invoice created.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create invoice.'),
  });
};

export const useBulkGenerateInvoices = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: invoiceAPI.bulkGenerate,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(res.data?.message || 'Invoices bulk-generated successfully!');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to bulk-generate invoices.'),
  });
};

export const useRecordPayment = (id) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => invoiceAPI.recordPayment(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['invoices', id] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Payment recorded successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to record payment.'),
  });
};

export const useDeleteInvoice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => invoiceAPI.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Invoice deleted.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete invoice.'),
  });
};


// ── Expenses ──────────────────────────────────────────────────────────────────
export const useExpenses = (params) =>
  useQuery({ queryKey: ['expenses', params], queryFn: () => expenseAPI.getAll(params).then((r) => r.data) });

export const useCreateExpense = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: expenseAPI.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['expenses'] }); toast.success('Expense recorded.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to record expense.'),
  });
};

export const useUpdateExpense = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }) => expenseAPI.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Expense updated successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update expense.'),
  });
};

export const useDeleteExpense = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => expenseAPI.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Expense deleted successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete expense.'),
  });
};

export const useBulkDeleteExpenses = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids) => expenseAPI.bulkDelete(ids),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(res.data?.message || 'Expenses deleted successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete expenses.'),
  });
};

// ── Finance ───────────────────────────────────────────────────────────────────
export const useLedger = (params) =>
  useQuery({ queryKey: ['ledger', params], queryFn: () => financeAPI.getLedger(params).then((r) => r.data) });

export const useProfitLoss = (params) =>
  useQuery({ queryKey: ['profit-loss', params], queryFn: () => financeAPI.getProfitLoss(params).then((r) => r.data.data) });

export const useCreateLedgerEntry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: financeAPI.createEntry,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Journal ledger entry recorded.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to record entry.'),
  });
};

export const useUpdateLedgerEntry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => financeAPI.updateEntry(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ledger'] });
      toast.success('Ledger entry updated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update ledger entry.'),
  });
};

export const useDeleteLedgerEntry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => financeAPI.deleteEntry(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Ledger entry deleted.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete ledger entry.'),
  });
};

export const useBulkDeleteLedgerEntries = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids) => financeAPI.bulkDeleteEntries(ids),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(res.data?.message || 'Ledger entries deleted.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete ledger entries.'),
  });
};

// ── CC Ledger ─────────────────────────────────────────────────────────────────
export const useCCLedger = (params) =>
  useQuery({
    queryKey: ['cc-ledger', params],
    queryFn: () => ccLedgerAPI.getLedger(params).then((r) => r.data),
  });

export const useCreateCCLedgerEntry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ccLedgerAPI.createEntry,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cc-ledger'] });
      toast.success('CC Ledger entry recorded.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to record CC Ledger entry.'),
  });
};

export const useUpdateCCLedgerEntry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => ccLedgerAPI.updateEntry(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cc-ledger'] });
      toast.success('CC Ledger entry updated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update CC Ledger entry.'),
  });
};

export const useDeleteCCLedgerEntry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => ccLedgerAPI.deleteEntry(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cc-ledger'] });
      toast.success('CC Ledger entry deleted.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete CC Ledger entry.'),
  });
};

export const useBulkDeleteCCLedgerEntries = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids) => ccLedgerAPI.bulkDeleteEntries(ids),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['cc-ledger'] });
      toast.success(res.data?.message || 'CC Ledger entries deleted.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete CC Ledger entries.'),
  });
};

// ── Alerts (Document Expiry) ───────────────────────────────────────────────
export const useExpiryAlerts = (days = 30) => {
  const vehicles = useQuery({
    queryKey: ['alerts-vehicles', days],
    queryFn: () => alertAPI.getVehicleExpiring(days).then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });
  const drivers = useQuery({
    queryKey: ['alerts-drivers', days],
    queryFn: () => alertAPI.getDriverExpiring(days).then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });
  return {
    vehicleAlerts: vehicles.data?.data || [],
    driverAlerts: drivers.data?.data || [],
    isLoading: vehicles.isLoading || drivers.isLoading,
    totalAlerts: (vehicles.data?.data?.length || 0) + (drivers.data?.data?.length || 0),
  };
};

// ── Users ─────────────────────────────────────────────────────────────────────
export const useUsers = () =>
  useQuery({ queryKey: ['users'], queryFn: () => userAPI.getAll().then((r) => r.data) });

export const useUpdateUserRoleAndStatus = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }) => userAPI.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success('User details updated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update user.'),
  });
};

export const useToggleUserStatus = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => userAPI.toggleStatus(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success('User status toggled.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to toggle status.'),
  });
};

// ── Pickup Plants ─────────────────────────────────────────────────────────────
export const usePlants = (params) =>
  useQuery({ queryKey: ['plants', params], queryFn: () => plantAPI.getAll(params).then((r) => r.data), staleTime: 5 * 60 * 1000 });

export const useCreatePlant = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: plantAPI.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['plants'] }); toast.success('Plant added.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to add plant.'),
  });
};

export const useUpdatePlant = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }) => plantAPI.update(id, data),
    onSuccess: (res, variables) => {
      qc.invalidateQueries({ queryKey: ['plants'] });
      qc.invalidateQueries({ queryKey: ['plants', variables.id] });
      toast.success('Plant updated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update plant.'),
  });
};

export const useAssignVehicles = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ plantId, vehicleIds }) => plantAPI.assignVehicles(plantId, vehicleIds),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['plants'] });
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      toast.success('Vehicles assigned successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to assign vehicles.'),
  });
};

export const useUpdateVehicleGeneral = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }) => vehicleAPI.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      qc.invalidateQueries({ queryKey: ['plants'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update vehicle.'),
  });
};

export const useDeletePlant = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => plantAPI.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['plants'] }); toast.success('Plant status changed.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to change plant status.'),
  });
};

// ── Plant Documents ───────────────────────────────────────────────────────────
export const usePlantDocuments = (plantId, options = {}) =>
  useQuery({
    queryKey: ['plant-documents', plantId],
    queryFn: () => plantDocumentAPI.getByPlant(plantId).then((r) => r.data.data),
    enabled: !!plantId,
    ...options,
  });

export const useCreatePlantDocument = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: plantDocumentAPI.create,
    onSuccess: (res, variables) => {
      qc.invalidateQueries({ queryKey: ['plant-documents', variables.plantId] });
      toast.success('Document uploaded successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to save document.'),
  });
};

export const useDeletePlantDocument = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, plantId }) => plantDocumentAPI.delete(id).then((r) => ({ ...r, plantId })),
    onSuccess: (res, variables) => {
      qc.invalidateQueries({ queryKey: ['plant-documents', variables.plantId] });
      toast.success('Document deleted.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete document.'),
  });
};

// ── Freight Master Rates ──────────────────────────────────────────────────────
export const useFreightRates = (params) =>
  useQuery({ queryKey: ['freight-rates', params], queryFn: () => freightMasterAPI.getAll(params).then((r) => r.data) });

export const useCreateFreightRate = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: freightMasterAPI.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['freight-rates'] }); toast.success('Freight rate added.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to add freight rate.'),
  });
};

export const useUpdateFreightRate = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }) => freightMasterAPI.update(id, data),
    onSuccess: (res, variables) => {
      qc.invalidateQueries({ queryKey: ['freight-rates'] });
      qc.invalidateQueries({ queryKey: ['freight-rates', variables.id] });
      toast.success('Freight rate updated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update freight rate.'),
  });
};

export const useDeleteFreightRate = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => freightMasterAPI.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['freight-rates'] }); toast.success('Freight rate status changed.'); },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to change freight rate status.'),
  });
};

export const useFreightAuditLogs = () =>
  useQuery({ queryKey: ['freight-audit-logs'], queryFn: () => freightMasterAPI.getAuditLogs().then((r) => r.data) });

// ── Revenue Reports ───────────────────────────────────────────────────────────
export const useRevenueReports = (params) =>
  useQuery({ queryKey: ['revenue-reports', params], queryFn: () => financeAPI.getRevenueReports(params).then((r) => r.data.data) });

// ── Vehicle Profitability ─────────────────────────────────────────────────────
export const useVehicleProfitability = (params) =>
  useQuery({ queryKey: ['vehicle-profitability', params], queryFn: () => financeAPI.getVehicleProfitability(params).then((r) => r.data.data) });

// ── Driver Ledger & Settlements ────────────────────────────────────────────────
export const useDriverDashboardSummary = (params) =>
  useQuery({
    queryKey: ['driver-ledger-summary', params],
    queryFn: () => driverLedgerAPI.getDashboardSummary(params).then((r) => r.data)
  });

export const useDriverReports = (params) =>
  useQuery({
    queryKey: ['driver-reports', params],
    queryFn: () => driverLedgerAPI.getReports(params).then((r) => r.data)
  });

export const useDriverLedger = (driverId, params, options = {}) =>
  useQuery({
    queryKey: ['driver-ledger', driverId, params],
    queryFn: () => driverLedgerAPI.getLedger(driverId, params).then((r) => r.data),
    enabled: !!driverId,
    ...options,
  });

export const useCreateDriverLedgerEntry = (driverId) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => driverLedgerAPI.createLedgerEntry(driverId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['driver-ledger', driverId] });
      qc.invalidateQueries({ queryKey: ['driver-ledger-summary'] });
      qc.invalidateQueries({ queryKey: ['driver-reports'] });
      toast.success('Ledger entry recorded.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to record entry.'),
  });
};

export const useDriverSettlements = (driverId, options = {}) =>
  useQuery({
    queryKey: ['driver-settlements', driverId],
    queryFn: () => driverLedgerAPI.getSettlements(driverId).then((r) => r.data),
    enabled: !!driverId,
    ...options,
  });

export const useCalculateDriverSettlement = (driverId, params, options = {}) =>
  useQuery({
    queryKey: ['driver-settlement-calculate', driverId, params],
    queryFn: () => driverLedgerAPI.calculateSettlement(driverId, params).then((r) => r.data.data),
    enabled: !!driverId && !!params.month && !!params.year,
    ...options,
  });

export const usePostDriverSettlement = (driverId) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => driverLedgerAPI.postSettlement(driverId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['driver-settlements', driverId] });
      qc.invalidateQueries({ queryKey: ['driver-ledger', driverId] });
      qc.invalidateQueries({ queryKey: ['driver-ledger-summary'] });
      qc.invalidateQueries({ queryKey: ['driver-reports'] });
      toast.success('Salary settlement posted successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to post settlement.'),
  });
};

// ── Vehicle Maintenance ──────────────────────────────────────────────────────
export const useMaintenanceRecords = (params, options = {}) =>
  useQuery({
    queryKey: ['vehicle-maintenance', params],
    queryFn: () => vehicleMaintenanceAPI.getAll(params).then((r) => r.data),
    ...options,
  });

export const useCreateMaintenance = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: vehicleMaintenanceAPI.create,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vehicle-maintenance'] });
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      toast.success('Maintenance record recorded.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to record maintenance.'),
  });
};

export const useUpdateMaintenance = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }) => vehicleMaintenanceAPI.update(id, data),
    onSuccess: (res, variables) => {
      qc.invalidateQueries({ queryKey: ['vehicle-maintenance'] });
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      toast.success('Maintenance record updated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update maintenance.'),
  });
};

export const useDeleteMaintenance = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => vehicleMaintenanceAPI.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vehicle-maintenance'] });
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      toast.success('Maintenance record deleted.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete maintenance.'),
  });
};

export const useMaintenanceAlerts = (days = 30) =>
  useQuery({
    queryKey: ['maintenance-alerts', days],
    queryFn: () => vehicleMaintenanceAPI.getAlerts(days).then((r) => r.data),
  });

// ── Driver Attendance ────────────────────────────────────────────────────────
export const useMarkAttendance = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: driverAttendanceAPI.mark,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['driver-attendance'] });
      qc.invalidateQueries({ queryKey: ['driver-attendance-summary'] });
      qc.invalidateQueries({ queryKey: ['driver-attendance-today-status'] });
      toast.success('Attendance recorded.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to record attendance.'),
  });
};

export const useAttendanceRecords = (params) =>
  useQuery({
    queryKey: ['driver-attendance', params],
    queryFn: () => driverAttendanceAPI.getAll(params).then((r) => r.data),
  });

export const useAttendanceSummary = (params) =>
  useQuery({
    queryKey: ['driver-attendance-summary', params],
    queryFn: () => driverAttendanceAPI.getSummary(params).then((r) => r.data),
  });

export const useTodayAttendanceStatus = (options = {}) =>
  useQuery({
    queryKey: ['driver-attendance-today-status'],
    queryFn: () => driverAttendanceAPI.getTodayStatus().then((r) => r.data),
    staleTime: 60 * 1000,
    ...options,
  });

export const useSaveMonthlyAttendance = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: driverAttendanceAPI.saveMonthly,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['driver-attendance'] });
      qc.invalidateQueries({ queryKey: ['driver-attendance-summary'] });
      toast.success('Monthly attendance saved successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to save monthly attendance.'),
  });
};

// ── Truck Mileage & Average Calculator ────────────────────────────────────────
export const useMileageLogs = (vehicleId) =>
  useQuery({
    queryKey: ['mileage', vehicleId],
    queryFn: () => mileageAPI.getByVehicle(vehicleId).then((r) => r.data),
    enabled: !!vehicleId,
  });

export const useFleetAverageReport = (options = {}) =>
  useQuery({
    queryKey: ['fleet-average-report'],
    queryFn: () => mileageAPI.getFleetSummaryReport().then((r) => r.data),
    staleTime: 60 * 1000,
    ...options,
  });

export const useCreateMileageLog = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: mileageAPI.create,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['mileage'] });
      toast.success(res?.data?.message || 'Mileage entry recorded successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to record mileage entry.'),
  });
};

export const useUpdateMileageLog = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }) => mileageAPI.update(id, data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['mileage'] });
      qc.invalidateQueries({ queryKey: ['fleet-average-report'] });
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      toast.success(res?.data?.message || 'Mileage entry updated successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update mileage entry.'),
  });
};

export const useDeleteMileageLog = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: mileageAPI.delete,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['mileage'] });
      qc.invalidateQueries({ queryKey: ['fleet-average-report'] });
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      toast.success(res?.data?.message || 'Mileage entry deleted successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete mileage entry.'),
  });
};



