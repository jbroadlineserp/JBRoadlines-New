import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useAuth } from '@hooks/useAuth';
import toast from 'react-hot-toast';
import logoImg from '../../assets/logo.jpeg';
import { FaTruck, FaLock, FaEnvelope, FaEye, FaEyeSlash, FaSpinner, FaUser, FaPhone, FaUserTag } from 'react-icons/fa';

// ── Yup validation schema ───────────────────────────────────────────────────
const signupSchema = yup.object().shape({
  name: yup
    .string()
    .required('Full name is required')
    .min(2, 'Name must be at least 2 characters')
    .max(60, 'Name cannot exceed 60 characters'),
  email: yup
    .string()
    .email('Please enter a valid email address')
    .required('Email is required'),
  phone: yup
    .string()
    .matches(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number')
    .required('Phone number is required'),
  role: yup
    .string()
    .required('Please select a role')
    .oneOf(['manager', 'accountant', 'dispatcher', 'viewer'], 'Invalid role'),
  password: yup
    .string()
    .min(6, 'Password must be at least 6 characters')
    .required('Password is required'),
  confirmPassword: yup
    .string()
    .oneOf([yup.ref('password')], 'Passwords must match')
    .required('Please confirm your password'),
});

export default function SignupPage() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(signupSchema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      role: 'viewer',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (formData) => {
    setIsSubmitting(true);
    try {
      const { confirmPassword, ...payload } = formData;
      await registerUser(payload);
      // Small delay to ensure auth state is fully updated
      setTimeout(() => {
        navigate('/', { replace: true });
      }, 100);
    } catch (err) {
      console.error('Signup error:', err);
      if (!err.response) {
        toast.error('Unable to connect. Check your network.');
      } else {
        const msg = err.response?.data?.message || 'Registration failed';
        toast.error(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8"
      style={{ background: 'radial-gradient(circle at center, var(--color-bg-secondary) 0%, var(--color-bg-primary) 100%)' }}
    >
      <div className="w-full max-w-[480px]">
        {/* ── Brand Header ─────────────────────────────────────────────── */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-surface-800/90 border border-surface-700/80 shadow-glow mb-5 p-1.5 overflow-hidden">
            <img src={logoImg} alt="JB Roadlines Logo" className="w-full h-full object-contain rounded-xl" />
          </div>
          <h1 className="text-2xl font-heading font-extrabold text-surface-100 tracking-tight">
            Create Account
          </h1>
          <p className="text-surface-400 text-sm mt-1.5">
            Register for JB Roadlines ERP Portal
          </p>
        </div>

        {/* ── Signup Card ──────────────────────────────────────────────── */}
        <div className="bg-surface-800/60 backdrop-blur-xl border border-surface-700/50 rounded-2xl p-8 shadow-lg">
          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            {/* Full Name */}
            <div className="mb-4">
              <label htmlFor="name" className="block text-sm font-medium text-surface-300 mb-1.5">
                Full Name
              </label>
              <div className="relative">
                <FaUser className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-500 text-sm" />
                <input
                  id="name"
                  type="text"
                  autoComplete="name"
                  placeholder="e.g. Rajesh Kumar"
                  className={`w-full pl-10 pr-4 py-2.5 bg-surface-700/50 border rounded-lg text-surface-100 text-sm placeholder:text-surface-500 outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 ${errors.name ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : 'border-surface-600'}`}
                  {...register('name')}
                />
              </div>
              {errors.name && (
                <p className="mt-1 text-xs text-red-400">{errors.name.message}</p>
              )}
            </div>

            {/* Email */}
            <div className="mb-4">
              <label htmlFor="email" className="block text-sm font-medium text-surface-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <FaEnvelope className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-500 text-sm" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@jbroadlines.com"
                  className={`w-full pl-10 pr-4 py-2.5 bg-surface-700/50 border rounded-lg text-surface-100 text-sm placeholder:text-surface-500 outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 ${errors.email ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : 'border-surface-600'}`}
                  {...register('email')}
                />
              </div>
              {errors.email && (
                <p className="mt-1 text-xs text-red-400">{errors.email.message}</p>
              )}
            </div>

            {/* Phone */}
            <div className="mb-4">
              <label htmlFor="phone" className="block text-sm font-medium text-surface-300 mb-1.5">
                Phone Number
              </label>
              <div className="relative">
                <FaPhone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-500 text-sm" />
                <input
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="9876543210"
                  className={`w-full pl-10 pr-4 py-2.5 bg-surface-700/50 border rounded-lg text-surface-100 text-sm placeholder:text-surface-500 outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 ${errors.phone ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : 'border-surface-600'}`}
                  {...register('phone')}
                />
              </div>
              {errors.phone && (
                <p className="mt-1 text-xs text-red-400">{errors.phone.message}</p>
              )}
            </div>

            {/* Role */}
            <div className="mb-4">
              <label htmlFor="role" className="block text-sm font-medium text-surface-300 mb-1.5">
                Role
              </label>
              <div className="relative">
                <FaUserTag className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-500 text-sm" />
                <select
                  id="role"
                  className={`w-full pl-10 pr-4 py-2.5 bg-surface-700/50 border rounded-lg text-surface-100 text-sm outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 ${errors.role ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : 'border-surface-600'}`}
                  {...register('role')}
                >
                  <option value="viewer">Viewer (Read Only)</option>
                  <option value="dispatcher">Dispatcher</option>
                  <option value="accountant">Accountant</option>
                  <option value="manager">Manager</option>
                </select>
              </div>
              {errors.role && (
                <p className="mt-1 text-xs text-red-400">{errors.role.message}</p>
              )}
            </div>

            {/* Password */}
            <div className="mb-4">
              <label htmlFor="password" className="block text-sm font-medium text-surface-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-500 text-sm" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Min. 6 characters"
                  className={`w-full pl-10 pr-10 py-2.5 bg-surface-700/50 border rounded-lg text-surface-100 text-sm placeholder:text-surface-500 outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 ${errors.password ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : 'border-surface-600'}`}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-surface-500 hover:text-surface-300 transition-colors p-1"
                  tabIndex={-1}
                >
                  {showPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-red-400">{errors.password.message}</p>
              )}
            </div>

            {/* Confirm Password */}
            <div className="mb-6">
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-surface-300 mb-1.5">
                Confirm Password
              </label>
              <div className="relative">
                <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-500 text-sm" />
                <input
                  id="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  className={`w-full pl-10 pr-4 py-2.5 bg-surface-700/50 border rounded-lg text-surface-100 text-sm placeholder:text-surface-500 outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 ${errors.confirmPassword ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : 'border-surface-600'}`}
                  {...register('confirmPassword')}
                />
              </div>
              {errors.confirmPassword && (
                <p className="mt-1 text-xs text-red-400">{errors.confirmPassword.message}</p>
              )}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 bg-gradient-to-r from-primary-600 to-primary-500 text-white font-semibold rounded-lg shadow-glow hover:from-primary-500 hover:to-primary-400 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <FaSpinner className="animate-spin" />
                  Creating Account…
                </>
              ) : (
                'Create Account'
              )}
            </button>
          </form>
        </div>

        {/* ── Login Link ────────────────────────────────────────────────── */}
        <p className="text-center text-sm text-surface-400 mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-primary-400 hover:text-primary-300 font-semibold transition-colors">
            Sign In
          </Link>
        </p>

        {/* ── Footer ──────────────────────────────────────────────────── */}
        <p className="text-center text-xs text-surface-600 mt-4">
          &copy; {new Date().getFullYear()} JB Roadlines. All rights reserved.
        </p>
      </div>
    </div>
  );
}
