import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  useDriver, useUpdateDriver, useDeleteDriver,
  useDriverTrips, useDriverLedger, useCreateDriverLedgerEntry,
  useDriverSettlements, useCalculateDriverSettlement, usePostDriverSettlement,
  usePlants,
} from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { useForm } from 'react-hook-form';
import { formatCurrency, formatDate, formatStatus, getStatusBadgeClass, daysUntil, isExpired, safe, getFullFileUrl } from '@utils';
import {
  ArrowLeft, Save, User, Phone, Mail, Calendar, IdCard, Truck,
  IndianRupee, TrendingUp, FileText, Star, AlertTriangle, Trash2,
  Eye, Clock, MapPin, CreditCard, Building, Plus, ArrowUpRight, ArrowDownRight, CheckCircle, X, DollarSign, Download, Upload,
  Edit2,
} from 'lucide-react';
import ConfirmModal from '@components/shared/ConfirmModal';
import ExpiryBadge from '@components/alerts/ExpiryBadge';
import DriverAvatar from '@components/shared/DriverAvatar';
import Pagination from '@components/shared/Pagination';
import toast from 'react-hot-toast';
import { uploadAPI } from '@api';

const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

const YEARS = [2024, 2025, 2026, 2027];

const TABS = [
  { key: 'profile',     label: 'Profile',          icon: User },
  { key: 'documents',   label: 'Documents',        icon: IdCard },
  { key: 'vehicle',     label: 'Assigned Vehicle',  icon: Truck },
  { key: 'trips',       label: 'Trip History',      icon: MapPin },
  { key: 'ledger',      label: 'Driver Ledger',     icon: FileText },
  { key: 'settlements', label: 'Salary Settlements', icon: IndianRupee },
];

function docColor(date) {
  if (!date) return 'gray';
  const d = daysUntil(date);
  if (d === null || d <= 30) return 'red';
  return 'green';
}

const DOC_COLORS = {
  green: { bg: 'bg-green-500/10', border: 'border-green-500/30', text: 'text-green-400', badge: 'badge-success' },
  amber: { bg: 'bg-amber-500/10', border: 'border-amber-500/30', text: 'text-amber-400', badge: 'badge-warning' },
  red:   { bg: 'bg-red-500/10',   border: 'border-red-500/30',   text: 'text-red-400',   badge: 'badge-danger' },
  gray:  { bg: 'bg-slate-500/10', border: 'border-slate-600', text: 'text-slate-500', badge: 'badge-gray' },
};

function toInputDate(val) {
  if (!val) return '';
  if (typeof val === 'string') {
    if (val.includes('T')) return val.split('T')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  }
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return '';
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch {
    return '';
  }
}

export default function DriverDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryTab = searchParams.get('tab');

  const { data: driver, isLoading, isError, refetch } = useDriver(id);
  const { data: plantsResp } = usePlants();
  const plantsList = plantsResp?.data || [];
  const updateMutation = useUpdateDriver(id);
  const deleteMutation = useDeleteDriver();

  const [activeTab, setActiveTab] = useState(queryTab || 'profile');
  const [editDocsMode, setEditDocsMode] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [detailFiles, setDetailFiles] = useState({});
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const handleDetailFileChange = (key) => (e) => {
    const file = e.target.files?.[0];
    if (file) setDetailFiles((prev) => ({ ...prev, [key]: file }));
  };

  // Sync state with URL search params
  useEffect(() => {
    if (queryTab && queryTab !== activeTab) {
      setActiveTab(queryTab);
    }
  }, [queryTab]);

  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    setSearchParams({ tab: tabKey });
  };

  // Trip tab
  const [tripStatus, setTripStatus] = useState('');
  const [tripPage, setTripPage] = useState(1);
  const { data: tripsData } = useDriverTrips(
    id,
    { status: tripStatus || undefined },
    { enabled: !!id && activeTab === 'trips' }
  );
  const trips = tripsData?.data || [];
  const totalTripPages = Math.ceil(trips.length / 15) || 1;
  const paginatedTrips = trips.slice((tripPage - 1) * 15, tripPage * 15);

  // Ledger tab
  const [ledgerFrom, setLedgerFrom] = useState('');
  const [ledgerTo, setLedgerTo] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);
  const [showLedgerModal, setShowLedgerModal] = useState(false);
  const [manualEntryType, setManualEntryType] = useState('advance');
  const [manualAmount, setManualAmount] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [manualDate, setManualDate] = useState(new Date().toISOString().split('T')[0]);

  const { data: ledgerResponse, isLoading: ledgerLoading, refetch: refetchLedger } = useDriverLedger(
    id,
    { from: ledgerFrom || undefined, to: ledgerTo || undefined },
    { enabled: !!id }
  );
  const ledgerData = ledgerResponse?.data || [];
  const ledgerDriverSummary = ledgerResponse?.driver || null;
  const totalLedgerPages = Math.ceil(ledgerData.length / 15) || 1;
  const paginatedLedger = ledgerData.slice((ledgerPage - 1) * 15, ledgerPage * 15);

  const createLedgerMutation = useCreateDriverLedgerEntry(id);

  // Settlements tab
  const [settleMonth, setSettleMonth] = useState(new Date().getMonth() + 1);
  const [settleYear, setSettleYear] = useState(new Date().getFullYear());
  const [monthlyAdvanceInput, setMonthlyAdvanceInput] = useState(0);
  const [incentiveInput, setIncentiveInput] = useState(0);
  const [loadingInput, setLoadingInput] = useState(0);
  const [unloadingInput, setUnloadingInput] = useState(0);
  const [kharchiInput, setKharchiInput] = useState(0);
  const [advancesInput, setAdvancesInput] = useState(0);
  const [otherExpensesInput, setOtherExpensesInput] = useState(0);
  const [settleRemarks, setSettleRemarks] = useState('');

  const { data: settlementsResponse, isLoading: settlementsLoading, refetch: refetchSettlements } = useDriverSettlements(
    id,
    { enabled: !!id && activeTab === 'settlements' }
  );
  const settlements = settlementsResponse?.data || [];

  const { data: calculatedDraft, isLoading: calculationLoading, refetch: refetchCalculation } = useCalculateDriverSettlement(
    id,
    { month: settleMonth, year: settleYear },
    { enabled: !!id && activeTab === 'settlements' }
  );

  // Sync inputs when calculatedDraft is loaded or changed
  useEffect(() => {
    if (calculatedDraft) {
      setMonthlyAdvanceInput(calculatedDraft.monthlyAdvance || 0);
      setIncentiveInput(calculatedDraft.incentive || 0);
      setLoadingInput(calculatedDraft.loadingCharges || 0);
      setUnloadingInput(calculatedDraft.unloadingCharges || 0);
      setKharchiInput(calculatedDraft.kharchi || 0);
      setAdvancesInput(calculatedDraft.advances || 0);
      setOtherExpensesInput(calculatedDraft.otherExpenses || 0);
    } else {
      setMonthlyAdvanceInput(0);
      setIncentiveInput(0);
      setLoadingInput(0);
      setUnloadingInput(0);
      setKharchiInput(0);
      setAdvancesInput(0);
      setOtherExpensesInput(0);
    }
  }, [calculatedDraft]);

  const postSettlementMutation = usePostDriverSettlement(id);

  const isAdmin = ['admin', 'superadmin', 'manager'].includes(user?.role);
  const canEdit = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);

  const {
    register, handleSubmit, reset, formState: { errors },
  } = useForm();

  useEffect(() => {
    if (driver) {
      const isSanand = !driver.assignedPlant || 
                       String(driver.assignedPlant).toLowerCase().includes('sanand') ||
                       (driver.currentVehicle && String(driver.currentVehicle.plant).toLowerCase().includes('sanand'));
      const hasExplicitBase = driver.salary?.base !== undefined && driver.salary?.base !== null;
      const defaultBase = hasExplicitBase ? driver.salary.base : (isSanand ? 20000 : 0);
      const hasExplicitDA = driver.salary?.dailyAllowance !== undefined && driver.salary?.dailyAllowance !== null;
      const hasExplicitPerDay = driver.salary?.perDay !== undefined && driver.salary?.perDay !== null;
      const defaultPerDay = hasExplicitDA
        ? driver.salary.dailyAllowance
        : (hasExplicitPerDay ? driver.salary.perDay : (isSanand ? 100 : 0));

      reset({
        name: driver?.name || '',
        assignedPlant: driver?.assignedPlant || driver?.currentVehicle?.currentLocation || driver?.currentVehicle?.plant || '',
        phone: driver?.phone || '',
        alternatePhone: driver?.alternatePhone || '',
        email: driver?.email || '',
        dateOfBirth: toInputDate(driver?.dateOfBirth),
        addressStreet: driver?.address?.street || '',
        addressCity: driver?.address?.city || '',
        addressState: driver?.address?.state || '',
        addressPincode: driver?.address?.pincode || '',
        licenseNumber: driver?.licenseNumber || '',
        licenseType: driver?.licenseType || '',
        licenseExpiryDate: toInputDate(driver?.licenseExpiryDate),
        employmentType: driver?.employmentType || '',
        status: driver?.status || '',
        salaryBase: defaultBase,
        monthlyAdvance: driver?.monthlyAdvance || 0,
        salaryPerDay: defaultPerDay,
        salaryPerTrip: driver?.salary?.perTrip || 0,
        bankAccountNumber: driver?.bankDetails?.accountNumber || '',
        bankIfsc: driver?.bankDetails?.ifscCode || '',
        bankName: driver?.bankDetails?.bankName || '',
        bankHolder: driver?.bankDetails?.accountHolderName || '',
        aadhaarNumber: driver?.documents?.aadhar?.number || '',
        aadhaarIssueDate: toInputDate(driver?.documents?.aadhar?.issueDate),
        aadhaarExpiryDate: toInputDate(driver?.documents?.aadhar?.expiryDate),
        trainingCardNumber: driver?.documents?.trainingCard?.number || '',
        trainingCardIssueDate: toInputDate(driver?.documents?.trainingCard?.issueDate),
        trainingCardExpiryDate: toInputDate(driver?.documents?.trainingCard?.expiryDate),
        drivingLicenseNumber: driver?.documents?.drivingLicense?.number || driver?.licenseNumber || '',
        drivingLicenseIssueDate: toInputDate(driver?.documents?.drivingLicense?.issueDate),
        drivingLicenseExpiryDate: toInputDate(driver?.documents?.drivingLicense?.expiryDate || driver?.licenseExpiryDate),
        hzghFormNumber: driver?.documents?.hzghForm?.number || '',
        hzghFormIssueDate: toInputDate(driver?.documents?.hzghForm?.issueDate),
        hzghFormExpiryDate: toInputDate(driver?.documents?.hzghForm?.expiryDate),
        gFormNumber: driver?.documents?.gForm?.number || '',
        gFormIssueDate: toInputDate(driver?.documents?.gForm?.issueDate),
        gFormExpiryDate: toInputDate(driver?.documents?.gForm?.expiryDate),
        policeVerificationNumber: driver?.documents?.policeVerification?.number || '',
        policeVerificationIssueDate: toInputDate(driver?.documents?.policeVerification?.issueDate),
        policeVerificationExpiryDate: toInputDate(driver?.documents?.policeVerification?.expiryDate),
        eGroupIdPassNumber: driver?.documents?.eGroupIdPass?.number || '',
        eGroupIdPassIssueDate: toInputDate(driver?.documents?.eGroupIdPass?.issueDate),
        eGroupIdPassExpiryDate: toInputDate(driver?.documents?.eGroupIdPass?.expiryDate),
        panNumber: driver?.documents?.pan?.number || '',
        notes: driver?.notes || '',
      });
    }
  }, [driver, reset]);

  if (isLoading) return (
    <div className="flex items-center justify-center py-20">
      <div className="loader-spinner animate-spin rounded-full h-8 w-8 border-t-2 border-brand" />
    </div>
  );

  if (isError || !driver) return (
    <div className="card py-16 text-center">
      <AlertTriangle size={48} className="mx-auto text-red-400 mb-4" />
      <h3 className="text-lg font-semibold text-slate-600 mb-1">Driver Not Found</h3>
      <p className="text-sm text-slate-400 mb-4">The requested driver record does not exist.</p>
      <button onClick={() => navigate('/drivers')} className="btn btn-secondary btn-sm">
        Back to Drivers
      </button>
    </div>
  );

  const onSubmit = async (data) => {
    if (!canEdit) { toast.error('Unauthorized'); return; }
    setUploading(true);
    const docUrls = {};
    for (const [key, file] of Object.entries(detailFiles)) {
      try {
        const { data: uploadRes } = await uploadAPI.single(`drivers/${key}`, file);
        docUrls[key] = uploadRes.data?.fileUrl || uploadRes.data?.url || uploadRes.data?.path || '';
      } catch (err) {
        toast.error(`Failed to upload ${key} document.`);
      }
    }
    setUploading(false);

    const payload = activeTab === 'documents' ? {
      name: driver.name,
      assignedPlant: driver.assignedPlant,
      phone: driver.phone,
      alternatePhone: driver.alternatePhone || undefined,
      email: driver.email || undefined,
      dateOfBirth: driver.dateOfBirth || undefined,
      address: driver.address,
      licenseNumber: data.drivingLicenseNumber || driver.licenseNumber,
      licenseType: driver.licenseType,
      licenseExpiryDate: data.drivingLicenseExpiryDate || driver.licenseExpiryDate,
      employmentType: driver.employmentType,
      status: driver.status,
      salary: driver.salary,
      monthlyAdvance: driver.monthlyAdvance,
      bankDetails: driver.bankDetails,
      notes: driver.notes,
      documents: {
        aadhar: {
          number: data.aadhaarNumber !== undefined ? data.aadhaarNumber : driver.documents?.aadhar?.number,
          issueDate: data.aadhaarIssueDate !== undefined ? (data.aadhaarIssueDate || undefined) : driver.documents?.aadhar?.issueDate,
          expiryDate: data.aadhaarExpiryDate !== undefined ? (data.aadhaarExpiryDate || undefined) : driver.documents?.aadhar?.expiryDate,
          fileUrl: docUrls.aadhar || driver.documents?.aadhar?.fileUrl,
        },
        trainingCard: {
          number: data.trainingCardNumber !== undefined ? data.trainingCardNumber : driver.documents?.trainingCard?.number,
          issueDate: data.trainingCardIssueDate !== undefined ? (data.trainingCardIssueDate || undefined) : driver.documents?.trainingCard?.issueDate,
          expiryDate: data.trainingCardExpiryDate !== undefined ? (data.trainingCardExpiryDate || undefined) : driver.documents?.trainingCard?.expiryDate,
          fileUrl: docUrls.trainingCard || driver.documents?.trainingCard?.fileUrl,
        },
        drivingLicense: {
          number: data.drivingLicenseNumber !== undefined ? data.drivingLicenseNumber : (driver.documents?.drivingLicense?.number || driver.licenseNumber),
          issueDate: data.drivingLicenseIssueDate !== undefined ? (data.drivingLicenseIssueDate || undefined) : driver.documents?.drivingLicense?.issueDate,
          expiryDate: data.drivingLicenseExpiryDate !== undefined ? (data.drivingLicenseExpiryDate || driver.licenseExpiryDate) : (driver.documents?.drivingLicense?.expiryDate || driver.licenseExpiryDate),
          fileUrl: docUrls.drivingLicense || driver.documents?.drivingLicense?.fileUrl,
        },
        hzghForm: {
          number: data.hzghFormNumber !== undefined ? data.hzghFormNumber : driver.documents?.hzghForm?.number,
          issueDate: data.hzghFormIssueDate !== undefined ? (data.hzghFormIssueDate || undefined) : driver.documents?.hzghForm?.issueDate,
          expiryDate: data.hzghFormExpiryDate !== undefined ? (data.hzghFormExpiryDate || undefined) : driver.documents?.hzghForm?.expiryDate,
          fileUrl: docUrls.hzghForm || driver.documents?.hzghForm?.fileUrl,
        },
        gForm: {
          number: data.gFormNumber !== undefined ? data.gFormNumber : driver.documents?.gForm?.number,
          issueDate: data.gFormIssueDate !== undefined ? (data.gFormIssueDate || undefined) : driver.documents?.gForm?.issueDate,
          expiryDate: data.gFormExpiryDate !== undefined ? (data.gFormExpiryDate || undefined) : driver.documents?.gForm?.expiryDate,
          fileUrl: docUrls.gForm || driver.documents?.gForm?.fileUrl,
        },
        policeVerification: {
          number: data.policeVerificationNumber !== undefined ? data.policeVerificationNumber : driver.documents?.policeVerification?.number,
          issueDate: data.policeVerificationIssueDate !== undefined ? (data.policeVerificationIssueDate || undefined) : driver.documents?.policeVerification?.issueDate,
          expiryDate: data.policeVerificationExpiryDate !== undefined ? (data.policeVerificationExpiryDate || undefined) : driver.documents?.policeVerification?.expiryDate,
          fileUrl: docUrls.policeVerification || driver.documents?.policeVerification?.fileUrl,
        },
        driverPhoto: {
          fileUrl: docUrls.driverPhoto || driver.documents?.driverPhoto?.fileUrl,
        },
        driverSignature: {
          fileUrl: docUrls.driverSignature || driver.documents?.driverSignature?.fileUrl,
        },
        eGroupIdPass: {
          number: data.eGroupIdPassNumber !== undefined ? data.eGroupIdPassNumber : driver.documents?.eGroupIdPass?.number,
          issueDate: data.eGroupIdPassIssueDate !== undefined ? (data.eGroupIdPassIssueDate || undefined) : driver.documents?.eGroupIdPass?.issueDate,
          expiryDate: data.eGroupIdPassExpiryDate !== undefined ? (data.eGroupIdPassExpiryDate || undefined) : driver.documents?.eGroupIdPass?.expiryDate,
          fileUrl: docUrls.eGroupIdPass || driver.documents?.eGroupIdPass?.fileUrl,
        },
        pan: {
          number: data.panNumber !== undefined ? data.panNumber : (driver.documents?.pan?.number || ''),
          fileUrl: docUrls.pan || driver.documents?.pan?.fileUrl,
        },
      },
      photo: docUrls.driverPhoto || driver.photo || driver.documents?.driverPhoto?.fileUrl || undefined,
    } : {
      name: data.name,
      assignedPlant: data.assignedPlant || driver.assignedPlant,
      phone: data.phone,
      alternatePhone: data.alternatePhone || undefined,
      email: data.email || undefined,
      dateOfBirth: data.dateOfBirth || undefined,
      address: driver.address,
      licenseNumber: data.licenseNumber || driver.licenseNumber,
      licenseType: data.licenseType || driver.licenseType,
      licenseExpiryDate: data.licenseExpiryDate || driver.licenseExpiryDate,
      employmentType: driver.employmentType,
      status: data.status,
      salary: {
        ...driver.salary,
        base: data.salaryBase !== undefined ? Number(data.salaryBase) : (driver.salary?.base || 0),
        dailyAllowance: data.salaryPerDay !== undefined ? Number(data.salaryPerDay) : (driver.salary?.dailyAllowance || 0),
        perTrip: data.salaryPerTrip !== undefined ? Number(data.salaryPerTrip) : (driver.salary?.perTrip || 0),
        perDay: data.salaryPerDay !== undefined ? Number(data.salaryPerDay) : (driver.salary?.perDay || 0),
      },
      monthlyAdvance: data.monthlyAdvance !== undefined ? Number(data.monthlyAdvance) : (driver.monthlyAdvance || 0),
      bankDetails: {
        ...driver.bankDetails,
        accountNumber: data.bankAccountNumber !== undefined ? data.bankAccountNumber : (driver.bankDetails?.accountNumber || ''),
        ifscCode: data.bankIfsc !== undefined ? data.bankIfsc : (driver.bankDetails?.ifscCode || ''),
        bankName: data.bankName !== undefined ? data.bankName : (driver.bankDetails?.bankName || ''),
        accountHolderName: data.bankHolder !== undefined ? data.bankHolder : (driver.bankDetails?.accountHolderName || ''),
      },
      documents: {
        ...driver.documents,
        aadhar: {
          ...driver.documents?.aadhar,
          number: data.aadhaarNumber !== undefined ? data.aadhaarNumber : driver.documents?.aadhar?.number,
        },
        pan: {
          ...driver.documents?.pan,
          number: data.panNumber !== undefined ? data.panNumber : driver.documents?.pan?.number,
        },
        drivingLicense: {
          ...driver.documents?.drivingLicense,
          number: data.licenseNumber || driver.documents?.drivingLicense?.number || driver.licenseNumber,
          expiryDate: data.licenseExpiryDate || driver.documents?.drivingLicense?.expiryDate || driver.licenseExpiryDate,
        },
      },
      photo: driver.photo || driver.documents?.driverPhoto?.fileUrl || undefined,
      notes: data.notes !== undefined ? data.notes : driver.notes,
    };

    try {
      await updateMutation.mutateAsync(payload);
      setDetailFiles({});
      setEditDocsMode(false);
      toast.success(activeTab === 'documents' ? 'Driver documents updated successfully.' : 'Driver profile updated.');
      refetch();
    } catch (err) { console.error(err); }
  };

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(driver._id);
      navigate('/drivers');
    } catch (err) { console.error(err); }
    setShowDelete(false);
  };

  const handleCreateLedgerEntry = async (e) => {
    e.preventDefault();
    if (!manualAmount || isNaN(manualAmount) || Number(manualAmount) <= 0) {
      toast.error('Please enter a valid positive amount.');
      return;
    }

    const safeDate = (manualDate && !isNaN(new Date(manualDate).getTime()))
      ? new Date(manualDate).toISOString()
      : new Date().toISOString();

    try {
      await createLedgerMutation.mutateAsync({
        entryType: manualEntryType,
        amount: Number(manualAmount),
        description: manualDesc || `Manual ${manualEntryType.replace(/_/g, ' ')}`,
        transactionDate: safeDate,
      });
      setShowLedgerModal(false);
      setManualAmount('');
      setManualDesc('');
      refetchLedger();
    } catch (err) {
      console.error(err);
    }
  };

  const handlePostSettlement = async () => {
    if (!calculatedDraft) return;

    try {
      await postSettlementMutation.mutateAsync({
        month: calculatedDraft.month,
        year: calculatedDraft.year,
        baseSalary: calculatedDraft.baseSalary,
        dailyAllowanceAmount: calculatedDraft.dailyAllowanceAmount || 0,
        monthlyAdvance: Number(advancesInput) || 0,
        incentive: Number(incentiveInput) || 0,
        loadingCharges: Number(loadingInput) || 0,
        unloadingCharges: Number(unloadingInput) || 0,
        kharchi: Number(kharchiInput) || 0,
        advances: Number(advancesInput) || 0,
        otherExpenses: Number(otherExpensesInput) || 0,
        remarks: settleRemarks,
      });
      setIncentiveInput(0);
      setMonthlyAdvanceInput(0);
      setSettleRemarks('');
      refetchSettlements();
      refetchCalculation();
      refetchLedger();
      refetch();
      toast.success('Settlement posted and payment credited to driver ledger!');
    } catch (err) {
      console.error(err);
    }
  };

  const licenseExpired = isExpired(driver?.licenseExpiryDate);

  const StatCard = ({ label, value, icon: Icon, color }) => (
    <div className="card p-3 flex items-center gap-3">
      <div className={`p-2 rounded-lg ${color}`}><Icon size={16} /></div>
      <div>
        <p className="text-[11px] text-surface-400">{label}</p>
        <p className="text-sm font-bold text-surface-100">{value}</p>
      </div>
    </div>
  );

  const TabBtn = ({ tab }) => {
    const Icon = tab.icon;
    return (
      <button onClick={() => handleTabChange(tab.key)}
        className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors whitespace-nowrap
          ${activeTab === tab.key
            ? 'bg-surface-800 text-brand border-b-2 border-brand'
            : 'text-surface-400 hover:text-surface-100 hover:bg-surface-700/50'}`}>
        <Icon size={15} />
        <span>{tab.label}</span>
      </button>
    );
  };

  const totalCalculatedEarnings = calculatedDraft
    ? (Number(calculatedDraft.baseSalary || 0) + Number(calculatedDraft.dailyAllowanceAmount || 0) + Number(incentiveInput || 0))
    : 0;
  const totalCalculatedDeductions = calculatedDraft
    ? (Number(loadingInput || 0) +
       Number(unloadingInput || 0) +
       Number(kharchiInput || 0) +
       Number(advancesInput || 0) +
       Number(otherExpensesInput || 0))
    : 0;
  const netSalaryPayableCalculated = totalCalculatedEarnings - totalCalculatedDeductions + (calculatedDraft?.previousOutstanding || 0);

  const isImage = previewUrl && (
    previewUrl.match(/\.(jpeg|jpg|gif|png|webp)/i) ||
    previewUrl.includes('driverPhoto') ||
    previewUrl.includes('driverSignature')
  );

  return (
    <div className="flex flex-col lg:flex-row gap-5 items-start">
      <div className={`flex-1 w-full space-y-4 ${previewUrl ? 'lg:max-w-[55%]' : ''}`}>
        <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/drivers')} className="btn btn-secondary btn-sm">
            <ArrowLeft size={15} />
          </button>
          <div className="flex items-center gap-3">
            <DriverAvatar
              photoUrl={driver?.documents?.driverPhoto?.fileUrl || driver?.photo}
              name={driver?.name}
              size="xl"
              borderClass="border border-surface-700/50"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-surface-100">{driver?.name}</h1>
                <span className="badge text-[10px] badge-info">{driver?.employeeId}</span>
                <span className="badge text-[10px] bg-brand/10 text-brand border border-brand/20">
                  <Building size={10} className="inline mr-1" />
                  {driver?.assignedPlant || driver?.currentVehicle?.currentLocation || driver?.currentVehicle?.plant || 'Unassigned Plant'}
                </span>
              </div>
              <p className="text-xs text-surface-400">
                {driver?.employmentType} • {driver?.status ? driver.status.replace('_', ' ') : ''}
              </p>
            </div>
          </div>
        </div>
        {isAdmin && (
          <button onClick={() => setShowDelete(true)} className="btn btn-danger btn-sm flex items-center gap-1.5">
            <Trash2 size={15} /> Delete
          </button>
        )}
      </div>

      {/* License Expiry Warning */}
      {licenseExpired && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-medium">
          <AlertTriangle size={16} />
          Driver's license has expired! Renew immediately.
        </div>
      )}
      {!licenseExpired && daysUntil(driver?.licenseExpiryDate) !== null && daysUntil(driver?.licenseExpiryDate) <= 30 && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-medium">
          <Clock size={16} />
          License expires in {daysUntil(driver?.licenseExpiryDate)} days. Plan renewal.
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Total Trips" value={driver?.totalTrips || 0} icon={MapPin} color="text-blue-400 bg-blue-500/10" />
        <StatCard label="Total Kms" value={`${driver?.totalKms || 0} km`} icon={Truck} color="text-emerald-400 bg-emerald-500/10" />
        <StatCard label="Rating" value={driver?.rating ? `${driver.rating.toFixed(1)} ⭐` : '—'} icon={Star} color="text-amber-400 bg-amber-500/10" />
        <StatCard label="Outstanding Ledger Balance" value={formatCurrency(ledgerDriverSummary?.outstandingBalance ?? driver?.outstandingBalance ?? 0)} icon={IndianRupee} color="text-purple-400 bg-purple-500/10" />
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto">
        {TABS.map(tab => <TabBtn key={tab.key} tab={tab} />)}
      </div>

      {/* Tab Content */}
      <div>
        {/* ── Profile Tab ── */}
        {activeTab === 'profile' && (
          <form onSubmit={handleSubmit(onSubmit)} className="card">
            <h3 className="text-sm font-semibold text-surface-100 mb-4 flex items-center gap-2">
              <User size={16} className="text-brand" /> Personal Details
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="form-group mb-0"><label className="form-label">Full Name *</label><input className="form-input text-sm" disabled={!canEdit} {...register('name', { required: true })} /></div>
              <div className="form-group mb-0"><label className="form-label">Phone *</label><input className="form-input text-sm" disabled={!canEdit} {...register('phone', { required: true })} /></div>
              <div className="form-group mb-0">
                <label className="form-label">Assigned Plant</label>
                <select className="form-select text-sm" disabled={!canEdit} {...register('assignedPlant')}>
                  <option value="">Select Plant (Optional)</option>
                  {plantsList.map(p => (
                    <option key={p._id || p.name} value={p.name}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group mb-0"><label className="form-label">Alternate Phone</label><input className="form-input text-sm" disabled={!canEdit} {...register('alternatePhone')} /></div>
              <div className="form-group mb-0"><label className="form-label">Email</label><input className="form-input text-sm" type="email" disabled={!canEdit} {...register('email')} /></div>
              <div className="form-group mb-0"><label className="form-label">Date of Birth</label><input className="form-input text-sm" type="date" disabled={!canEdit} {...register('dateOfBirth')} /></div>
              <div className="form-group mb-0">
                <label className="form-label">Status</label>
                <select className="form-select text-sm" disabled={!canEdit} {...register('status')}>
                  <option value="available">Available</option>
                  <option value="on_trip">On Trip</option>
                  <option value="on_leave">On Leave</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            <h3 className="text-sm font-semibold text-surface-100 mb-4 mt-5 flex items-center gap-2">
              <IdCard size={16} className="text-brand" /> License & Documents
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="form-group mb-0"><label className="form-label">License Number *</label><input className="form-input text-sm uppercase" disabled={!canEdit} {...register('licenseNumber', { required: true })} /></div>
              <div className="form-group mb-0">
                <label className="form-label">License Type</label>
                <select className="form-select text-sm" disabled={!canEdit} {...register('licenseType')}>
                  <option value="Transport">Transport</option><option value="HMV">HMV</option><option value="HPMV">HPMV</option>
                  <option value="HGMV">HGMV</option><option value="LMV">LMV</option>
                </select>
              </div>
              <div className="form-group mb-0"><label className="form-label">Expiry Date *</label><input className="form-input text-sm" type="date" disabled={!canEdit} {...register('licenseExpiryDate', { required: true })} /></div>
              <div className="form-group mb-0"><label className="form-label">Aadhaar Number</label><input className="form-input text-sm" disabled={!canEdit} {...register('aadhaarNumber')} /></div>
              <div className="form-group mb-0"><label className="form-label">PAN Number</label><input className="form-input text-sm uppercase" disabled={!canEdit} {...register('panNumber')} /></div>
            </div>

            <h3 className="text-sm font-semibold text-surface-100 mb-4 mt-5 flex items-center gap-2">
              <CreditCard size={16} className="text-brand" /> Salary & Bank
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="form-group mb-0"><label className="form-label">Base Salary (₹)</label><input className="form-input text-sm" type="number" disabled={!canEdit} {...register('salaryBase')} /></div>
              <div className="form-group mb-0"><label className="form-label">Monthly Advance (₹)</label><input className="form-input text-sm" type="number" disabled={!canEdit} {...register('monthlyAdvance')} /></div>
              <div className="form-group mb-0"><label className="form-label">Daily Allowance (₹/day)</label><input className="form-input text-sm" type="number" step="1" disabled={!canEdit} {...register('salaryPerDay')} /></div>
              <div className="form-group mb-0"><label className="form-label">Per Trip (₹)</label><input className="form-input text-sm" type="number" disabled={!canEdit} {...register('salaryPerTrip')} /></div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
              <div className="form-group mb-0"><label className="form-label">Bank Account No.</label><input className="form-input text-sm" disabled={!canEdit} {...register('bankAccountNumber')} /></div>
              <div className="form-group mb-0"><label className="form-label">IFSC Code</label><input className="form-input text-sm uppercase" disabled={!canEdit} {...register('bankIfsc')} /></div>
              <div className="form-group mb-0"><label className="form-label">Bank Name</label><input className="form-input text-sm" disabled={!canEdit} {...register('bankName')} /></div>
              <div className="form-group mb-0"><label className="form-label">Account Holder</label><input className="form-input text-sm" disabled={!canEdit} {...register('bankHolder')} /></div>
            </div>

            {canEdit && (
              <div className="flex justify-end pt-4 mt-4 border-t border-surface-700/50">
                <button type="submit" className="btn btn-primary btn-sm flex items-center gap-1.5" disabled={updateMutation.isPending}>
                  <Save size={15} /> {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            )}
          </form>
        )}

        {/* ── Documents Tab ── */}
        {activeTab === 'documents' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-surface-800 border border-surface-700/60 rounded-xl px-4 py-3 shadow-sm">
              <div>
                <h3 className="text-sm font-semibold text-surface-100 flex items-center gap-2">
                  <FileText size={16} className="text-brand" /> Driver Compliance &amp; KYC Documents
                </h3>
                <p className="text-xs text-surface-400 mt-0.5">Manage licenses, training cards, permits, and ID verification files</p>
              </div>
              {canEdit && (
                <div className="flex items-center gap-2">
                  {editDocsMode ? (
                    <>
                      <button
                        type="button"
                        onClick={() => { setEditDocsMode(false); setDetailFiles({}); }}
                        className="btn btn-secondary btn-sm flex items-center gap-1.5"
                      >
                        <X size={14} /> Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSubmit(onSubmit)}
                        disabled={updateMutation.isPending || uploading}
                        className="btn btn-primary btn-sm flex items-center gap-1.5"
                      >
                        <Save size={14} /> {uploading ? 'Uploading...' : updateMutation.isPending ? 'Saving...' : 'Save Documents'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditDocsMode(true)}
                      className="btn btn-primary btn-sm flex items-center gap-1.5"
                    >
                      <Edit2 size={14} /> Edit Documents
                    </button>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { key: 'drivingLicense', label: 'Driving License', numberLabel: 'License Number', number: driver.documents?.drivingLicense?.number || driver.licenseNumber, expiry: driver.documents?.drivingLicense?.expiryDate || driver.licenseExpiryDate, issue: driver.documents?.drivingLicense?.issueDate, fileUrl: driver.documents?.drivingLicense?.fileUrl, regNum: 'drivingLicenseNumber', regIssue: 'drivingLicenseIssueDate', regExp: 'drivingLicenseExpiryDate', hasExpiry: true },
                { key: 'aadhar', label: 'Aadhaar Card', numberLabel: 'Aadhaar Number', number: driver.documents?.aadhar?.number, expiry: driver.documents?.aadhar?.expiryDate, issue: driver.documents?.aadhar?.issueDate, fileUrl: driver.documents?.aadhar?.fileUrl, regNum: 'aadhaarNumber', regIssue: 'aadhaarIssueDate', regExp: 'aadhaarExpiryDate', hasExpiry: false },
                { key: 'pan', label: 'PAN Card', numberLabel: 'PAN Number', number: driver.documents?.pan?.number, fileUrl: driver.documents?.pan?.fileUrl, regNum: 'panNumber', hasExpiry: false },
                { key: 'trainingCard', label: 'Training Card', numberLabel: 'Card Number', number: driver.documents?.trainingCard?.number, expiry: driver.documents?.trainingCard?.expiryDate, issue: driver.documents?.trainingCard?.issueDate, fileUrl: driver.documents?.trainingCard?.fileUrl, regNum: 'trainingCardNumber', regIssue: 'trainingCardIssueDate', regExp: 'trainingCardExpiryDate', hasExpiry: true },
                { key: 'hzghForm', label: 'HZGH Form', numberLabel: 'Form Number', number: driver.documents?.hzghForm?.number, expiry: driver.documents?.hzghForm?.expiryDate, issue: driver.documents?.hzghForm?.issueDate, fileUrl: driver.documents?.hzghForm?.fileUrl, regNum: 'hzghFormNumber', regIssue: 'hzghFormIssueDate', regExp: 'hzghFormExpiryDate', hasExpiry: true },
                { key: 'gForm', label: 'G Form', numberLabel: 'Form Number', number: driver.documents?.gForm?.number, expiry: driver.documents?.gForm?.expiryDate, issue: driver.documents?.gForm?.issueDate, fileUrl: driver.documents?.gForm?.fileUrl, regNum: 'gFormNumber', regIssue: 'gFormIssueDate', regExp: 'gFormExpiryDate', hasExpiry: true },
                { key: 'policeVerification', label: 'Police Verification Report', numberLabel: 'Report Number', number: driver.documents?.policeVerification?.number, expiry: driver.documents?.policeVerification?.expiryDate, issue: driver.documents?.policeVerification?.issueDate, fileUrl: driver.documents?.policeVerification?.fileUrl, regNum: 'policeVerificationNumber', regIssue: 'policeVerificationIssueDate', regExp: 'policeVerificationExpiryDate', hasExpiry: true },
                { key: 'eGroupIdPass', label: 'E-Group ID Pass', numberLabel: 'Pass Number', number: driver.documents?.eGroupIdPass?.number, expiry: driver.documents?.eGroupIdPass?.expiryDate, issue: driver.documents?.eGroupIdPass?.issueDate, fileUrl: driver.documents?.eGroupIdPass?.fileUrl, regNum: 'eGroupIdPassNumber', regIssue: 'eGroupIdPassIssueDate', regExp: 'eGroupIdPassExpiryDate', hasExpiry: true },
                { key: 'driverPhoto', label: 'Driver Photo', fileUrl: driver.documents?.driverPhoto?.fileUrl, isMedia: true },
                { key: 'driverSignature', label: 'Driver Signature', fileUrl: driver.documents?.driverSignature?.fileUrl, isMedia: true },
              ].map((doc) => {
                const color = docColor(doc.expiry);
                const clr = DOC_COLORS[color];
                const remaining = daysUntil(doc.expiry);
                const isMediaFile = doc.isMedia;
                return (
                  <div key={doc.key} className="rounded-xl border p-4 bg-surface-800 border-surface-700/60 shadow-sm flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between mb-3 pb-2 border-b border-surface-700/50">
                        <h4 className="font-semibold text-surface-100 text-sm flex items-center gap-1.5">
                          <FileText size={14} className="text-surface-400" /> {doc.label}
                        </h4>
                        {doc.hasExpiry && remaining !== null ? (
                          remaining > 0 ? (
                            <span className={`badge ${clr.badge} text-xs`}>
                              {remaining <= 30 ? <AlertTriangle size={9} className="mr-1 inline text-red-400" /> : <CheckCircle size={9} className="mr-1 inline text-green-500" />}
                              {remaining}d remaining
                            </span>
                          ) : (
                            <span className="badge badge-danger text-xs bg-red-500/10 text-red-400 border border-red-500/20">EXPIRED</span>
                          )
                        ) : (
                          doc.hasExpiry && <span className="badge badge-gray text-xs bg-surface-700/50 text-surface-400">No Expiry Date</span>
                        )}
                      </div>

                      {editDocsMode ? (
                        <div className="space-y-2.5">
                          {!isMediaFile && (
                            <>
                              {doc.regNum && (
                                <div>
                                  <label className="text-[11px] text-surface-400 font-semibold uppercase">{doc.numberLabel}</label>
                                  <input placeholder={`Enter ${doc.numberLabel}`} className="form-input !py-1.5 text-xs mt-0.5" {...register(doc.regNum)} defaultValue={doc.number || ''} />
                                </div>
                              )}
                              {(doc.regIssue || (doc.hasExpiry && doc.regExp)) && (
                                <div className={`grid ${doc.regIssue && doc.hasExpiry && doc.regExp ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                                  {doc.regIssue && (
                                    <div>
                                      <label className="text-[11px] text-surface-400 font-semibold uppercase">Issue Date</label>
                                      <input type="date" className="form-input !py-1.5 text-xs mt-0.5" {...register(doc.regIssue)} />
                                    </div>
                                  )}
                                  {doc.hasExpiry && doc.regExp && (
                                    <div>
                                      <label className="text-[11px] text-surface-400 font-semibold uppercase">Expiry Date</label>
                                      <input type="date" className="form-input !py-1.5 text-xs mt-0.5" {...register(doc.regExp)} />
                                    </div>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                          <div className="pt-1">
                            <label className="text-[11px] text-surface-400 font-semibold uppercase block mb-1">
                              {doc.fileUrl ? 'Replace Attachment:' : 'Upload Attachment:'}
                            </label>
                            <input
                              type="file"
                              accept={isMediaFile ? "image/*,.pdf" : ".pdf,image/*"}
                              onChange={handleDetailFileChange(doc.key)}
                              className="text-xs text-surface-400 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-surface-700 file:text-surface-200 hover:file:bg-surface-600 cursor-pointer"
                            />
                            {detailFiles[doc.key] && (
                              <p className="text-[11px] text-brand font-medium mt-1">Selected: {detailFiles[doc.key].name}</p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2 text-xs">
                          {!isMediaFile && (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <p className="text-surface-400 text-[10px] uppercase font-semibold">Document Number</p>
                                <p className="text-surface-100 font-medium">{doc.number || <span className="text-surface-500 italic">Not provided</span>}</p>
                              </div>
                              {doc.issue && (
                                <div>
                                  <p className="text-surface-400 text-[10px] uppercase font-semibold">Issue Date</p>
                                  <p className="text-surface-200 font-medium flex items-center gap-1">
                                    <Calendar size={11} className="text-surface-400" />
                                    {formatDate(doc.issue)}
                                  </p>
                                </div>
                              )}
                              {doc.hasExpiry && (
                                <div>
                                  <p className="text-surface-400 text-[10px] uppercase font-semibold">Expiry Date</p>
                                  <p className={`font-semibold ${clr.text} flex items-center gap-1`}>
                                    <Calendar size={11} />
                                    {doc.expiry ? formatDate(doc.expiry) : 'No expiry date'}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Inline file preview */}
                          {doc.fileUrl && (() => {
                            const fullUrl = getFullFileUrl(doc.fileUrl);
                            const isPdf = doc.fileUrl.toLowerCase().includes('.pdf') || doc.fileUrl.toLowerCase().includes('pdf');
                            const isImg = !isPdf && (doc.fileUrl.match(/\.(jpeg|jpg|gif|png|webp)/i) || isMediaFile);
                            if (isImg) {
                              return (
                                <div
                                  className="mt-2 rounded-lg overflow-hidden border border-surface-700/60 cursor-pointer hover:border-brand/40 transition-colors"
                                  onClick={() => { setPreviewUrl(fullUrl); setPreviewTitle(`${driver.name} - ${doc.label}`); }}
                                  title="Click to enlarge"
                                >
                                  <img src={fullUrl} alt={doc.label} className="w-full max-h-36 object-cover object-top" />
                                </div>
                              );
                            }
                            if (isPdf) {
                              return (
                                <div
                                  className="mt-2 rounded-lg overflow-hidden border border-surface-700/60 cursor-pointer hover:border-brand/40 transition-colors bg-slate-900 relative"
                                  style={{ height: '140px' }}
                                  onClick={() => { setPreviewUrl(fullUrl); setPreviewTitle(`${driver.name} - ${doc.label}`); }}
                                  title="Click to view PDF"
                                >
                                  <iframe
                                    src={`${fullUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
                                    className="w-full h-full border-0 pointer-events-none"
                                    title={doc.label}
                                  />
                                  <div className="absolute inset-0 flex flex-col items-center justify-end pb-2 bg-gradient-to-t from-slate-900/80 to-transparent">
                                    <span className="text-[10px] text-surface-300 font-semibold flex items-center gap-1">
                                      <Eye size={10} /> Click to open PDF
                                    </span>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      )}
                    </div>

                    {/* View & Download Attachment links always accessible when fileUrl exists */}
                    <div className="pt-3 mt-3 border-t border-surface-700/50 flex items-center justify-between text-xs">
                      {doc.fileUrl ? (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewUrl(getFullFileUrl(doc.fileUrl));
                              setPreviewTitle(`${driver.name} - ${doc.label}`);
                            }}
                            className="text-brand hover:underline font-semibold flex items-center gap-1"
                          >
                            <Eye size={13} /> View Document
                          </button>
                          <a
                            href={getFullFileUrl(doc.fileUrl)}
                            download={`${driver.name}_${doc.key}`}
                            className="text-emerald-400 hover:underline font-semibold flex items-center gap-1"
                          >
                            <Download size={13} /> Download File
                          </a>
                        </div>
                      ) : (
                        <p className="text-[11px] text-surface-500 italic">No document file attached</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </form>

            {editDocsMode && canEdit && (
              <div className="flex justify-end items-center gap-2 pt-3 border-t border-surface-700/50">
                <button
                  type="button"
                  onClick={() => { setEditDocsMode(false); setDetailFiles({}); }}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSubmit(onSubmit)}
                  disabled={updateMutation.isPending || uploading}
                  className="btn btn-primary btn-sm flex items-center gap-1.5"
                >
                  <Save size={14} /> {uploading ? 'Uploading File…' : updateMutation.isPending ? 'Saving…' : 'Save Documents'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Assigned Vehicle Tab ── */}
        {activeTab === 'vehicle' && (
          <div>
            {driver.currentVehicle ? (
              <div className="card">
                <div className="flex items-start gap-4">
                  <div className="p-3 rounded-xl bg-blue-500/10 text-blue-400">
                    <Truck size={28} />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-slate-800">{driver.currentVehicle.registrationNumber}</h3>
                    <p className="text-sm text-slate-500">
                      {[driver.currentVehicle.make, driver.currentVehicle.model, driver.currentVehicle.vehicleType]
                        .filter(Boolean).join(' • ')}
                    </p>
                    <button onClick={() => navigate(`/fleet/${driver.currentVehicle._id}`)}
                      className="btn btn-primary btn-sm mt-3 flex items-center gap-1.5">
                      <Eye size={15} /> View Vehicle Details
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="card py-12 text-center">
                <Truck size={48} className="mx-auto text-slate-300 mb-4" />
                <h3 className="text-lg font-semibold text-slate-600 mb-1">No Vehicle Assigned</h3>
                <p className="text-sm text-slate-400 mb-4">This driver currently has no vehicle assigned.</p>
                <button onClick={() => navigate('/fleet')} className="btn btn-secondary btn-sm">
                  Browse Fleet
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Trip History Tab ── */}
        {activeTab === 'trips' && (
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <select value={tripStatus} onChange={e => setTripStatus(e.target.value)}
                className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-600">
                <option value="">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="in_transit">In Transit</option>
                <option value="loading">Loading</option>
                <option value="scheduled">Scheduled</option>
              </select>
            </div>
            {trips.length === 0 ? (
              <div className="card py-12 text-center">
                <MapPin size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="text-sm text-slate-505">No trips found for this driver.</p>
              </div>
            ) : (
              <div className="card p-0 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="table w-full text-sm">
                    <thead>
                      <tr>
                        <th>Trip #</th>
                        <th>Route</th>
                        <th>Vehicle</th>
                        <th>Freight</th>
                        <th>Distance</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedTrips.map(t => (
                        <tr key={t._id} className="hover:bg-slate-50/50">
                          <td className="font-mono text-sm font-bold text-brand">{safe(t.tripNumber)?.split('-').pop() || safe(t.tripNumber) || '—'}</td>
                          <td className="text-xs">{safe(t.origin?.city) || '—'} → {safe(t.destination?.city) || '—'}</td>
                          <td className="font-mono text-xs">{safe(t.vehicle?.registrationNumber) || '—'}</td>
                          <td className="text-sm font-semibold">{formatCurrency(t.freight?.amount)}</td>
                          <td className="text-xs">{t.actualKm || t.distanceKm || 0} km</td>
                          <td className="text-xs text-slate-500">{formatDate(t.scheduledDeparture)}</td>
                          <td><span className={`badge text-[10px] ${getStatusBadgeClass(t.status)}`}>{formatStatus(t.status)}</span></td>
                          <td className="text-right">
                            <button type="button" onClick={() => navigate(`/trips/${t._id}`)}
                              className="p-1.5 rounded hover:bg-brand/10 text-brand transition">
                              <Eye size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p-3 border-t border-slate-100">
                  <Pagination
                    currentPage={tripPage}
                    totalPages={totalTripPages}
                    totalEntries={trips.length}
                    onPageChange={setTripPage}
                    entityLabel="trip(s)"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Ledger Tab ── */}
        {activeTab === 'ledger' && (
          <div className="space-y-4">
            {/* Filters & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-400">Date filter:</span>
                <input type="date" value={ledgerFrom} onChange={e => setLedgerFrom(e.target.value)}
                  className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-white text-slate-600 outline-none" />
                <span className="text-slate-300 text-xs">—</span>
                <input type="date" value={ledgerTo} onChange={e => setLedgerTo(e.target.value)}
                  className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-white text-slate-600 outline-none" />
                {(ledgerFrom || ledgerTo) && (
                  <button onClick={() => { setLedgerFrom(''); setLedgerTo(''); }} className="text-xs text-brand hover:underline">
                    Clear
                  </button>
                )}
              </div>

              {canEdit && (
                <button onClick={() => setShowLedgerModal(true)} className="btn btn-primary btn-sm flex items-center gap-1.5">
                  <Plus size={16} /> Record Transaction
                </button>
              )}
            </div>

            {/* Ledger Table */}
            {ledgerLoading ? (
              <div className="flex justify-center py-12">
                <div className="loader-spinner animate-spin rounded-full h-8 w-8 border-t-2 border-brand" />
              </div>
            ) : ledgerData.length === 0 ? (
              <div className="card py-12 text-center text-slate-400 text-sm">
                No ledger entries found.
              </div>
            ) : (
              <div className="card p-0 overflow-hidden border border-slate-100">
                <div className="overflow-x-auto">
                  <table className="table w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-100">
                      <tr>
                        <th className="p-3 font-semibold text-slate-500">Date</th>
                        <th className="p-3 font-semibold text-slate-500">Category</th>
                        <th className="p-3 font-semibold text-slate-500">Description</th>
                        <th className="p-3 font-semibold text-slate-500 text-center">Type</th>
                        <th className="p-3 font-semibold text-slate-500 text-right">Debit (-)</th>
                        <th className="p-3 font-semibold text-slate-500 text-right">Credit (+)</th>
                        <th className="p-3 font-semibold text-slate-500 text-right font-semibold">Running Balance</th>
                        <th className="p-3 font-semibold text-slate-500">Created By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedLedger.map(row => (
                        <tr key={row._id} className="hover:bg-slate-50/50">
                          <td className="p-3 text-slate-500">{formatDate(row.transactionDate || row.date || row.createdAt)}</td>
                          <td className="p-3">
                            <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium uppercase text-[10px]">
                              {row.entryType?.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="p-3 text-slate-600 max-w-sm truncate">{row.description}</td>
                          <td className="p-3 text-center">
                            <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] font-extrabold capitalize
                              ${row.type === 'credit' ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
                              {row.type === 'credit' ? <ArrowDownRight size={10} /> : <ArrowUpRight size={10} />}
                              {row.type}
                            </span>
                          </td>
                          <td className="p-3 text-right font-bold text-red-500">
                            {row.type === 'debit' ? `-${formatCurrency(row.amount)}` : '—'}
                          </td>
                          <td className="p-3 text-right font-bold text-green-600">
                            {row.type === 'credit' ? `+${formatCurrency(row.amount)}` : '—'}
                          </td>
                          <td className={`p-3 text-right font-extrabold ${row.runningBalance >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                            {formatCurrency(row.runningBalance)}
                          </td>
                          <td className="p-3 text-slate-500">{row.createdBy?.name || 'System'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p-3 border-t border-slate-100">
                  <Pagination
                    currentPage={ledgerPage}
                    totalPages={totalLedgerPages}
                    totalEntries={ledgerData.length}
                    onPageChange={setLedgerPage}
                    entityLabel="ledger entry/entries"
                  />
                </div>
              </div>
            )}

            {/* Manual Transaction Modal */}
            {showLedgerModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in">
                <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                    <h3 className="text-base font-semibold text-slate-800 flex items-center gap-1.5">
                      <IndianRupee size={18} className="text-brand" /> Record Driver Transaction
                    </h3>
                    <button onClick={() => setShowLedgerModal(false)} className="text-slate-400 hover:text-slate-600">
                      <X size={18} />
                    </button>
                  </div>
                  <form onSubmit={handleCreateLedgerEntry} className="p-5 space-y-4 text-xs">
                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Transaction Type</label>
                      <select value={manualEntryType} onChange={e => setManualEntryType(e.target.value)}
                        className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm bg-white">
                        <option value="advance">Driver Advance (Cash Advance)</option>
                        <option value="payout">Salary Payout / Payout</option>
                        <option value="loading_charges">Loading Advance / Charges</option>
                        <option value="unloading_charges">Unloading Charges / Expense</option>
                        <option value="kharchi">Trip Kharchi</option>
                        <option value="other_expense">Other Expense / Deductions</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Amount (₹) *</label>
                      <input type="number" required placeholder="0.00" value={manualAmount} onChange={e => setManualAmount(e.target.value)}
                        className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm" />
                    </div>

                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Date</label>
                      <input type="date" value={manualDate} onChange={e => setManualDate(e.target.value)}
                        className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm" />
                    </div>

                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Description / Remarks *</label>
                      <textarea required placeholder="Reason for transaction" value={manualDesc} onChange={e => setManualDesc(e.target.value)}
                        rows="2" className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm resize-none" />
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button type="button" onClick={() => setShowLedgerModal(false)} className="btn btn-secondary btn-sm">Cancel</button>
                      <button type="submit" className="btn btn-primary btn-sm flex items-center gap-1.5" disabled={createLedgerMutation.isPending}>
                        <Save size={14} /> Record Entry
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Settlements Tab ── */}
        {activeTab === 'settlements' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* History Column */}
            <div className="lg:col-span-2 space-y-4">
              <div className="card">
                <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                  <Clock size={16} className="text-brand" /> Settlement History
                </h3>
                {settlementsLoading ? (
                  <div className="flex justify-center py-6">
                    <div className="loader-spinner animate-spin rounded-full h-6 w-6 border-t-2 border-brand" />
                  </div>
                ) : settlements.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">No historical settlements for this driver.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-100 rounded-lg">
                    <table className="table w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-100">
                        <tr>
                          <th className="p-3 font-semibold text-slate-500">Period</th>
                          <th className="p-3 font-semibold text-slate-500 text-right">Base Salary</th>
                          <th className="p-3 font-semibold text-slate-500 text-right">Daily Allowance</th>
                          <th className="p-3 font-semibold text-slate-500 text-right">Incentive</th>
                          <th className="p-3 font-semibold text-slate-500 text-right">Deductions</th>
                          <th className="p-3 font-semibold text-slate-500 text-right">Final Payable</th>
                          <th className="p-3 font-semibold text-slate-500">Date Posted</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {settlements.map(settle => (
                          <tr key={settle._id}>
                            <td className="p-3 font-semibold text-slate-700">{MONTHS[settle.month - 1]?.label} {settle.year}</td>
                            <td className="p-3 text-right text-slate-600">{formatCurrency(settle.baseSalary)}</td>
                            <td className="p-3 text-right text-slate-600">+{formatCurrency(settle.dailyAllowanceAmount || 0)}</td>
                            <td className="p-3 text-right text-green-600">+{formatCurrency(settle.incentive)}</td>
                            <td className="p-3 text-right text-red-500">-{formatCurrency(settle.totalDeductions)}</td>
                            <td className="p-3 text-right font-bold text-brand">{formatCurrency(settle.finalSalaryPayable)}</td>
                            <td className="p-3 text-slate-500">{formatDate(settle.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Calculate New Settlement Column */}
            {canEdit && (
              <div className="space-y-4">
                <div className="card space-y-4 bg-gradient-to-br from-slate-50 to-white border border-slate-100 shadow-sm">
                  <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                    <IndianRupee size={16} className="text-brand" /> Calculate & Settle Salary
                  </h3>

                  {/* Date selectors */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">Month</label>
                      <select value={settleMonth} onChange={e => setSettleMonth(Number(e.target.value))}
                        className="w-full text-xs border border-slate-200 rounded p-2 bg-white outline-none">
                        {MONTHS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">Year</label>
                      <select value={settleYear} onChange={e => setSettleYear(Number(e.target.value))}
                        className="w-full text-xs border border-slate-200 rounded p-2 bg-white outline-none">
                        {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                      </select>
                    </div>
                  </div>
                  {calculationLoading ? (
                    <div className="flex justify-center py-6">
                      <div className="loader-spinner animate-spin rounded-full h-6 w-6 border-t-2 border-brand" />
                    </div>
                  ) : calculatedDraft ? (
                    <div className="space-y-4 text-xs">
                      {calculatedDraft.isSettled ? (
                        <div className="p-3 rounded-lg bg-green-50 border border-green-200 text-green-700 font-medium flex items-center gap-2">
                          <CheckCircle className="text-green-500 shrink-0" size={16} />
                          <span>Salary for this month is already settled!</span>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {/* Earnings card */}
                          <div className="p-3 bg-white border border-slate-100 rounded-lg space-y-2">
                            <h4 className="font-semibold text-slate-600 border-b border-slate-50 pb-1 flex items-center justify-between">
                              <span>Earnings (+)</span>
                              <span className="text-green-600 font-bold">{formatCurrency(totalCalculatedEarnings)}</span>
                            </h4>
                            <div className="flex justify-between items-center text-slate-500">
                              <span>Base Salary:</span>
                              <span className="font-semibold text-slate-700">{formatCurrency(calculatedDraft.baseSalary)}</span>
                            </div>
                            {(calculatedDraft.dailyAllowanceAmount > 0 || calculatedDraft.dailyAllowanceRate > 0) && (
                              <div className="flex justify-between items-center text-slate-500">
                                <span>Daily Allowance:</span>
                                <span className="font-semibold text-slate-700">{formatCurrency(calculatedDraft.dailyAllowanceAmount || 0)}</span>
                              </div>
                            )}
                            <div className="flex justify-between items-center text-slate-500">
                              <span>Add Incentive:</span>
                              <input
                                type="number"
                                value={incentiveInput}
                                onChange={e => setIncentiveInput(Number(e.target.value))}
                                className="w-24 p-1 border border-slate-200 rounded text-right outline-none font-bold text-slate-700"
                              />
                            </div>
                          </div>

                          {/* Deductions card */}
                          <div className="p-3 bg-white border border-slate-100 rounded-lg space-y-2">
                            <h4 className="font-semibold text-slate-600 border-b border-slate-50 pb-1 flex items-center justify-between">
                              <span>Deductions (-)</span>
                              <span className="text-red-500 font-bold">{formatCurrency(totalCalculatedDeductions)}</span>
                            </h4>
                            <div className="flex justify-between items-center text-slate-500">
                              <span>Loading Advances:</span>
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-slate-400">-</span>
                                <input type="number" value={loadingInput} onChange={e => setLoadingInput(Number(e.target.value))}
                                  className="w-20 p-1 border border-slate-200 rounded text-right outline-none font-bold text-slate-700" />
                              </div>
                            </div>
                            <div className="flex justify-between items-center text-slate-500">
                              <span>Unloading Expenses:</span>
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-slate-400">-</span>
                                <input type="number" value={unloadingInput} onChange={e => setUnloadingInput(Number(e.target.value))}
                                  className="w-20 p-1 border border-slate-200 rounded text-right outline-none font-bold text-slate-700" />
                              </div>
                            </div>
                            <div className="flex justify-between items-center text-slate-500">
                              <span>Trip Kharchi:</span>
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-slate-400">-</span>
                                <input type="number" value={kharchiInput} onChange={e => setKharchiInput(Number(e.target.value))}
                                  className="w-20 p-1 border border-slate-200 rounded text-right outline-none font-bold text-slate-700" />
                              </div>
                            </div>
                            <div className="flex justify-between items-center text-slate-500">
                              <span>Advances / Monthly Advance:</span>
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-slate-400">-</span>
                                <input type="number" value={advancesInput} onChange={e => setAdvancesInput(Number(e.target.value))}
                                  className="w-20 p-1 border border-slate-200 rounded text-right outline-none font-bold text-slate-700" />
                              </div>
                            </div>
                            <div className="flex justify-between items-center text-slate-500">
                              <span>Other Manual Recoverable:</span>
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-slate-400">-</span>
                                <input type="number" value={otherExpensesInput} onChange={e => setOtherExpensesInput(Number(e.target.value))}
                                  className="w-20 p-1 border border-slate-200 rounded text-right outline-none font-bold text-slate-700" />
                              </div>
                            </div>
                          </div>

                          {/* Net settlement calculation */}
                          <div className="p-3 bg-brand/5 border border-brand/10 rounded-lg space-y-1 text-center">
                            <p className="text-[10px] text-slate-400 font-semibold uppercase">Carry Forward Balance</p>
                            <p className={`text-sm font-bold ${calculatedDraft.previousOutstanding >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                              {formatCurrency(calculatedDraft.previousOutstanding)}
                            </p>
                            <p className="text-[10px] text-slate-400 font-semibold uppercase mt-2">Net Month Salary Payable</p>
                            <p className="text-xl font-extrabold text-brand">{formatCurrency(netSalaryPayableCalculated)}</p>
                            <p className="text-[9px] text-slate-400 mt-1">Current Cumulative Balance: <span className="font-bold">{formatCurrency(calculatedDraft.outstandingBalance)}</span></p>
                          </div>

                          {/* Remarks */}
                          <div>
                            <label className="block text-slate-500 font-medium mb-1">Remarks</label>
                            <textarea placeholder="Settlement description..." value={settleRemarks} onChange={e => setSettleRemarks(e.target.value)}
                              rows="2" className="w-full p-2 border border-slate-200 rounded outline-none focus:border-brand resize-none text-xs" />
                          </div>

                          {/* Actions */}
                          <button onClick={handlePostSettlement} disabled={postSettlementMutation.isPending}
                            className="w-full btn btn-primary btn-sm flex items-center justify-center gap-1.5 py-2 font-semibold">
                            <DollarSign size={14} /> Post Settlement
                          </button>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmModal
        open={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={handleDelete}
        title="Delete Driver"
        message={`Are you sure you want to permanently delete driver ${driver.name}? This action cannot be undone.`}
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
      />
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
                <Download size={14} />
              </a>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="p-1.5 text-surface-400 hover:text-red-500 transition-colors bg-surface-700/50 rounded hover:bg-surface-700 flex items-center justify-center"
                title="Close Preview"
              >
                <X size={14} />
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
    </div>
  );
}
