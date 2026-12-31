import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useCreateDriver, usePlants } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { FaArrowLeft, FaSave, FaUser } from 'react-icons/fa';
import { uploadAPI } from '@api';
import toast from 'react-hot-toast';

export default function AddDriverPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: plantsResp } = usePlants();
  const plantsList = plantsResp?.data || [];
  const createDriverMutation = useCreateDriver();

  const [files, setFiles] = useState({
    aadhar: null,
    pan: null,
    license: null,
    gForm: null,
    hzghForm: null,
    policeVerification: null,
    trainingCard: null
  });
  const [uploading, setUploading] = useState(false);

  const canEdit = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);

  useEffect(() => {
    if (user && !canEdit) {
      navigate('/drivers');
    }
  }, [user, canEdit, navigate]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm({
    defaultValues: {
      name: '',
      assignedPlant: '',
      phone: '',
      alternatePhone: '',
      email: '',
      dateOfBirth: '',
      address: {
        street: '',
        city: '',
        state: '',
        pincode: ''
      },
      licenseNumber: '',
      licenseType: 'Transport',
      licenseExpiryDate: '',
      employmentType: 'permanent',
      status: 'available',
      salary: {
        base: 20000,
        dailyAllowance: 100,
        perDay: 100,
        perKm: 100,
        perTrip: 0
      },
      monthlyAdvance: 0,
      bankDetails: {
        accountNumber: '',
        ifscCode: '',
        bankName: '',
        accountHolderName: ''
      },
      documents: {
        aadhar: { number: '' },
        pan: { number: '' },
        gForm: { number: '', issueDate: '', expiryDate: '' },
        hzghForm: { number: '', issueDate: '', expiryDate: '' },
        policeVerification: { number: '', issueDate: '', expiryDate: '' },
        trainingCard: { number: '', issueDate: '', expiryDate: '' }
      },
      notes: ''
    }
  });

  const onSubmit = async (data) => {
    setUploading(true);
    let docUrls = {};
    const entries = Object.entries(files).filter(([, f]) => f);
    for (const [key, file] of entries) {
      try {
        const { data: uploadRes } = await uploadAPI.single(`drivers/${key}`, file);
        docUrls[key] = uploadRes.data?.fileUrl || uploadRes.data?.url || uploadRes.data?.path || '';
      } catch (err) {
        toast.error(`Failed to upload ${key} document.`);
      }
    }
    setUploading(false);

    // Format parameters
    const payload = {
      ...data,
      salary: {
        base: Number(data.salary.base),
        dailyAllowance: Number(data.salary.perDay),
        perDay: Number(data.salary.perDay),
        perKm: Number(data.salary.perDay),
        perTrip: Number(data.salary.perTrip)
      },
      monthlyAdvance: Number(data.monthlyAdvance || 0),
      licenseFileUrl: docUrls.license || undefined,
      documents: {
        aadhar: {
          number: data.documents?.aadhar?.number,
          fileUrl: docUrls.aadhar || undefined
        },
        pan: {
          number: data.documents?.pan?.number,
          fileUrl: docUrls.pan || undefined
        },
        drivingLicense: {
          number: data.licenseNumber,
          fileUrl: docUrls.license || undefined
        },
        gForm: {
          number: data.documents?.gForm?.number,
          issueDate: data.documents?.gForm?.issueDate || undefined,
          expiryDate: data.documents?.gForm?.expiryDate || undefined,
          fileUrl: docUrls.gForm || undefined
        },
        hzghForm: {
          number: data.documents?.hzghForm?.number,
          issueDate: data.documents?.hzghForm?.issueDate || undefined,
          expiryDate: data.documents?.hzghForm?.expiryDate || undefined,
          fileUrl: docUrls.hzghForm || undefined
        },
        policeVerification: {
          number: data.documents?.policeVerification?.number,
          issueDate: data.documents?.policeVerification?.issueDate || undefined,
          expiryDate: data.documents?.policeVerification?.expiryDate || undefined,
          fileUrl: docUrls.policeVerification || undefined
        },
        trainingCard: {
          number: data.documents?.trainingCard?.number,
          issueDate: data.documents?.trainingCard?.issueDate || undefined,
          expiryDate: data.documents?.trainingCard?.expiryDate || undefined,
          fileUrl: docUrls.trainingCard || undefined
        }
      }
    };

    try {
      await createDriverMutation.mutateAsync(payload);
      navigate('/drivers');
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/drivers')} title="Back">
              <FaArrowLeft />
            </button>
            <h1>Hire New Driver</h1>
          </div>
          <p>Register a new driver, licensing validity, and salary structure</p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="card" style={{ maxWidth: '850px', margin: '0 auto' }}>
        <h3 style={{ marginBottom: 'var(--space-md)', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          <FaUser style={{ color: 'var(--color-brand)' }} /> Personal & Employment Details
        </h3>

        {/* Section 1: Personal Info */}
        <div className="grid grid-2 gap-md">
          {/* Driver Name */}
          <div className="form-group">
            <label className="form-label" htmlFor="name">Full Name *</label>
            <input
              id="name"
              type="text"
              placeholder="e.g. Ramesh Kumar"
              className={`form-input ${errors.name ? 'error' : ''}`}
              {...register('name', { required: 'Driver name is required' })}
            />
            {errors.name && <span className="form-error">{errors.name.message}</span>}
          </div>

          {/* Contact Number */}
          <div className="form-group">
            <label className="form-label" htmlFor="phone">Contact Number *</label>
            <input
              id="phone"
              type="text"
              placeholder="e.g. 9876543210"
              className={`form-input ${errors.phone ? 'error' : ''}`}
              {...register('phone', {
                required: 'Phone number is required',
                pattern: {
                  value: /^[6-9]\d{9}$/,
                  message: 'Enter a valid 10-digit Indian mobile number'
                }
              })}
            />
            {errors.phone && <span className="form-error">{errors.phone.message}</span>}
          </div>

          {/* Assigned Plant */}
          <div className="form-group">
            <label className="form-label" htmlFor="assignedPlant">Assigned Plant</label>
            <select
              id="assignedPlant"
              className="form-select"
              {...register('assignedPlant')}
            >
              <option value="">Select Plant (Optional)</option>
              {plantsList.map(p => (
                <option key={p._id || p.name} value={p.name}>{p.name}</option>
              ))}
            </select>
          </div>

          {/* Alternate Contact */}
          <div className="form-group">
            <label className="form-label" htmlFor="alternatePhone">Alternate Contact</label>
            <input
              id="alternatePhone"
              type="text"
              placeholder="Secondary contact number"
              className="form-input"
              {...register('alternatePhone')}
            />
          </div>

          {/* Email */}
          <div className="form-group">
            <label className="form-label" htmlFor="email">Email Address</label>
            <input
              id="email"
              type="email"
              placeholder="driver@jbroadlines.com"
              className="form-input"
              {...register('email')}
            />
          </div>

          {/* Date of Birth */}
          <div className="form-group">
            <label className="form-label" htmlFor="dateOfBirth">Date of Birth</label>
            <input
              id="dateOfBirth"
              type="date"
              className="form-input"
              {...register('dateOfBirth')}
            />
          </div>

          {/* Employment Type */}
          <div className="form-group">
            <label className="form-label" htmlFor="employmentType">Employment Type</label>
            <select
              id="employmentType"
              className="form-select"
              {...register('employmentType')}
            >
              <option value="permanent">Permanent</option>
              <option value="contractual">Contractual</option>
              <option value="temporary">Temporary</option>
            </select>
          </div>
        </div>

        {/* Section 2: License Details */}
        <h3 style={{ margin: 'var(--space-lg) 0 var(--space-md) 0', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          🔒 Commercial License Credentials
        </h3>
        <div className="grid grid-3 gap-sm">
          {/* License Number */}
          <div className="form-group">
            <label className="form-label" htmlFor="licenseNumber">License Number *</label>
            <input
              id="licenseNumber"
              type="text"
              placeholder="e.g. DL-142010006789"
              className={`form-input ${errors.licenseNumber ? 'error' : ''}`}
              style={{ textTransform: 'uppercase' }}
              {...register('licenseNumber', { required: 'License number is required' })}
            />
            {errors.licenseNumber && <span className="form-error">{errors.licenseNumber.message}</span>}
          </div>

          {/* License Type */}
          <div className="form-group">
            <label className="form-label" htmlFor="licenseType">License Category *</label>
            <select
              id="licenseType"
              className="form-select"
              {...register('licenseType', { required: 'License type is required' })}
            >
              <option value="Transport">Transport (Commercial)</option>
              <option value="HMV">HMV (Heavy Motor Vehicle)</option>
              <option value="HPMV">HPMV (Heavy Passenger)</option>
              <option value="HGMV">HGMV (Heavy Goods)</option>
              <option value="LMV">LMV (Light Motor Vehicle)</option>
            </select>
            {errors.licenseType && <span className="form-error">{errors.licenseType.message}</span>}
          </div>

          {/* Expiry Date */}
          <div className="form-group">
            <label className="form-label" htmlFor="licenseExpiryDate">Expiry Date *</label>
            <input
              id="licenseExpiryDate"
              type="date"
              className={`form-input ${errors.licenseExpiryDate ? 'error' : ''}`}
              {...register('licenseExpiryDate', { required: 'Expiry date is required' })}
            />
            {errors.licenseExpiryDate && <span className="form-error">{errors.licenseExpiryDate.message}</span>}
          </div>

          {/* License File Upload */}
          <div className="form-group">
            <label className="form-label">Upload Driving License Attachment</label>
            <input type="file" accept="image/*,.pdf" onChange={(e) => setFiles(prev => ({ ...prev, license: e.target.files[0] }))} className="form-input text-xs" />
            {files.license && <p className="text-[10px] text-brand font-medium">Selected: {files.license.name}</p>}
          </div>
        </div>

        {/* Section 3: Salary and Bank details */}
        <h3 style={{ margin: 'var(--space-lg) 0 var(--space-md) 0', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          💰 Salary Structure & Bank details
        </h3>
        <div className="grid grid-3 gap-sm">
          {/* Base Salary */}
          <div className="form-group">
            <label className="form-label" htmlFor="salaryBase">Base Salary (Monthly)</label>
            <input
              id="salaryBase"
              type="number"
              placeholder="e.g. 20000"
              className="form-input"
              {...register('salary.base')}
            />
          </div>

          {/* Monthly Advance */}
          <div className="form-group">
            <label className="form-label" htmlFor="monthlyAdvance">Monthly Advance Given</label>
            <input
              id="monthlyAdvance"
              type="number"
              placeholder="e.g. 5000"
              className="form-input"
              {...register('monthlyAdvance')}
            />
          </div>

          {/* Day Rate */}
          <div className="form-group">
            <label className="form-label" htmlFor="salaryPerDay">Daily Allowance (₹/day)</label>
            <input
              id="salaryPerDay"
              type="number"
              step="1"
              placeholder="e.g. 100"
              className="form-input"
              {...register('salary.perDay')}
            />
          </div>

          {/* Per Trip Rate */}
          <div className="form-group">
            <label className="form-label" htmlFor="salaryPerTrip">Per Trip Commission</label>
            <input
              id="salaryPerTrip"
              type="number"
              placeholder="e.g. 500"
              className="form-input"
              {...register('salary.perTrip')}
            />
          </div>

          {/* Account Number */}
          <div className="form-group">
            <label className="form-label" htmlFor="bankAccountNumber">Bank Account Number</label>
            <input
              id="bankAccountNumber"
              type="text"
              placeholder="Account number"
              className="form-input"
              {...register('bankDetails.accountNumber')}
            />
          </div>

          {/* IFSC Code */}
          <div className="form-group">
            <label className="form-label" htmlFor="bankIfscCode">Bank IFSC Code</label>
            <input
              id="bankIfscCode"
              type="text"
              placeholder="IFSC Code"
              className="form-input"
              style={{ textTransform: 'uppercase' }}
              {...register('bankDetails.ifscCode')}
            />
          </div>

          {/* Bank Name */}
          <div className="form-group">
            <label className="form-label" htmlFor="bankName">Bank Name</label>
            <input
              id="bankName"
              type="text"
              placeholder="e.g. SBI, HDFC"
              className="form-input"
              {...register('bankDetails.bankName')}
            />
          </div>
        </div>

        {/* Section 4: Aadhar & PAN */}
        <h3 style={{ margin: 'var(--space-lg) 0 var(--space-md) 0', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          📑 Document Identifications
        </h3>
        <div className="grid grid-2 gap-md">
          {/* Aadhar Number */}
          <div className="form-group">
            <label className="form-label" htmlFor="aadharNumber">Aadhar Card Number</label>
            <input
              id="aadharNumber"
              type="text"
              placeholder="12-digit UID number"
              className="form-input"
              {...register('documents.aadhar.number')}
            />
            <div className="flex items-center gap-2 mt-2">
              <label className="text-[10px] text-surface-400 font-semibold uppercase">Upload Aadhaar:</label>
              <input type="file" accept="image/*,.pdf" onChange={(e) => setFiles(prev => ({ ...prev, aadhar: e.target.files[0] }))} className="text-xs text-surface-400" />
            </div>
            {files.aadhar && <p className="text-[10px] text-brand font-medium">Selected: {files.aadhar.name}</p>}
          </div>

          {/* PAN Number */}
          <div className="form-group">
            <label className="form-label" htmlFor="panNumber">PAN Card Number</label>
            <input
              id="panNumber"
              type="text"
              placeholder="10-digit Alpha-numeric"
              className="form-input"
              style={{ textTransform: 'uppercase' }}
              {...register('documents.pan.number')}
            />
            <div className="flex items-center gap-2 mt-2">
              <label className="text-[10px] text-surface-400 font-semibold uppercase">Upload PAN:</label>
              <input type="file" accept="image/*,.pdf" onChange={(e) => setFiles(prev => ({ ...prev, pan: e.target.files[0] }))} className="text-xs text-surface-400" />
            </div>
            {files.pan && <p className="text-[10px] text-brand font-medium">Selected: {files.pan.name}</p>}
          </div>

          {/* G Form */}
          <div className="form-group">
            <label className="form-label" htmlFor="gFormNumber">G Form Number</label>
            <input
              id="gFormNumber"
              type="text"
              placeholder="G Form Number"
              className="form-input"
              {...register('documents.gForm.number')}
            />
            <div className="grid grid-2 gap-sm mt-2">
              <div>
                <label className="text-[10px] text-surface-400 font-semibold uppercase">Issue Date</label>
                <input type="date" className="form-input !py-1 text-xs" {...register('documents.gForm.issueDate')} />
              </div>
              <div>
                <label className="text-[10px] text-surface-400 font-semibold uppercase">Expiry Date</label>
                <input type="date" className="form-input !py-1 text-xs" {...register('documents.gForm.expiryDate')} />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <label className="text-[10px] text-surface-400 font-semibold uppercase">Upload G Form:</label>
              <input type="file" accept="image/*,.pdf" onChange={(e) => setFiles(prev => ({ ...prev, gForm: e.target.files[0] }))} className="text-xs text-surface-400" />
            </div>
            {files.gForm && <p className="text-[10px] text-brand font-medium">Selected: {files.gForm.name}</p>}
          </div>

          {/* H Form (hzghForm) */}
          <div className="form-group">
            <label className="form-label" htmlFor="hzghFormNumber">H Form (HZGH) Number</label>
            <input
              id="hzghFormNumber"
              type="text"
              placeholder="H Form Number"
              className="form-input"
              {...register('documents.hzghForm.number')}
            />
            <div className="grid grid-2 gap-sm mt-2">
              <div>
                <label className="text-[10px] text-surface-400 font-semibold uppercase">Issue Date</label>
                <input type="date" className="form-input !py-1 text-xs" {...register('documents.hzghForm.issueDate')} />
              </div>
              <div>
                <label className="text-[10px] text-surface-400 font-semibold uppercase">Expiry Date</label>
                <input type="date" className="form-input !py-1 text-xs" {...register('documents.hzghForm.expiryDate')} />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <label className="text-[10px] text-surface-400 font-semibold uppercase">Upload H Form:</label>
              <input type="file" accept="image/*,.pdf" onChange={(e) => setFiles(prev => ({ ...prev, hzghForm: e.target.files[0] }))} className="text-xs text-surface-400" />
            </div>
            {files.hzghForm && <p className="text-[10px] text-brand font-medium">Selected: {files.hzghForm.name}</p>}
          </div>

          {/* Police Verification */}
          <div className="form-group">
            <label className="form-label" htmlFor="policeVerificationNumber">Police Verification Number</label>
            <input
              id="policeVerificationNumber"
              type="text"
              placeholder="Verification Number"
              className="form-input"
              {...register('documents.policeVerification.number')}
            />
            <div className="grid grid-2 gap-sm mt-2">
              <div>
                <label className="text-[10px] text-surface-400 font-semibold uppercase">Issue Date</label>
                <input type="date" className="form-input !py-1 text-xs" {...register('documents.policeVerification.issueDate')} />
              </div>
              <div>
                <label className="text-[10px] text-surface-400 font-semibold uppercase">Expiry Date</label>
                <input type="date" className="form-input !py-1 text-xs" {...register('documents.policeVerification.expiryDate')} />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <label className="text-[10px] text-surface-400 font-semibold uppercase">Upload Police Verification:</label>
              <input type="file" accept="image/*,.pdf" onChange={(e) => setFiles(prev => ({ ...prev, policeVerification: e.target.files[0] }))} className="text-xs text-surface-400" />
            </div>
            {files.policeVerification && <p className="text-[10px] text-brand font-medium">Selected: {files.policeVerification.name}</p>}
          </div>

          {/* Training Card */}
          <div className="form-group">
            <label className="form-label" htmlFor="trainingCardNumber">Training Card Number</label>
            <input
              id="trainingCardNumber"
              type="text"
              placeholder="Training Card Number"
              className="form-input"
              {...register('documents.trainingCard.number')}
            />
            <div className="grid grid-2 gap-sm mt-2">
              <div>
                <label className="text-[10px] text-surface-400 font-semibold uppercase">Issue Date</label>
                <input type="date" className="form-input !py-1 text-xs" {...register('documents.trainingCard.issueDate')} />
              </div>
              <div>
                <label className="text-[10px] text-surface-400 font-semibold uppercase">Expiry Date</label>
                <input type="date" className="form-input !py-1 text-xs" {...register('documents.trainingCard.expiryDate')} />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <label className="text-[10px] text-surface-400 font-semibold uppercase">Upload Training Card:</label>
              <input type="file" accept="image/*,.pdf" onChange={(e) => setFiles(prev => ({ ...prev, trainingCard: e.target.files[0] }))} className="text-xs text-surface-400" />
            </div>
            {files.trainingCard && <p className="text-[10px] text-brand font-medium">Selected: {files.trainingCard.name}</p>}
          </div>
        </div>

        {/* Notes */}
        <div className="form-group" style={{ marginTop: 'var(--space-sm)' }}>
          <label className="form-label" htmlFor="notes">Remarks / Employment Notes</label>
          <textarea
            id="notes"
            rows="3"
            placeholder="Add background verifications, medical logs or general comments..."
            className="form-textarea"
            {...register('notes')}
          />
        </div>

        {/* Actions */}
        <div style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '12px',
          borderTop: '1px solid var(--color-border)',
          paddingTop: 'var(--space-md)',
          marginTop: 'var(--space-lg)'
        }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/drivers')}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={isSubmitting || createDriverMutation.isPending || uploading}
          >
            <FaSave /> {isSubmitting || createDriverMutation.isPending || uploading ? 'Saving...' : 'Register Driver'}
          </button>
        </div>
      </form>
    </div>
  );
}
