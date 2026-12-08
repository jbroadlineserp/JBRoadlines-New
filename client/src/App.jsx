import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from '@hooks/useAuth';

// ── Guards ────────────────────────────────────────────────────────────────────
import ProtectedRoute from '@components/layout/ProtectedRoute';

// ── Layout ─────────────────────────────────────────────────────────────────────
import DashboardLayout from '@components/layout/DashboardLayout';
import GlobalSelectEnhancer from '@components/common/GlobalSelectEnhancer';

// ── Fallback Loader ────────────────────────────────────────────────────────────
const PageLoader = () => (
  <div className="w-full min-h-[60vh] flex flex-col items-center justify-center gap-3 p-8">
    <div className="w-8 h-8 rounded-full border-2 border-surface-700 border-t-accent-500 animate-spin" />
    <span className="text-xs text-surface-400 font-medium">Loading...</span>
  </div>
);

// ── Auth Pages (Lazy Loaded) ───────────────────────────────────────────────────
const LoginPage = lazy(() => import('@pages/Auth/LoginPage'));
const SignupPage = lazy(() => import('@pages/Auth/SignupPage'));
const ForgotPasswordPage = lazy(() => import('@pages/Auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@pages/Auth/ResetPasswordPage'));

// ── App Pages (Lazy Loaded) ────────────────────────────────────────────────────
const DashboardPage = lazy(() => import('@pages/Dashboard/DashboardPage'));
const FleetPage = lazy(() => import('@pages/Fleet/FleetPage'));
const VehicleDetailPage = lazy(() => import('@pages/Fleet/VehicleDetailPage'));
const AddVehiclePage = lazy(() => import('@pages/Fleet/AddVehiclePage'));
const DriversPage = lazy(() => import('@pages/Drivers/DriversPage'));
const DriverDetailPage = lazy(() => import('@pages/Drivers/DriverDetailPage'));
const AttendancePage = lazy(() => import('@pages/Drivers/AttendancePage'));

const TripsPage = lazy(() => import('@pages/Trips/TripsPage'));
const TripDetailPage = lazy(() => import('@pages/Trips/TripDetailPage'));
const AddTripPage = lazy(() => import('@pages/Trips/AddTripPage'));

const InvoicesPage = lazy(() => import('@pages/Billing/InvoicesPage'));
const InvoiceDetailPage = lazy(() => import('@pages/Billing/InvoiceDetailPage'));
const CreateInvoicePage = lazy(() => import('@pages/Billing/CreateInvoicePage'));
const FinanceDashboard = lazy(() => import('@pages/Finance/FinanceDashboard'));
const LedgerPage = lazy(() => import('@pages/Finance/LedgerPage'));
const ProfitLossPage = lazy(() => import('@pages/Finance/ProfitLossPage'));
const ExpensesPage = lazy(() => import('@pages/Finance/ExpensesPage'));
const CCLedgerPage = lazy(() => import('@pages/Finance/CCLedgerPage'));
const UsersPage = lazy(() => import('@pages/Settings/UsersPage'));
const ProfilePage = lazy(() => import('@pages/Settings/ProfilePage'));
const FreightMasterSettings = lazy(() => import('@pages/Settings/FreightMasterSettings'));
const PlantMasterPage = lazy(() => import('@pages/Settings/PlantMasterPage'));
const EnquiriesPage = lazy(() => import('@pages/Enquiries/EnquiriesPage'));
const NotFoundPage = lazy(() => import('@pages/NotFoundPage'));

// ── Public Route Wrapper ──────────────────────────────────────────────────────
const PublicRoute = ({ children }) => {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (user) return <Navigate to="/" replace />;
  return children;
};

function App() {
  return (
    <>
      <GlobalSelectEnhancer />
      <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* ── Public ──────────────────────────────────────────────────────────── */}
        <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
        <Route path="/signup" element={<PublicRoute><SignupPage /></PublicRoute>} />
        <Route path="/forgot-password" element={<PublicRoute><ForgotPasswordPage /></PublicRoute>} />
        <Route path="/reset-password/:token" element={<PublicRoute><ResetPasswordPage /></PublicRoute>} />

        {/* ── Protected App ───────────────────────────────────────────────────── */}
        <Route path="/" element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
          <Route index element={<DashboardPage />} />
          <Route path="inquiries" element={<EnquiriesPage />} />
          <Route path="enquiries" element={<Navigate to="/inquiries" replace />} />

          {/* Fleet */}
          <Route path="fleet" element={<FleetPage />} />
          <Route path="fleet/add" element={<ProtectedRoute roles={['admin','superadmin','manager']}><AddVehiclePage /></ProtectedRoute>} />
          <Route path="fleet/:id" element={<VehicleDetailPage />} />

          {/* Drivers */}
          <Route path="drivers" element={<DriversPage />} />
          <Route path="drivers/attendance" element={<AttendancePage />} />
          <Route path="drivers/:id" element={<DriverDetailPage />} />

          {/* Trips */}
          <Route path="trips" element={<TripsPage />} />
          <Route path="trips/add" element={<ProtectedRoute roles={['admin','superadmin','manager','dispatcher']}><AddTripPage /></ProtectedRoute>} />
          <Route path="trips/:id/edit" element={<ProtectedRoute roles={['admin','superadmin','manager','dispatcher']}><AddTripPage /></ProtectedRoute>} />
          <Route path="trips/:id" element={<TripDetailPage />} />

          {/* Billing */}
          <Route path="invoices" element={<InvoicesPage />} />
          <Route path="invoices/create" element={<ProtectedRoute roles={['admin','superadmin','accountant','manager']}><CreateInvoicePage /></ProtectedRoute>} />
          <Route path="invoices/:id" element={<InvoiceDetailPage />} />

          {/* Finance */}
          <Route path="finance" element={<FinanceDashboard />} />
          <Route path="finance/ledger" element={<LedgerPage />} />
          <Route path="finance/cc-ledger" element={<CCLedgerPage />} />
          <Route path="finance/profit-loss" element={<ProfitLossPage />} />
          <Route path="finance/expenses" element={<ExpensesPage />} />

          {/* Settings */}
          <Route path="settings/users" element={<ProtectedRoute roles={['admin','superadmin']}><UsersPage /></ProtectedRoute>} />
          <Route path="settings/profile" element={<ProfilePage />} />
          <Route path="settings/freight" element={<ProtectedRoute roles={['admin','superadmin']}><FreightMasterSettings /></ProtectedRoute>} />
          <Route path="settings/plants" element={<ProtectedRoute roles={['admin','superadmin']}><PlantMasterPage /></ProtectedRoute>} />
        </Route>

        {/* ── 404 ─────────────────────────────────────────────────────────────── */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
    </>
  );
}

export default App;
