import { useState, useMemo } from 'react';
import { useUsers, useUpdateUserRoleAndStatus, useToggleUserStatus } from '@hooks/useData';
import { formatDate } from '@utils';
import Pagination from '@components/shared/Pagination';
import toast from 'react-hot-toast';
import { FaUsers, FaUserCog, FaShieldAlt } from 'react-icons/fa';

export default function UsersPage() {
  const { data: responseData, isLoading, refetch } = useUsers();
  const updateMutation = useUpdateUserRoleAndStatus();
  const toggleMutation = useToggleUserStatus();

  const [page, setPage] = useState(1);
  const users = responseData?.data || [];
  const PER_PAGE = 15;
  const totalPages = Math.ceil(users.length / PER_PAGE) || 1;
  const paginatedUsers = useMemo(() => users.slice((page - 1) * PER_PAGE, page * PER_PAGE), [users, page]);

  const handleRoleChange = async (userId, newRole) => {
    try {
      // Call update endpoint with role
      await updateMutation.mutateAsync({ id: userId, role: newRole });
      refetch();
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleStatus = async (userId) => {
    try {
      await toggleMutation.mutateAsync(userId);
      refetch();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-left">
          <h1>Team Directory</h1>
          <p>Control access credentials, allocate staff roles, and activate/deactivate user accounts</p>
        </div>
      </div>

      {/* Users Table Card */}
      <div className="card" style={{ padding: 0 }}>
        {isLoading ? (
          <div className="fullscreen-loader" style={{ height: '30vh', background: 'transparent' }}>
            <div className="loader-spinner" />
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>User Profile</th>
                  <th>Email Address</th>
                  <th>Assigned Role</th>
                  <th>Created Date</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedUsers.length > 0 ? (
                  paginatedUsers.map((u) => (
                    <tr key={u._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div className="sidebar-user-avatar" style={{ width: '32px', height: '32px', fontSize: '0.85rem' }}>
                            {u.name[0]?.toUpperCase()}
                          </div>
                          <div>
                            <p style={{ fontWeight: 600 }}>{u.name}</p>
                            <small style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>ID: {u._id.slice(-6).toUpperCase()}</small>
                          </div>
                        </div>
                      </td>
                      <td>{u.email}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <FaShieldAlt style={{ color: 'var(--color-brand)' }} size={12} />
                          <select
                            className="form-select"
                            style={{ width: '150px', padding: '6px 32px 6px 10px', fontSize: '0.8rem' }}
                            value={u.role}
                            onChange={(e) => handleRoleChange(u._id, e.target.value)}
                          >
                            <option value="dispatcher">Dispatcher</option>
                            <option value="accountant">Accountant</option>
                            <option value="manager">Manager</option>
                            <option value="admin">Admin</option>
                            <option value="superadmin">Super Admin</option>
                          </select>
                        </div>
                      </td>
                      <td>{formatDate(u.createdAt)}</td>
                      <td>
                        <span className={`badge badge-${u.isActive ? 'success' : 'danger'}`}>
                          {u.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          onClick={() => handleToggleStatus(u._id)}
                          className={`btn btn-sm ${u.isActive ? 'btn-danger' : 'btn-primary'}`}
                          style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                        >
                          {u.isActive ? 'Suspend' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', color: 'var(--color-text-muted)', padding: '32px 0' }}>
                      No registered staff users found in directory.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {users.length > 0 && (
          <div className="p-3 border-t border-slate-100">
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              totalEntries={users.length}
              onPageChange={setPage}
              entityLabel="user(s)"
            />
          </div>
        )}
      </div>
    </div>
  );
}
