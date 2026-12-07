import { useState } from 'react';
import { useProfitLoss } from '@hooks/useData';
import { formatCurrency } from '@utils';
import { FaChartLine, FaArrowLeft, FaCalendarAlt, FaPrint } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';

export default function ProfitLossPage() {
  const navigate = useNavigate();
  
  // Date and Fiscal Year states
  const [from, setFrom] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
  });
  const [to, setTo] = useState(() => new Date().toISOString().split('T')[0]);
  const [fiscalYear, setFiscalYear] = useState('');

  // Fetch report
  const { data: report, isLoading, refetch } = useProfitLoss({
    from: fiscalYear ? undefined : from,
    to: fiscalYear ? undefined : to,
    fiscalYear: fiscalYear || undefined
  });

  const income = report?.income || [];
  const expenses = report?.expenses || [];
  const totalIncome = report?.totalIncome || 0;
  const totalExpense = report?.totalExpense || 0;
  const netProfit = report?.netProfit || 0;
  const profitMargin = report?.profitMargin || 0;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div>
      {/* Header Controls */}
      <div className="page-header no-print">
        <div className="page-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/finance')} title="Back">
              <FaArrowLeft />
            </button>
            <h1>Profit & Loss Statement</h1>
          </div>
          <p>Analyze corporate freight revenues, operational costs, and net margins</p>
        </div>
        <div className="page-header-right">
          <button onClick={handlePrint} className="btn btn-secondary">
            <FaPrint /> Print Statement
          </button>
        </div>
      </div>

      {/* Date filters */}
      <div className="card no-print" style={{ marginBottom: 'var(--space-lg)', padding: 'var(--space-md)' }}>
        <div className="grid grid-3 gap-md">
          {/* Fiscal year */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ fontSize: '0.8rem' }}>Fiscal Year (Overrides Dates)</label>
            <select
              className="form-select"
              value={fiscalYear}
              onChange={(e) => setFiscalYear(e.target.value)}
            >
              <option value="">Choose Dates Instead</option>
              <option value="2026-27">FY 2026-27</option>
              <option value="2025-26">FY 2025-26</option>
              <option value="2024-25">FY 2024-25</option>
            </select>
          </div>

          {/* From date */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ fontSize: '0.8rem' }}>From Date</label>
            <input
              type="date"
              className="form-input"
              disabled={!!fiscalYear}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>

          {/* To date */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ fontSize: '0.8rem' }}>To Date</label>
            <input
              type="date"
              className="form-input"
              disabled={!!fiscalYear}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Profit Loss statement */}
      {isLoading ? (
        <div className="fullscreen-loader" style={{ height: '30vh', background: 'transparent' }}>
          <div className="loader-spinner" />
        </div>
      ) : (
        <div className="card report-sheet" style={{ maxWidth: '800px', margin: '0 auto', padding: '40px' }}>
          {/* Header */}
          <div style={{ textAlign: 'center', borderBottom: '2px solid var(--color-border)', paddingBottom: '20px', marginBottom: '24px' }}>
            <img src="/logo.jpeg" alt="JB Roadlines Logo" style={{ height: '48px', margin: '0 auto 12px auto', objectFit: 'contain', display: 'block', borderRadius: '6px' }} />
            <h2 style={{ fontFamily: 'var(--font-heading)', fontWeight: 800 }}>JB ROADLINES ERP</h2>
            <p style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--color-brand-light)', textTransform: 'uppercase', marginTop: '6px' }}>
              Statement of Profit and Loss
            </p>
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
              {fiscalYear ? `Financial Period: FY ${fiscalYear}` : `Period: ${formatDate(from)} to ${formatDate(to)}`}
            </p>
          </div>

          {/* Net summary */}
          <div className="grid grid-3 gap-md" style={{ marginBottom: '32px', textAlign: 'center' }}>
            <div style={{ background: 'var(--color-bg-secondary)', padding: '16px', borderRadius: '8px', border: '1px solid var(--color-border)' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>TOTAL INFLOW</span>
              <h4 style={{ fontSize: '1.25rem', color: 'var(--color-accent-green)', fontWeight: 800, marginTop: '4px' }}>
                {formatCurrency(totalIncome)}
              </h4>
            </div>
            <div style={{ background: 'var(--color-bg-secondary)', padding: '16px', borderRadius: '8px', border: '1px solid var(--color-border)' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>TOTAL OPERATING OUTFLOW</span>
              <h4 style={{ fontSize: '1.25rem', color: 'var(--color-accent-orange)', fontWeight: 800, marginTop: '4px' }}>
                {formatCurrency(totalExpense)}
              </h4>
            </div>
            <div style={{ background: 'var(--color-bg-secondary)', padding: '16px', borderRadius: '8px', border: '1px solid var(--color-border)' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>NET profit (MARGIn)</span>
              <h4 style={{ fontSize: '1.25rem', color: 'var(--color-brand-light)', fontWeight: 800, marginTop: '4px' }}>
                {formatCurrency(netProfit)} <span style={{ fontSize: '0.8rem', fontWeight: 500 }}>({profitMargin}%)</span>
              </h4>
            </div>
          </div>

          {/* Revenues list */}
          <h3 style={{ borderBottom: '1px solid var(--color-brand)', paddingBottom: '8px', marginBottom: '12px', fontSize: '1rem', color: 'var(--color-brand-light)' }}>
            I. REVENUES & INFLOWS
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
            {income.length > 0 ? (
              income.map((inc, index) => (
                <div key={index} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', padding: '6px 0' }}>
                  <span style={{ color: 'var(--color-text-secondary)' }}>{inc._id || 'Unclassified Revenue'}</span>
                  <span style={{ fontWeight: 600 }}>{formatCurrency(inc.total)}</span>
                </div>
              ))
            ) : (
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>No incomes recorded in this period.</p>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.95rem', fontWeight: 'bold', borderTop: '1px dashed var(--color-border)', paddingTop: '10px', marginTop: '4px' }}>
              <span>Total Revenue (A):</span>
              <span style={{ color: 'var(--color-accent-green)' }}>{formatCurrency(totalIncome)}</span>
            </div>
          </div>

          {/* Expenses list */}
          <h3 style={{ borderBottom: '1px solid var(--color-accent-orange)', paddingBottom: '8px', marginBottom: '12px', fontSize: '1rem', color: 'var(--color-accent-orange)' }}>
            II. OPERATING EXPENDITURES
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
            {expenses.length > 0 ? (
              expenses.map((exp, index) => (
                <div key={index} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', padding: '6px 0' }}>
                  <span style={{ color: 'var(--color-text-secondary)' }}>{exp._id || 'Unclassified Expense'}</span>
                  <span style={{ fontWeight: 600 }}>{formatCurrency(exp.total)}</span>
                </div>
              ))
            ) : (
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>No expenses recorded in this period.</p>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.95rem', fontWeight: 'bold', borderTop: '1px dashed var(--color-border)', paddingTop: '10px', marginTop: '4px' }}>
              <span>Total Expenditure (B):</span>
              <span style={{ color: 'var(--color-accent-orange)' }}>{formatCurrency(totalExpense)}</span>
            </div>
          </div>

          {/* Net Margin Totals */}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.2rem', fontWeight: 800, borderTop: '2px solid var(--color-border)', paddingTop: '16px', marginTop: '20px' }}>
            <span>NET NET MARGIN (A - B):</span>
            <span style={{ color: netProfit >= 0 ? 'var(--color-accent-green)' : 'var(--color-accent-red)' }}>
              {formatCurrency(netProfit)}
            </span>
          </div>
        </div>
      )}

      {/* Print-specific style adjustments */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .report-sheet, .report-sheet * {
            visibility: visible;
          }
          .report-sheet {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            background: white !important;
            color: black !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
