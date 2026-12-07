import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useAuth } from '@hooks/useAuth';
import toast from 'react-hot-toast';
import logoImg from '../../assets/logo.jpeg';
import { FaTruck, FaLock, FaEnvelope, FaEye, FaEyeSlash, FaSpinner } from 'react-icons/fa';

// ── Yup validation schema ───────────────────────────────────────────────────
const loginSchema = yup.object().shape({
  email: yup
    .string()
    .email('Please enter a valid email address')
    .required('Email is required'),
  password: yup
    .string()
    .min(6, 'Password must be at least 6 characters')
    .required('Password is required'),
  rememberMe: yup.boolean().default(false),
});

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Redirect path after login (preserved from ProtectedRoute)
  const from = location.state?.from?.pathname || '/';

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
      rememberMe: false,
    },
  });

  const onSubmit = async (formData) => {
    setIsSubmitting(true);
    try {
      await login(formData);
      navigate(from, { replace: true });
    } catch (err) {
      if (!err.response) {
        toast.error('Unable to connect. Check your network.');
      } else {
        toast.error(err.response.data?.message || 'Invalid credentials.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8"
      style={{ background: 'radial-gradient(circle at center, var(--color-bg-secondary) 0%, var(--color-bg-primary) 100%)' }}
    >
      <div className="w-full max-w-[440px]">
        {/* ── Brand Header ─────────────────────────────────────────────── */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-surface-800/90 border border-surface-700/80 shadow-glow mb-5 p-1.5 overflow-hidden">
            <img src={logoImg} alt="JB Roadlines Logo" className="w-full h-full object-contain rounded-xl" />
          </div>
          <h1 className="text-2xl font-heading font-extrabold text-surface-100 tracking-tight">
            JB Roadlines
          </h1>
          <p className="text-surface-400 text-sm mt-1.5">
            Enterprise Transport Management ERP
          </p>
        </div>

        {/* ── Login Card ──────────────────────────────────────────────── */}
        <div className="bg-surface-800/60 backdrop-blur-xl border border-surface-700/50 rounded-2xl p-8 shadow-lg">
          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            {/* Email */}
            <div className="mb-5">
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

            {/* Password */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="text-sm font-medium text-surface-300">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs text-primary-400 hover:text-primary-300 transition-colors">
                  Forgot Password?
                </Link>
              </div>
              <div className="relative">
                <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-500 text-sm" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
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

            {/* Remember Me */}
            <div className="flex items-center mb-6">
              <input
                id="rememberMe"
                type="checkbox"
                className="w-4 h-4 rounded border-surface-500 bg-surface-700 text-primary-600 focus:ring-primary-500/30 focus:ring-offset-0 cursor-pointer"
                {...register('rememberMe')}
              />
              <label htmlFor="rememberMe" className="ml-2.5 text-sm text-surface-400 cursor-pointer select-none">
                Remember me
              </label>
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
                  Authenticating…
                </>
              ) : (
                'Sign In to Portal'
              )}
            </button>
          </form>


        </div>

        {/* ── Sign Up Link ────────────────────────────────────────────── */}
        <p className="text-center text-sm text-surface-400 mt-6">
          Don't have an account?{' '}
          <Link to="/signup" className="text-primary-400 hover:text-primary-300 font-semibold transition-colors">
            Sign Up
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
