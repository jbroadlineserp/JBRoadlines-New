import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@hooks/useAuth';
import logoImg from '../../assets/logo.jpeg';
import { FaTruck } from 'react-icons/fa';

/**
 * ProtectedRoute — guards routes behind authentication.
 *
 * Props:
 *  - children   : ReactNode to render when authorized
 *  - roles      : (optional) string[] of allowed roles (e.g. ['admin','superadmin'])
 *
 * Behaviour:
 *  1. While checkAuth() is running → full-page branded spinner
 *  2. Not authenticated → redirect to /login (preserves intended URL via state)
 *  3. Role-restricted and user lacks role → 403 Forbidden page
 *  4. Otherwise → render children
 */
export default function ProtectedRoute({ children, roles }) {
  const { user, isLoading, isAuthenticated } = useAuth();
  const location = useLocation();

  // ── Loading ──────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-surface-900 gap-6">
        {/* Branded spinner */}
        <div className="relative">
          <div className="w-16 h-16 rounded-2xl bg-surface-800 border border-surface-700/80 p-1.5 flex items-center justify-center shadow-glow animate-pulse-soft overflow-hidden">
            <img src={logoImg} alt="JB Roadlines Logo" className="w-full h-full object-contain rounded-xl" />
          </div>
          <div className="absolute -inset-2 rounded-2xl border-2 border-transparent border-t-accent-500 animate-spin" />
        </div>
        <div className="flex flex-col items-center gap-2">
          <p className="text-surface-100 font-heading font-semibold text-lg">JB Roadlines ERP</p>
          <p className="text-surface-400 text-sm animate-pulse">Loading your workspace…</p>
        </div>
      </div>
    );
  }

  // ── Not authenticated ────────────────────────────────────────────────────
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // ── Role check ───────────────────────────────────────────────────────────
  if (roles && roles.length > 0 && !roles.includes(user.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-900 px-4">
        <div className="text-center max-w-md">
          <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-red-500/10 flex items-center justify-center">
            <span className="text-3xl">🚫</span>
          </div>
          <h1 className="text-2xl font-heading font-bold text-surface-100 mb-2">Access Denied</h1>
          <p className="text-surface-400 mb-6">
            You do not have permission to view this page.
            {user.role && (
              <span className="block mt-1 text-sm text-surface-500">
                Your role: <span className="text-accent-500 capitalize">{user.role}</span>
              </span>
            )}
          </p>
          <a
            href="/"
            className="inline-flex items-center gap-2 px-6 py-3 bg-primary-600 text-white rounded-lg font-semibold hover:bg-primary-700 transition-colors shadow-glow"
          >
            <FaTruck />
            Back to Dashboard
          </a>
        </div>
      </div>
    );
  }

  // ── Authorized ───────────────────────────────────────────────────────────
  return children;
}
