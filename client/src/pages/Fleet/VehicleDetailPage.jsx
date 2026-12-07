import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import Pagination from '@components/shared/Pagination';
import html2pdf from 'html2pdf.js';
import {
  useVehicle, useUpdateVehicle, useVehicleTrips, useMaintenanceRecords,
  useDrivers, useDeleteVehicle, useCreateMaintenance, useDeleteMaintenance,
  usePlants, useMileageLogs, useCreateMileageLog, useUpdateMileageLog, useDeleteMileageLog,
  useFleetAverageReport
} from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatDate, formatCurrency, daysUntil, getStatusBadgeClass, formatStatus, safe, getFullFileUrl } from '@utils';
import { useForm } from 'react-hook-form';
import { uploadAPI } from '@api';
import toast from 'react-hot-toast';
import {
  FaArrowLeft, FaSave, FaTrashAlt, FaTruck, FaExclamationTriangle,
  FaCheckCircle, FaRoute, FaTools, FaFileContract, FaEdit, FaTimes,
  FaCalendarAlt, FaWrench, FaEye, FaDownload, FaPlus, FaUpload, FaCheck,
  FaGasPump, FaTachometerAlt, FaCalculator, FaFilePdf
} from 'react-icons/fa';
import ConfirmModal from '@components/shared/ConfirmModal';

const TABS = [
  { key: 'overview',     label: 'Overview',           icon: <FaTruck /> },
  { key: 'trips',        label: 'Trips',              icon: <FaRoute /> },
  { key: 'mileage',      label: 'Average & Mileage',  icon: <FaTachometerAlt /> },
  { key: 'maintenance',  label: 'Maintenance',        icon: <FaTools /> },
  { key: 'documents',    label: 'Documents',          icon: <FaFileContract /> },
];

function docColor(date) {
  if (!date) return 'gray';
  const d = daysUntil(date);
  if (d === null || d < 0) return 'red';
  if (d <= 30) return 'amber';
  return 'green';
}

const DOC_COLORS = {
  green: { bg: 'bg-green-500/10', border: 'border-green-500/30', text: 'text-green-400', badge: 'badge-success' },
  amber: { bg: 'bg-amber-500/10', border: 'border-amber-500/30', text: 'text-amber-400', badge: 'badge-warning' },
  red:   { bg: 'bg-red-500/10',   border: 'border-red-500/30',   text: 'text-red-400',   badge: 'badge-danger' },
  gray:  { bg: 'bg-slate-500/10', border: 'border-slate-600', text: 'text-slate-500', badge: 'badge-gray' },
};

export default function VehicleDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'overview');
  const [editMode, setEditMode] = useState(false);
  const [detailFiles, setDetailFiles] = useState({});
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [showDelete, setShowDelete] = useState(false);

  const { data: vehicle, isLoading, isError, refetch } = useVehicle(id);
  const { data: tripsResp } = useVehicleTrips(id, { limit: 50 }, { enabled: !!id && activeTab === 'trips' });
  const { data: maintResp, refetch: refetchMaint } = useMaintenanceRecords({ vehicleId: id }, { enabled: !!id });
  const { data: driversResp } = useDrivers({ limit: 100 }, { enabled: !!id && editMode });
  const { data: plantsResp } = usePlants({ all: 'true' });
  const plants = plantsResp?.data || [];
  const updateMutation = useUpdateVehicle(id);
  const deleteMutation = useDeleteVehicle();
  const createMaintMutation = useCreateMaintenance();
  const deleteMaintMutation = useDeleteMaintenance();

  // Mileage & Average Calculator queries & mutations
  const { data: mileageResp, refetch: refetchMileage } = useMileageLogs(id);
  const createMileageMutation = useCreateMileageLog();
  const updateMileageMutation = useUpdateMileageLog();
  const deleteMileageMutation = useDeleteMileageLog();

  const mileageLogs = mileageResp?.data || [];
  const mileageSummary = mileageResp?.summary || { totalKm: 0, totalFuelLitres: 0, overallAverage: 0, highestAverage: 0, lowestAverage: 0, totalEntries: 0 };

  // Latest Average: average of the last 2 entries (sorted newest first by API)
  const latestAverage = (() => {
    const last2 = mileageLogs.slice(0, 2);
    const totalKm2   = last2.reduce((s, e) => s + Number(e.kmTravelled  || 0), 0);
    const totalFuel2 = last2.reduce((s, e) => s + Number(e.fuelLitres   || 0), 0);
    return totalFuel2 > 0 ? Number((totalKm2 / totalFuel2).toFixed(2)) : 0;
  })();

  // Fleet-wide average report query & PDF state
  const { data: fleetReportResp, isLoading: fleetReportLoading } = useFleetAverageReport({ enabled: activeTab === 'mileage' });
  const fleetVehicles = fleetReportResp?.data || [];
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const pdfPrintRef = useRef(null);

  const handleDownloadFleetAveragePDF = async () => {
    if (!fleetVehicles || fleetVehicles.length === 0) {
      toast.error('No vehicle data available to generate report.');
      return;
    }
    try {
      setDownloadingPDF(true);
      const element = pdfPrintRef.current;
      if (!element) {
        toast.error('PDF container not ready. Please try again.');
        return;
      }
      const filename = `JB_Roadlines_Fleet_Average_Report_${new Date().toISOString().slice(0, 10)}.pdf`;
      const opt = {
        margin: [6, 6, 6, 6],
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, letterRendering: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
      };
      await html2pdf().set(opt).from(element).save();
      toast.success('Fleet Average Report PDF downloaded successfully!');
    } catch (err) {
      console.error('PDF generation error:', err);
      toast.error('Failed to generate PDF: ' + (err.message || 'Unknown error'));
    } finally {
      setDownloadingPDF(false);
    }
  };

  const [mileagePage, setMileagePage] = useState(1);
  const [showMileageModal, setShowMileageModal] = useState(false);
  const [editingMileage, setEditingMileage] = useState(null);
  const [mileageFormDate, setMileageFormDate] = useState(new Date().toISOString().split('T')[0]);
  const [mileageFormStartOdo, setMileageFormStartOdo] = useState('');
  const [mileageFormEndOdo, setMileageFormEndOdo] = useState('');
  const [mileageFormKm, setMileageFormKm] = useState('');
  const [mileageFormFuel, setMileageFormFuel] = useState('');
  const [mileageFormCost, setMileageFormCost] = useState('');
  const [mileageFormNotes, setMileageFormNotes] = useState('');

  const openAddMileageModal = () => {
    setEditingMileage(null);
    setMileageFormDate(new Date().toISOString().split('T')[0]);
    // Auto-fill previous odometer from the latest recorded mileage log
    const latestOdo = mileageSummary?.latestOdometer || (mileageLogs.length > 0 ? (mileageLogs[0].endOdometer || mileageLogs[0].startOdometer || '') : '');
    setMileageFormStartOdo(latestOdo ? String(latestOdo) : '');
    setMileageFormEndOdo('');
    setMileageFormKm('');
    setMileageFormFuel('');
    setMileageFormCost('');
    setMileageFormNotes('');
    setShowMileageModal(true);
  };

  const openEditMileageModal = (log) => {
    setEditingMileage(log);
    setMileageFormDate(log.date ? log.date.split('T')[0] : new Date().toISOString().split('T')[0]);
    setMileageFormStartOdo(log.startOdometer !== undefined && log.startOdometer !== null ? String(log.startOdometer) : '');
    setMileageFormEndOdo(log.endOdometer !== undefined && log.endOdometer !== null ? String(log.endOdometer) : '');
    setMileageFormKm(log.kmTravelled || '');
    setMileageFormFuel(log.fuelLitres || '');
    setMileageFormCost(log.costPerLitre || '');
    setMileageFormNotes(log.notes || '');
    setShowMileageModal(true);
  };

  const handleSaveMileage = async (e) => {
    e.preventDefault();
    let km = Number(mileageFormKm);
    const fuel = Number(mileageFormFuel);
    const startOdo = mileageFormStartOdo !== '' ? Number(mileageFormStartOdo) : undefined;
    const endOdo = mileageFormEndOdo !== '' ? Number(mileageFormEndOdo) : undefined;

    if (endOdo !== undefined && startOdo !== undefined && !isNaN(endOdo) && !isNaN(startOdo)) {
      if (endOdo < startOdo) {
        toast.error('Current Odometer cannot be less than Previous Odometer');
        return;
      }
      km = Number((endOdo - startOdo).toFixed(1));
    }

    if (isNaN(km) || km <= 0) {
      toast.error('Please enter valid odometer readings or distance in km (> 0)');
      return;
    }
    if (isNaN(fuel) || fuel <= 0) {
      toast.error('Please enter a valid fuel amount in litres (> 0)');
      return;
    }

    try {
      const payload = {
        vehicle: id,
        date: mileageFormDate,
        kmTravelled: km,
        startOdometer: startOdo,
        endOdometer: endOdo,
        fuelLitres: fuel,
        costPerLitre: mileageFormCost ? Number(mileageFormCost) : 0,
        notes: mileageFormNotes,
      };

      if (editingMileage) {
        await updateMileageMutation.mutateAsync({ id: editingMileage._id || editingMileage.id, ...payload });
      } else {
        await createMileageMutation.mutateAsync(payload);
      }
      setShowMileageModal(false);
      refetchMileage();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteMileage = async (logId) => {
    if (!window.confirm('Are you sure you want to delete this mileage entry?')) return;
    try {
      await deleteMileageMutation.mutateAsync(logId);
      refetchMileage();
    } catch (err) {
      console.error(err);
    }
  };

  const [showAddMaintModal, setShowAddMaintModal] = useState(false);
  const [maintType, setMaintType] = useState('Engine Oil');
  const [maintServiceDate, setMaintServiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [maintNextDueDate, setMaintNextDueDate] = useState('');
  const [maintRemarks, setMaintRemarks] = useState('');
  const [maintAttachmentFile, setMaintAttachmentFile] = useState(null);
  const [maintUploading, setMaintUploading] = useState(false);

  const handleMaintFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) setMaintAttachmentFile(file);
  };

  const handleCreateMaint = async (e) => {
    e.preventDefault();
    if (!maintType || !maintServiceDate || !maintNextDueDate) {
      toast.error('Please fill in all required fields.');
      return;
    }

    setMaintUploading(true);
    let attachmentUrl = '';
    if (maintAttachmentFile) {
      try {
        const { data } = await uploadAPI.single('maintenance', maintAttachmentFile);
        attachmentUrl = data.data?.fileUrl || data.data?.url || data.data?.path || '';
      } catch {
        toast.error('Attachment upload failed.');
        setMaintUploading(false);
        return;
      }
    }

    try {
      await createMaintMutation.mutateAsync({
        vehicle: id,
        maintenanceType: maintType,
        serviceDate: maintServiceDate,
        nextDueDate: maintNextDueDate,
        remarks: maintRemarks,
        attachment: attachmentUrl,
      });
      setShowAddMaintModal(false);
      setMaintType('Engine Oil');
      setMaintServiceDate(new Date().toISOString().split('T')[0]);
      setMaintNextDueDate('');
      setMaintRemarks('');
      setMaintAttachmentFile(null);
      refetchMaint();
    } catch (err) {
      console.error(err);
    } finally {
      setMaintUploading(false);
    }
  };

  const handleDeleteMaint = async (maintId) => {
    if (!window.confirm('Are you sure you want to delete this maintenance record?')) return;
    try {
      await deleteMaintMutation.mutateAsync(maintId);
      refetchMaint();
    } catch (err) {
      console.error(err);
    }
  };

  const drivers = driversResp?.data || [];
  const trips = tripsResp?.data || [];
  const maintenance = Array.isArray(maintResp) ? maintResp : (Array.isArray(maintResp?.data) ? maintResp.data : []);
  const isAdminOrManager = ['admin', 'superadmin', 'manager'].includes(user?.role);
  const isAdmin = ['admin', 'superadmin', 'manager'].includes(user?.role);

  const [tripPage, setTripPage] = useState(1);
  const [maintPage, setMaintPage] = useState(1);
  const PER_PAGE = 15;

  const totalTripPages = Math.ceil(trips.length / PER_PAGE) || 1;
  const paginatedTrips = useMemo(() => trips.slice((tripPage - 1) * PER_PAGE, tripPage * PER_PAGE), [trips, tripPage]);

  const totalMaintPages = Math.ceil(maintenance.length / PER_PAGE) || 1;
  const paginatedMaint = useMemo(() => maintenance.slice((maintPage - 1) * PER_PAGE, maintPage * PER_PAGE), [maintenance, maintPage]);

  const totalMileagePages = Math.ceil(mileageLogs.length / PER_PAGE) || 1;
  const paginatedMileage = useMemo(() => mileageLogs.slice((mileagePage - 1) * PER_PAGE, mileagePage * PER_PAGE), [mileageLogs, mileagePage]);

  const { register, handleSubmit, reset, formState: { errors, isDirty }, watch, setValue } = useForm();

  const watchYear = watch('year');

  useEffect(() => {
    if (watchYear) {
      const yearNum = Number(watchYear);
      if (!isNaN(yearNum) && yearNum > 1900 && yearNum < 2100) {
        setValue('rcExpiry', `${yearNum + 15}-12-31`);
      }
    }
  }, [watchYear, setValue]);

  useEffect(() => {
    if (vehicle) {
      const resolvedPlantName =
        vehicle.currentLocation ||
        (typeof vehicle.assignedPlant === 'object' ? vehicle.assignedPlant?.name : '') ||
        (plants.find(p => p._id === vehicle.assignedPlant || p.name?.toLowerCase() === vehicle.currentLocation?.toLowerCase())?.name) ||
        '';

      reset({
        registrationNumber: vehicle.registrationNumber || '',
        vehicleType: vehicle.vehicleType || 'truck',
        make: vehicle.make || '',
        model: vehicle.model || '',
        year: vehicle.year || '',
        capacityValue: vehicle.capacity?.value || '',
        capacityUnit: vehicle.capacity?.unit || 'tons',
        fuelType: vehicle.fuelType || 'diesel',
        status: vehicle.status || 'idle',
        currentDriver: vehicle.currentDriver?._id || '',
        currentLocation: resolvedPlantName,
        notes: vehicle.notes || '',
        emiAmount: vehicle.emiAmount !== undefined && vehicle.emiAmount !== null ? vehicle.emiAmount : (vehicle.documents?.loanClosing?.amount || ''),
        loanClosingDate: vehicle.loanClosingDate ? vehicle.loanClosingDate.split('T')[0] : (vehicle.documents?.loanClosing?.expiryDate?.split('T')[0] || ''),

        // 11 Documents
        rcNumber: vehicle.documents?.rc?.number || '',
        rcExpiry: vehicle.documents?.rc?.expiryDate?.split('T')[0] || '',
        insPolicy: vehicle.documents?.insurance?.policyNumber || '',
        insProvider: vehicle.documents?.insurance?.provider || '',
        insExpiry: vehicle.documents?.insurance?.expiryDate?.split('T')[0] || '',
        fitnessCert: vehicle.documents?.fitness?.certificateNumber || '',
        fitnessExpiry: vehicle.documents?.fitness?.expiryDate?.split('T')[0] || '',
        pollutionCert: vehicle.documents?.pollution?.certificateNumber || '',
        pollutionExpiry: vehicle.documents?.pollution?.expiryDate?.split('T')[0] || '',
        nationalPermitNumber: vehicle.documents?.nationalPermit?.number || '',
        nationalPermitExpiry: vehicle.documents?.nationalPermit?.expiryDate?.split('T')[0] || '',
        statePermitNumber: vehicle.documents?.statePermit?.number || '',
        statePermitExpiry: vehicle.documents?.statePermit?.expiryDate?.split('T')[0] || '',
        lifetimeTaxNumber: vehicle.documents?.lifetimeTax?.number || '',
        lifetimeTaxExpiry: vehicle.documents?.lifetimeTax?.expiryDate?.split('T')[0] || '',
        cllNumber: vehicle.documents?.cll?.number || '',
        cllExpiry: vehicle.documents?.cll?.expiryDate?.split('T')[0] || '',
        loanClosingNumber: vehicle.documents?.loanClosing?.number || '',
        loanClosingExpiry: vehicle.documents?.loanClosing?.expiryDate?.split('T')[0] || '',
        cylinderInsurancePolicy: vehicle.documents?.cylinderInsurance?.policyNumber || '',
        cylinderInsuranceProvider: vehicle.documents?.cylinderInsurance?.provider || '',
        cylinderInsuranceExpiry: vehicle.documents?.cylinderInsurance?.expiryDate?.split('T')[0] || '',
        speedGovernorNumber: vehicle.documents?.speedGovernor?.number || '',
        absCertificateNumber: vehicle.documents?.absCertificate?.number || '',
      });
    }
  }, [vehicle, reset, plants]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-3 border-slate-600 border-t-brand" />
      </div>
    );
  }

  if (isError || !vehicle) {
    return (
      <div className="text-center py-16">
        <FaExclamationTriangle className="mx-auto text-red-400 text-4xl mb-4" />
        <h2 className="text-xl font-heading font-bold text-slate-100 mb-1">Vehicle Not Found</h2>
        <p className="text-slate-400 text-sm mb-6">This vehicle may have been retired or does not exist.</p>
        <button onClick={() => navigate('/fleet')} className="px-4 py-2 bg-brand text-white rounded-lg text-sm font-semibold hover:bg-brand/90 transition-colors">
          Back to Fleet
        </button>
      </div>
    );
  }

  const handleDetailFileChange = (key) => (e) => {
    const file = e.target.files?.[0];
    if (file) setDetailFiles((prev) => ({ ...prev, [key]: file }));
  };

  const onSubmit = async (data) => {
    setUploading(true);
    const docUrls = {};
    for (const [key, file] of Object.entries(detailFiles)) {
      try {
        const { data: uploadRes } = await uploadAPI.single(`vehicles/${key}`, file);
        docUrls[key] = uploadRes.data?.fileUrl || uploadRes.data?.url || uploadRes.data?.path || '';
      } catch {
        toast.error(`Failed to upload ${key} document.`);
      }
    }
    setUploading(false);

    const payload = {
      registrationNumber: data.registrationNumber?.toUpperCase().trim(),
      vehicleType: data.vehicleType,
      make: data.make,
      model: data.model,
      year: Number(data.year),
      capacity: { value: Number(data.capacityValue), unit: data.capacityUnit },
      fuelType: data.fuelType,
      status: data.status,
      currentDriver: data.currentDriver || null,
      currentLocation: data.currentLocation,
      notes: data.notes,
      emiAmount: data.emiAmount !== '' && data.emiAmount !== undefined ? Number(data.emiAmount) : 0,
      loanClosingDate: data.loanClosingDate || data.loanClosingExpiry || null,
      documents: {
        rc: { number: data.rcNumber, expiryDate: data.rcExpiry || undefined, fileUrl: docUrls.rc || vehicle.documents?.rc?.fileUrl },
        insurance: { policyNumber: data.insPolicy, provider: data.insProvider, expiryDate: data.insExpiry || undefined, fileUrl: docUrls.insurance || vehicle.documents?.insurance?.fileUrl },
        fitness: { certificateNumber: data.fitnessCert, expiryDate: data.fitnessExpiry || undefined, fileUrl: docUrls.fitness || vehicle.documents?.fitness?.fileUrl },
        pollution: { certificateNumber: data.pollutionCert, expiryDate: data.pollutionExpiry || undefined, fileUrl: docUrls.pollution || vehicle.documents?.pollution?.fileUrl },
        nationalPermit: { number: data.nationalPermitNumber, expiryDate: data.nationalPermitExpiry || undefined, fileUrl: docUrls.nationalPermit || vehicle.documents?.nationalPermit?.fileUrl },
        statePermit: { number: data.statePermitNumber, expiryDate: data.statePermitExpiry || undefined, fileUrl: docUrls.statePermit || vehicle.documents?.statePermit?.fileUrl },
        lifetimeTax: { number: data.lifetimeTaxNumber, expiryDate: data.lifetimeTaxExpiry || undefined, fileUrl: docUrls.lifetimeTax || vehicle.documents?.lifetimeTax?.fileUrl },
        cll: { number: data.cllNumber, expiryDate: data.cllExpiry || undefined, fileUrl: docUrls.cll || vehicle.documents?.cll?.fileUrl },
        loanClosing: { number: data.loanClosingNumber, amount: data.emiAmount !== '' && data.emiAmount !== undefined ? Number(data.emiAmount) : undefined, expiryDate: data.loanClosingDate || data.loanClosingExpiry || undefined, fileUrl: docUrls.loanClosing || vehicle.documents?.loanClosing?.fileUrl },
        cylinderInsurance: { policyNumber: data.cylinderInsurancePolicy, provider: data.cylinderInsuranceProvider, expiryDate: data.cylinderInsuranceExpiry || undefined, fileUrl: docUrls.cylinderInsurance || vehicle.documents?.cylinderInsurance?.fileUrl },
        speedGovernor: { number: data.speedGovernorNumber, fileUrl: docUrls.speedGovernor || vehicle.documents?.speedGovernor?.fileUrl },
        absCertificate: { number: data.absCertificateNumber, fileUrl: docUrls.absCertificate || vehicle.documents?.absCertificate?.fileUrl },
      },
    };
    try {
      await updateMutation.mutateAsync(payload);
      setEditMode(false);
      setDetailFiles({});
      refetch();
    } catch { /* toast by hook */ }
  };

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(id);
      setShowDelete(false);
      navigate('/fleet');
    } catch { /* handled by hook */ }
  };

  const docs = vehicle.documents || {};

  const VEHICLE_DOCS_CONFIG = [
    { key: 'rc', label: 'Registration Certificate (RC)', numberLabel: 'RC Number', number: docs.rc?.number, expiry: docs.rc?.expiryDate, fileUrl: docs.rc?.fileUrl, regNum: 'rcNumber', regExp: 'rcExpiry', hasExpiry: true },
    { key: 'insurance', label: 'Insurance Policy', numberLabel: 'Policy Number', number: docs.insurance?.policyNumber, expiry: docs.insurance?.expiryDate, fileUrl: docs.insurance?.fileUrl, regNum: 'insPolicy', regExp: 'insExpiry', hasExpiry: true, extra: { label: 'Provider', value: docs.insurance?.provider, reg: 'insProvider' } },
    { key: 'fitness', label: 'Fitness Certificate', numberLabel: 'Certificate No.', number: docs.fitness?.certificateNumber, expiry: docs.fitness?.expiryDate, fileUrl: docs.fitness?.fileUrl, regNum: 'fitnessCert', regExp: 'fitnessExpiry', hasExpiry: true },
    { key: 'pollution', label: 'Pollution Certificate (PUC)', numberLabel: 'PUC Number', number: docs.pollution?.certificateNumber, expiry: docs.pollution?.expiryDate, fileUrl: docs.pollution?.fileUrl, regNum: 'pollutionCert', regExp: 'pollutionExpiry', hasExpiry: true },
    { key: 'nationalPermit', label: 'National Permit', numberLabel: 'Permit Number', number: docs.nationalPermit?.number, expiry: docs.nationalPermit?.expiryDate, fileUrl: docs.nationalPermit?.fileUrl, regNum: 'nationalPermitNumber', regExp: 'nationalPermitExpiry', hasExpiry: true },
    { key: 'statePermit', label: 'State Permit', numberLabel: 'Permit Number', number: docs.statePermit?.number, expiry: docs.statePermit?.expiryDate, fileUrl: docs.statePermit?.fileUrl, regNum: 'statePermitNumber', regExp: 'statePermitExpiry', hasExpiry: true },
    { key: 'lifetimeTax', label: 'Lifetime Tax Document', numberLabel: 'Receipt Number', number: docs.lifetimeTax?.number, expiry: docs.lifetimeTax?.expiryDate, fileUrl: docs.lifetimeTax?.fileUrl, regNum: 'lifetimeTaxNumber', regExp: 'lifetimeTaxExpiry', hasExpiry: false },
    { key: 'cll', label: 'Carriers legal Liability policy (CLL)', numberLabel: 'Policy Number', number: docs.cll?.number, expiry: docs.cll?.expiryDate, fileUrl: docs.cll?.fileUrl, regNum: 'cllNumber', regExp: 'cllExpiry', hasExpiry: true },
    { key: 'loanClosing', label: 'Loan Closing Date', numberLabel: 'Agreement Number', number: docs.loanClosing?.number, expiry: docs.loanClosing?.expiryDate, fileUrl: docs.loanClosing?.fileUrl, regNum: 'loanClosingNumber', regExp: 'loanClosingExpiry', hasExpiry: true },
    { key: 'cylinderInsurance', label: 'VLTD', numberLabel: 'Policy Number', number: docs.cylinderInsurance?.policyNumber, expiry: docs.cylinderInsurance?.expiryDate, fileUrl: docs.cylinderInsurance?.fileUrl, regNum: 'cylinderInsurancePolicy', regExp: 'cylinderInsuranceExpiry', hasExpiry: true, extra: { label: 'Provider', value: docs.cylinderInsurance?.provider, reg: 'cylinderInsuranceProvider' } },
    { key: 'speedGovernor', label: 'Speed Governor', numberLabel: 'Certificate Number', number: docs.speedGovernor?.number, fileUrl: docs.speedGovernor?.fileUrl, regNum: 'speedGovernorNumber', hasExpiry: false },
    { key: 'absCertificate', label: 'ABS Certificate', numberLabel: 'Certificate Number', number: docs.absCertificate?.number, fileUrl: docs.absCertificate?.fileUrl, regNum: 'absCertificateNumber', hasExpiry: false },
  ];

  const isImage = previewUrl && previewUrl.match(/\.(jpeg|jpg|gif|png|webp)/i);

  return (
    <div className="flex flex-col lg:flex-row gap-5 items-start">
      <div className={`flex-1 w-full space-y-5 ${previewUrl ? 'lg:max-w-[55%]' : ''}`}>
        <div className="space-y-5">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/fleet')} className="p-2 rounded-lg border border-surface-600 text-surface-400 hover:text-surface-100 hover:bg-surface-700/50 transition-colors">
            <FaArrowLeft size={14} />
          </button>
          <div>
            <h1 className="text-xl font-heading font-extrabold text-surface-100 font-mono">
              {safe(vehicle.registrationNumber)}
            </h1>
            <p className="text-surface-400 text-sm">{safe(vehicle.make)} {safe(vehicle.model)} • {safe(vehicle.vehicleType)}</p>
          </div>
          <span className={`badge ${getStatusBadgeClass(vehicle.status)}`}>{formatStatus(vehicle.status)}</span>
        </div>
        <div className="flex items-center gap-2">
          {activeTab === 'mileage' && (
            <button
              type="button"
              onClick={handleDownloadFleetAveragePDF}
              disabled={downloadingPDF || fleetReportLoading}
              className="px-3.5 py-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white rounded-lg text-sm font-semibold flex items-center gap-2 transition-all shadow-md disabled:opacity-50"
              title="Download PDF report of all vehicles' latest and overall average"
            >
              <FaFilePdf size={13} className="text-white" />
              {downloadingPDF ? 'Generating PDF...' : 'Average Report (PDF)'}
            </button>
          )}
          {isAdminOrManager && (
            <>
              <button
                onClick={() => setEditMode((v) => !v)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-1.5 ${editMode ? 'bg-surface-700 text-surface-200 border border-surface-600' : 'bg-gradient-to-r from-brand to-brand-light hover:opacity-95 text-white shadow-glow'}`}
              >
                {editMode ? <><FaTimes size={12} /> Cancel</> : <><FaEdit size={12} /> Edit</>}
              </button>
              {isAdmin && (
                <button
                  onClick={() => setShowDelete(true)}
                  disabled={deleteMutation.isPending}
                  className="px-4 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 text-sm font-semibold transition-colors flex items-center gap-1.5"
                >
                  <FaTrashAlt size={12} /> Retire
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Tabs ────────────────────────────────────────────────────────── */}
      <div className="flex border-b border-surface-700/50 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === tab.key
                ? 'border-brand text-brand'
                : 'border-transparent text-slate-500 hover:text-slate-350'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* ════ TAB: Overview ════ */}
      {activeTab === 'overview' && (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Registration Number" mono>
              {editMode ? (
                <input className="form-input !py-1 font-mono uppercase" {...register('registrationNumber')} />
              ) : vehicle.registrationNumber}
            </Field>
            <Field label="Status">
              {editMode ? (
                <select className="form-input !py-1.5" {...register('status')}>
                  <option value="idle">Idle</option>
                  <option value="active">Active</option>
                  <option value="in_transit">In Transit</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="retired">Retired</option>
                </select>
              ) : (
                <span className={`badge ${getStatusBadgeClass(vehicle.status)}`}>{formatStatus(vehicle.status)}</span>
              )}
            </Field>
            <Field label="Vehicle Type">
              {editMode ? (
                <select className="form-input !py-1.5" {...register('vehicleType')}>
                  <option value="truck">Truck</option><option value="trailer">Trailer</option>
                  <option value="tanker">Tanker</option><option value="container">Container</option>
                  <option value="pickup">Pickup</option><option value="lcv">LCV</option>
                </select>
              ) : <span className="capitalize">{vehicle.vehicleType}</span>}
            </Field>
            <Field label="Make">
              {editMode ? <input className="form-input !py-1.5" {...register('make')} /> : vehicle.make}
            </Field>
            <Field label="Model">
              {editMode ? <input className="form-input !py-1.5" {...register('model')} /> : vehicle.model}
            </Field>
            <Field label="Year">
              {editMode ? <input type="number" className="form-input !py-1.5" {...register('year')} /> : vehicle.year}
            </Field>
            <Field label="Fuel Type">
              {editMode ? (
                <select className="form-input !py-1.5" {...register('fuelType')}>
                  <option value="diesel">Diesel</option><option value="cng">CNG</option>
                  <option value="petrol">Petrol</option><option value="electric">Electric</option>
                </select>
              ) : <span className="capitalize">{vehicle.fuelType}</span>}
            </Field>
            <Field label="Capacity">
              {editMode ? (
                <div className="flex gap-2">
                  <input type="number" className="form-input !py-1.5 flex-1" {...register('capacityValue')} />
                  <select className="form-select !py-1.5 w-24" {...register('capacityUnit')}>
                    <option value="tons">Tons</option><option value="kg">Kg</option>
                    <option value="liters">Liters</option><option value="cbm">CBM</option>
                  </select>
                </div>
              ) : `${vehicle.capacity?.value || '—'} ${vehicle.capacity?.unit || ''}`}
            </Field>
            <Field label="Assigned Driver">
              {editMode ? (
                <select className="form-input !py-1.5" {...register('currentDriver')}>
                  <option value="">Unassigned</option>
                  {drivers.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              ) : vehicle.currentDriver?.name || <span className="text-slate-500 italic">Unassigned</span>}
            </Field>
            <Field label="Current Location">
              {editMode ? (
                <select className="form-input !py-1.5" {...register('currentLocation')}>
                  <option value="">-- Select Plant --</option>
                  {plants.map(plant => (
                    <option key={plant._id} value={plant.name} disabled={!plant.isActive}>
                      {plant.name} {!plant.isActive ? '(Inactive)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                vehicle.currentLocation ||
                (typeof vehicle.assignedPlant === 'object' ? vehicle.assignedPlant?.name : '') ||
                (plants.find(p => p._id === vehicle.assignedPlant)?.name) ||
                '—'
              )}
            </Field>
            <Field label="EMI Amount (₹)">
              {editMode ? (
                <input
                  type="number"
                  step="0.01"
                  className="form-input !py-1.5"
                  placeholder="e.g. 25000"
                  {...register('emiAmount')}
                />
              ) : (
                <span className="font-semibold text-brand">
                  {vehicle.emiAmount ? formatCurrency(vehicle.emiAmount) : '₹0'}
                </span>
              )}
            </Field>
            <Field label="Loan Closing Date">
              {editMode ? (
                <input
                  type="date"
                  className="form-input !py-1.5"
                  {...register('loanClosingDate')}
                />
              ) : (
                (() => {
                  const closing = vehicle.loanClosingDate || vehicle.documents?.loanClosing?.expiryDate;
                  if (!closing) return <span className="text-slate-500 italic">No loan active</span>;
                  const isClosed = new Date() > new Date(new Date(closing).setHours(23, 59, 59, 999));
                  return (
                    <div className="flex items-center gap-2">
                      <span>{formatDate(closing)}</span>
                      {isClosed ? (
                        <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700">
                          Closed (₹0 EMI)
                        </span>
                      ) : (
                        <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold bg-green-100 text-green-700">
                          Active Loan
                        </span>
                      )}
                    </div>
                  );
                })()
              )}
            </Field>
          </div>
          {editMode && (
            <div className="flex justify-end pt-3 border-t border-surface-700/50">
              <button type="submit" disabled={updateMutation.isPending || uploading || !isDirty} className="btn btn-primary">
                <FaSave /> {uploading ? 'Uploading…' : updateMutation.isPending ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          )}
        </form>
      )}

      {/* ════ TAB: Trips ════ */}
      {activeTab === 'trips' && (
        <div className="bg-surface-800 border border-surface-700/50 rounded-xl overflow-hidden">
          {trips.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500 uppercase tracking-wider bg-surface-700/50">
                      <th className="py-3 px-4 font-medium">Trip #</th>
                      <th className="py-3 px-4 font-medium">Route</th>
                      <th className="py-3 px-4 font-medium hidden md:table-cell">Date</th>
                      <th className="py-3 px-4 font-medium hidden sm:table-cell">Freight</th>
                      <th className="py-3 px-4 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-700/50">
                    {paginatedTrips.map((t) => (
                      <tr key={t._id} className="hover:bg-surface-700/30 transition-colors cursor-pointer" onClick={() => navigate(`/trips/${t._id}`)}>
                        <td className="py-3 px-4 font-mono text-brand font-semibold text-xs">{safe(t.tripNumber)?.split('-').pop() || safe(t.tripNumber) || '—'}</td>
                        <td className="py-3 px-4 text-surface-300 text-xs">{safe(t.origin?.city) || '—'} → {safe(t.destination?.city) || '—'}</td>
                        <td className="py-3 px-4 text-slate-500 text-xs hidden md:table-cell">{formatDate(t.scheduledDeparture)}</td>
                        <td className="py-3 px-4 text-surface-300 text-xs hidden sm:table-cell">{formatCurrency(t.freight?.amount)}</td>
                        <td className="py-3 px-4 text-right">
                          <span className={`badge ${getStatusBadgeClass(t.status)} text-xs`}>{formatStatus(t.status)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {trips.length > 0 && (
                <div className="p-4 border-t border-surface-700/50">
                  <Pagination
                    currentPage={tripPage}
                    totalPages={totalTripPages}
                    totalEntries={trips.length}
                    onPageChange={setTripPage}
                    entityLabel="trip(s)"
                  />
                </div>
              )}
            </>
          ) : (
            <div className="py-12 text-center text-slate-500 text-sm">No trips recorded for this vehicle.</div>
          )}
        </div>
      )}

      {/* ════ TAB: Average & Mileage Calculator ════ */}
      {activeTab === 'mileage' && (
        <div className="space-y-4">
          {/* Header Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-800 border border-surface-700/50 rounded-xl p-4 shadow-sm">
            <div>
              <h3 className="font-heading font-semibold text-surface-100 text-base flex items-center gap-2">
                <FaTachometerAlt className="text-brand" /> Truck Average &amp; Fuel Mileage Log
              </h3>
              <p className="text-surface-400 text-xs mt-0.5">
                Date-wise diesel consumption, distance travelled &amp; automated average calculation
              </p>
            </div>
          </div>

          {/* KPI Summary Cards (All 5 in one row on desktop) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {/* Latest Average — last 2 entries */}
            <div className="p-4 rounded-xl bg-surface-800 border border-surface-700/50 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-surface-400 mb-2">
                <span className="font-semibold uppercase tracking-wider">Latest Average</span>
                <FaTachometerAlt className="text-cyan-400" size={16} />
              </div>
              <div>
                <div className="text-2xl font-black font-mono text-cyan-400">
                  {latestAverage > 0 ? `${latestAverage}` : '0.00'}
                  <span className="text-xs font-normal text-cyan-300 ml-1">km/L</span>
                </div>
                <div className="text-[11px] text-surface-400 mt-1">
                  Based on last 2 entries
                </div>
              </div>
            </div>
            {/* Overall Average */}
            <div className="p-4 rounded-xl bg-surface-800 border border-surface-700/50 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-surface-400 mb-2">
                <span className="font-semibold uppercase tracking-wider">Overall Average</span>
                <FaTachometerAlt className="text-emerald-400" size={16} />
              </div>
              <div>
                <div className="text-2xl font-black font-mono text-emerald-400">
                  {mileageSummary.overallAverage > 0 ? `${mileageSummary.overallAverage}` : '0.00'}
                  <span className="text-xs font-normal text-emerald-300 ml-1">km/L</span>
                </div>
                <div className="text-[11px] text-surface-400 mt-1">
                  Lifetime average · {mileageSummary.totalEntries || 0} entries
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface-800 border border-surface-700/50 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-surface-400 mb-2">
                <span className="font-semibold uppercase tracking-wider">Total Distance</span>
                <FaRoute className="text-blue-400" size={16} />
              </div>
              <div>
                <div className="text-2xl font-black font-mono text-blue-400">
                  {Number(mileageSummary.totalKm || 0).toLocaleString('en-IN')}
                  <span className="text-xs font-normal text-blue-300 ml-1">km</span>
                </div>
                <div className="text-[11px] text-surface-400 mt-1">
                  Recorded across all logged entries
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface-800 border border-surface-700/50 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-surface-400 mb-2">
                <span className="font-semibold uppercase tracking-wider">Total Fuel Used</span>
                <FaGasPump className="text-amber-400" size={16} />
              </div>
              <div>
                <div className="text-2xl font-black font-mono text-amber-400">
                  {Number(mileageSummary.totalFuelLitres || 0).toLocaleString('en-IN')}
                  <span className="text-xs font-normal text-amber-300 ml-1">Litres</span>
                </div>
                <div className="text-[11px] text-surface-400 mt-1">
                  Diesel consumed
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface-800 border border-surface-700/50 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-surface-400 mb-2">
                <span className="font-semibold uppercase tracking-wider">Logged Entries</span>
                <FaCalculator className="text-purple-400" size={16} />
              </div>
              <div>
                <div className="text-2xl font-black font-mono text-purple-400">
                  {mileageSummary.totalEntries || 0}
                  <span className="text-xs font-normal text-purple-300 ml-1">records</span>
                </div>
                <div className="text-[11px] text-surface-400 mt-1 flex items-center justify-between">
                  <span>Best: {mileageSummary.highestAverage || 0} km/L</span>
                  <span>Min: {mileageSummary.lowestAverage || 0} km/L</span>
                </div>
              </div>
            </div>
          </div>

          {/* Date-wise Records Table */}
          <div className="rounded-xl border border-surface-700/50 bg-surface-800 overflow-hidden shadow-sm">
            {mileageLogs.length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-surface-700/50 bg-surface-900/60 text-surface-400 font-semibold uppercase tracking-wider text-[11px]">
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Odometer (km)</th>
                        <th className="py-3 px-4 text-right">Distance (km)</th>
                        <th className="py-3 px-4 text-right">Fuel (Litres)</th>
                        <th className="py-3 px-4 text-center">Calculated Average</th>
                        <th className="py-3 px-4 text-right">Rate / Cost</th>
                        <th className="py-3 px-4">Notes / Remarks</th>
                        {isAdminOrManager && <th className="py-3 px-4 text-center w-24">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-700/40">
                      {paginatedMileage.map((entry) => {
                        const avg = Number(entry.averageKmPerLitre) || (entry.fuelLitres > 0 ? Number((entry.kmTravelled / entry.fuelLitres).toFixed(2)) : 0);
                        const isOptimal = avg >= 4.0;
                        const isModerate = avg >= 3.0 && avg < 4.0;

                        return (
                          <tr key={entry._id} className="hover:bg-surface-700/20 transition-colors">
                            <td className="py-3 px-4 font-medium text-surface-100 whitespace-nowrap">
                              <span className="flex items-center gap-1.5">
                                <FaCalendarAlt size={11} className="text-surface-400" />
                                {formatDate(entry.date)}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                              {entry.startOdometer && entry.endOdometer ? (
                                <span className="flex items-center gap-1">
                                  <span className="text-surface-400">{Number(entry.startOdometer).toLocaleString('en-IN')}</span>
                                  <span className="text-surface-500">→</span>
                                  <span className="font-bold text-cyan-400">{Number(entry.endOdometer).toLocaleString('en-IN')}</span>
                                </span>
                              ) : entry.endOdometer ? (
                                <span className="font-bold text-cyan-400">{Number(entry.endOdometer).toLocaleString('en-IN')}</span>
                              ) : (
                                <span className="text-surface-500">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-blue-400">
                              {Number(entry.kmTravelled).toLocaleString('en-IN')} km
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-amber-400">
                              {Number(entry.fuelLitres).toLocaleString('en-IN')} L
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono font-bold border ${
                                  isOptimal
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                    : isModerate
                                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                    : 'bg-red-500/10 text-red-400 border-red-500/30'
                                }`}
                              >
                                {avg} km/L
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-surface-300">
                              {entry.totalCost ? `₹${Number(entry.totalCost).toLocaleString('en-IN')}` :
                               entry.costPerLitre ? `@ ₹${entry.costPerLitre}/L` : '—'}
                            </td>
                            <td className="py-3 px-4 text-surface-300 max-w-[200px] truncate">
                              {entry.notes || <span className="text-surface-500 italic">—</span>}
                            </td>
                            {isAdminOrManager && (
                              <td className="py-3 px-4 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditMileageModal(entry)}
                                    className="p-1.5 rounded hover:bg-surface-700 text-surface-400 hover:text-brand transition-colors"
                                    title="Edit entry"
                                  >
                                    <FaEdit size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMileage(entry._id || entry.id)}
                                    disabled={deleteMileageMutation.isPending}
                                    className="p-1.5 rounded hover:bg-red-500/10 text-surface-400 hover:text-red-400 transition-colors"
                                    title="Delete entry"
                                  >
                                    <FaTrashAlt size={12} />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {totalMileagePages > 1 && (
                  <div className="p-3 border-t border-surface-700/50 bg-surface-900/40">
                    <Pagination
                      currentPage={mileagePage}
                      totalPages={totalMileagePages}
                      totalEntries={mileageLogs.length}
                      onPageChange={setMileagePage}
                      entityLabel="mileage log(s)"
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="py-16 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-surface-700/50 flex items-center justify-center mx-auto text-surface-400">
                  <FaGasPump size={20} />
                </div>
                <div>
                  <h4 className="font-semibold text-surface-200 text-sm">No Mileage Entries Yet</h4>
                  <p className="text-xs text-surface-400 max-w-md mx-auto mt-1 leading-relaxed">
                    Fuel entries recorded under <strong className="text-amber-400">Finance → Expenses</strong> or <strong className="text-cyan-400">Finance → Ledger → Record Expense</strong> with vehicle and odometer readings will automatically compute distance and appear here.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════ TAB: Maintenance ════ */}
      {activeTab === 'maintenance' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-surface-800 border border-surface-700/50 rounded-xl p-4">
            <div>
              <h3 className="font-heading font-semibold text-surface-100 text-base flex items-center gap-2">
                <FaWrench className="text-brand" /> Maintenance History
              </h3>
              <p className="text-surface-400 text-xs mt-0.5">Track historical servicing details for this transport unit</p>
            </div>
            {isAdminOrManager && (
              <button
                type="button"
                onClick={() => setShowAddMaintModal(true)}
                className="px-3 py-1.5 bg-primary-600 hover:bg-primary-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-glow"
              >
                <FaPlus size={10} /> Log Maintenance
              </button>
            )}
          </div>

          <div className="bg-surface-800 border border-surface-700/50 rounded-xl overflow-hidden">
            {maintenance.length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-slate-500 uppercase tracking-wider bg-surface-700/50">
                        <th className="py-3 px-4 font-medium">Service Date</th>
                        <th className="py-3 px-4 font-medium">Maintenance Type</th>
                        <th className="py-3 px-4 font-medium hidden sm:table-cell">Next Due Date</th>
                        <th className="py-3 px-4 font-medium hidden md:table-cell">Remarks</th>
                        <th className="py-3 px-4 font-medium text-right">Attachment</th>
                        {isAdminOrManager && <th className="py-3 px-4 font-medium text-center w-12">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-700/50">
                      {paginatedMaint.map((m) => (
                        <tr key={m._id} className="hover:bg-surface-700/30 transition-colors">
                          <td className="py-3 px-4 text-surface-400 text-xs">{formatDate(m.serviceDate)}</td>
                          <td className="py-3 px-4">
                             <span className="badge badge-info text-xs">{m.maintenanceType}</span>
                          </td>
                          <td className="py-3 px-4 text-surface-300 text-xs hidden sm:table-cell">{formatDate(m.nextDueDate)}</td>
                          <td className="py-3 px-4 text-slate-400 text-xs hidden md:table-cell max-w-[200px] truncate">{m.remarks || '—'}</td>
                          <td className="py-3 px-4 text-right text-xs">
                            {m.attachment ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewUrl(getFullFileUrl(m.attachment));
                                  setPreviewTitle(`${vehicle.registrationNumber} - ${m.maintenanceType} Service Receipt`);
                                }}
                                className="text-brand hover:underline flex items-center justify-end gap-1"
                              >
                                <FaEye size={12} /> View File
                              </button>
                            ) : <span className="text-slate-500 italic">None</span>}
                          </td>
                          {isAdminOrManager && (
                            <td className="py-3 px-4 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteMaint(m._id)}
                                disabled={deleteMaintMutation.isPending}
                                className="p-1.5 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors flex items-center justify-center mx-auto"
                                title="Delete Record"
                              >
                                <FaTrashAlt size={12} />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {maintenance.length > 0 && (
                  <div className="p-4 border-t border-surface-700/50">
                    <Pagination
                      currentPage={maintPage}
                      totalPages={totalMaintPages}
                      totalEntries={maintenance.length}
                      onPageChange={setMaintPage}
                      entityLabel="record(s)"
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="py-16 text-center space-y-3">
                <FaWrench className="mx-auto text-slate-600 text-4xl" />
                <div>
                  <h4 className="text-sm font-semibold text-surface-200">No Service Logs Recorded</h4>
                  <p className="text-xs text-surface-500 max-w-xs mx-auto mt-1">There are no documented maintenance history records for this vehicle asset.</p>
                </div>
                {isAdminOrManager && (
                  <button
                    type="button"
                    onClick={() => setShowAddMaintModal(true)}
                    className="px-3 py-1.5 bg-primary-600 hover:bg-primary-500 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-glow"
                  >
                    <FaPlus size={10} /> Log First Service
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════ TAB: Documents ════ */}
      {activeTab === 'documents' && (
        <div className="space-y-4">
          <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {VEHICLE_DOCS_CONFIG.map((doc) => {
              const color = docColor(doc.expiry);
              const clr = DOC_COLORS[color];
              const remaining = daysUntil(doc.expiry);
              return (
                <div key={doc.key} className={`rounded-xl border p-4 ${clr.bg} ${clr.border}`}>
                  <div className="flex items-start justify-between mb-2">
                    <h4 className="font-heading font-semibold text-surface-100 text-sm">{doc.label}</h4>
                    {doc.hasExpiry && remaining !== null ? (
                      remaining > 0 ? (
                        <span className={`badge ${clr.badge} text-xs`}>
                          {remaining <= 30 ? <FaExclamationTriangle size={9} className="mr-1 inline" /> : <FaCheckCircle size={9} className="mr-1 inline" />}
                          {remaining}d remaining
                        </span>
                      ) : (
                        <span className="badge badge-danger text-xs">EXPIRED</span>
                      )
                    ) : (
                      doc.hasExpiry && <span className="badge badge-gray text-xs">No Expiry Date</span>
                    )}
                  </div>
                  {editMode ? (
                    <div className="space-y-2">
                      <input placeholder={doc.numberLabel} className="form-input !py-1.5 text-xs" {...register(doc.regNum)} defaultValue={doc.number || ''} />
                      {doc.extra && <input placeholder={doc.extra.label} className="form-input !py-1.5 text-xs" {...register(doc.extra.reg)} defaultValue={doc.extra.value || ''} />}
                      {doc.hasExpiry && <input type="date" className="form-input !py-1.5 text-xs" {...register(doc.regExp)} defaultValue={doc.expiry?.split('T')[0] || ''} />}
                      <div className="flex items-center gap-2 mt-2">
                        <label className="text-[10px] text-surface-400 font-semibold uppercase">Upload Attachment:</label>
                        <input type="file" accept=".pdf" onChange={handleDetailFileChange(doc.key)} className="text-xs text-surface-400" />
                      </div>
                      {detailFiles[doc.key] && (
                        <p className="text-[10px] text-brand font-medium">Selected: {detailFiles[doc.key].name}</p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3 text-xs">
                      <div>
                        <p className="text-surface-400 text-[10px] uppercase font-semibold">Document Number</p>
                        <p className="text-surface-100 font-medium">{doc.number || <span className="text-surface-500 italic">Not provided</span>}</p>
                      </div>
                      {doc.extra && (
                        <div>
                          <p className="text-surface-400 text-[10px] uppercase font-semibold">{doc.extra.label}</p>
                          <p className="text-surface-100 font-medium">{doc.extra.value || '—'}</p>
                        </div>
                      )}
                      {doc.hasExpiry && (
                        <div>
                          <p className="text-surface-400 text-[10px] uppercase font-semibold">Expiry Date</p>
                          <p className={`font-semibold ${clr.text}`}>
                            <FaCalendarAlt size={10} className="inline mr-1" />
                            {doc.expiry ? formatDate(doc.expiry) : 'No expiry date'}
                          </p>
                        </div>
                      )}
                      {/* View & Download Attachment */}
                      {doc.fileUrl ? (
                        <div className="flex items-center gap-3 pt-2 border-t border-slate-700/50">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewUrl(getFullFileUrl(doc.fileUrl));
                              setPreviewTitle(`${vehicle.registrationNumber} - ${doc.label}`);
                            }}
                            className="text-brand hover:underline font-semibold flex items-center gap-1.5"
                          >
                            <FaEye size={12} /> View PDF
                          </button>
                          <a href={getFullFileUrl(doc.fileUrl)} download={`${vehicle.registrationNumber}_${doc.key}.pdf`} className="text-green-500 hover:underline font-semibold flex items-center gap-1.5">
                            <FaDownload size={11} /> Download PDF
                          </a>
                        </div>
                      ) : (
                        <p className="text-[10px] text-surface-500 italic pt-1">No scanned copy uploaded</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </form>
          {editMode && (
            <div className="flex justify-end pt-3 border-t border-surface-700/50">
              <button onClick={handleSubmit(onSubmit)} disabled={updateMutation.isPending || uploading} className="btn btn-primary">
                <FaSave /> {uploading ? 'Uploading PDF…' : updateMutation.isPending ? 'Saving…' : 'Save Documents'}
              </button>
            </div>
          )}
        </div>
      )}
        </div>
      </div>

      {previewUrl && (
        <div className="w-full lg:w-[45%] sticky top-20 bg-surface-800 border border-surface-700/50 rounded-xl p-4 space-y-3 shadow-xl shrink-0">
          <div className="flex items-center justify-between pb-2 border-b border-surface-700/50">
            <h3 className="font-heading font-semibold text-surface-100 text-sm truncate max-w-[80%]">
              {previewTitle || 'Document Preview'}
            </h3>
            <div className="flex items-center gap-2">
              <a
                href={previewUrl}
                download
                className="p-1.5 text-surface-400 hover:text-green-500 transition-colors bg-surface-700/50 rounded hover:bg-surface-700 flex items-center justify-center"
                title="Download"
                target="_blank"
                rel="noreferrer"
              >
                <FaDownload size={12} />
              </a>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="p-1.5 text-surface-400 hover:text-red-500 transition-colors bg-surface-700/50 rounded hover:bg-surface-700 flex items-center justify-center"
                title="Close Preview"
              >
                <FaTimes size={12} />
              </button>
            </div>
          </div>
          <div className="h-[calc(100vh-200px)] min-h-[450px] w-full bg-slate-900 rounded-lg overflow-hidden relative border border-surface-700 flex items-center justify-center">
            {isImage ? (
              <img
                src={previewUrl}
                alt="Document Preview"
                className="max-w-full max-h-full object-contain animate-in fade-in zoom-in-95 duration-200"
              />
            ) : (
              <iframe
                src={previewUrl}
                className="w-full h-full border-0"
                title="Document Preview"
              />
            )}
          </div>
        </div>
      )}

      {/* Log Maintenance Modal */}
      {showAddMaintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-surface-800 border border-surface-700/60 rounded-xl shadow-xl w-full max-w-md overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-surface-700/50">
              <h3 className="text-base font-semibold text-surface-100 flex items-center gap-2">
                <FaWrench className="text-brand" /> Log Maintenance Record
              </h3>
              <button type="button" onClick={() => setShowAddMaintModal(false)} className="text-surface-400 hover:text-surface-200 font-bold">✕</button>
            </div>
            <form onSubmit={handleCreateMaint} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-surface-400 font-semibold mb-1">Vehicle</label>
                <input
                  type="text"
                  disabled
                  value={vehicle.registrationNumber}
                  className="form-input bg-surface-900 border border-surface-700/60 text-surface-400 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-surface-400 font-semibold mb-1">Maintenance Type *</label>
                <select
                  value={maintType}
                  onChange={(e) => setMaintType(e.target.value)}
                  required
                  className="form-select bg-surface-900 border border-surface-700/60 text-surface-100"
                >
                  <option value="Engine Oil">Engine Oil</option>
                  <option value="Wheel Service">Wheel Service</option>
                  <option value="Oil Filter">Oil Filter</option>
                  <option value="Diesel Filter">Diesel Filter</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-surface-400 font-semibold mb-1">Service Date *</label>
                  <input
                    type="date"
                    value={maintServiceDate}
                    onChange={(e) => setMaintServiceDate(e.target.value)}
                    required
                    className="form-input bg-surface-900 border border-surface-700/60 text-surface-100"
                  />
                </div>
                <div>
                  <label className="block text-surface-400 font-semibold mb-1">Next Due Date *</label>
                  <input
                    type="date"
                    value={maintNextDueDate}
                    onChange={(e) => setMaintNextDueDate(e.target.value)}
                    required
                    className="form-input bg-surface-900 border border-surface-700/60 text-surface-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-surface-400 font-semibold mb-1">Remarks</label>
                <textarea
                  rows={2}
                  placeholder="Service description, vendor info, parts details..."
                  value={maintRemarks}
                  onChange={(e) => setMaintRemarks(e.target.value)}
                  className="form-textarea bg-surface-900 border border-surface-700/60 text-surface-100 resize-none"
                />
              </div>

              <div>
                <label className="block text-surface-400 font-semibold mb-1">Attachment (PDF)</label>
                <label className="flex items-center gap-2 p-3 bg-surface-900 border border-surface-700/60 border-dashed rounded-lg cursor-pointer hover:bg-surface-800 transition-colors justify-center text-surface-400">
                  <FaUpload />
                  <span>{maintAttachmentFile ? maintAttachmentFile.name : 'Upload PDF receipt'}</span>
                  <input type="file" accept=".pdf" onChange={handleMaintFileChange} className="hidden" />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-surface-700/50">
                <button
                  type="button"
                  onClick={() => setShowAddMaintModal(false)}
                  className="px-4 py-2 bg-surface-700 hover:bg-surface-600 text-surface-200 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={maintUploading || createMaintMutation.isPending}
                  className="px-4 py-2 bg-gradient-to-r from-brand to-brand-light text-white rounded-lg font-semibold shadow-glow hover:opacity-95 disabled:opacity-60"
                >
                  {maintUploading ? 'Uploading Receipt…' : 'Record Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ════ Truck Mileage Calculator / Entry Modal ════ */}
      {showMileageModal && (() => {
        const liveKm = Number(mileageFormKm);
        const liveFuel = Number(mileageFormFuel);
        const liveAverage = (liveKm > 0 && liveFuel > 0) ? (liveKm / liveFuel).toFixed(2) : null;
        const liveRate = Number(mileageFormCost);
        const liveCost = (liveFuel > 0 && liveRate > 0) ? (liveFuel * liveRate).toFixed(2) : null;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4 animate-in fade-in">
            <div className="bg-surface-800 border border-surface-700/60 rounded-xl shadow-xl w-full max-w-md overflow-hidden" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-5 py-4 border-b border-surface-700/50">
                <h3 className="text-base font-semibold text-surface-100 flex items-center gap-2">
                  <FaCalculator className="text-brand" />
                  {editingMileage ? 'Edit Mileage Entry' : 'Calculate & Log Mileage'}
                </h3>
                <button type="button" onClick={() => setShowMileageModal(false)} className="text-surface-400 hover:text-surface-200 font-bold">✕</button>
              </div>

              <form onSubmit={handleSaveMileage} className="p-5 space-y-4 text-xs">
                <div>
                  <label className="block text-surface-400 font-semibold mb-1">Vehicle</label>
                  <input
                    type="text"
                    disabled
                    value={vehicle?.registrationNumber || '—'}
                    className="form-input bg-surface-900 border border-surface-700/60 text-surface-400 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-surface-400 font-semibold mb-1">Entry Date *</label>
                  <input
                    type="date"
                    value={mileageFormDate}
                    onChange={(e) => setMileageFormDate(e.target.value)}
                    required
                    className="form-input bg-surface-900 border border-surface-700/60 text-surface-100"
                  />
                </div>

                {/* Odometer Meter Reading inputs */}
                <div className="p-3 rounded-lg bg-surface-900/90 border border-surface-700/60 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-cyan-400">
                    <span className="flex items-center gap-1.5">
                      <FaTachometerAlt size={12} /> Truck Dashboard Odometer (km)
                    </span>
                    <span className="text-[10px] text-surface-400 font-normal">Meter reading</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] text-surface-300 font-medium mb-1">Previous Odometer</label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        placeholder="e.g. 145200"
                        value={mileageFormStartOdo}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMileageFormStartOdo(val);
                          if (mileageFormEndOdo && val && Number(mileageFormEndOdo) >= Number(val)) {
                            setMileageFormKm(String(Number(mileageFormEndOdo) - Number(val)));
                          }
                        }}
                        className="form-input bg-surface-950 border border-surface-700/60 text-surface-100 font-mono text-xs"
                      />
                      <span className="text-[10px] text-surface-500 mt-0.5 block">Last recorded meter</span>
                    </div>
                    <div>
                      <label className="block text-[11px] text-surface-300 font-medium mb-1">Current Odometer *</label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        placeholder="e.g. 145550"
                        value={mileageFormEndOdo}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMileageFormEndOdo(val);
                          if (val && mileageFormStartOdo && Number(val) >= Number(mileageFormStartOdo)) {
                            setMileageFormKm(String(Number(val) - Number(mileageFormStartOdo)));
                          }
                        }}
                        className="form-input bg-surface-950 border border-cyan-500/40 text-cyan-300 font-mono text-xs focus:border-cyan-400"
                      />
                      <span className="text-[10px] text-surface-500 mt-0.5 block">Present meter reading</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-surface-400 font-semibold mb-1">Distance (km) *</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      placeholder="e.g. 350"
                      value={mileageFormKm}
                      onChange={(e) => setMileageFormKm(e.target.value)}
                      required
                      className="form-input bg-surface-900 border border-surface-700/60 text-surface-100 font-mono"
                    />
                    <span className="text-[10px] text-surface-500 mt-0.5 block">Auto = Current − Previous</span>
                  </div>
                  <div>
                    <label className="block text-surface-400 font-semibold mb-1">Diesel Consumed (L) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="e.g. 70"
                      value={mileageFormFuel}
                      onChange={(e) => setMileageFormFuel(e.target.value)}
                      required
                      className="form-input bg-surface-900 border border-surface-700/60 text-surface-100 font-mono"
                    />
                    <span className="text-[10px] text-surface-500 mt-0.5 block">Litres filled</span>
                  </div>
                </div>

                {/* Live Automated Calculation Display */}
                {liveAverage ? (
                  <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/30 flex items-center justify-between animate-in fade-in">
                    <div>
                      <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block">
                        ⚡ Automatic Average Result
                      </span>
                      <div className="text-2xl font-black font-mono text-emerald-300 flex items-baseline gap-1 mt-0.5">
                        {liveAverage}
                        <span className="text-xs font-semibold text-emerald-400">km/L</span>
                      </div>
                      <span className="text-[10px] text-surface-400">
                        {liveKm} km ÷ {liveFuel} Litres
                      </span>
                    </div>
                    {liveCost && (
                      <div className="text-right">
                        <span className="text-[10px] font-bold text-surface-400 uppercase tracking-wider block">
                          Total Fuel Cost
                        </span>
                        <span className="text-sm font-bold text-amber-400 font-mono">
                          ₹{Number(liveCost).toLocaleString('en-IN')}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-surface-900/80 border border-surface-700/40 text-[11px] text-surface-400 flex items-center gap-2">
                    <FaCalculator className="text-brand shrink-0" size={13} />
                    <span>Enter distance in km and diesel in litres to view automatic average calculation.</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="block text-surface-400 font-semibold mb-1">Fuel Rate per Litre (₹ optional)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="e.g. 92.50"
                      value={mileageFormCost}
                      onChange={(e) => setMileageFormCost(e.target.value)}
                      className="form-input bg-surface-900 border border-surface-700/60 text-surface-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-surface-400 font-semibold mb-1">Notes / Route Information</label>
                    <textarea
                      rows={2}
                      placeholder="e.g. Trip from Dumad Plant to Vadodara Agency"
                      value={mileageFormNotes}
                      onChange={(e) => setMileageFormNotes(e.target.value)}
                      className="form-input bg-surface-900 border border-surface-700/60 text-surface-100 resize-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-surface-700/50">
                  <button
                    type="button"
                    onClick={() => setShowMileageModal(false)}
                    className="px-4 py-2 bg-surface-700 hover:bg-surface-600 text-surface-200 rounded-lg font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={createMileageMutation.isPending || updateMileageMutation.isPending}
                    className="px-4 py-2 bg-gradient-to-r from-brand to-brand-light text-white rounded-lg font-semibold shadow-glow hover:opacity-95 disabled:opacity-60"
                  >
                    {(createMileageMutation.isPending || updateMileageMutation.isPending)
                      ? 'Saving…'
                      : (editingMileage ? 'Update Entry' : 'Save Entry')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Hidden Container for Fleet Average & Mileage PDF Export */}
      <div style={{ position: 'absolute', left: '-9999px', top: '-9999px' }}>
        <div ref={pdfPrintRef} style={{ width: '1080px', padding: '24px', backgroundColor: '#ffffff', color: '#0f172a', fontFamily: 'Arial, sans-serif' }}>
          {/* Header */}
          <div style={{ borderBottom: '2px solid #0284c7', paddingBottom: '12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#0f172a', letterSpacing: '0.5px' }}>J.B. ROADLINES</h1>
              <p style={{ margin: '3px 0 0 0', fontSize: '11px', color: '#64748b' }}>Transport Contractors &amp; Fleet Operations Management</p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 'bold', color: '#0284c7', textTransform: 'uppercase' }}>Fleet Average &amp; Mileage Report</h2>
              <p style={{ margin: '3px 0 0 0', fontSize: '10px', color: '#64748b' }}>
                Generated: {new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}
              </p>
              <p style={{ margin: '1px 0 0 0', fontSize: '10px', color: '#64748b' }}>
                Total Fleet Vehicles: {fleetVehicles.length}
              </p>
            </div>
          </div>

          {/* Table */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '2px solid #cbd5e1' }}>
                <th style={{ padding: '7px 8px', textAlign: 'center', width: '32px' }}>#</th>
                <th style={{ padding: '7px 8px', textAlign: 'left' }}>Vehicle No.</th>
                <th style={{ padding: '7px 8px', textAlign: 'left' }}>Type &amp; Model</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>Latest Odometer</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>Total Distance</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>Total Fuel (L)</th>
                <th style={{ padding: '7px 8px', textAlign: 'center', backgroundColor: '#e0f2fe' }}>Latest Avg (km/L)</th>
                <th style={{ padding: '7px 8px', textAlign: 'center', backgroundColor: '#dcfce7' }}>Overall Avg (km/L)</th>
                <th style={{ padding: '7px 8px', textAlign: 'center' }}>Entries</th>
              </tr>
            </thead>
            <tbody>
              {fleetVehicles.map((v, idx) => (
                <tr key={v.vehicleId || idx} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                  <td style={{ padding: '6px 8px', textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                  <td style={{ padding: '6px 8px', fontWeight: 'bold', fontFamily: 'monospace', color: '#0f172a' }}>{v.registrationNumber}</td>
                  <td style={{ padding: '6px 8px', color: '#334155' }}>{v.make} {v.model} ({v.vehicleType})</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontFamily: 'monospace' }}>
                    {v.latestOdometer ? `${Number(v.latestOdometer).toLocaleString('en-IN')} km` : '—'}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600' }}>
                    {v.totalKm > 0 ? `${Number(v.totalKm).toLocaleString('en-IN')} km` : '—'}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontFamily: 'monospace' }}>
                    {v.totalFuelLitres > 0 ? `${Number(v.totalFuelLitres).toLocaleString('en-IN')} L` : '—'}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 'bold', fontFamily: 'monospace', color: '#0284c7', backgroundColor: '#f0f9ff' }}>
                    {v.latestAverage > 0 ? `${v.latestAverage} km/L` : '0.00'}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 'bold', fontFamily: 'monospace', color: '#16a34a', backgroundColor: '#f0fdf4' }}>
                    {v.overallAverage > 0 ? `${v.overallAverage} km/L` : '0.00'}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'center', color: '#64748b' }}>{v.totalEntries}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {(() => {
                const totalDist = fleetVehicles.reduce((s, x) => s + (Number(x.totalKm) || 0), 0);
                const totalFuel = fleetVehicles.reduce((s, x) => s + (Number(x.totalFuelLitres) || 0), 0);
                const fleetAvg = totalFuel > 0 ? (totalDist / totalFuel).toFixed(2) : '0.00';
                return (
                  <tr style={{ backgroundColor: '#f1f5f9', fontWeight: 'bold', borderTop: '2px solid #94a3b8' }}>
                    <td colSpan={4} style={{ padding: '8px', textAlign: 'right' }}>FLEET TOTALS:</td>
                    <td style={{ padding: '8px', textAlign: 'right', fontFamily: 'monospace' }}>{totalDist.toLocaleString('en-IN')} km</td>
                    <td style={{ padding: '8px', textAlign: 'right', fontFamily: 'monospace' }}>{totalFuel.toLocaleString('en-IN')} L</td>
                    <td colSpan={2} style={{ padding: '8px', textAlign: 'center', fontFamily: 'monospace', color: '#16a34a' }}>
                      Fleet Average: {fleetAvg} km/L
                    </td>
                    <td style={{ padding: '8px', textAlign: 'center' }}>
                      {fleetVehicles.reduce((s, x) => s + (x.totalEntries || 0), 0)}
                    </td>
                  </tr>
                );
              })()}
            </tfoot>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={handleDelete}
        title="Retire Vehicle"
        message={`Are you sure you want to retire vehicle ${vehicle?.registrationNumber}? This will mark the vehicle as inactive and remove it from active listings.`}
        confirmLabel="Retire"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}

function Field({ label, value, children, mono }) {
  return (
    <div className="flex flex-col gap-1 p-3 rounded-lg bg-surface-800/60 border border-surface-700/40">
      <span className="text-xs text-surface-400 uppercase tracking-wider font-semibold">{label}</span>
      <span className={`text-sm text-surface-100 ${mono ? 'font-mono font-semibold' : ''}`}>
        {children || value || <span className="text-surface-400 italic">—</span>}
      </span>
    </div>
  );
}
