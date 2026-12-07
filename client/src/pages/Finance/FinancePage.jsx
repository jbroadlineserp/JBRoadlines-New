import { Link } from 'react-router-dom';
import { useDashboard } from '@hooks/useData';
import { formatCurrency } from '@utils';
import {
  FaCoins,
  FaFileInvoiceDollar,
  FaMoneyBillWave,
  FaArrowRight,
  FaBook,
  FaChartLine,
  FaReceipt,
  FaCreditCard,
} from 'react-icons/fa';

export default function FinancePage() {
  const { data: dashboardData, isLoading } = useDashboard();

  const finance = dashboardData?.finance || {
    revenueThisMonth: 0,
    expensesThisMonth: 0,
    netProfitThisMonth: 0,
    outstandingAmount: 0
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-left">
          <h1>Finance & Ledger Hub</h1>
          <p>Double-entry accounting console, cash flows, general ledger, and P&L spreadsheets</p>
        </div>
      </div>

      {/* Row of stats cards */}
      <div className="grid grid-3 gap-md" style={{ marginBottom: 'var(--space-xl)' }}>
        {/* Total Inflow */}
        <div className="stat-card" style={{ background: 'var(--color-bg-card)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', fontWeight: 600 }}>MONTHLY CASH INFLOW</p>
              <h3 style={{ fontSize: '1.8rem', marginTop: '6px', fontWeight: 800, color: 'var(--color-accent-green)' }}>
                {formatCurrency(finance.revenueThisMonth)}
              </h3>
            </div>
            <div style={{ color: 'var(--color-accent-green)', background: 'rgba(34,197,94,0.1)', padding: '10px', borderRadius: '8px' }}>
              <FaCoins size={22} />
            </div>
          </div>
          <p style={{ fontSize: '0.75rem', marginTop: '12px', color: 'var(--color-text-muted)' }}>
            Payments collected from active invoices this month
          </p>
        </div>

        {/* Total Outflow */}
        <div className="stat-card" style={{ background: 'var(--color-bg-card)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', fontWeight: 600 }}>MONTHLY OPERATING OUTFLOW</p>
              <h3 style={{ fontSize: '1.8rem', marginTop: '6px', fontWeight: 800, color: 'var(--color-accent-orange)' }}>
                {formatCurrency(finance.expensesThisMonth)}
              </h3>
            </div>
            <div style={{ color: 'var(--color-accent-orange)', background: 'rgba(249,115,22,0.1)', padding: '10px', borderRadius: '8px' }}>
              <FaMoneyBillWave size={22} />
            </div>
          </div>
          <p style={{ fontSize: '0.75rem', marginTop: '12px', color: 'var(--color-text-muted)' }}>
            Diesel, allowances, and administrative overheads
          </p>
        </div>

        {/* Outstanding Receivables */}
        <div className="stat-card" style={{ background: 'var(--color-bg-card)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', fontWeight: 600 }}>ACCOUNTS RECEIVABLE</p>
              <h3 style={{ fontSize: '1.8rem', marginTop: '6px', fontWeight: 800, color: 'var(--color-accent-red)' }}>
                {formatCurrency(finance.outstandingAmount)}
              </h3>
            </div>
            <div style={{ color: 'var(--color-accent-red)', background: 'rgba(239,68,68,0.1)', padding: '10px', borderRadius: '8px' }}>
              <FaFileInvoiceDollar size={22} />
            </div>
          </div>
          <p style={{ fontSize: '0.75rem', marginTop: '12px', color: 'var(--color-text-muted)' }}>
            Outstanding balance from client accounts
          </p>
        </div>
      </div>

      {/* Grid of Action Links */}
      <h3 style={{ marginBottom: 'var(--space-md)', fontSize: '1.25rem' }}>Financial Sub-modules</h3>
      
      <div className="grid grid-3 gap-lg">
        {/* Card 1: General Ledger */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: '200px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--color-brand-light)', marginBottom: '12px' }}>
              <FaBook size={24} />
              <h3 style={{ fontSize: '1.15rem' }}>General Ledger Log</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', lineHeight: '1.5' }}>
              Audit double-entry transactions, filter by debit/credit accounts, and review manual adjustments.
            </p>
          </div>
          <Link to="/finance/ledger" className="btn btn-primary btn-sm" style={{ marginTop: '16px', alignSelf: 'flex-start' }}>
            Open Ledger <FaArrowRight size={10} />
          </Link>
        </div>

        {/* Card 2: Profit & Loss Statement */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: '200px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--color-accent-green)', marginBottom: '12px' }}>
              <FaChartLine size={24} />
              <h3 style={{ fontSize: '1.15rem' }}>Profit & Loss Reports</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', lineHeight: '1.5' }}>
              Analyze profit margins, revenues, and operating expenditures over customizable dates or fiscal years.
            </p>
          </div>
          <Link to="/finance/profit-loss" className="btn btn-primary btn-sm" style={{ marginTop: '16px', alignSelf: 'flex-start' }}>
            Generate Report <FaArrowRight size={10} />
          </Link>
        </div>

        {/* Card 3: Administrative Expenses */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: '200px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--color-accent-orange)', marginBottom: '12px' }}>
              <FaReceipt size={24} />
              <h3 style={{ fontSize: '1.15rem' }}>Administrative Expenses</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', lineHeight: '1.5' }}>
              Log office rent, vehicle repair invoices, tyres, utility bills, and other non-trip expenses.
            </p>
          </div>
          <Link to="/finance/expenses" className="btn btn-primary btn-sm" style={{ marginTop: '16px', alignSelf: 'flex-start' }}>
            Log Expenses <FaArrowRight size={10} />
          </Link>
        </div>

        {/* Card 4: CC Ledger */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: '200px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--color-brand)', marginBottom: '12px' }}>
              <FaCreditCard size={24} />
              <h3 style={{ fontSize: '1.15rem' }}>CC Ledger</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', lineHeight: '1.5' }}>
              Manage Cash Credit facility accounts, record credit and debit transactions, and audit running balances.
            </p>
          </div>
          <Link to="/finance/cc-ledger" className="btn btn-primary btn-sm" style={{ marginTop: '16px', alignSelf: 'flex-start' }}>
            Open CC Ledger <FaArrowRight size={10} />
          </Link>
        </div>
      </div>
    </div>
  );
}
