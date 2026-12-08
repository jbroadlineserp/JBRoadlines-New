import { useState, useCallback, useEffect, Suspense } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@hooks/useAuth';
import { useTodayAttendanceStatus, useExpiryAlerts } from '@hooks/useData';
import { daysUntil } from '@utils';
import toast from 'react-hot-toast';
import { useTheme } from '@context/ThemeContext';
import ExpiryAlertBanner from '@components/alerts/ExpiryAlertBanner';
import logoImg from '../../assets/logo.jpeg';
import {
  FaTachometerAlt,
  FaTruck,
  FaIdCard,
  FaRoute,
  FaHandshake,
  FaFileInvoiceDollar,
  FaMoneyBillWave,
  FaUserCog,
  FaUsers,
  FaSignOutAlt,
  FaBars,
  FaTimes,
  FaSun,
  FaMoon,
  FaBell,
  FaWrench,
  FaCalendarAlt,
  FaBuilding,
  FaInbox,
} from 'react-icons/fa';

// ── Navigation items ─────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { label: 'Dashboard', path: '/', icon: <FaTachometerAlt />, roles: ['all'], mobile: true },
  { label: 'Inquiries', path: '/inquiries', icon: <FaInbox />, roles: ['all'], mobile: true },
  { label: 'Fleet', path: '/fleet', icon: <FaTruck />, roles: ['all'], mobile: true },
  { label: 'Drivers', path: '/drivers', icon: <FaIdCard />, roles: ['all'], mobile: false },
  { label: 'Attendance', path: '/drivers/attendance', icon: <FaCalendarAlt />, roles: ['all'], mobile: false },
  { label: 'Trips', path: '/trips', icon: <FaRoute />, roles: ['all'], mobile: true },
  { label: 'Invoices', path: '/invoices', icon: <FaFileInvoiceDollar />, roles: ['all'], mobile: true },
  { label: 'Finance', path: '/finance', icon: <FaMoneyBillWave />, roles: ['all'], mobile: true },
  { label: 'Freight Master', path: '/settings/freight', icon: <FaRoute />, roles: ['admin', 'superadmin'], mobile: false },
  { label: 'Plant Master', path: '/settings/plants', icon: <FaBuilding />, roles: ['admin', 'superadmin'], mobile: false },
  { label: 'Settings', path: '/settings/profile', icon: <FaUserCog />, roles: ['all'], mobile: false },
  { label: 'Team', path: '/settings/users', icon: <FaUsers />, roles: ['admin', 'superadmin'], mobile: false },
];

// ── Mobile bottom tabs (5 items) ─────────────────────────────────────────────
const MOBILE_TABS = [
  { label: 'Home', path: '/', icon: <FaTachometerAlt /> },
  { label: 'Fleet', path: '/fleet', icon: <FaTruck /> },
  { label: 'Trips', path: '/trips', icon: <FaRoute /> },
  { label: 'Bills', path: '/invoices', icon: <FaFileInvoiceDollar /> },
  { label: 'Money', path: '/finance', icon: <FaMoneyBillWave /> },
];

// ── Helper ───────────────────────────────────────────────────────────────────
const getInitials = (name) => {
  if (!name) return 'U';
  return name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
};

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  // ── First-time-of-the-day Driver Attendance Enforcement ───────────────────
  const { data: attendanceStatus } = useTodayAttendanceStatus({ enabled: !!user });
  const { vehicleAlerts, driverAlerts } = useExpiryAlerts(30);

  const liveAlerts = [];
  (vehicleAlerts || []).forEach((v) => {
    const docTypes = ['rc', 'insurance', 'pollution', 'fitness', 'permit', 'nationalPermit', 'statePermit', 'roadTax', 'lifetimeTax', 'cll', 'loanClosing', 'cylinderInsurance', 'speedGovernor', 'absCertificate'];
    docTypes.forEach((t) => {
      const exp = v.documents?.[t]?.expiryDate;
      if (!exp) return;
      const d = daysUntil(exp);
      if (d !== null && d <= 30) {
        liveAlerts.push({
          id: `veh-${v._id}-${t}`,
          title: `${v.registrationNumber || 'Vehicle'} ${t.toUpperCase()} ${d < 0 ? 'Expired' : 'Expiring'}`,
          subtitle: d < 0 ? `Expired ${Math.abs(d)} day(s) ago` : `Expires in ${d} day(s)`,
          path: `/fleet/${v._id}`,
        });
      }
    });
  });
  (driverAlerts || []).forEach((dr) => {
    const d = daysUntil(dr.licenseExpiryDate);
    if (d !== null && d <= 30) {
      liveAlerts.push({
        id: `drv-${dr._id}`,
        title: `Driver ${dr.name || ''} License ${d < 0 ? 'Expired' : 'Expiring'}`,
        subtitle: d < 0 ? `Expired ${Math.abs(d)} day(s) ago` : `Expires in ${d} day(s)`,
        path: `/drivers/${dr._id}`,
      });
    }
  });

  useEffect(() => {
    if (attendanceStatus && attendanceStatus.isComplete === false) {
      const todayStr = new Date().toISOString().split('T')[0];
      const redirectKey = `attendance_redirected_${todayStr}`;
      const alreadyRedirected = sessionStorage.getItem(redirectKey);

      if (!alreadyRedirected && location.pathname !== '/drivers/attendance') {
        sessionStorage.setItem(redirectKey, 'true');
        toast('Please mark and complete today\'s driver attendance first.', {
          icon: '📋',
          duration: 6000,
        });
        navigate('/drivers/attendance', { replace: true });
      }
    }
  }, [attendanceStatus, location.pathname, navigate]);

  // ── Filter nav by role ──────────────────────────────────────────────────
  const filteredNav = NAV_ITEMS.filter(
    (item) => item.roles.includes('all') || (user && item.roles.includes(user.role))
  );

  // ── Handlers ─────────────────────────────────────────────────────────────
  const handleToggleSidebar = useCallback(() => {
    if (window.innerWidth <= 768) {
      setMobileSidebarOpen((v) => !v);
    } else {
      setSidebarCollapsed((v) => !v);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    await logout();
    navigate('/login');
  }, [logout, navigate]);

  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);

  return (
    <div className="app-layout">
      {/* Mobile overlay */}
      {mobileSidebarOpen && (
        <div className="mobile-overlay" onClick={closeMobileSidebar} />
      )}

      {/* ════ Sidebar (Desktop + Mobile slide-out) ════ */}
      <aside
        className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileSidebarOpen ? 'mobile-open' : ''}`}
      >
        {/* Logo (mobile/tablet) */}
        <div className="sidebar-logo">
          <img src={logoImg} alt="JB Roadlines Logo" className="sidebar-logo-icon w-8 h-8 object-contain rounded-md bg-white/10 p-0.5" />
          <span>JB Roadlines</span>
        </div>

        {/* Desktop Sidebar Toggle (3 lines inside sidebar) */}
        <div className="sidebar-toggle-bar">
          <button
            type="button"
            className="hamburger"
            onClick={handleToggleSidebar}
            title={sidebarCollapsed ? 'Open sidebar' : 'Collapse sidebar'}
            aria-label="Toggle sidebar"
          >
            <FaBars />
          </button>
        </div>

        {/* Nav links */}
        <ul className="sidebar-menu">
          {filteredNav.map((item) => (
            <li key={item.path}>
              <NavLink
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) => {
                  let active = isActive;
                  if (item.path === '/drivers' && location.pathname.startsWith('/drivers/attendance')) {
                    active = false;
                  }
                  return `sidebar-link ${active ? 'active' : ''}`;
                }}
                onClick={closeMobileSidebar}
              >
                {item.icon}
                <span>{item.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>

        {/* Footer — user info + logout */}
        <div className="sidebar-footer">
          {user && (
            <div className="sidebar-user">
              <div className="sidebar-user-avatar">{getInitials(user.name)}</div>
              <div className="sidebar-user-info">
                <span className="sidebar-user-name" title={user.name}>
                  {user.name}
                </span>
                <span className="sidebar-user-role">{user.role}</span>
              </div>
            </div>
          )}
          <button className="sidebar-logout" onClick={handleLogout} title="Log Out">
            <FaSignOutAlt />
          </button>
        </div>
      </aside>

      {/* ════ Main Content Area ════ */}
      <div className="main-content">
        {/* Top Header */}
        <header className="header">
          <div className="header-left">
            <button
              type="button"
              className="hamburger mobile-only-hamburger"
              onClick={handleToggleSidebar}
              aria-label="Toggle mobile menu"
            >
              {mobileSidebarOpen ? <FaTimes /> : <FaBars />}
            </button>
            <div className="header-logo flex items-center gap-2">
              <img src={logoImg} alt="JB Roadlines Logo" className="header-logo-icon w-7 h-7 object-contain rounded-md bg-white/10 p-0.5" />
              <h4 className="font-heading font-bold text-surface-100 text-lg">
                JB Roadlines
              </h4>
            </div>
          </div>

          <div className="header-right">
            {/* Theme toggle */}
            <button className="header-btn" onClick={toggleTheme} title="Toggle theme">
              {theme === 'dark' ? <FaSun /> : <FaMoon />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                className="header-btn"
                onClick={() => setShowNotifications((v) => !v)}
                title="Alerts"
              >
                <FaBell />
                {liveAlerts.length > 0 && <span className="header-badge" />}
              </button>

              {showNotifications && (
                <div className="absolute right-0 top-full mt-2 w-80 bg-surface-800/95 backdrop-blur-xl border border-surface-700/50 rounded-xl shadow-lg z-50 p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-heading font-semibold text-surface-100">Alerts</h4>
                    {liveAlerts.length > 0 && (
                      <span className="badge badge-danger text-xs">{liveAlerts.length} New</span>
                    )}
                  </div>
                  {liveAlerts.length === 0 ? (
                    <p className="text-sm text-surface-400 py-2">No new notifications.</p>
                  ) : (
                    <ul className="space-y-3 text-sm max-h-64 overflow-y-auto">
                      {liveAlerts.map((alert) => (
                        <li
                          key={alert.id}
                          onClick={() => {
                            setShowNotifications(false);
                            navigate(alert.path);
                          }}
                          className="pb-3 last:pb-0 border-b last:border-b-0 border-surface-700/50 cursor-pointer hover:opacity-80"
                        >
                          <p className="text-surface-200">{alert.title}</p>
                          <span className="text-xs text-surface-500">{alert.subtitle}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* User profile + Logout (visible only on desktop) */}
            {user && (
              <div className="header-user hidden lg:flex items-center gap-3 pl-3 border-l border-surface-700/50">
                <div className="header-user-avatar w-8 h-8 rounded-full bg-gradient-to-br from-primary-600 to-primary-400 flex items-center justify-center text-white text-xs font-bold shrink-0">
                  {getInitials(user.name)}
                </div>
                <div className="header-user-info flex flex-col min-w-0">
                  <span className="header-user-name text-xs font-semibold text-surface-100 truncate max-w-[100px]" title={user.name}>
                    {user.name}
                  </span>
                  <span className="header-user-role text-[10px] text-surface-400 capitalize">
                    {user.role}
                  </span>
                </div>
                <button className="header-logout-btn text-surface-400 hover:text-red-400 transition" onClick={handleLogout} title="Log Out">
                  <FaSignOutAlt size={16} />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Page content */}
        <main className="page-container">
          <ExpiryAlertBanner />
          <Suspense
            fallback={
              <div className="w-full min-h-[50vh] flex flex-col items-center justify-center gap-3 p-8">
                <div className="w-8 h-8 rounded-full border-2 border-surface-700 border-t-accent-500 animate-spin" />
                <span className="text-xs text-surface-400 font-medium">Loading page...</span>
              </div>
            }
          >
            <div key={location.pathname} className="page-transition">
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>

      {/* ════ Mobile Bottom Tab Bar ════ */}
      <div className="mobile-tab-bar">
        <nav>
          {MOBILE_TABS.map((tab) => {
            const isActive =
              tab.path === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(tab.path);
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                end={tab.path === '/'}
                className={`mobile-tab-link ${isActive ? 'active' : ''}`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
