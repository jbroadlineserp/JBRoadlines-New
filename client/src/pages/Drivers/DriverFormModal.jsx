import { useEffect, useState } from 'react';
import { useForm, FormProvider, useFormContext } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useCreateDriver, useUpdateDriver, usePlants } from '@hooks/useData';
import { uploadAPI } from '@api';
import {
  X, Save, User, Phone, Mail, Calendar, CreditCard, FileText,
  IdCard, Upload, Building, Camera
} from 'lucide-react';
import toast from 'react-hot-toast';
import DriverAvatar from '@components/shared/DriverAvatar';

const schema = yup.object().shape({
  name: yup.string().required('Name is required').max(60),
  assignedPlant: yup.string().nullable().transform((v, o) => o === '' ? null : v),
  phone: yup.string().required('Phone is required').matches(/^[6-9]\d{9}$/, 'Valid 10-digit mobile'),
  alternatePhone: yup.string().nullable().transform((v, o) => o === '' ? null : v),
  email: yup.string().email('Invalid email').nullable().transform((v, o) => o === '' ? null : v),
  licenseNumber: yup.string().required('License number is required'),
  licenseType: yup.string().required('License type is required'),
  licenseExpiryDate: yup.string().required('Expiry date is required'),
  employmentType: yup.string().default('permanent'),
  status: yup.string().default('available'),
  addressStreet: yup.string(),
  addressCity: yup.string(),
  addressState: yup.string(),
  addressPincode: yup.string(),
  joiningDate: yup.string().nullable().transform((v, o) => o === '' ? null : v),
  salaryBase: yup.number().transform((v, o) => o === '' ? 0 : v).default(0),
  salaryPerDay: yup.number().transform((v, o) => o === '' ? 0 : v).default(0),
  salaryPerTrip: yup.number().transform((v, o) => o === '' ? 0 : v).default(0),
  monthlyAdvance: yup.number().transform((v, o) => o === '' ? 0 : v).default(0),
  bankAccountNumber: yup.string(),
  bankIfsc: yup.string(),
  bankName: yup.string(),
  bankHolder: yup.string(),
  aadhaarNumber: yup.string().matches(/^\d{12}$/, '12-digit Aadhaar').nullable().transform((v, o) => o === '' ? null : v),
  panNumber: yup.string().matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'Valid PAN').nullable().transform((v, o) => o === '' ? null : v),
  notes: yup.string(),
  gFormNumber: yup.string(),
  gFormIssueDate: yup.string().nullable(),
  gFormExpiryDate: yup.string().nullable(),
  hzghFormNumber: yup.string(),
  hzghFormIssueDate: yup.string().nullable(),
  hzghFormExpiryDate: yup.string().nullable(),
  policeVerificationNumber: yup.string(),
  policeVerificationIssueDate: yup.string().nullable(),
  policeVerificationExpiryDate: yup.string().nullable(),
  trainingCardNumber: yup.string(),
  trainingCardIssueDate: yup.string().nullable(),
  trainingCardExpiryDate: yup.string().nullable(),
});

const Field = ({ label, name, icon: Icon, type = 'text', placeholder = '', required = false, upper = false, children }) => {
  const { register, formState: { errors } } = useFormContext();
  return (
    <div className="form-group mb-0">
      <label className="flex items-center gap-1.5 text-xs font-medium text-surface-400 mb-1">
        {Icon && <Icon size={13} className="text-surface-400" />}
        {label} {required && <span className="text-red-400">*</span>}
      </label>
      {children || (
        <input
          type={type}
          placeholder={placeholder}
          className={`form-input text-sm ${upper ? 'uppercase' : ''} ${errors[name] ? 'error' : ''}`}
          {...register(name)}
        />
      )}
      {errors[name] && <span className="form-error text-[11px]">{errors[name].message}</span>}
    </div>
  );
};

export default function DriverFormModal({ open, onClose, driver = null }) {
  const createMutation = useCreateDriver();
  const updateMutation = useUpdateDriver(driver?._id);
  const [uploading, setUploading] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  const [aadharFile, setAadharFile] = useState(null);
  const [panFile, setPanFile] = useState(null);
  const [licenseFile, setLicenseFile] = useState(null);
  const [gFormFile, setGFormFile] = useState(null);
  const [hzghFormFile, setHzghFormFile] = useState(null);
  const [policeVerificationFile, setPoliceVerificationFile] = useState(null);
  const [trainingCardFile, setTrainingCardFile] = useState(null);

  const isEdit = !!driver;
  const { data: plantsResp } = usePlants();
  const plantsList = plantsResp?.data || [];

  const methods = useForm({
    resolver: yupResolver(schema),
    defaultValues: {
      name: '', assignedPlant: '', phone: '', alternatePhone: '', email: '',
      licenseNumber: '', licenseType: 'Transport', licenseExpiryDate: '',
      employmentType: 'permanent', status: 'available',
      addressStreet: '', addressCity: '', addressState: '', addressPincode: '',
      joiningDate: '', salaryBase: 20000, salaryPerDay: 100, salaryPerTrip: 0, monthlyAdvance: 0,
      bankAccountNumber: '', bankIfsc: '', bankName: '', bankHolder: '',
      aadhaarNumber: '', panNumber: '', notes: '',
      gFormNumber: '', gFormIssueDate: '', gFormExpiryDate: '',
      hzghFormNumber: '', hzghFormIssueDate: '', hzghFormExpiryDate: '',
      policeVerificationNumber: '', policeVerificationIssueDate: '', policeVerificationExpiryDate: '',
      trainingCardNumber: '', trainingCardIssueDate: '', trainingCardExpiryDate: '',
    },
  });

  const {
    register, handleSubmit, reset, watch, formState: { errors, isSubmitting },
  } = methods;

  useEffect(() => {
    setPhotoFile(null);
    setPhotoPreview(null);
    setAadharFile(null);
    setPanFile(null);
    setLicenseFile(null);
    setGFormFile(null);
    setHzghFormFile(null);
    setPoliceVerificationFile(null);
    setTrainingCardFile(null);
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
        name: driver.name || '',
        assignedPlant: driver.assignedPlant || driver.currentVehicle?.currentLocation || driver.currentVehicle?.plant || '',
        phone: driver.phone || '',
        alternatePhone: driver.alternatePhone || '',
        email: driver.email || '',
        licenseNumber: driver.licenseNumber || '',
        licenseType: driver.licenseType || 'Transport',
        licenseExpiryDate: driver.licenseExpiryDate ? new Date(driver.licenseExpiryDate).toISOString().split('T')[0] : '',
        employmentType: driver.employmentType || 'permanent',
        status: driver.status || 'available',
        addressStreet: driver.address?.street || '',
        addressCity: driver.address?.city || '',
        addressState: driver.address?.state || '',
        addressPincode: driver.address?.pincode || '',
        joiningDate: driver.joiningDate ? new Date(driver.joiningDate).toISOString().split('T')[0] : '',
        salaryBase: defaultBase,
        salaryPerDay: defaultPerDay,
        salaryPerTrip: driver.salary?.perTrip || 0,
        monthlyAdvance: driver.monthlyAdvance || 0,
        bankAccountNumber: driver.bankDetails?.accountNumber || '',
        bankIfsc: driver.bankDetails?.ifscCode || '',
        bankName: driver.bankDetails?.bankName || '',
        bankHolder: driver.bankDetails?.accountHolderName || '',
        aadhaarNumber: driver.documents?.aadhar?.number || '',
        panNumber: driver.documents?.pan?.number || '',
        notes: driver.notes || '',
        gFormNumber: driver.documents?.gForm?.number || '',
        gFormIssueDate: driver.documents?.gForm?.issueDate ? new Date(driver.documents.gForm.issueDate).toISOString().split('T')[0] : '',
        gFormExpiryDate: driver.documents?.gForm?.expiryDate ? new Date(driver.documents.gForm.expiryDate).toISOString().split('T')[0] : '',
        hzghFormNumber: driver.documents?.hzghForm?.number || '',
        hzghFormIssueDate: driver.documents?.hzghForm?.issueDate ? new Date(driver.documents.hzghForm.issueDate).toISOString().split('T')[0] : '',
        hzghFormExpiryDate: driver.documents?.hzghForm?.expiryDate ? new Date(driver.documents.hzghForm.expiryDate).toISOString().split('T')[0] : '',
        policeVerificationNumber: driver.documents?.policeVerification?.number || '',
        policeVerificationIssueDate: driver.documents?.policeVerification?.issueDate ? new Date(driver.documents.policeVerification.issueDate).toISOString().split('T')[0] : '',
        policeVerificationExpiryDate: driver.documents?.policeVerification?.expiryDate ? new Date(driver.documents.policeVerification.expiryDate).toISOString().split('T')[0] : '',
        trainingCardNumber: driver.documents?.trainingCard?.number || '',
        trainingCardIssueDate: driver.documents?.trainingCard?.issueDate ? new Date(driver.documents.trainingCard.issueDate).toISOString().split('T')[0] : '',
        trainingCardExpiryDate: driver.documents?.trainingCard?.expiryDate ? new Date(driver.documents.trainingCard.expiryDate).toISOString().split('T')[0] : '',
      });
    } else {
      reset({
        name: '', phone: '', alternatePhone: '', email: '',
        licenseNumber: '', licenseType: 'Transport', licenseExpiryDate: '',
        employmentType: 'permanent', status: 'available',
        addressStreet: '', addressCity: '', addressState: '', addressPincode: '',
        joiningDate: '', salaryBase: 0, salaryPerDay: 0, salaryPerTrip: 0, monthlyAdvance: 0,
        bankAccountNumber: '', bankIfsc: '', bankName: '', bankHolder: '',
        aadhaarNumber: '', panNumber: '', notes: '',
        gFormNumber: '', gFormIssueDate: '', gFormExpiryDate: '',
        hzghFormNumber: '', hzghFormIssueDate: '', hzghFormExpiryDate: '',
        policeVerificationNumber: '', policeVerificationIssueDate: '', policeVerificationExpiryDate: '',
        trainingCardNumber: '', trainingCardIssueDate: '', trainingCardExpiryDate: '',
      });
    }
  }, [driver, reset, open]);

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleFileUpload = async (file, folder) => {
    if (!file) return null;
    setUploading(true);
    try {
      const res = await uploadAPI.single(folder, file);
      return res.data.data?.fileUrl || res.data.data?.url || res.data.url || res.data?.data?.path || '';
    } catch (err) {
      toast.error('Upload failed');
      return null;
    } finally {
      setUploading(false);
    }
  };

  const onSubmit = async (data) => {
    let uploadedPhotoUrl = null;
    let uploadedAadharUrl = null;
    let uploadedPanUrl = null;
    let uploadedLicenseUrl = null;

    if (photoFile) {
      uploadedPhotoUrl = await handleFileUpload(photoFile, 'drivers/driverPhoto');
    }
    if (aadharFile) {
      uploadedAadharUrl = await handleFileUpload(aadharFile, 'drivers/aadhar');
    }
    if (panFile) {
      uploadedPanUrl = await handleFileUpload(panFile, 'drivers/pan');
    }
    if (licenseFile) {
      uploadedLicenseUrl = await handleFileUpload(licenseFile, 'drivers/license');
    }
    let uploadedGFormUrl = null;
    let uploadedHzghFormUrl = null;
    let uploadedPoliceVerificationUrl = null;
    let uploadedTrainingCardUrl = null;

    if (gFormFile) {
      uploadedGFormUrl = await handleFileUpload(gFormFile, 'drivers/gForm');
    }
    if (hzghFormFile) {
      uploadedHzghFormUrl = await handleFileUpload(hzghFormFile, 'drivers/hzghForm');
    }
    if (policeVerificationFile) {
      uploadedPoliceVerificationUrl = await handleFileUpload(policeVerificationFile, 'drivers/policeVerification');
    }
    if (trainingCardFile) {
      uploadedTrainingCardUrl = await handleFileUpload(trainingCardFile, 'drivers/trainingCard');
    }

    const payload = {
      name: data.name,
      assignedPlant: data.assignedPlant || undefined,
      phone: data.phone,
      alternatePhone: data.alternatePhone || undefined,
      email: data.email || undefined,
      licenseNumber: data.licenseNumber.toUpperCase(),
      licenseType: data.licenseType,
      licenseExpiryDate: data.licenseExpiryDate,
      employmentType: data.employmentType,
      status: data.status,
      joiningDate: data.joiningDate || undefined,
      address: {
        street: data.addressStreet,
        city: data.addressCity,
        state: data.addressState,
        pincode: data.addressPincode,
      },
      salary: {
        base: Number(data.salaryBase),
        dailyAllowance: Number(data.salaryPerDay),
        perDay: Number(data.salaryPerDay),
        perKm: Number(data.salaryPerDay),
        perTrip: Number(data.salaryPerTrip),
      },
      monthlyAdvance: Number(data.monthlyAdvance),
      bankDetails: {
        accountNumber: data.bankAccountNumber,
        ifscCode: data.bankIfsc,
        bankName: data.bankName,
        accountHolderName: data.bankHolder,
      },
      licenseFileUrl: uploadedLicenseUrl || driver?.licenseFileUrl || undefined,
      documents: {
        aadhar: {
          number: data.aadhaarNumber,
          fileUrl: uploadedAadharUrl || driver?.documents?.aadhar?.fileUrl || undefined
        },
        pan: {
          number: data.panNumber,
          fileUrl: uploadedPanUrl || driver?.documents?.pan?.fileUrl || undefined
        },
        drivingLicense: {
          number: data.licenseNumber,
          fileUrl: uploadedLicenseUrl || driver?.documents?.drivingLicense?.fileUrl || undefined
        },
        driverPhoto: { fileUrl: uploadedPhotoUrl || driver?.documents?.driverPhoto?.fileUrl || undefined },
        gForm: {
          number: data.gFormNumber || undefined,
          issueDate: data.gFormIssueDate || undefined,
          expiryDate: data.gFormExpiryDate || undefined,
          fileUrl: uploadedGFormUrl || driver?.documents?.gForm?.fileUrl || undefined
        },
        hzghForm: {
          number: data.hzghFormNumber || undefined,
          issueDate: data.hzghFormIssueDate || undefined,
          expiryDate: data.hzghFormExpiryDate || undefined,
          fileUrl: uploadedHzghFormUrl || driver?.documents?.hzghForm?.fileUrl || undefined
        },
        policeVerification: {
          number: data.policeVerificationNumber || undefined,
          issueDate: data.policeVerificationIssueDate || undefined,
          expiryDate: data.policeVerificationExpiryDate || undefined,
          fileUrl: uploadedPoliceVerificationUrl || driver?.documents?.policeVerification?.fileUrl || undefined
        },
        trainingCard: {
          number: data.trainingCardNumber || undefined,
          issueDate: data.trainingCardIssueDate || undefined,
          expiryDate: data.trainingCardExpiryDate || undefined,
          fileUrl: uploadedTrainingCardUrl || driver?.documents?.trainingCard?.fileUrl || undefined
        },
      },
      photo: uploadedPhotoUrl || driver?.photo || undefined,
      notes: data.notes,
    };

    try {
      if (isEdit) {
        await updateMutation.mutateAsync(payload);
      } else {
        await createMutation.mutateAsync(payload);
      }
      onClose();
    } catch (err) {
      console.error(err);
      const msg = err?.response?.data?.message || err?.message || 'Failed to save driver. Please check all fields.';
      toast.error(msg);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center pt-[3vh] p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-surface-800 border border-surface-700/60 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[95vh] flex flex-col animate-in fade-in zoom-in">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-surface-700/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400">
              <User size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-surface-100">{isEdit ? 'Edit Driver' : 'Add New Driver'}</h2>
              <p className="text-xs text-surface-400">{isEdit ? 'Update driver details' : 'Register a new driver'}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-surface-700/50 transition">
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <FormProvider {...methods}>
          <form onSubmit={handleSubmit(onSubmit)} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Avatar Upload Container */}
          <div className="flex items-center gap-4 pb-4 mb-2 border-b border-surface-700/60">
            <DriverAvatar
              photoUrl={photoPreview || driver?.documents?.driverPhoto?.fileUrl || driver?.photo}
              name={watch('name') || 'Driver'}
              size="lg"
              borderClass="border-2 border-brand/50 shadow-md"
            />
            <div className="flex flex-col gap-1">
              <label className="btn btn-secondary btn-sm cursor-pointer relative overflow-hidden flex items-center gap-1.5 self-start">
                <Camera size={14} />
                <span>Upload Profile Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="absolute inset-0 opacity-0 cursor-pointer h-full w-full"
                />
              </label>
              <p className="text-[10px] text-surface-400">Accepts PNG, JPG, WEBP. Max size 5MB.</p>
              {photoFile && <span className="text-[10px] text-brand font-medium">Selected: {photoFile.name}</span>}
            </div>
          </div>

          {/* Personal Info */}
          <div>
            <h3 className="text-sm font-semibold text-surface-100 mb-3 flex items-center gap-2">
              <User size={14} className="text-purple-400" /> Personal & Employment
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Full Name" name="name" icon={User} placeholder="Ramesh Kumar" required />
              <div className="form-group mb-0">
                <label className="flex items-center gap-1.5 text-xs font-medium text-surface-400 mb-1">
                  <Building size={13} className="text-surface-400" /> Assigned Plant
                </label>
                <select className="form-select text-sm" {...register('assignedPlant')}>
                  <option value="">Select Plant (Optional)</option>
                  {plantsList.map(p => (
                    <option key={p._id || p.name} value={p.name}>{p.name}</option>
                  ))}
                </select>
              </div>
              <Field label="Phone" name="phone" icon={Phone} placeholder="9876543210" required />
              <Field label="Alternate Phone" name="alternatePhone" icon={Phone} placeholder="Emergency contact" />
              <Field label="Email" name="email" icon={Mail} placeholder="driver@example.com" />
              <Field label="Joining Date" name="joiningDate" icon={Calendar} type="date" />
              <div className="form-group mb-0">
                <label className="flex items-center gap-1.5 text-xs font-medium text-surface-400 mb-1">
                  <Building size={13} className="text-surface-400" /> Employment Type
                </label>
                <select className="form-select text-sm" {...register('employmentType')}>
                  <option value="permanent">Permanent</option>
                  <option value="contractual">Contractual</option>
                  <option value="temporary">Temporary</option>
                </select>
              </div>
              <div className="form-group mb-0">
                <label className="flex items-center gap-1.5 text-xs font-medium text-surface-400 mb-1">
                  <User size={13} className="text-surface-400" /> Status
                </label>
                <select className="form-select text-sm" {...register('status')}>
                  <option value="available">Available</option>
                  <option value="on_trip">On Trip</option>
                  <option value="on_leave">On Leave</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
          </div>

          {/* License Details */}
          <div>
            <h3 className="text-sm font-semibold text-surface-100 mb-3 flex items-center gap-2">
              <IdCard size={14} className="text-purple-400" /> License Details
            </h3>
            <div className="grid grid-cols-3 gap-4">
              <Field label="License Number" name="licenseNumber" icon={IdCard} placeholder="DL-1420..." required upper />
              <div className="form-group mb-0">
                <label className="flex items-center gap-1.5 text-xs font-medium text-surface-400 mb-1">
                  <FileText size={13} className="text-surface-400" /> License Type *
                </label>
                <select className="form-select text-sm" {...register('licenseType')}>
                  <option value="Transport">Transport</option>
                  <option value="HMV">HMV</option>
                  <option value="HPMV">HPMV</option>
                  <option value="HGMV">HGMV</option>
                  <option value="LMV">LMV</option>
                </select>
              </div>
              <Field label="Expiry Date" name="licenseExpiryDate" icon={Calendar} type="date" required />
            </div>
            <div className="form-group mt-3">
              <label className="block text-xs font-medium text-surface-400 mb-1">Upload License Attachment</label>
              <input type="file" accept="image/*,.pdf" onChange={(e) => setLicenseFile(e.target.files[0])} className="form-input text-xs" />
              {licenseFile && <p className="text-[10px] text-brand font-medium">Selected: {licenseFile.name}</p>}
            </div>
          </div>

          {/* Documents */}
          <div>
            <h3 className="text-sm font-semibold text-surface-100 mb-3 flex items-center gap-2">
              <Upload size={14} className="text-purple-400" /> Document IDs & Uploads
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Field label="Aadhaar Number" name="aadhaarNumber" icon={IdCard} placeholder="12-digit UID" />
                <div className="form-group mb-0">
                  <label className="block text-[10px] text-surface-400 font-semibold uppercase">Upload Aadhaar:</label>
                  <input type="file" accept="image/*,.pdf" onChange={(e) => setAadharFile(e.target.files[0])} className="form-input text-xs" />
                  {aadharFile && <p className="text-[10px] text-brand font-medium">Selected: {aadharFile.name}</p>}
                </div>
              </div>
              <div className="space-y-2">
                <Field label="PAN Number" name="panNumber" icon={CreditCard} placeholder="ABCDE1234F" upper />
                <div className="form-group mb-0">
                  <label className="block text-[10px] text-surface-400 font-semibold uppercase">Upload PAN:</label>
                  <input type="file" accept="image/*,.pdf" onChange={(e) => setPanFile(e.target.files[0])} className="form-input text-xs" />
                  {panFile && <p className="text-[10px] text-brand font-medium">Selected: {panFile.name}</p>}
                </div>
              </div>

              {/* G Form */}
              <div className="space-y-2 border border-surface-700/40 p-3 rounded-lg bg-surface-800/30">
                <Field label="G Form Number" name="gFormNumber" icon={FileText} placeholder="Form Number" />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Issue Date" name="gFormIssueDate" type="date" />
                  <Field label="Expiry Date" name="gFormExpiryDate" type="date" />
                </div>
                <div className="form-group mb-0">
                  <label className="block text-[10px] text-surface-400 font-semibold uppercase">Upload G Form:</label>
                  <input type="file" accept="image/*,.pdf" onChange={(e) => setGFormFile(e.target.files[0])} className="form-input text-xs" />
                  {gFormFile && <p className="text-[10px] text-brand font-medium">Selected: {gFormFile.name}</p>}
                </div>
              </div>

              {/* H Form */}
              <div className="space-y-2 border border-surface-700/40 p-3 rounded-lg bg-surface-800/30">
                <Field label="H Form (HZGH) Number" name="hzghFormNumber" icon={FileText} placeholder="Form Number" />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Issue Date" name="hzghFormIssueDate" type="date" />
                  <Field label="Expiry Date" name="hzghFormExpiryDate" type="date" />
                </div>
                <div className="form-group mb-0">
                  <label className="block text-[10px] text-surface-400 font-semibold uppercase">Upload H Form:</label>
                  <input type="file" accept="image/*,.pdf" onChange={(e) => setHzghFormFile(e.target.files[0])} className="form-input text-xs" />
                  {hzghFormFile && <p className="text-[10px] text-brand font-medium">Selected: {hzghFormFile.name}</p>}
                </div>
              </div>

              {/* Police Verification */}
              <div className="space-y-2 border border-surface-700/40 p-3 rounded-lg bg-surface-800/30">
                <Field label="Police Verification Number" name="policeVerificationNumber" icon={IdCard} placeholder="Verification Number" />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Issue Date" name="policeVerificationIssueDate" type="date" />
                  <Field label="Expiry Date" name="policeVerificationExpiryDate" type="date" />
                </div>
                <div className="form-group mb-0">
                  <label className="block text-[10px] text-surface-400 font-semibold uppercase">Upload Police Verification:</label>
                  <input type="file" accept="image/*,.pdf" onChange={(e) => setPoliceVerificationFile(e.target.files[0])} className="form-input text-xs" />
                  {policeVerificationFile && <p className="text-[10px] text-brand font-medium">Selected: {policeVerificationFile.name}</p>}
                </div>
              </div>

              {/* Training Card */}
              <div className="space-y-2 border border-surface-700/40 p-3 rounded-lg bg-surface-800/30">
                <Field label="Training Card Number" name="trainingCardNumber" icon={CreditCard} placeholder="Card Number" />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Issue Date" name="trainingCardIssueDate" type="date" />
                  <Field label="Expiry Date" name="trainingCardExpiryDate" type="date" />
                </div>
                <div className="form-group mb-0">
                  <label className="block text-[10px] text-surface-400 font-semibold uppercase">Upload Training Card:</label>
                  <input type="file" accept="image/*,.pdf" onChange={(e) => setTrainingCardFile(e.target.files[0])} className="form-input text-xs" />
                  {trainingCardFile && <p className="text-[10px] text-brand font-medium">Selected: {trainingCardFile.name}</p>}
                </div>
              </div>
            </div>
          </div>

          {/* Address */}
          <div>
            <h3 className="text-sm font-semibold text-surface-100 mb-3">Address</h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <Field label="Street" name="addressStreet" placeholder="Address line" />
              </div>
              <Field label="City" name="addressCity" placeholder="City" />
              <Field label="State" name="addressState" placeholder="State" />
              <Field label="Pincode" name="addressPincode" placeholder="Pincode" />
            </div>
          </div>

          {/* Salary & Bank */}
          <div>
            <h3 className="text-sm font-semibold text-surface-100 mb-3 flex items-center gap-2">
              <CreditCard size={14} className="text-purple-400" /> Salary & Bank
            </h3>
            <div className="grid grid-cols-4 gap-4">
              <Field label="Base Salary (₹)" name="salaryBase" type="number" placeholder="20000" />
              <Field label="Monthly Advance (₹)" name="monthlyAdvance" type="number" placeholder="5000" />
              <Field label="Daily Allowance (₹/day)" name="salaryPerDay" type="number" placeholder="100" />
              <Field label="Per Trip (₹)" name="salaryPerTrip" type="number" placeholder="500" />
            </div>
            <div className="grid grid-cols-2 gap-4 mt-3">
              <Field label="Bank Account No." name="bankAccountNumber" placeholder="Account number" />
              <Field label="IFSC Code" name="bankIfsc" placeholder="SBIN0001234" upper />
              <Field label="Bank Name" name="bankName" placeholder="SBI" />
              <Field label="Account Holder" name="bankHolder" placeholder="Name as in bank" />
            </div>
          </div>

          {/* Notes */}
          <div className="form-group mb-0">
            <label className="text-xs font-medium text-surface-400 mb-1 block">Remarks</label>
            <textarea rows="2" className="form-textarea text-sm" placeholder="Employment notes..."
              {...register('notes')} />
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-3 border-t border-surface-700/60">
            <button type="button" onClick={onClose} className="btn btn-secondary btn-sm">Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm flex items-center gap-1.5"
              disabled={isSubmitting || createMutation.isPending || updateMutation.isPending || uploading}>
              <Save size={15} />
              {isSubmitting || createMutation.isPending || updateMutation.isPending
                ? 'Saving...' : isEdit ? 'Update Driver' : 'Add Driver'}
            </button>
          </div>
        </form>
        </FormProvider>
      </div>
    </div>
  );
}
