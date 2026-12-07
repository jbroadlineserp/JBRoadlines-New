import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { authAPI } from '@api';
import toast from 'react-hot-toast';
import { FaLock, FaCheckCircle, FaArrowLeft, FaKey } from 'react-icons/fa';

export default function ResetPasswordPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors }
  } = useForm({
    defaultValues: { password: '', confirmPassword: '' }
  });

  const newPassword = watch('password', '');

  const onSubmit = async (data) => {
    setLoading(true);
    try {
      await authAPI.resetPassword(token, { password: data.password });
      setSuccess(true);
      toast.success('Password updated successfully! 🚛');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Token is invalid or expired.');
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
            {success ? <FaCheckCircle /> : <FaKey />}
          </div>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontWeight: 800 }}>
            {success ? 'Success!' : 'Reset Password'}
          </h2>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', marginTop: '4px' }}>
            {success ? 'Your password has been successfully updated.' : 'Enter your new credentials below to restore access.'}
          </p>
        </div>

        {success ? (
          <div style={{ textAlign: 'center', marginTop: 'var(--space-md)' }}>
            <Link to="/login" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
              Sign In to Portal
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)}>
            {/* New Password */}
            <div className="form-group">
              <label className="form-label" htmlFor="password">New Password</label>
              <div style={{ position: 'relative' }}>
                <FaLock style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--color-text-muted)'
                }} />
                <input
                  id="password"
                  type="password"
                  placeholder="New password"
                  className={`form-input ${errors.password ? 'error' : ''}`}
                  style={{ paddingLeft: '40px' }}
                  {...register('password', {
                    required: 'Password is required',
                    minLength: { value: 6, message: 'Password must be at least 6 characters' }
                  })}
                />
              </div>
              {errors.password && <span className="form-error">{errors.password.message}</span>}
            </div>

            {/* Confirm Password */}
            <div className="form-group" style={{ marginBottom: 'var(--space-lg)' }}>
              <label className="form-label" htmlFor="confirmPassword">Confirm Password</label>
              <div style={{ position: 'relative' }}>
                <FaLock style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--color-text-muted)'
                }} />
                <input
                  id="confirmPassword"
                  type="password"
                  placeholder="Confirm new password"
                  className={`form-input ${errors.confirmPassword ? 'error' : ''}`}
                  style={{ paddingLeft: '40px' }}
                  {...register('confirmPassword', {
                    required: 'Please confirm password',
                    validate: (value) => value === newPassword || 'Passwords do not match'
                  })}
                />
              </div>
              {errors.confirmPassword && <span className="form-error">{errors.confirmPassword.message}</span>}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center', marginBottom: 'var(--space-md)' }}
            >
              {loading ? 'Updating...' : 'Set New Password'}
            </button>

            <Link to="/login" className="btn btn-secondary" style={{ width: '100%', justifyContent: 'center' }}>
              <FaArrowLeft /> Cancel
            </Link>
          </form>
        )}
      </div>
    </div>
  );
}
