import { Link } from 'react-router-dom';
import { FaExclamationTriangle, FaArrowLeft, FaTruck } from 'react-icons/fa';

export default function NotFoundPage() {
  return (
    <div className="fullscreen-loader" style={{
      background: 'radial-gradient(circle at center, var(--color-bg-secondary) 0%, var(--color-bg-primary) 100%)',
      padding: 'var(--space-md)'
    }}>
      <div className="card card-glass" style={{
        maxWidth: '500px',
        width: '100%',
        padding: 'var(--space-2xl)',
        boxShadow: 'var(--shadow-lg)',
        textAlign: 'center'
      }}>
        {/* Warning Icon */}
        <div style={{
          display: 'inline-flex',
          padding: '20px',
          background: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          borderRadius: '50%',
          color: 'var(--color-accent-red)',
          fontSize: '2.5rem',
          marginBottom: '24px'
        }}>
          <FaExclamationTriangle />
        </div>

        <h1 style={{
          fontSize: '4.5rem',
          fontWeight: 800,
          background: 'var(--gradient-brand)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          lineHeight: 1,
          fontFamily: 'var(--font-heading)'
        }}>
          404
        </h1>
        
        <h3 style={{ marginTop: '12px', fontSize: '1.25rem' }}>Shipment Lost in Transit!</h3>
        
        <p style={{
          color: 'var(--color-text-secondary)',
          fontSize: '0.9rem',
          lineHeight: '1.5',
          marginTop: '12px',
          marginBottom: '24px'
        }}>
          The page or route you are searching for does not exist in the JB Roadlines ERP registry. Please verify the URL or return to the main dashboard.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <Link to="/" className="btn btn-primary" style={{ justifyContent: 'center' }}>
            <FaTruck /> Return to Dashboard
          </Link>
          <button onClick={() => window.history.back()} className="btn btn-secondary" style={{ justifyContent: 'center' }}>
            <FaArrowLeft /> Go Back Previous Page
          </button>
        </div>
      </div>
    </div>
  );
}
