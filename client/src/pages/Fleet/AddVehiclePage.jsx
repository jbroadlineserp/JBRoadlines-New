import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useCreateVehicle, usePlants } from '@hooks/useData';
import { uploadAPI } from '@api';
import toast from 'react-hot-toast';
import {
  FaArrowLeft, FaSave, FaTruck, FaCheck, FaChevronRight,
  FaChevronLeft, FaUpload, FaInfoCircle, FaFileContract,
} from 'react-icons/fa';

const STEPS = [
  { key: 'basic',     label: 'Basic Info',          icon: <FaInfoCircle /> },
  { key: 'compliance',label: 'Compliance Details', icon: <FaFileContract /> },
  { key: 'documents', label: 'Documents Upload',     icon: <FaUpload /> },
];

const CURRENT_YEAR = new Date().getFullYear();

// ── Validation schemas per step ──────────────────────────────────────────────
const basicSchema = yup.object({
  registrationNumber: yup
    .string()
    .required('Registration number is required')
    .matches(/^[A-Z]{2}[ -]?[0-9]{2}[ -]?[A-Z]{1,2}[ -]?[0-9]{4}$/i, 'Valid Indian format: MH-12-PQ-9876'),
  vehicleType: yup.string().required('Type is required'),
  make: yup.string().required('Make is required'),
  model: yup.string().required('Model is required'),
  year: yup
    .number()
    .typeError('Year is required')
    .required('Year is required')
    .min(1990, 'Year must be ≥ 1990')
    .max(CURRENT_YEAR + 1, `Year must be ≤ ${CURRENT_YEAR + 1}`),
  fuelType: yup.string().required('Fuel type is required'),
  capacityValue: yup.number().typeError('Required').min(0.1, 'Must be > 0').required('Capacity is required'),
  capacityUnit: yup.string().default('tons'),
  currentLocation: yup.string(),
  emiAmount: yup.number().typeError('Enter valid EMI amount').nullable().transform((v, o) => (o === '' ? null : v)).optional(),
  loanClosingDate: yup.string().nullable().optional(),
});

const complianceSchema = yup.object({
  rcExpiry: yup.date().typeError('Enter a date').nullable().optional(),
  insExpiry: yup.date().typeError('Enter a date').nullable().optional(),
  fitnessExpiry: yup.date().typeError('Enter a date').nullable().optional(),
  pollutionExpiry: yup.date().typeError('Enter a date').nullable().optional(),
  nationalPermitExpiry: yup.date().typeError('Enter a date').nullable().optional(),
  statePermitExpiry: yup.date().typeError('Enter a date').nullable().optional(),
  lifetimeTaxExpiry: yup.date().typeError('Enter a date').nullable().optional(),
  cllExpiry: yup.date().typeError('Enter a date').nullable().optional(),
  loanClosingExpiry: yup.date().typeError('Enter a date').nullable().optional(),
  cylinderInsuranceExpiry: yup.date().typeError('Enter a date').nullable().optional(),
});

// ── Document configurations for looping ──────────────────────────────────────
const VEHICLE_DOCS_CONFIG = [
  { key: 'rc', label: 'Registration Certificate (RC)', numField: 'rcNumber', expField: 'rcExpiry', hasExpiry: true },
  { key: 'insurance', label: 'Insurance Policy', numField: 'insPolicy', expField: 'insExpiry', hasExpiry: true, extra: { label: 'Provider', field: 'insProvider' } },
  { key: 'fitness', label: 'Fitness Certificate', numField: 'fitnessCert', expField: 'fitnessExpiry', hasExpiry: true },
  { key: 'pollution', label: 'Pollution Under Control (PUC)', numField: 'pollutionCert', expField: 'pollutionExpiry', hasExpiry: true },
  { key: 'nationalPermit', label: 'National Permit', numField: 'nationalPermitNumber', expField: 'nationalPermitExpiry', hasExpiry: true },
  { key: 'statePermit', label: 'State Permit', numField: 'statePermitNumber', expField: 'statePermitExpiry', hasExpiry: true },
  { key: 'lifetimeTax', label: 'Lifetime Tax Document', numField: 'lifetimeTaxNumber', expField: 'lifetimeTaxExpiry', hasExpiry: false },
  { key: 'cll', label: 'Carriers legal Liability policy (CLL)', numField: 'cllNumber', expField: 'cllExpiry', hasExpiry: true },
  { key: 'loanClosing', label: 'Loan Closing Date', numField: 'loanClosingNumber', expField: 'loanClosingExpiry', hasExpiry: true },
  { key: 'cylinderInsurance', label: 'VLTD', numField: 'cylinderInsurancePolicy', expField: 'cylinderInsuranceExpiry', hasExpiry: true, extra: { label: 'Provider', field: 'cylinderInsuranceProvider' } },
  { key: 'speedGovernor', label: 'Speed Governor', numField: 'speedGovernorNumber', hasExpiry: false },
  { key: 'absCertificate', label: 'ABS Certificate', numField: 'absCertificateNumber', hasExpiry: false },
];

export default function AddVehiclePage() {
  const navigate = useNavigate();
  const createMutation = useCreateVehicle();
  const { data: plantsResp } = usePlants({ all: 'true' });
  const plants = plantsResp?.data || [];
  const [step, setStep] = useState(0);
  const [uploading, setUploading] = useState(false);

  // ── Files state (step 3) ─────────────────────────────────────────────────
  const [files, setFiles] = useState({
    rc: null,
    insurance: null,
    fitness: null,
    pollution: null,
    nationalPermit: null,
    statePermit: null,
    lifetimeTax: null,
    cll: null,
    loanClosing: null,
    cylinderInsurance: null,
    speedGovernor: null,
    absCertificate: null,
  });

  const { register, handleSubmit, trigger, formState: { errors, isSubmitting }, getValues, watch, setValue } = useForm({
    resolver: yupResolver(basicSchema),
    defaultValues: {
      registrationNumber: '',
      vehicleType: 'truck',
      make: '',
      model: '',
      year: CURRENT_YEAR,
      fuelType: 'diesel',
      capacityValue: '',
      capacityUnit: 'tons',
      currentLocation: '',
      emiAmount: '',
      loanClosingDate: '',
      rcNumber: '',
      rcExpiry: '',
      insPolicy: '',
      insProvider: '',
      insExpiry: '',
      fitnessCert: '',
      fitnessExpiry: '',
      nationalPermitNumber: '',
      nationalPermitExpiry: '',
      statePermitNumber: '',
      statePermitExpiry: '',
      lifetimeTaxNumber: '',
      lifetimeTaxExpiry: '',
      cllNumber: '',
      cllExpiry: '',
      loanClosingNumber: '',
      loanClosingExpiry: '',
      cylinderInsurancePolicy: '',
      cylinderInsuranceProvider: '',
      cylinderInsuranceExpiry: '',
      speedGovernorNumber: '',
      absCertificateNumber: '',
      status: 'idle',
      notes: '',
    },
  });

  const watchYear = watch('year');

  useEffect(() => {
    if (watchYear) {
      const yearNum = Number(watchYear);
      if (!isNaN(yearNum) && yearNum > 1900 && yearNum < 2100) {
        setValue('rcExpiry', `${yearNum + 15}-12-31`);
      }
    }
  }, [watchYear, setValue]);

  // ── Navigation ────────────────────────────────────────────────────────────
  const step0Fields = [
    'registrationNumber', 'vehicleType', 'make', 'model',
    'year', 'fuelType', 'capacityValue',
  ];

  const handleNext = async () => {
    if (step === 0) {
      const valid = await trigger(step0Fields);
      if (!valid) return;
    }
    // step 1 is all optional — advance without validation
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };
  const handleBack = () => setStep((s) => Math.max(s - 1, 0));

  // ── File uploader helper ──────────────────────────────────────────────────
  const uploadDocuments = async () => {
    const uploaded = {};
    const entries = Object.entries(files).filter(([, f]) => f);
    if (entries.length === 0) return {};

    setUploading(true);
    for (const [key, file] of entries) {
      try {
        const { data } = await uploadAPI.single(`vehicles/${key}`, file);
        uploaded[key] = data.data?.fileUrl || data.data?.url || data.data?.path || '';
      } catch {
        toast.error(`Failed to upload ${key} document.`);
      }
    }
    setUploading(false);
    return uploaded;
  };

  // ── Final submit ──────────────────────────────────────────────────────────
  const onSubmit = async () => {
    if (step === 1) {
      const valid = await trigger();
      if (!valid) return;
    }

    const vals = getValues();
    const docUrls = await uploadDocuments();

    const payload = {
      registrationNumber: vals.registrationNumber.toUpperCase().trim(),
      vehicleType: vals.vehicleType,
      make: vals.make,
      model: vals.model,
      year: Number(vals.year),
      fuelType: vals.fuelType,
      capacity: { value: Number(vals.capacityValue), unit: vals.capacityUnit },
      currentLocation: vals.currentLocation,
      status: vals.status || 'idle',
      notes: vals.notes || '',
      emiAmount: vals.emiAmount ? Number(vals.emiAmount) : 0,
      loanClosingDate: vals.loanClosingDate || vals.loanClosingExpiry || null,
      documents: {
        rc: { number: vals.rcNumber, expiryDate: vals.rcExpiry || undefined, fileUrl: docUrls.rc },
        insurance: { policyNumber: vals.insPolicy, provider: vals.insProvider, expiryDate: vals.insExpiry || undefined, fileUrl: docUrls.insurance },
        fitness: { certificateNumber: vals.fitnessCert, expiryDate: vals.fitnessExpiry || undefined, fileUrl: docUrls.fitness },
        pollution: { certificateNumber: vals.pollutionCert, expiryDate: vals.pollutionExpiry || undefined, fileUrl: docUrls.pollution },
        nationalPermit: { number: vals.nationalPermitNumber, expiryDate: vals.nationalPermitExpiry || undefined, fileUrl: docUrls.nationalPermit },
        statePermit: { number: vals.statePermitNumber, expiryDate: vals.statePermitExpiry || undefined, fileUrl: docUrls.statePermit },
        lifetimeTax: { number: vals.lifetimeTaxNumber, expiryDate: vals.lifetimeTaxExpiry || undefined, fileUrl: docUrls.lifetimeTax },
        cll: { number: vals.cllNumber, expiryDate: vals.cllExpiry || undefined, fileUrl: docUrls.cll },
        loanClosing: { number: vals.loanClosingNumber, amount: vals.emiAmount ? Number(vals.emiAmount) : undefined, expiryDate: vals.loanClosingDate || vals.loanClosingExpiry || undefined, fileUrl: docUrls.loanClosing },
        cylinderInsurance: { policyNumber: vals.cylinderInsurancePolicy, provider: vals.cylinderInsuranceProvider, expiryDate: vals.cylinderInsuranceExpiry || undefined, fileUrl: docUrls.cylinderInsurance },
        speedGovernor: { number: vals.speedGovernorNumber, fileUrl: docUrls.speedGovernor },
        absCertificate: { number: vals.absCertificateNumber, fileUrl: docUrls.absCertificate },
      },
    };

    try {
      await createMutation.mutateAsync(payload);
      navigate('/fleet');
    } catch { /* handled by hook */ }
  };

  const handleFileChange = (key) => (e) => {
    const file = e.target.files?.[0];
    if (file) setFiles((prev) => ({ ...prev, [key]: file }));
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/fleet')} className="p-2 rounded-lg border border-surface-600 text-surface-400 hover:text-surface-100 hover:bg-surface-700/50 transition-colors">
          <FaArrowLeft size={14} />
        </button>
        <div>
          <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-surface-100">Add New Vehicle</h1>
          <p className="text-surface-400 text-sm">Register a new transport asset in the fleet</p>
        </div>
      </div>

      {/* ── Progress Indicator ───────────────────────────────────────────── */}
      <div className="flex items-center gap-0 overflow-x-auto py-2">
        {STEPS.map((s, i) => (
          <div key={s.key} className="flex items-center flex-1 last:flex-none">
            <button
              onClick={() => i < step && setStep(i)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-all ${
                i < step
                  ? 'bg-green-500/10 text-green-400 border border-green-500/30 cursor-pointer'
                  : i === step
                  ? 'bg-primary-600/10 text-primary-400 border border-primary-500/30'
                  : 'bg-surface-800 text-surface-600 border border-surface-700/50'
              }`}
            >
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                i < step ? 'bg-green-500 text-white' : i === step ? 'bg-primary-600 text-white' : 'bg-surface-700 text-surface-500'
              }`}>
                {i < step ? <FaCheck size={10} /> : i + 1}
              </span>
              <span className="hidden sm:inline">{s.label}</span>
            </button>
            {i < STEPS.length - 1 && (
              <div className={`flex-1 h-0.5 mx-2 min-w-[30px] ${i < step ? 'bg-green-500/40' : 'bg-surface-700'}`} />
            )}
          </div>
        ))}
      </div>

      {/* ── Step Content ─────────────────────────────────────────────────── */}
      <div className="bg-surface-800 border border-surface-700/50 rounded-xl p-5 sm:p-6">
        {/* ════ Step 0: Basic Info ════ */}
        {step === 0 && (
          <div className="space-y-4">
            <h3 className="font-heading font-semibold text-surface-100 text-lg flex items-center gap-2 mb-2">
              <FaInfoCircle className="text-primary-400" /> Basic Vehicle Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Registration Number *" error={errors.registrationNumber?.message}>
                <input
                  placeholder="MH-12-PQ-9876"
                  className="form-input uppercase"
                  {...register('registrationNumber')}
                />
              </FormField>

              <FormField label="Vehicle Type *" error={errors.vehicleType?.message}>
                <select className="form-select" {...register('vehicleType')}>
                  <option value="truck">Truck</option>
                  <option value="trailer">Trailer</option>
                  <option value="tanker">Tanker</option>
                  <option value="container">Container</option>
                  <option value="pickup">Pickup</option>
                  <option value="lcv">LCV</option>
                  <option value="other">Other</option>
                </select>
              </FormField>

              <FormField label="Make *" error={errors.make?.message}>
                <input placeholder="e.g. Tata, Ashok Leyland" className="form-input" {...register('make')} />
              </FormField>

              <FormField label="Model *" error={errors.model?.message}>
                <input placeholder="e.g. Signa 4825.T" className="form-input" {...register('model')} />
              </FormField>

              <FormField label="Year *" error={errors.year?.message}>
                <input type="number" placeholder={String(CURRENT_YEAR)} className="form-input" {...register('year')} />
              </FormField>

              <FormField label="Fuel Type *" error={errors.fuelType?.message}>
                <select className="form-select" {...register('fuelType')}>
                  <option value="diesel">Diesel</option>
                  <option value="cng">CNG</option>
                  <option value="petrol">Petrol</option>
                  <option value="electric">Electric</option>
                  <option value="hybrid">Hybrid</option>
                </select>
              </FormField>

              <FormField label="Carrying Capacity *" error={errors.capacityValue?.message}>
                <div className="flex gap-2">
                  <input type="number" placeholder="25" className="form-input flex-1" step="0.1" {...register('capacityValue')} />
                  <select className="form-select w-24" {...register('capacityUnit')}>
                    <option value="tons">Tons</option>
                    <option value="kg">Kg</option>
                    <option value="liters">Liters</option>
                    <option value="cbm">CBM</option>
                  </select>
                </div>
              </FormField>

              <FormField label="Depot / Location">
                <select className="form-select w-full" {...register('currentLocation')}>
                  <option value="">-- Select Plant --</option>
                  {plants.map(plant => (
                    <option key={plant._id} value={plant.name} disabled={!plant.isActive}>
                      {plant.name} {!plant.isActive ? '(Inactive)' : ''}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Initial Status">
                <select className="form-select" {...register('status')}>
                  <option value="idle">Idle (Available)</option>
                  <option value="maintenance">Under Maintenance</option>
                  <option value="retired">Retired</option>
                </select>
              </FormField>

              <FormField label="Monthly EMI Amount (₹)" error={errors.emiAmount?.message}>
                <input
                  type="number"
                  step="0.01"
                  placeholder="e.g. 25000"
                  className="form-input"
                  {...register('emiAmount')}
                />
              </FormField>

              <FormField label="Loan Closing Date" error={errors.loanClosingDate?.message}>
                <input
                  type="date"
                  className="form-input"
                  {...register('loanClosingDate')}
                />
              </FormField>
            </div>

            <FormField label="Notes">
              <textarea rows={3} placeholder="Any additional remarks…" className="form-textarea" {...register('notes')} />
            </FormField>
          </div>
        )}

        {/* ════ Step 1: Registration & Compliance ════ */}
        {step === 1 && (
          <div className="space-y-4">
            <h3 className="font-heading font-semibold text-surface-100 text-lg flex items-center gap-2 mb-2">
              <FaFileContract className="text-primary-400" /> Compliance Details &amp; Dates
            </h3>
            <p className="text-surface-500 text-sm -mt-2 mb-4">All fields optional — fill what you have now, update later.</p>

            <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
              {VEHICLE_DOCS_CONFIG.map((doc) => (
                <div key={doc.key} className="border border-surface-700/50 rounded-lg p-4 bg-surface-900/20">
                  <h4 className="text-sm font-semibold text-surface-200 mb-3">{doc.label}</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <FormField label="Document Number">
                      <input placeholder="Document Number" className="form-input" {...register(doc.numField)} />
                    </FormField>

                    {doc.extra && (
                      <FormField label={doc.extra.label}>
                        <input placeholder={doc.extra.label} className="form-input" {...register(doc.extra.field)} />
                      </FormField>
                    )}

                    {doc.hasExpiry && (
                      <FormField label="Expiry Date" error={errors[doc.expField]?.message}>
                        <input type="date" className="form-input" {...register(doc.expField)} />
                      </FormField>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ════ Step 2: Documents Upload ════ */}
        {step === 2 && (
          <div className="space-y-4">
            <h3 className="font-heading font-semibold text-surface-100 text-lg flex items-center gap-2 mb-2">
              <FaUpload className="text-primary-400" /> Upload Document Scans (PDF)
            </h3>
            <p className="text-surface-500 text-sm -mt-2 mb-4">
              Upload scanned copies of documents in PDF format. (max 5MB each).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[500px] overflow-y-auto pr-2">
              {VEHICLE_DOCS_CONFIG.map((doc) => (
                <label
                  key={doc.key}
                  className={`flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed cursor-pointer transition-all ${
                    files[doc.key]
                      ? 'border-green-500/40 bg-green-500/5'
                      : 'border-surface-600 hover:border-primary-500/50 hover:bg-surface-700/30'
                  }`}
                >
                  {files[doc.key] ? (
                    <>
                      <FaCheck className="text-green-400 text-xl" />
                      <span className="text-green-400 text-xs font-semibold truncate max-w-[200px]">{files[doc.key].name}</span>
                      <span className="text-surface-500 text-[10px]">{(files[doc.key].size / 1024).toFixed(0)} KB</span>
                    </>
                  ) : (
                    <>
                      <FaUpload className="text-surface-500 text-lg" />
                      <span className="text-surface-400 text-xs font-medium text-center">{doc.label} (PDF)</span>
                      <span className="text-surface-600 text-[10px]">Click to upload</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept=".pdf"
                    className="hidden"
                    onChange={handleFileChange(doc.key)}
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ── Navigation Buttons ───────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={handleBack}
          disabled={step === 0}
          className="px-4 py-2.5 rounded-lg border border-surface-600 text-surface-400 hover:text-surface-100 hover:bg-surface-700/50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-sm font-semibold flex items-center gap-1.5"
        >
          <FaChevronLeft size={12} /> Back
        </button>

        {step < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={handleNext}
            className="px-5 py-2.5 bg-primary-600 hover:bg-primary-500 text-white rounded-lg text-sm font-semibold transition-colors shadow-glow flex items-center gap-1.5"
          >
            Next <FaChevronRight size={12} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSubmit}
            disabled={isSubmitting || createMutation.isPending || uploading}
            className="px-5 py-2.5 bg-green-600 hover:bg-green-500 text-white rounded-lg text-sm font-semibold transition-colors shadow-glow disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            <FaSave size={14} />
            {uploading ? 'Uploading PDF…' : createMutation.isPending ? 'Registering…' : 'Register Vehicle'}
          </button>
        )}
      </div>
    </div>
  );
}

function FormField({ label, error, children }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-surface-400 uppercase tracking-wider">{label}</label>
      {children}
      {error && <p className="text-xs text-red-400 mt-0.5">{error}</p>}
    </div>
  );
}
