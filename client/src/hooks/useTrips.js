import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { tripAPI, invoiceAPI } from '@api';
import toast from 'react-hot-toast';

export const useTrips = (params) =>
  useQuery({
    queryKey: ['trips', params],
    queryFn: () => tripAPI.getAll(params).then((r) => r.data),
  });

export const useTrip = (id) =>
  useQuery({
    queryKey: ['trips', id],
    queryFn: () => tripAPI.getById(id).then((r) => r.data.data),
    enabled: !!id,
  });

export const useCreateTrip = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => tripAPI.create(data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Trip created successfully! 🚛');
      return res.data;
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create trip.'),
  });
};

export const useUpdateTrip = (id) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => {
      const targetId = id || data.id || data._id;
      return tripAPI.update(targetId, data);
    },
    onSuccess: (res, vars) => {
      const targetId = id || vars?.id || vars?._id;
      qc.invalidateQueries({ queryKey: ['trips'] });
      if (targetId) qc.invalidateQueries({ queryKey: ['trips', targetId] });
      toast.success('Trip updated successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update trip.'),
  });
};

export const useUpdateTripStatus = (id) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => tripAPI.updateStatus(id, data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['trips', id] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(res.data?.message || 'Trip status updated.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update status.'),
  });
};

export const useDeleteTrip = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => tripAPI.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['trips'] });
      toast.success('Trip deleted.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete trip.'),
  });
};

export const useBulkDeleteTrips = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids) => tripAPI.bulkDelete(ids),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(res.data?.message || 'Trips deleted successfully.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to delete trips.'),
  });
};

export const useAddTripExpense = (tripId) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => tripAPI.addExpense(tripId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['trips', tripId] });
      toast.success('Expense added to trip.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to add expense.'),
  });
};

export const useGenerateInvoiceFromTrip = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tripId, data }) => invoiceAPI.generateFromTrip(tripId, data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(res.data?.message || 'Invoice generated from trip.');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to generate invoice.'),
  });
};
