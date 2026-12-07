import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useCreateCustomer } from '@hooks/useData';
import { FaArrowLeft, FaSave, FaHandshake } from 'react-icons/fa';

export default function AddCustomerPage() {
  const navigate = useNavigate();
  const createCustomerMutation = useCreateCustomer();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting }
  } = useForm({
    defaultValues: {
      companyName: '',
      contactPerson: '',
      phone: '',
      alternatePhone: '',
      email: '',
      gstin: '',
      pan: '',
      billingAddress: {
        street: '',
        city: '',
        state: '',
        pincode: '',
        country: 'India'
      },
      category: 'new',
      creditLimit: 0,
      paymentTerms: 30,
      leadSource: 'direct',
      notes: ''
    }
  });

  const billingAddr = watch('billingAddress');

  const copyBillingAddress = () => {
    setValue('shippingAddress', {
      street: billingAddr.street,
      city: billingAddr.city,
      state: billingAddr.state,
      pincode: billingAddr.pincode,
      country: billingAddr.country
    });
  };

  const onSubmit = async (data) => {
    // Format parameters
    const payload = {
      ...data,
      gstin: data.gstin ? data.gstin.toUpperCase().trim() : undefined,
      pan: data.pan ? data.pan.toUpperCase().trim() : undefined,
      creditLimit: Number(data.creditLimit),
      paymentTerms: Number(data.paymentTerms)
    };

    try {
      await createCustomerMutation.mutateAsync(payload);
      navigate('/customers');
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
            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/customers')} title="Back">
              <FaArrowLeft />
            </button>
            <h1>Add Corporate Client</h1>
          </div>
          <p>Register corporate customers, contract credits, tax identifiers, and addresses</p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="card" style={{ maxWidth: '850px', margin: '0 auto' }}>
        <h3 style={{ marginBottom: 'var(--space-md)', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          <FaHandshake style={{ color: 'var(--color-brand)' }} /> Company profile
        </h3>

        {/* Section 1: Personal Info */}
        <div className="grid grid-2 gap-md">
          {/* Company Name */}
          <div className="form-group">
            <label className="form-label" htmlFor="companyName">Company Name *</label>
            <input
              id="companyName"
              type="text"
              placeholder="e.g. Reliance Logistics Pvt Ltd"
              className={`form-input ${errors.companyName ? 'error' : ''}`}
              {...register('companyName', { required: 'Company name is required' })}
            />
            {errors.companyName && <span className="form-error">{errors.companyName.message}</span>}
          </div>

          {/* Contact Person */}
          <div className="form-group">
            <label className="form-label" htmlFor="contactPerson">Contact Person Full Name</label>
            <input
              id="contactPerson"
              type="text"
              placeholder="e.g. Mukesh Ambani"
              className="form-input"
              {...register('contactPerson')}
            />
          </div>

          {/* Contact Phone */}
          <div className="form-group">
            <label className="form-label" htmlFor="phone">Contact Number *</label>
            <input
              id="phone"
              type="text"
              placeholder="e.g. 9876543210"
              className={`form-input ${errors.phone ? 'error' : ''}`}
              {...register('phone', { required: 'Contact phone is required' })}
            />
            {errors.phone && <span className="form-error">{errors.phone.message}</span>}
          </div>

          {/* Email */}
          <div className="form-group">
            <label className="form-label" htmlFor="email">Email Address</label>
            <input
              id="email"
              type="email"
              placeholder="billing@corporates.com"
              className="form-input"
              {...register('email')}
            />
          </div>
        </div>

        {/* Section 2: Taxation */}
        <h3 style={{ margin: 'var(--space-lg) 0 var(--space-md) 0', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          📑 GST & Tax Registration
        </h3>
        <div className="grid grid-2 gap-md">
          {/* GSTIN */}
          <div className="form-group">
            <label className="form-label" htmlFor="gstin">GSTIN (Goods & Services Tax ID)</label>
            <input
              id="gstin"
              type="text"
              placeholder="e.g. 27AAAAA1111A1Z1"
              className={`form-input ${errors.gstin ? 'error' : ''}`}
              style={{ textTransform: 'uppercase' }}
              {...register('gstin', {
                validate: (value) => {
                  if (!value) return true;
                  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(value) || 'Enter a valid 15-character Indian GSTIN format';
                }
              })}
            />
            {errors.gstin && <span className="form-error">{errors.gstin.message}</span>}
          </div>

          {/* PAN */}
          <div className="form-group">
            <label className="form-label" htmlFor="pan">PAN Card Number</label>
            <input
              id="pan"
              type="text"
              placeholder="e.g. ABCDE1234F"
              className="form-input"
              style={{ textTransform: 'uppercase' }}
              {...register('pan')}
            />
          </div>
        </div>

        {/* Section 3: Billing Address */}
        <h3 style={{ margin: 'var(--space-lg) 0 var(--space-md) 0', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          📍 Billing address
        </h3>
        <div className="grid grid-2 gap-md">
          <div className="form-group">
            <label className="form-label">Street / Area Address</label>
            <input type="text" placeholder="Building no, sector details" className="form-input" {...register('billingAddress.street')} />
          </div>
          <div className="form-group">
            <label className="form-label">City</label>
            <input type="text" placeholder="e.g. Mumbai" className="form-input" {...register('billingAddress.city')} />
          </div>
          <div className="form-group">
            <label className="form-label">State</label>
            <input type="text" placeholder="e.g. Maharashtra" className="form-input" {...register('billingAddress.state')} />
          </div>
          <div className="form-group">
            <label className="form-label">Pincode</label>
            <input type="text" placeholder="6-digit postal code" className="form-input" {...register('billingAddress.pincode')} />
          </div>
        </div>

        {/* Section 4: CRM settings */}
        <h3 style={{ margin: 'var(--space-lg) 0 var(--space-md) 0', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          📊 Credit Limits & Terms
        </h3>
        <div className="grid grid-3 gap-sm">
          {/* Category */}
          <div className="form-group">
            <label className="form-label" htmlFor="category">Category</label>
            <select id="category" className="form-select" {...register('category')}>
              <option value="new">New Client</option>
              <option value="regular">Regular</option>
              <option value="premium">Premium</option>
              <option value="occasional">Occasional</option>
              <option value="blacklisted">Blacklisted</option>
            </select>
          </div>

          {/* Credit Limit */}
          <div className="form-group">
            <label className="form-label" htmlFor="creditLimit">Credit Limit (INR)</label>
            <input id="creditLimit" type="number" placeholder="e.g. 500000" className="form-input" {...register('creditLimit')} />
          </div>

          {/* Payment Terms */}
          <div className="form-group">
            <label className="form-label" htmlFor="paymentTerms">Due Payment Cycle (Days)</label>
            <input id="paymentTerms" type="number" placeholder="e.g. 30" className="form-input" {...register('paymentTerms')} />
          </div>
        </div>

        <div className="form-group" style={{ marginTop: 'var(--space-sm)' }}>
          <label className="form-label" htmlFor="notes">Special contract conditions / Remarks</label>
          <textarea id="notes" rows="3" placeholder="Specify contractual freight terms, billing preferences..." className="form-textarea" {...register('notes')} />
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
            onClick={() => navigate('/customers')}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={isSubmitting || createCustomerMutation.isPending}
          >
            <FaSave /> {isSubmitting || createCustomerMutation.isPending ? 'Saving...' : 'Register Customer'}
          </button>
        </div>
      </form>
    </div>
  );
}
