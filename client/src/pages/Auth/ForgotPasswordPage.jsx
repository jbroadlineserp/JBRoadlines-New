import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { authAPI } from '@api';
import toast from 'react-hot-toast';
import { FaEnvelope, FaArrowLeft, FaKey } from 'react-icons/fa';

export default function ForgotPasswordPage() {
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors }
  } = useForm({
    defaultValues: { email: '' }
  });

  const onSubmit = async (data) => {
    setLoading(true);
    try {
      await authAPI.forgotPassword(data.email);
      setSubmitted(true);
      toast.success('Reset password link sent to your email.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send reset link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fullscreen-loader" style={{
      background: 'radial-gradient(circle at center, var(--color-bg-secondary) 0%, var(--color-bg-primary) 100%)',
      padding: 'var(--space-md)'
    }}>
      <div className="card card-glass" style={{
        maxWidth: '450px',
        width: '100%',
        padding: 'var(--space-xl)',
        boxShadow: 'var(--shadow-lg)'
      }}>
        {/* Header Icon */}
        <div style={{ textAlign: 'center', marginBottom: 'var(--space-lg)' }}>
          <div style={{
            display: 'inline-flex',
            padding: '16px',
            background: 'var(--gradient-brand)',
            borderRadius: '50%',
            marginBottom: 'var(--space-md)',
            boxShadow: 'var(--shadow-glow)',
            color: 'white',
            fontSize: '1.8rem'
          }}>
            <FaKey />
          </div>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontWeight: 800 }}>Forgot Password?</h2>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', marginTop: '4px' }}>
            Enter your email and we'll send you a link to reset your password.
          </p>
        </div>

        {submitted ? (
          <div style={{ textAlign: 'center', margin: 'var(--space-lg) 0' }}>
            <div className="badge badge-success" style={{ padding: '8px 16px', fontSize: '0.9rem', marginBottom: '16px' }}>
              Check your Inbox
            </div>
            <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.9rem', marginBottom: '24px' }}>
              We've sent a password recovery link. If you don't receive it in a few minutes, check your spam folder.
            </p>
            <Link to="/login" className="btn btn-secondary" style={{ width: '100%', justifyContent: 'center' }}>
              <FaArrowLeft /> Back to Login
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)}>
            {/* Email field */}
            <div className="form-group" style={{ marginBottom: 'var(--space-lg)' }}>
              <label className="form-label" htmlFor="email">Email Address</label>
              <div style={{ position: 'relative' }}>
                <FaEnvelope style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--color-text-muted)'
                }} />
                <input
                  id="email"
                  type="email"
                  placeholder="name@jbroadlines.com"
                  className={`form-input ${errors.email ? 'error' : ''}`}
                  style={{ paddingLeft: '40px' }}
                  {...register('email', {
                    required: 'Email is required',
                    pattern: {
                      value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                      message: 'Invalid email address'
                    }
                  })}
                />
              </div>
              {errors.email && <span className="form-error">{errors.email.message}</span>}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center', marginBottom: 'var(--space-md)' }}
            >
              {loading ? 'Sending link...' : 'Send Recovery Email'}
            </button>

            <Link to="/login" className="btn btn-secondary" style={{ width: '100%', justifyContent: 'center' }}>
              <FaArrowLeft /> Back to Login
            </Link>
          </form>
        )}
      </div>
    </div>
  );
}
