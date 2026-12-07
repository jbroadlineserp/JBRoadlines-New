import { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import * as yup from 'yup';
import { useVehicles, useDrivers, usePlants, useFreightRates, useTodayAttendanceStatus } from '@hooks/useData';
import { useCreateTrip, useUpdateTrip, useTrip } from '@hooks/useTrips';
import { useAuth } from '@hooks/useAuth';
import { formatDateTime } from '@utils';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Save, Check, ChevronLeft, ChevronRight,
  MapPin, Truck, Calendar, IndianRupee, Package, FileText, X
} from 'lucide-react';

const toDatetimeLocal = (val) => {
  if (!val) return '';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// ── Step Schemas ──────────────────────────────────────────────────────────────
const step1Schema = yup.object({
  ervNumber: yup.string()
    .transform((value) => (value ? value.trim() : value))
    .required('ERV Number is required')
    .min(1, 'ERV Number cannot be empty'),
  pickupPlantId: yup.string().required('Pickup plant is required').min(1, 'Pickup plant is required'),
  destinationAgencyId: yup.string().required('Destination agency is required').min(1, 'Destination agency is required'),
  scheduledDeparture: yup.string().required('Loading date is required').min(1, 'Loading date is required'),
  quantityType: yup.string().oneOf(['342', '525', 'custom'], 'Select quantity type').required('Quantity type is required'),
  custom5kg: yup.mixed().when('quantityType', {
    is: 'custom',
    then: () => yup.number()
      .transform((value, originalValue) => (originalValue === '' || originalValue === null || originalValue === undefined) ? 0 : Number(value))
      .typeError('Must be a number')
      .min(0, 'Must be 0 or greater')
      .required('Required'),
    otherwise: () => yup.mixed().nullable().notRequired()
  }),
  custom10kg: yup.mixed().when('quantityType', {
    is: 'custom',
    then: () => yup.number()
      .transform((value, originalValue) => (originalValue === '' || originalValue === null || originalValue === undefined) ? 0 : Number(value))
      .typeError('Must be a number')
      .min(0, 'Must be 0 or greater')
      .required('Required'),
    otherwise: () => yup.mixed().nullable().notRequired()
  }),
  custom14_2kg: yup.mixed().when('quantityType', {
    is: 'custom',
    then: () => yup.number()
      .transform((value, originalValue) => (originalValue === '' || originalValue === null || originalValue === undefined) ? 0 : Number(value))
      .typeError('Must be a number')
      .min(0, 'Must be 0 or greater')
      .required('Required'),
    otherwise: () => yup.mixed().nullable().notRequired()
  }),
  custom19kg: yup.mixed().when('quantityType', {
    is: 'custom',
    then: () => yup.number()
      .transform((value, originalValue) => (originalValue === '' || originalValue === null || originalValue === undefined) ? 0 : Number(value))
      .typeError('Must be a number')
      .min(0, 'Must be 0 or greater')
      .required('Required'),
    otherwise: () => yup.mixed().nullable().notRequired()
  })
});

const step2Schema = yup.object({
  vehicle: yup.string().required('Vehicle selection is required').min(1, 'Please select a vehicle'),
  driver: yup.string().required('Driver selection is required').min(1, 'Please select a driver'),
});

const STEPS = [
  { key: 0, label: 'Route & Quantity', icon: MapPin },
  { key: 1, label: 'Vehicle & Driver', icon: Truck },
  { key: 2, label: 'Review & Submit', icon: Check },
];

export default function AddTripPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const { user } = useAuth();
  const createTripMutation = useCreateTrip();
  const updateTripMutation = useUpdateTrip(id);
  const { data: tripData, isLoading: tripLoading } = useTrip(id);
  const existingTrip = tripData?.data || tripData;
  const [hasPrefilled, setHasPrefilled] = useState(false);

  const [step, setStep] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pendingPayload, setPendingPayload] = useState(null);

  // Custom Freight 525 state
  const [useCustomFreight525, setUseCustomFreight525] = useState(false);
  const [masterFreight525, setMasterFreight525] = useState(0); // stores the auto-calculated master value for reference

  // Queries
  const { data: vehiclesData } = useVehicles({ limit: 200 });
  const { data: driversData } = useDrivers({ limit: 200 });
  const { data: plantsData } = usePlants({ all: 'false' });
  const { data: ratesData } = useFreightRates({ all: 'false' });
  const { data: attendanceStatus } = useTodayAttendanceStatus({ enabled: !isEdit });
  const isAttendanceIncomplete = !isEdit && attendanceStatus && attendanceStatus.isComplete === false;

  const vehicles = (vehiclesData?.data || []).filter(v => v.status !== 'retired');
  const drivers = (driversData?.data || []).filter(d => d.status !== 'inactive');
  const pickupPlants = plantsData?.data || [];
  const freightRates = ratesData?.data || [];

  const {
    register, handleSubmit, watch, setValue,
    formState: { errors, isSubmitting }
  } = useForm({
    mode: 'onSubmit',
    defaultValues: {
      ervNumber: '',
      pickupPlant: '',
      pickupPlantId: '',
      destinationAgency: '',
      destinationAgencyId: '',
      distanceKm: '',
      scheduledDeparture: '',
      scheduledArrival: '',
      vehicle: '',
      driver: '',
      quantityType: '342',
      custom5kg: 0,
      custom10kg: 0,
      custom14_2kg: 0,
      custom19kg: 0,
      freightAmount: 0,
      customFreight525Amount: '',
      remarks: '',
      notes: '',
      loadingAmount: 0,
      unloadingAmount: 0,
      loadingPriceType: '342',
      customLoadingPrice: '',
    }
  });

  // Prefill form in Edit mode
  useEffect(() => {
    if (isEdit && existingTrip && !hasPrefilled) {
      const vId = existingTrip.vehicle?._id || existingTrip.vehicle || '';
      const dId = existingTrip.driver?._id || existingTrip.driver || '';
      const cargo = existingTrip.cargo || {};
      const freight = existingTrip.freight || {};

      let qType = '342';
      if (cargo.quantity === 525) {
        qType = '525';
      } else if (cargo.cylinder5kg || cargo.cylinder10kg || cargo.cylinder14_2kg || cargo.cylinder19kg) {
        qType = 'custom';
      }

      setValue('ervNumber', existingTrip.ervNumber || '');
      setValue('pickupPlant', existingTrip.pickupPlant || '');
      setValue('pickupPlantId', existingTrip.pickupPlantId || '');
      setValue('destinationAgency', existingTrip.destinationAgency || '');
      setValue('destinationAgencyId', existingTrip.destinationAgencyId || '');
      setValue('distanceKm', existingTrip.distanceKm || '');
      setValue('scheduledDeparture', toDatetimeLocal(existingTrip.scheduledDeparture));
      if (existingTrip.scheduledArrival) {
        setValue('scheduledArrival', toDatetimeLocal(existingTrip.scheduledArrival));
      }
      setValue('vehicle', vId);
      setValue('driver', dId);
      setValue('quantityType', qType);
      setValue('custom5kg', cargo.cylinder5kg || 0);
      setValue('custom10kg', cargo.cylinder10kg || 0);
      setValue('custom14_2kg', cargo.cylinder14_2kg || 0);
      setValue('custom19kg', cargo.cylinder19kg || 0);
      setValue('freightAmount', freight.amount || 0);
      setValue('customFreight525Amount', freight.customFreight525Amount || '');
      setValue('remarks', existingTrip.remarks || '');
      setValue('notes', existingTrip.notes || '');
      setValue('loadingAmount', existingTrip.loadingAmount || 0);
      setValue('unloadingAmount', existingTrip.unloadingAmount || 0);
      setValue('loadingPriceType', existingTrip.loadingPriceType || '342');
      setValue('customLoadingPrice', existingTrip.customLoadingPrice || '');

      if (freight.isCustomFreight525) {
        setUseCustomFreight525(true);
      }
      if (freight.masterFreight525) {
        setMasterFreight525(freight.masterFreight525);
      }
      setHasPrefilled(true);
    }
  }, [isEdit, existingTrip, hasPrefilled, setValue]);

  const watchPickupPlantId = watch('pickupPlantId');
  const watchDestinationAgencyId = watch('destinationAgencyId');
  const watchVehicle = watch('vehicle');
  const watchDriver = watch('driver');
  const watchQuantityType = watch('quantityType');
  const watchCustom5kg = watch('custom5kg');
  const watchCustom10kg = watch('custom10kg');
  const watchCustom14_2kg = watch('custom14_2kg');
  const watchCustom19kg = watch('custom19kg');
  const watchDeparture = watch('scheduledDeparture');
  const watchArrival = watch('scheduledArrival');
  const watchDistanceKm = watch('distanceKm');
  const watchFreightAmount = watch('freightAmount');
  const watchLoadingAmount = watch('loadingAmount');
  const watchUnloadingAmount = watch('unloadingAmount');
  const watchRemarks = watch('remarks');
  const watchNotes = watch('notes');
  const watchLoadingPriceType = watch('loadingPriceType');
  const watchCustomLoadingPrice = watch('customLoadingPrice');

  const selectedPlant = useMemo(() => {
    if (!watchPickupPlantId) return null;
    return pickupPlants.find(p => p._id === watchPickupPlantId);
  }, [pickupPlants, watchPickupPlantId]);

  // Filtered vehicles belonging to selected plant
  const filteredVehicles = useMemo(() => {
    if (!selectedPlant) return vehicles;
    return vehicles.filter(v => {
      const plantId = typeof v.assignedPlant === 'object' ? v.assignedPlant?._id : v.assignedPlant;
      return (
        (plantId && String(plantId) === String(selectedPlant._id)) ||
        (v.currentLocation && v.currentLocation.trim().toLowerCase() === selectedPlant.name.trim().toLowerCase())
      );
    });
  }, [vehicles, selectedPlant]);


  // Filtered drivers: if vehicle is selected and has an assigned driver, show ONLY that driver;
  // if vehicle has no assigned driver, show ALL drivers so user can pick any.
  const filteredDrivers = useMemo(() => {
    if (watchVehicle) {
      const v = vehicles.find(veh => String(veh._id) === String(watchVehicle));
      const vDriverId = v?.currentDriver?._id || v?.currentDriver || v?.assignedDriver?._id || v?.assignedDriver;

      const assigned = drivers.find(d => {
        if (vDriverId && String(d._id) === String(typeof vDriverId === 'object' ? vDriverId._id : vDriverId)) return true;
        const dVehId = typeof d.currentVehicle === 'object' ? d.currentVehicle?._id : d.currentVehicle;
        return dVehId && String(dVehId) === String(watchVehicle);
      });

      if (assigned) {
        return [assigned];
      }
      return drivers;
    }

    if (!selectedPlant) return drivers;
    const plantDrivers = drivers.filter(d => {
      const vehicleId = typeof d.currentVehicle === 'object' ? d.currentVehicle?._id : d.currentVehicle;
      if (!vehicleId) return false;
      const v = vehicles.find(veh => String(veh._id) === String(vehicleId));
      if (!v) return false;
      const plantId = typeof v.assignedPlant === 'object' ? v.assignedPlant?._id : v.assignedPlant;
      return (
        (plantId && String(plantId) === String(selectedPlant._id)) ||
        (v.currentLocation && v.currentLocation.trim().toLowerCase() === selectedPlant.name.trim().toLowerCase())
      );
    });
    return plantDrivers.length > 0 ? plantDrivers : drivers;
  }, [drivers, vehicles, selectedPlant, watchVehicle]);

  const selectedVehicle = useMemo(() =>
    vehicles.find(v => v._id === watchVehicle), [vehicles, watchVehicle]);
  
  const selectedDriver = useMemo(() =>
    drivers.find(d => d._id === watchDriver), [drivers, watchDriver]);

  // Filter destinations by selected pickup plant
  const plantDestinations = useMemo(() => {
    if (!watchPickupPlantId) return [];
    return freightRates.filter(r => r.pickupPlant?._id === watchPickupPlantId || r.pickupPlant === watchPickupPlantId);
  }, [freightRates, watchPickupPlantId]);

  // Auto-populate driver if vehicle has assigned driver; clear driver if vehicle has no assigned driver
  const handleVehicleChange = useCallback((vehicleId) => {
    setValue('vehicle', vehicleId);
    if (!vehicleId) {
      setValue('driver', '');
      return;
    }
    const v = vehicles.find(veh => String(veh._id) === String(vehicleId));
    const vDriverId = v?.currentDriver?._id || v?.currentDriver || v?.assignedDriver?._id || v?.assignedDriver;
    const assigned = drivers.find(d => {
      if (vDriverId && String(d._id) === String(typeof vDriverId === 'object' ? vDriverId._id : vDriverId)) return true;
      const dVehId = typeof d.currentVehicle === 'object' ? d.currentVehicle?._id : d.currentVehicle;
      return dVehId && String(dVehId) === String(vehicleId);
    });

    if (assigned) {
      setValue('driver', assigned._id);
    } else {
      setValue('driver', '');
    }
  }, [vehicles, drivers, setValue]);

  // Watch custom freight 525 amount input
  const watchCustomFreight525Amount = watch('customFreight525Amount');

  // Auto-calculation logic for Distance and Freight Rate
  useEffect(() => {
    if (isEdit && !hasPrefilled) return;
    if (watchPickupPlantId && watchDestinationAgencyId) {
      const rateObj = freightRates.find(r => r._id === watchDestinationAgencyId);
      if (rateObj) {
        setValue('distanceKm', rateObj.km);

        const plantObj = pickupPlants.find(p => p._id === watchPickupPlantId);
        if (plantObj) {
          setValue('pickupPlant', plantObj.name);
        }
        setValue('destinationAgency', rateObj.destinationName);

        // Determine Quantity Q
        let Q = 342;
        if (watchQuantityType === '525') {
          Q = 525;
        } else if (watchQuantityType === 'custom') {
          const q5 = Number(watchCustom5kg) || 0;
          const q10 = Number(watchCustom10kg) || 0;
          const q14_2 = Number(watchCustom14_2kg) || 0;
          const q19 = Number(watchCustom19kg) || 0;
          Q = q5 + q10 + q14_2 + q19;
        }

        // Calculate Rate based on Q
        let calculatedFreight = 0;
        if (watchQuantityType === '342') {
          calculatedFreight = rateObj.freight342 || 0;
          if (!calculatedFreight && rateObj.freight525) {
            calculatedFreight = Math.round((rateObj.freight525 / 525) * 342);
          }
        } else if (watchQuantityType === '525') {
          // Master-rate calculation for 525 cylinders (never modified — sourced from FreightMaster)
          let masterCalc = rateObj.freight525 || 0;
          if (!masterCalc && rateObj.freight342) {
            masterCalc = Math.round((rateObj.freight342 / 342) * 525);
          }
          // Always store the master reference so the UI can display it
          setMasterFreight525(masterCalc);
          
          // If master has a pre-configured customFreight525 and user hasn't explicitly entered a value yet, suggest it
          const presetCustom = rateObj.customFreight525 && rateObj.customFreight525 > 0 ? rateObj.customFreight525 : null;

          if (useCustomFreight525) {
            if (watchCustomFreight525Amount !== '' && !isNaN(Number(watchCustomFreight525Amount))) {
              calculatedFreight = Number(watchCustomFreight525Amount);
            } else if (presetCustom) {
              setValue('customFreight525Amount', String(presetCustom));
              calculatedFreight = presetCustom;
            } else {
              calculatedFreight = masterCalc;
            }
          } else {
            calculatedFreight = masterCalc;
          }
        } else {
          // Custom quantity logic: calculate using rates for individual cylinder types from FreightMaster
          const q5 = Number(watchCustom5kg) || 0;
          const q10 = Number(watchCustom10kg) || 0;
          const q14_2 = Number(watchCustom14_2kg) || 0;
          const q19 = Number(watchCustom19kg) || 0;

          // Deriving rates with helper fallbacks (matching the rules in settings)
          const rate14_2 = rateObj.rate14_2kg || (rateObj.freight342 ? Math.round((rateObj.freight342 / 342) * 100) / 100 : 0);
          const r5 = rateObj.rate5kg || (rate14_2 ? Math.round(rate14_2 * 1.46 * 100) / 100 : 0);
          const r10 = rateObj.rate10kg || (rate14_2 ? Math.round(rate14_2 * 1.46 * 100) / 100 : 0);
          const r19 = rateObj.rate19kg || (rate14_2 ? Math.round(rate14_2 * 1.50 * 100) / 100 : 0);

          calculatedFreight = Math.round(
            q5 * r5 +
            q10 * r10 +
            q14_2 * rate14_2 +
            q19 * r19
          );
        }
        setValue('freightAmount', calculatedFreight);
        setValue('loadingAmount', rateObj.loadingAmount || 0);
        const autoUnloading = watchQuantityType === '525'
          ? (rateObj.unloadingAmount525 !== undefined ? rateObj.unloadingAmount525 : (rateObj.unloadingAmount || 0))
          : (rateObj.unloadingAmount342 !== undefined ? rateObj.unloadingAmount342 : (rateObj.unloadingAmount || 0));
        setValue('unloadingAmount', autoUnloading);
      }
    } else {
      setValue('distanceKm', '');
      setValue('freightAmount', 0);
      setValue('loadingAmount', 0);
      setValue('unloadingAmount', 0);
      setMasterFreight525(0);
    }
  }, [
    watchPickupPlantId,
    watchDestinationAgencyId,
    watchQuantityType,
    watchCustom5kg,
    watchCustom10kg,
    watchCustom14_2kg,
    watchCustom19kg,
    freightRates,
    pickupPlants,
    setValue,
    useCustomFreight525,
    watchCustomFreight525Amount
  ]);

  // Reset custom freight when switching away from 525 cylinders
  useEffect(() => {
    if (watchQuantityType !== '525') {
      setUseCustomFreight525(false);
      setValue('customFreight525Amount', '');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchQuantityType]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault();
    }
  };

  const handleNext = async () => {
    const values = watch();
    const schema = step === 0 ? step1Schema : step === 1 ? step2Schema : null;
    if (schema) {
      try {
        await schema.validate(values, { abortEarly: true });
        setStep(s => s + 1);
      } catch (yupError) {
        toast.error(yupError.message || 'Please fill in all required fields.');
      }
    } else {
      setStep(s => s + 1);
    }
  };

  const handleBack = () => setStep(s => Math.max(0, s - 1));

  const onSubmit = async (data) => {
    if (step !== 2) return;
    if (isAttendanceIncomplete) {
      toast.error("Please complete today's driver attendance first before creating or dispatching a trip.");
      return;
    }

    let Q = 342;
    let description = 'LPG Cylinders';
    let cylinder5kg = 0;
    let cylinder10kg = 0;
    let cylinder14_2kg = 0;
    let cylinder19kg = 0;

    if (data.quantityType === '525') {
      Q = 525;
    } else if (data.quantityType === 'custom') {
      cylinder5kg = Number(data.custom5kg) || 0;
      cylinder10kg = Number(data.custom10kg) || 0;
      cylinder14_2kg = Number(data.custom14_2kg) || 0;
      cylinder19kg = Number(data.custom19kg) || 0;
      Q = cylinder5kg + cylinder10kg + cylinder14_2kg + cylinder19kg;

      const parts = [];
      if (cylinder5kg > 0) parts.push(`${cylinder5kg}x5Kg`);
      if (cylinder10kg > 0) parts.push(`${cylinder10kg}x10Kg`);
      if (cylinder14_2kg > 0) parts.push(`${cylinder14_2kg}x14.2Kg`);
      if (cylinder19kg > 0) parts.push(`${cylinder19kg}x19Kg`);
      if (parts.length > 0) {
        description = `Custom Cylinders (${parts.join(', ')})`;
      } else {
        description = 'Custom Cylinders (Empty)';
      }
    }

    const payload = {
      vehicle: data.vehicle || null,
      driver: data.driver || null,
      customer: isEdit ? (existingTrip?.customer?._id || existingTrip?.customer || null) : null,
      ervNumber: data.ervNumber ? String(data.ervNumber).trim() : '',
      pickupPlant: data.pickupPlant || '—',
      pickupPlantId: data.pickupPlantId || null,
      destinationAgency: data.destinationAgency || '—',
      destinationAgencyId: data.destinationAgencyId || null,
      origin: { city: data.pickupPlant || '—', state: '', address: 'Pickup Station' },
      destination: { city: data.destinationAgency || '—', state: '', address: 'Delivery Depot' },
      scheduledDeparture: data.scheduledDeparture ? new Date(data.scheduledDeparture).toISOString() : null,
      scheduledArrival: data.scheduledArrival ? new Date(data.scheduledArrival).toISOString() : undefined,
      tripType: 'FTL',
      distanceKm: data.distanceKm ? Number(data.distanceKm) : 0,
      loadingAmount: Number(data.loadingAmount) || 0,
      unloadingAmount: Number(data.unloadingAmount) || 0,
      cargo: {
        description,
        quantity: Q,
        quantityUnit: 'cylinders',
        cylinder5kg,
        cylinder10kg,
        cylinder14_2kg,
        cylinder19kg,
      },
      freight: {
        ...(isEdit && existingTrip?.freight ? existingTrip.freight : {}),
        amount: Number(data.freightAmount) || 0,
        advancePaid: isEdit ? (existingTrip?.freight?.advancePaid || 0) : 0,
        balanceDue: Number(data.freightAmount) || 0,
        paymentMode: isEdit ? (existingTrip?.freight?.paymentMode || 'cash') : 'cash',
        // Custom freight metadata — stored only with this trip record; FreightMaster rates are NOT modified
        isCustomFreight525: data.quantityType === '525' && useCustomFreight525 && data.customFreight525Amount !== '',
        masterFreight525: data.quantityType === '525' ? masterFreight525 : undefined,
        customFreight525Amount: data.quantityType === '525' && useCustomFreight525 ? (Number(data.customFreight525Amount) || 0) : undefined,
      },
      remarks: data.remarks || '',
      notes: data.notes || '',
      loadingPriceType: data.loadingPriceType,
      customLoadingPrice: Number(data.customLoadingPrice) || 0,
      createdBy: isEdit ? (existingTrip?.createdBy || user?.id) : user?.id,
    };

    // Show confirmation modal instead of immediately saving
    setPendingPayload(payload);
    setShowConfirm(true);
  };

  const handleConfirmedDispatch = async () => {
    if (!pendingPayload) return;
    if (isAttendanceIncomplete) {
      toast.error("Action blocked: Please complete today's driver attendance first before dispatching a trip.");
      setShowConfirm(false);
      return;
    }
    setShowConfirm(false);
    try {
      if (isEdit) {
        await updateTripMutation.mutateAsync({
          id,
          ...pendingPayload
        });
        toast.success('Trip updated successfully!');
        navigate(`/trips/${id}`);
      } else {
        const result = await createTripMutation.mutateAsync(pendingPayload);
        const tripNumber = result?.data?.data?.tripNumber;
        const appNum = tripNumber?.split('-').pop() || tripNumber || '';
        toast.success(`Trip ${appNum} created successfully!`);
        navigate('/trips');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setPendingPayload(null);
    }
  };


  const FieldError = ({ name }) => {
    const err = errors[name];
    return err ? <p className="text-xs text-red-500 mt-1">{err.message}</p> : null;
  };

  // ── Render: Step 0 — Route & Quantity ───────────────────────────────────────
  const renderStep0 = () => (
    <div className="space-y-5">
      <h3 className="text-base font-semibold text-surface-100 flex items-center gap-2 border-b border-surface-700/60 pb-2">
        <MapPin size={18} className="text-brand" /> Route & Cargo Quantity
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* ERV Number */}
        <div className="form-group mb-0">
          <label className="block text-sm font-medium text-surface-400 mb-1">ERV Number <span className="text-red-400">*</span></label>
          <input type="text" placeholder="e.g. ERV-2026-001" {...register('ervNumber')}
            className={`w-full px-3 py-2.5 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.ervNumber ? 'border-red-400' : 'border-surface-700/60'}`} />
          {errors.ervNumber && <p className="text-xs text-red-500 mt-1">{errors.ervNumber.message}</p>}
          <p className="text-[10px] text-surface-500 mt-1">Must be unique across all trips.</p>
        </div>

        {/* Loading Date */}
        <div className="form-group mb-0">
          <label className="block text-sm font-medium text-surface-400 mb-1">Loading Date <span className="text-red-400">*</span></label>
          <input type="datetime-local" {...register('scheduledDeparture')}
            className={`w-full px-3 py-2 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.scheduledDeparture ? 'border-red-400' : 'border-surface-700/60'}`} />
          <FieldError name="scheduledDeparture" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Pickup Plant */}
        <div className="bg-surface-900/40 p-4 rounded-lg border border-surface-700/60">
          <label className="block text-sm font-semibold text-surface-200 mb-2">Pickup Plant / Origin Location <span className="text-red-400">*</span></label>
          <select {...register('pickupPlantId')}
            className={`w-full px-3 py-2.5 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.pickupPlantId ? 'border-red-400' : 'border-surface-700/60'}`}>
            <option value="" className="bg-surface-800 text-surface-100">-- Choose Origin Plant --</option>
            {pickupPlants.map(p => (
              <option key={p._id} value={p._id} className="bg-surface-800 text-surface-100">{p.name}</option>
            ))}
          </select>
          <FieldError name="pickupPlantId" />
        </div>

        {/* Destination Agency */}
        <div className="bg-surface-900/40 p-4 rounded-lg border border-surface-700/60">
          <label className="block text-sm font-semibold text-surface-200 mb-2">Destination Agency / Location <span className="text-red-400">*</span></label>
          <select {...register('destinationAgencyId')}
            disabled={!watchPickupPlantId}
            className={`w-full px-3 py-2.5 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition disabled:opacity-50 ${errors.destinationAgencyId ? 'border-red-400' : 'border-surface-700/60'}`}>
            <option value="" className="bg-surface-800 text-surface-100">-- Choose Predefined Destination --</option>
            {plantDestinations.map(d => (
              <option key={d._id} value={d._id} className="bg-surface-800 text-surface-100">{d.destinationName} ({d.km === 0 ? 'LOCAL' : `${d.km} km`})</option>
            ))}
          </select>
          <FieldError name="destinationAgencyId" />
          {!watchPickupPlantId && <p className="text-[10px] text-brand mt-2">Select a pickup plant origin above to load valid destinations.</p>}
        </div>
      </div>

      {/* Quantity Choice */}
      <div className="p-4 bg-surface-900/40 border border-surface-700/60 rounded-lg space-y-3">
        <label className="block text-sm font-semibold text-surface-200">Cylinder Quantity</label>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm text-surface-300 cursor-pointer">
            <input type="radio" value="342" {...register('quantityType')} className="text-brand focus:ring-brand" />
            342 Cylinders
          </label>
          <label className="flex items-center gap-2 text-sm text-surface-300 cursor-pointer">
            <input type="radio" value="525" {...register('quantityType')} className="text-brand focus:ring-brand" />
            525 Cylinders
          </label>
          <label className="flex items-center gap-2 text-sm text-surface-300 cursor-pointer">
            <input type="radio" value="custom" {...register('quantityType')} className="text-brand focus:ring-brand" />
            Custom Quantity
          </label>
        </div>

        {watchQuantityType === 'custom' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-3">
            <div className="form-group mb-0">
              <label className="block text-xs font-semibold text-surface-400 mb-1">5Kg Cylinders</label>
              <input type="number" min="0" placeholder="0" {...register('custom5kg')}
                className={`w-full px-3 py-2 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.custom5kg ? 'border-red-400' : 'border-surface-700/60'}`} />
              <FieldError name="custom5kg" />
            </div>
            <div className="form-group mb-0">
              <label className="block text-xs font-semibold text-surface-400 mb-1">10Kg Cylinders</label>
              <input type="number" min="0" placeholder="0" {...register('custom10kg')}
                className={`w-full px-3 py-2 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.custom10kg ? 'border-red-400' : 'border-surface-700/60'}`} />
              <FieldError name="custom10kg" />
            </div>
            <div className="form-group mb-0">
              <label className="block text-xs font-semibold text-surface-400 mb-1">14.2Kg Cylinders</label>
              <input type="number" min="0" placeholder="0" {...register('custom14_2kg')}
                className={`w-full px-3 py-2 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.custom14_2kg ? 'border-red-400' : 'border-surface-700/60'}`} />
              <FieldError name="custom14_2kg" />
            </div>
            <div className="form-group mb-0">
              <label className="block text-xs font-semibold text-surface-400 mb-1">19Kg Cylinders</label>
              <input type="number" min="0" placeholder="0" {...register('custom19kg')}
                className={`w-full px-3 py-2 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.custom19kg ? 'border-red-400' : 'border-surface-700/60'}`} />
              <FieldError name="custom19kg" />
            </div>
          </div>
        )}
      </div>

      {/* Custom Freight for 525 Cylinders */}
      {watchQuantityType === '525' && watchDestinationAgencyId && (
        <div className="p-4 bg-surface-900/40 border border-surface-700/60 rounded-lg space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <label className="block text-sm font-semibold text-surface-200">Custom Freight for 525 Cylinders</label>
              <p className="text-xs text-surface-400 mt-0.5">
                Master rate (auto-calculated): <span className="font-mono font-bold text-brand">₹{masterFreight525.toLocaleString('en-IN')}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !useCustomFreight525;
                setUseCustomFreight525(next);
                if (!next) {
                  // Revert to master rate when toggled off
                  setValue('customFreight525Amount', '');
                  setValue('freightAmount', masterFreight525);
                }
              }}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                useCustomFreight525 ? 'bg-amber-500' : 'bg-surface-600'
              }`}
              title={useCustomFreight525 ? 'Disable custom freight — revert to master rate' : 'Enable custom freight for this trip only'}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                  useCustomFreight525 ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {useCustomFreight525 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-400 shrink-0"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
                <p className="text-xs text-amber-300">
                  Custom amount applies to <strong>this trip only</strong>. The Freight Master record (₹{masterFreight525.toLocaleString('en-IN')}) will <strong>not</strong> be changed.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-surface-400 mb-1">Custom Freight Amount (₹) for 525 Cylinders</label>
                <input
                  type="number"
                  min="0"
                  placeholder={`e.g. ${masterFreight525}`}
                  {...register('customFreight525Amount')}
                  onChange={(e) => {
                    register('customFreight525Amount').onChange(e);
                    const val = e.target.value;
                    if (val !== '' && !isNaN(Number(val))) {
                      setValue('freightAmount', Number(val));
                    } else {
                      setValue('freightAmount', masterFreight525);
                    }
                  }}
                  className="w-full px-3 py-2.5 text-sm border bg-surface-800 text-surface-100 border-amber-500/30 rounded-lg focus:ring-2 focus:ring-amber-500/20 outline-none transition font-mono font-semibold"
                />
                {watchCustomFreight525Amount && !isNaN(Number(watchCustomFreight525Amount)) && Number(watchCustomFreight525Amount) !== masterFreight525 && (
                  <p className="text-xs text-amber-400 mt-1">
                    Difference from master rate: {Number(watchCustomFreight525Amount) > masterFreight525 ? '+' : ''}₹{(Number(watchCustomFreight525Amount) - masterFreight525).toLocaleString('en-IN')}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Plant Loading Price Option */}
      {selectedPlant && (
        <div className="p-4 bg-surface-900/40 border border-surface-700/60 rounded-lg space-y-3">
          <label className="block text-sm font-semibold text-surface-200">Plant Loading Price Option</label>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm text-surface-300 cursor-pointer">
              <input type="radio" value="342" {...register('loadingPriceType')} className="text-brand focus:ring-brand" />
              Loading Price 342 (₹{selectedPlant.loadingPrice342 || 0})
            </label>
            <label className="flex items-center gap-2 text-sm text-surface-300 cursor-pointer">
              <input type="radio" value="525" {...register('loadingPriceType')} className="text-brand focus:ring-brand" />
              Loading Price 525 (₹{selectedPlant.loadingPrice525 || 0})
            </label>
            <label className="flex items-center gap-2 text-sm text-surface-300 cursor-pointer">
              <input type="radio" value="custom" {...register('loadingPriceType')} className="text-brand focus:ring-brand" />
              Custom Loading Price
            </label>
          </div>

          {watchLoadingPriceType === 'custom' && (
            <div className="mt-2 w-full sm:w-1/3">
              <input type="number" placeholder="Enter custom loading price" {...register('customLoadingPrice')}
                className={`w-full px-3 py-2 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.customLoadingPrice ? 'border-red-400' : 'border-surface-700/60'}`} />
              <FieldError name="customLoadingPrice" />
            </div>
          )}
        </div>
      )}
    </div>
  );

  // ── Render: Step 1 — Vehicle & Driver ───────────────────────────────────────
  const renderStep1 = () => (
    <div className="space-y-5">
      <h3 className="text-base font-semibold text-surface-100 flex items-center gap-2 border-b border-surface-700/60 pb-2">
        <Truck size={18} className="text-brand" /> Vehicle & Driver Assignment
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Vehicle */}
        <div className="form-group mb-0">
          <label className="block text-sm font-medium text-surface-400 mb-1">Vehicle <span className="text-red-400">*</span></label>
          <select value={watchVehicle} onChange={e => handleVehicleChange(e.target.value)}
            className={`w-full px-3 py-2.5 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.vehicle ? 'border-red-400' : 'border-surface-700/60'}`}>
            <option value="" className="bg-surface-800 text-surface-100">-- Select Vehicle --</option>
            {filteredVehicles.map(v => (
              <option key={v._id} value={v._id} className="bg-surface-800 text-surface-100">
                {v.registrationNumber} — {v.vehicleType || v.make} {v.model}
              </option>
            ))}
          </select>
          {selectedVehicle && (
            <div className="mt-2 p-2 bg-surface-900/40 border border-surface-700/60 rounded-lg text-xs text-surface-400 space-y-0.5">
              <p><span className="font-medium text-surface-300">Type:</span> {selectedVehicle.vehicleType || selectedVehicle.make} • {selectedVehicle.fuelType || '—'}</p>
              <p><span className="font-medium text-surface-300">Capacity:</span> {selectedVehicle.capacity?.value || '—'} {selectedVehicle.capacity?.unit || ''}</p>
            </div>
          )}
          <FieldError name="vehicle" />
        </div>

        {/* Driver */}
        <div className="form-group mb-0">
          <label className="block text-sm font-medium text-surface-400 mb-1">Driver <span className="text-red-400">*</span></label>
          <select {...register('driver')}
            className={`w-full px-3 py-2.5 text-sm border bg-surface-800 text-surface-100 rounded-lg focus:ring-2 focus:ring-brand/20 outline-none transition ${errors.driver ? 'border-red-400' : 'border-surface-700/60'}`}>
            <option value="" className="bg-surface-800 text-surface-100">-- Select Driver --</option>
            {filteredDrivers.map(d => (
              <option key={d._id} value={d._id} className="bg-surface-800 text-surface-100">
                {d.name} — {d.phone} ({d.status})
              </option>
            ))}
          </select>
          {selectedDriver && (
            <div className="mt-2 p-2 bg-surface-900/40 border border-surface-700/60 rounded-lg text-xs text-surface-400 space-y-0.5">
              <p><span className="font-medium text-surface-300">License:</span> {selectedDriver.licenseNumber || '—'} ({selectedDriver.licenseType || '—'})</p>
              <p><span className="font-medium text-surface-300">Phone:</span> {selectedDriver.phone || ''}</p>
            </div>
          )}
          <FieldError name="driver" />
        </div>
      </div>
    </div>
  );

  // ── Render: Step 2 — Review & Submit ────────────────────────────────────────
  const renderStep3 = () => (
    <div className="space-y-5">
      <h3 className="text-base font-semibold text-surface-100 flex items-center gap-2 border-b border-surface-700/60 pb-2">
        <Check size={18} className="text-brand" /> Review & Confirm Dispatch
      </h3>

      <div className="bg-surface-900/40 rounded-xl border border-surface-700/60 divide-y divide-surface-700/60 overflow-hidden">
        {/* ERV Number */}
        <div className="p-4 flex justify-between items-center">
          <div>
            <p className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-1">ERV Number</p>
            <span className="px-2.5 py-1 text-xs font-mono font-bold bg-brand/10 text-brand rounded-lg">
              {watch('ervNumber')}
            </span>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-1">Cylinder Qty</p>
            <p className="text-sm font-bold text-surface-100">
              {watchQuantityType === 'custom'
                ? (Number(watchCustom5kg) || 0) + (Number(watchCustom10kg) || 0) + (Number(watchCustom14_2kg) || 0) + (Number(watchCustom19kg) || 0)
                : watchQuantityType} Cylinders
            </p>
            {watchQuantityType === 'custom' && (
              <span className="block text-[10px] text-surface-400 mt-0.5">
                (5kg: {watchCustom5kg || 0}, 10kg: {watchCustom10kg || 0}, 14.2kg: {watchCustom14_2kg || 0}, 19kg: {watchCustom19kg || 0})
              </span>
            )}
          </div>
        </div>

        {/* Route Details */}
        <div className="p-4">
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-2">Route Details</p>
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold text-surface-100">{watchPickupPlantId ? pickupPlants.find(p => p._id === watchPickupPlantId)?.name : '—'}</span>
            <span className="text-brand font-bold">→</span>
            <span className="font-semibold text-surface-100">{watchDestinationAgencyId ? plantDestinations.find(d => d._id === watchDestinationAgencyId)?.destinationName : '—'}</span>
          </div>
          <div className="flex gap-4 mt-2 text-xs text-surface-400">
            <span className="font-mono text-surface-200 font-semibold bg-surface-800 border border-surface-700/60 px-2 py-0.5 rounded">
              {watchDistanceKm === 0 ? 'LOCAL TRIP' : `Distance: ${watchDistanceKm} km`}
            </span>
            <span className="flex items-center gap-1"><Calendar size={12} /> Loading: {watchDeparture ? formatDateTime(watchDeparture) : '—'}</span>
          </div>
        </div>

        {/* Vehicle & Driver */}
        <div className="p-4">
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-2">Assigned Resources</p>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-surface-400">Vehicle</p>
              <p className="text-sm font-mono font-semibold text-surface-100">{selectedVehicle?.registrationNumber || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-surface-400">Driver</p>
              <p className="text-sm font-semibold text-surface-100">{selectedDriver?.name || '—'}</p>
              <p className="text-xs text-surface-400">{selectedDriver?.phone || ''}</p>
            </div>
          </div>
        </div>

        {/* Freight Summary */}
        <div className="p-4 bg-surface-900/20">
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-3">Freight Details</p>
          <div className="space-y-2">
            {useCustomFreight525 && watchQuantityType === '525' ? (
              <>
                <div className="flex justify-between items-center bg-surface-800/60 border border-surface-700/60 p-3 rounded-lg">
                  <div>
                    <span className="text-sm font-medium text-surface-400">Master Rate (525 Cyl)</span>
                    <span className="ml-2 text-xs px-1.5 py-0.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded font-semibold">Auto</span>
                  </div>
                  <span className="text-base font-bold text-surface-400 line-through decoration-red-400">₹ {masterFreight525.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between items-center bg-amber-500/5 border border-amber-500/20 p-3 rounded-lg">
                  <div>
                    <span className="text-sm font-medium text-surface-100">Custom Freight (This Trip Only)</span>
                    <span className="ml-2 text-xs px-1.5 py-0.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded font-semibold">Custom</span>
                  </div>
                  <span className="text-lg font-extrabold text-amber-400">₹ {watchFreightAmount ? Number(watchFreightAmount).toLocaleString('en-IN') : '0'}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between items-center bg-brand/5 border border-brand/10 p-3 rounded-lg">
                <span className="text-sm font-medium text-surface-100">Auto-Calculated Freight Rate</span>
                <span className="text-lg font-extrabold text-brand">₹ {watchFreightAmount ? Number(watchFreightAmount).toLocaleString('en-IN') : '0'}</span>
              </div>
            )}
            <div className="flex justify-between items-center bg-purple-500/5 border border-purple-500/10 p-3 rounded-lg">
              <span className="text-sm font-medium text-surface-100">Agency Loading Amount</span>
              <span className="text-lg font-extrabold text-purple-400">₹ {watchLoadingAmount ? Number(watchLoadingAmount).toLocaleString('en-IN') : '0'}</span>
            </div>
            <div className="flex justify-between items-center bg-orange-500/5 border border-orange-500/10 p-3 rounded-lg">
              <span className="text-sm font-medium text-surface-100">Agency Unloading Amount</span>
              <span className="text-lg font-extrabold text-orange-400">₹ {watchUnloadingAmount ? Number(watchUnloadingAmount).toLocaleString('en-IN') : '0'}</span>
            </div>
            {selectedPlant && (
              <div className="flex justify-between items-center bg-indigo-500/5 border border-indigo-500/10 p-3 rounded-lg">
                <span className="text-sm font-medium text-surface-100">Plant Loading Expense (Auto-Added)</span>
                <span className="text-lg font-extrabold text-indigo-400">
                  ₹ {watchLoadingPriceType === '342' ? (selectedPlant.loadingPrice342 || 0).toLocaleString('en-IN') :
                     watchLoadingPriceType === '525' ? (selectedPlant.loadingPrice525 || 0).toLocaleString('en-IN') :
                     (Number(watchCustomLoadingPrice) || 0).toLocaleString('en-IN')}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 mt-4">
            <div>
              <label className="block text-xs font-medium text-surface-400 mb-1">Remarks / Billing Notes</label>
              <input type="text" placeholder="e.g. Normal trip billing" {...register('remarks')}
                className="w-full px-3 py-2 text-sm border bg-surface-800 text-surface-100 border-surface-700/60 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 transition" />
            </div>
            <div>
              <label className="block text-xs font-medium text-surface-400 mb-1">Special Notes</label>
              <textarea placeholder="Any additional notes..." {...register('notes')} rows="2"
                className="w-full px-3 py-2 text-sm border bg-surface-800 text-surface-100 border-surface-700/60 rounded-lg outline-none focus:ring-2 focus:ring-brand/20 transition resize-none" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (isEdit && tripLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[350px] gap-3">
        <div className="w-8 h-8 border-3 border-brand border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-surface-400">Loading trip details for editing...</p>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="btn btn-secondary btn-sm" title="Back">
            <ArrowLeft size={15} />
          </button>
          <div>
            <h1 className="text-xl font-bold text-surface-100">
              {isEdit ? `Edit Trip: ${existingTrip?.tripNumber || ''}` : 'Dispatch New Trip'}
            </h1>
            <p className="text-sm text-surface-400">
              {isEdit ? 'Update route, cargo quantities, or assigned resources for this trip' : 'Create a new trip route, cylinder quantity, and resource allocation'}
            </p>
          </div>
        </div>
      </div>

      {/* Step Indicator */}
      <div className="flex items-center justify-center gap-1 sm:gap-2 mb-8">
        {STEPS.map((s, idx) => (
          <div key={s.key} className="flex items-center">
            <button type="button" onClick={() => s.key < step ? setStep(s.key) : null}
              className={`flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 rounded-full text-xs font-semibold transition-all
                ${step === s.key ? 'bg-brand text-white shadow-md shadow-brand/20' :
                  step > s.key ? 'bg-green-500/10 text-green-500 border border-green-500/20 cursor-pointer hover:bg-green-500/20' :
                  'bg-surface-800 text-surface-500 border border-surface-700/50'}`}>
              <s.icon size={14} />
              <span>{s.label}</span>
            </button>
            {idx < STEPS.length - 1 && (
              <div className={`w-8 sm:w-16 h-0.5 mx-1 rounded ${step > idx ? 'bg-green-500/50' : 'bg-surface-700'}`} />
            )}
          </div>
        ))}
      </div>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
        }}>
          <div className="card" style={{
            maxWidth: '420px', width: '90%', padding: '28px',
            background: 'var(--color-bg-primary)', border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-lg)', boxShadow: '0 20px 60px rgba(0,0,0,0.5)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
              <div style={{
                width: '44px', height: '44px', borderRadius: '50%',
                background: 'rgba(234,88,12,0.15)', display: 'flex', alignItems: 'center',
                justifyContent: 'center', flexShrink: 0
              }}>
                <Truck size={22} style={{ color: 'var(--color-accent-orange)' }} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                  {isEdit ? 'Confirm Trip Update' : 'Confirm Trip Dispatch'}
                </h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                  {isEdit ? 'This action will update the trip record.' : 'This action will create and save the trip record.'}
                </p>
              </div>
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', marginBottom: '20px', lineHeight: 1.6 }}>
              {isEdit ? 'Are you sure you want to update this trip?' : 'Are you sure you want to dispatch this trip?'}
              <br />
              <strong style={{ color: 'var(--color-text-primary)' }}>
                {watchPickupPlantId ? pickupPlants.find(p => p._id === watchPickupPlantId)?.name : '—'}
                {' → '}
                {watchDestinationAgencyId ? plantDestinations.find(d => d._id === watchDestinationAgencyId)?.destinationName : '—'}
              </strong>
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => { setShowConfirm(false); setPendingPayload(null); }}
              >
                <X size={14} /> Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={createTripMutation.isPending || updateTripMutation.isPending}
                onClick={handleConfirmedDispatch}
              >
                <Save size={14} />
                {(createTripMutation.isPending || updateTripMutation.isPending) ? 'Saving...' : (isEdit ? 'Yes, Update' : 'Yes, Dispatch')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Incomplete Warning Banner */}
      {isAttendanceIncomplete && (
        <div className="max-w-3xl mx-auto mb-4 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start sm:items-center gap-3">
            <span className="text-xl">⚠️</span>
            <div>
              <p className="font-bold text-amber-400">Driver Attendance Incomplete For Today</p>
              <p className="text-surface-400 mt-0.5">
                Attendance for today ({attendanceStatus?.date || 'today'}) is pending ({attendanceStatus?.markedCount || 0} of {attendanceStatus?.totalDrivers || 0} drivers marked).
                Trip dispatch is locked until all active drivers are marked.
              </p>
            </div>
          </div>
          <Link
            to="/drivers/attendance"
            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs whitespace-nowrap transition-colors self-start sm:self-auto"
          >
            Complete Attendance →
          </Link>
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit(onSubmit)} onKeyDown={handleKeyDown} className="card max-w-3xl mx-auto bg-surface-800 border border-surface-700/60 shadow-lg">
        {step === 0 && renderStep0()}
        {step === 1 && renderStep1()}
        {step === 2 && renderStep3()}

        {/* Navigation */}
        <div className="flex items-center justify-between pt-6 mt-4 border-t border-surface-700/60">
          <button type="button" onClick={handleBack}
            disabled={step === 0}
            className="btn btn-secondary btn-sm flex items-center gap-1.5 disabled:opacity-40">
            <ChevronLeft size={15} /> Back
          </button>

          {step < 2 ? (
            <button type="button" onClick={handleNext}
              className="btn btn-primary btn-sm flex items-center gap-1.5">
              Next <ChevronRight size={15} />
            </button>
          ) : (
            <button
              type="submit"
              disabled={isSubmitting || createTripMutation.isPending || updateTripMutation.isPending}
              className="btn btn-primary btn-sm flex items-center gap-1.5 font-bold">
              <Save size={15} />
              {(isSubmitting || createTripMutation.isPending || updateTripMutation.isPending)
                ? 'Saving...'
                : (isEdit ? 'Save Changes' : 'Dispatch Trip')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
