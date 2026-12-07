import { useEffect } from 'react';
import { useForm, FormProvider, useFormContext } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useCreateCustomer, useUpdateCustomer } from '@hooks/useData';
import { X, Save, Building2, Phone, Mail, MapPin, CreditCard, Hash } from 'lucide-react';

const GST_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

// GST checksum validation
const validateGSTChecksum = (gstin) => {
  if (!gstin || !GST_REGEX.test(gstin)) return false;
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const codePoints = gstin.toUpperCase().split('').map(c => chars.indexOf(c));
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let factor = (i % 2 === 0) ? 1 : 2;
    let product = codePoints[i] * factor;
    sum += Math.floor(product / chars.length) + (product % chars.length);
  }
  const checksum = (chars.length - (sum % chars.length)) % chars.length;
  return checksum === codePoints[14];
};

const VALID_STATE_CODES = [
  '01','02','03','04','05','06','07','08','09','10',
  '11','12','13','14','15','16','17','18','19','20',
  '21','22','23','24','25','26','27','28','29','30',
  '31','32','33','34','35','36','37','38',
];

const schema = yup.object().shape({
  companyName: yup.string().required('Company name is required').max(120),
  contactPerson: yup.string().max(60),
  phone: yup.string().required('Phone is required').matches(/^[6-9]\d{9}$/, 'Enter valid 10-digit mobile'),
  email: yup.string().email('Invalid email'),
  gstin: yup.string().matches(GST_REGEX, { message: 'Invalid 15-char GSTIN format', excludeEmptyString: true })
    .test('state-code', 'Invalid state code (first 2 digits)', (val) => !val || VALID_STATE_CODES.includes(val.substring(0, 2)))
    .test('checksum', 'GSTIN checksum invalid', (val) => !val || validateGSTChecksum(val)),
  addressStreet: yup.string(),
  addressCity: yup.string(),
  addressState: yup.string(),
  addressPincode: yup.string().matches(/^\d{6}$/, 'Invalid 6-digit pincode').nullable().transform((v, o) => o === '' ? null : v),
  creditLimit: yup.number().transform((v, o) => o === '' ? 0 : v).default(0),
  category: yup.string().default('new'),
});

const Field = ({ label, icon: Icon, name, type = 'text', placeholder = '', required = false, upper = false, children }) => {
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

export default function CustomerFormModal({ open, onClose, customer = null }) {
  const createMutation = useCreateCustomer();
  const updateMutation = useUpdateCustomer(customer?._id);

  const isEdit = !!customer;

  const methods = useForm({
    resolver: yupResolver(schema),
    defaultValues: {
      companyName: '', contactPerson: '', phone: '', email: '', gstin: '',
      addressStreet: '', addressCity: '', addressState: '', addressPincode: '',
      creditLimit: 0, category: 'new',
    },
  });

  const {
    register, handleSubmit, reset, formState: { errors, isSubmitting },
  } = methods;

  useEffect(() => {
    if (customer) {
      reset({
        companyName: customer.companyName || '',
        contactPerson: customer.contactPerson || '',
        phone: customer.phone || '',
        email: customer.email || '',
        gstin: customer.gstin || '',
        addressStreet: customer.billingAddress?.street || '',
        addressCity: customer.billingAddress?.city || '',
        addressState: customer.billingAddress?.state || '',
        addressPincode: customer.billingAddress?.pincode || '',
        creditLimit: customer.creditLimit || 0,
        category: customer.category || 'new',
      });
    } else {
      reset({
        companyName: '', contactPerson: '', phone: '', email: '', gstin: '',
        addressStreet: '', addressCity: '', addressState: '', addressPincode: '',
        creditLimit: 0, category: 'new',
      });
    }
  }, [customer, reset, open]);

  const onSubmit = async (data) => {
    const payload = {
      companyName: data.companyName,
      contactPerson: data.contactPerson,
      phone: data.phone,
      email: data.email,
      gstin: data.gstin ? data.gstin.toUpperCase().trim() : undefined,
      billingAddress: {
        street: data.addressStreet,
        city: data.addressCity,
        state: data.addressState,
        pincode: data.addressPincode,
        country: 'India',
      },
      creditLimit: Number(data.creditLimit),
      category: data.category,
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
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center pt-[5vh] p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-surface-800 border border-surface-700/60 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col animate-in fade-in zoom-in">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-surface-700/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-brand/10 text-brand">
              <Building2 size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-surface-100">
                {isEdit ? 'Edit Customer' : 'Add New Customer'}
              </h2>
              <p className="text-xs text-surface-400">
                {isEdit ? 'Update customer details' : 'Register a new corporate client'}
              </p>
            </div>
          </div>
          <button onClick={onClose}
            className="p-1.5 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-surface-700/50 transition">
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <FormProvider {...methods}>
          <form onSubmit={handleSubmit(onSubmit)} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Company Info */}
          <div>
            <h3 className="text-sm font-semibold text-surface-100 mb-3 flex items-center gap-2">
              <Building2 size={14} className="text-brand" /> Company Profile
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 sm:col-span-1">
                <Field label="Company Name" name="companyName" icon={Building2} placeholder="e.g. Reliance Logistics" required />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <Field label="Contact Person" name="contactPerson" icon={Building2} placeholder="e.g. Mukesh Ambani" />
              </div>
              <Field label="Phone" name="phone" icon={Phone} placeholder="9876543210" required />
              <Field label="Email" name="email" icon={Mail} placeholder="billing@company.com" />
            </div>
          </div>

          {/* GST & Tax */}
          <div>
            <h3 className="text-sm font-semibold text-surface-100 mb-3 flex items-center gap-2">
              <Hash size={14} className="text-brand" /> GST & Tax Details
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 sm:col-span-1">
                <Field label="GSTIN" name="gstin" icon={Hash} placeholder="22AAAAA0000A1Z5" upper />
              </div>
            </div>
          </div>

          {/* Address */}
          <div>
            <h3 className="text-sm font-semibold text-surface-100 mb-3 flex items-center gap-2">
              <MapPin size={14} className="text-brand" /> Billing Address
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <Field label="Street" name="addressStreet" icon={MapPin} placeholder="Building, Area, Road" />
              </div>
              <Field label="City" name="addressCity" icon={MapPin} placeholder="Mumbai" />
              <Field label="State" name="addressState" icon={MapPin} placeholder="Maharashtra" />
              <Field label="Pincode" name="addressPincode" icon={MapPin} placeholder="400001" />
            </div>
          </div>

          {/* Credit & Terms */}
          <div>
            <h3 className="text-sm font-semibold text-surface-100 mb-3 flex items-center gap-2">
              <CreditCard size={14} className="text-brand" /> Credit & Category
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Credit Limit (₹)" name="creditLimit" icon={CreditCard} placeholder="500000" type="number" />
              <div className="form-group mb-0">
                <label className="flex items-center gap-1.5 text-xs font-medium text-surface-400 mb-1">
                  <CreditCard size={13} className="text-surface-400" /> Category
                </label>
                <select className="form-select text-sm" {...register('category')}>
                  <option value="new">New Client</option>
                  <option value="regular">Regular</option>
                  <option value="premium">Premium</option>
                  <option value="occasional">Occasional</option>
                  <option value="blacklisted">Blacklisted</option>
                </select>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-3 border-t border-surface-700/60">
            <button type="button" onClick={onClose}
              className="btn btn-secondary btn-sm">
              Cancel
            </button>
            <button type="submit"
              className="btn btn-primary btn-sm flex items-center gap-1.5"
              disabled={isSubmitting || createMutation.isPending || updateMutation.isPending}>
              <Save size={15} />
              {isSubmitting || createMutation.isPending || updateMutation.isPending
                ? 'Saving...' : isEdit ? 'Update Customer' : 'Add Customer'}
            </button>
          </div>
        </form>
        </FormProvider>
      </div>
    </div>
  );
}
