import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useAuth } from '@hooks/useAuth';
import { userAPI, authAPI } from '@api';
import toast from 'react-hot-toast';
import { FaUser, FaLock, FaSave, FaUserShield } from 'react-icons/fa';

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const [profileLoading, setProfileLoading] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);

  const {
    register: registerProfile,
    handleSubmit: handleProfileSubmit,
    reset: resetProfile
  } = useForm();

  const {
    register: registerPassword,
    handleSubmit: handlePasswordSubmit,
    reset: resetPassword,
    watch: watchPassword,
    formState: { errors: passwordErrors }
  } = useForm({
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' }
  });

  const newPassword = watchPassword('newPassword', '');

  // Set default values when user loaded
  useEffect(() => {
    if (user) {
      resetProfile({
        name: user.name,
        email: user.email
      });
    }
  }, [user, resetProfile]);

  const onProfileSubmit = async (data) => {
    setProfileLoading(true);
    try {
      const response = await userAPI.updateMe(data);
      updateUser(response.data.data || data);
      toast.success('Profile updated successfully! 🚛');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setProfileLoading(false);
    }
  };

  const onPasswordSubmit = async (data) => {
    setPasswordLoading(true);
    try {
      await authAPI.updatePassword({
        currentPassword: data.currentPassword,
        newPassword: data.newPassword
      });
      toast.success('Password changed successfully.');
      resetPassword();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update password.');
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-left">
          <h1>My Profile Settings</h1>
          <p>Manage your account settings, personal details and portal login credentials</p>
        </div>
      </div>

      <div className="grid grid-2 gap-lg" style={{ alignItems: 'flex-start' }}>
        {/* Left Card: Edit Profile */}
        <form onSubmit={handleProfileSubmit(onProfileSubmit)} className="card">
          <h3 style={{ marginBottom: 'var(--space-lg)', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
            <FaUser style={{ color: 'var(--color-brand)' }} /> Profile Details
          </h3>

          {/* Full Name */}
          <div className="form-group">
            <label className="form-label" htmlFor="profileName">Full Name *</label>
            <input
              id="profileName"
              type="text"
              className="form-input"
              {...registerProfile('name', { required: true })}
            />
          </div>

          {/* Email */}
          <div className="form-group">
            <label className="form-label" htmlFor="profileEmail">Email Address</label>
            <input
              id="profileEmail"
              type="email"
              disabled
              className="form-input"
              title="Email address cannot be changed."
              {...registerProfile('email')}
            />
          </div>

          {/* Role (Read only) */}
          <div className="form-group">
            <label className="form-label">System Access Level</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--color-bg-secondary)', padding: '10px 14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
              <FaUserShield style={{ color: 'var(--color-brand-light)' }} />
              <span style={{ fontSize: '0.875rem', fontWeight: 600, textTransform: 'capitalize' }}>
                {user?.role || 'User'}
              </span>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center', marginTop: 'var(--space-md)' }}
            disabled={profileLoading}
          >
            <FaSave /> {profileLoading ? 'Saving changes...' : 'Save Profile Changes'}
          </button>
        </form>

        {/* Right Card: Change Password */}
        <form onSubmit={handlePasswordSubmit(onPasswordSubmit)} className="card">
          <h3 style={{ marginBottom: 'var(--space-lg)', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
            <FaLock style={{ color: 'var(--color-accent-orange)' }} /> Update Password
          </h3>

          {/* Current Password */}
          <div className="form-group">
            <label className="form-label" htmlFor="currentPassword">Current Password *</label>
            <input
              id="currentPassword"
              type="password"
              placeholder="••••••••"
              className="form-input"
              {...registerPassword('currentPassword', { required: 'Current password is required' })}
            />
          </div>

          {/* New Password */}
          <div className="form-group">
            <label className="form-label" htmlFor="newPassword">New Password *</label>
            <input
              id="newPassword"
              type="password"
              placeholder="••••••••"
              className={`form-input ${passwordErrors.newPassword ? 'error' : ''}`}
              {...registerPassword('newPassword', {
                required: 'New password is required',
                minLength: { value: 6, message: 'Password must be at least 6 characters' }
              })}
            />
            {passwordErrors.newPassword && <span className="form-error">{passwordErrors.newPassword.message}</span>}
          </div>

          {/* Confirm Password */}
          <div className="form-group">
            <label className="form-label" htmlFor="confirmPassword">Confirm New Password *</label>
            <input
              id="confirmPassword"
              type="password"
              placeholder="••••••••"
              className={`form-input ${passwordErrors.confirmPassword ? 'error' : ''}`}
              {...registerPassword('confirmPassword', {
                required: 'Confirm your new password',
                validate: (value) => value === newPassword || 'Passwords do not match'
              })}
            />
            {passwordErrors.confirmPassword && <span className="form-error">{passwordErrors.confirmPassword.message}</span>}
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center', marginTop: 'var(--space-md)' }}
            disabled={passwordLoading}
          >
            <FaSave /> {passwordLoading ? 'Updating...' : 'Change Account Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
