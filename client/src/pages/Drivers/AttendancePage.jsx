import { useState, useMemo, useEffect } from 'react';
import { useDrivers, useAttendanceRecords, useAttendanceSummary, useMarkAttendance, usePlants, useSaveMonthlyAttendance } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatDate, getFullFileUrl } from '@utils';
import { Calendar, Search, Check, X, Users, ClipboardList, CheckCircle, Save, Building, Edit3, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import DriverAvatar from '@components/shared/DriverAvatar';
import Pagination from '@components/shared/Pagination';

const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

const YEARS = [2024, 2025, 2026, 2027];

export default function AttendancePage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('mark'); // 'mark' or 'summary'

  // Daily Marking State
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [markSearch, setMarkSearch] = useState('');
  const [attendanceState, setAttendanceState] = useState({}); // { driverId: 'present'/'absent' }

  // Monthly Summary State
  const [summaryMonth, setSummaryMonth] = useState(new Date().getMonth() + 1);
  const [summaryYear, setSummaryYear] = useState(new Date().getFullYear());
  const [summarySearch, setSummarySearch] = useState('');

  // Plant Filter State
  const [selectedPlant, setSelectedPlant] = useState('');
  const { data: plantsResp } = usePlants();
  const plantsList = plantsResp?.data || [];

  // Queries
  const { data: driversResp, isLoading: driversLoading } = useDrivers({ limit: 100 });
  const activeDrivers = useMemo(() => {
    return (driversResp?.data || []).filter(d => d.isActive !== false);
  }, [driversResp]);

  const { data: dailyRecordsResp, isLoading: dailyRecordsLoading, refetch: refetchDaily } = useAttendanceRecords(
    { date: selectedDate },
    { enabled: activeTab === 'mark' && !!selectedDate }
  );

  const { data: summaryResp, isLoading: summaryLoading, refetch: refetchSummary } = useAttendanceSummary(
    { month: summaryMonth, year: summaryYear },
    { enabled: activeTab === 'summary' }
  );

  const markAttendanceMutation = useMarkAttendance();
  const saveMonthlyMutation = useSaveMonthlyAttendance();

  // Monthly Edit State
  const [monthlyEditState, setMonthlyEditState] = useState({});
  const [isEditMode, setIsEditMode] = useState(false);

  const canEdit = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);

  const totalDaysInSelectedMonth = useMemo(() => {
    return new Date(Date.UTC(summaryYear, summaryMonth, 0)).getUTCDate();
  }, [summaryYear, summaryMonth]);

  // Synchronize monthlyEditState when summaryResp data loads
  useEffect(() => {
    if (summaryResp?.data) {
      const state = {};
      summaryResp.data.forEach(row => {
        state[row._id] = {
          presentDays: row.presentDays || 0,
          absentDays: row.absentDays || 0,
          halfDays: row.halfDays || 0,
        };
      });
      setMonthlyEditState(state);
    }
  }, [summaryResp?.data]);

  // Initialize/sync daily state when dailyRecordsResp or activeDrivers changes
  useEffect(() => {
    if (activeTab === 'mark' && activeDrivers.length > 0) {
      const records = dailyRecordsResp?.data || [];
      const recordMap = {};
      records.forEach(r => {
        if (r.driver) {
          const id = typeof r.driver === 'object' ? r.driver._id : r.driver;
          recordMap[id] = r.status;
        }
      });

      const newState = {};
      activeDrivers.forEach(d => {
        newState[d._id] = recordMap[d._id] || 'present'; // Default to present if unmarked
      });
      setAttendanceState(newState);
    }
  }, [dailyRecordsResp, activeDrivers, activeTab]);

  // Filters
  const filteredMarkDrivers = useMemo(() => {
    return activeDrivers.filter(d => {
      const matchSearch = d.name?.toLowerCase().includes(markSearch.toLowerCase()) ||
        d.employeeId?.toLowerCase().includes(markSearch.toLowerCase());
      const p = (d.assignedPlant || d.currentVehicle?.currentLocation || d.currentVehicle?.plant || '').toLowerCase();
      const matchPlant = !selectedPlant || (selectedPlant.toLowerCase() === 'unassigned' ? !p : p.includes(selectedPlant.toLowerCase()));
      return matchSearch && matchPlant;
    });
  }, [activeDrivers, markSearch, selectedPlant]);

  const filteredSummary = useMemo(() => {
    return (summaryResp?.data || []).filter(row => {
      const matchSearch = row.name?.toLowerCase().includes(summarySearch.toLowerCase()) ||
        row.employeeId?.toLowerCase().includes(summarySearch.toLowerCase());
      const p = (row.assignedPlant || '').toLowerCase();
      const matchPlant = !selectedPlant || (selectedPlant.toLowerCase() === 'unassigned' ? !p : p.includes(selectedPlant.toLowerCase()));
      return matchSearch && matchPlant;
    });
  }, [summaryResp, summarySearch, selectedPlant]);

  const [summaryPage, setSummaryPage] = useState(1);
  const PER_PAGE = 15;
  const totalSummaryPages = Math.ceil(filteredSummary.length / PER_PAGE) || 1;
  const paginatedSummary = useMemo(() => {
    return filteredSummary.slice((summaryPage - 1) * PER_PAGE, summaryPage * PER_PAGE);
  }, [filteredSummary, summaryPage]);

  useEffect(() => {
    setSummaryPage(1);
  }, [summaryMonth, summaryYear, summarySearch]);

  const handleStatusChange = (driverId, status) => {
    if (!canEdit) return;
    setAttendanceState(prev => ({
      ...prev,
      [driverId]: status
    }));
  };

  const handleMarkAll = async (status) => {
    if (!canEdit) return;
    const newState = {};
    const attendanceList = [];
    activeDrivers.forEach(d => {
      newState[d._id] = status;
      attendanceList.push({ driverId: d._id, status });
    });
    setAttendanceState(newState);

    if (attendanceList.length === 0) {
      toast.error('No drivers available to mark attendance.');
      return;
    }

    try {
      await markAttendanceMutation.mutateAsync({
        date: selectedDate,
        attendanceList
      });
      if (typeof refetchDaily === 'function') refetchDaily();
      if (typeof refetchSummary === 'function') refetchSummary();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSubmitAttendance = async () => {
    if (!canEdit) {
      toast.error('Unauthorized to mark attendance');
      return;
    }

    const attendanceList = Object.entries(attendanceState).map(([driverId, status]) => ({
      driverId,
      status
    }));

    if (attendanceList.length === 0) {
      toast.error('No drivers available to mark attendance.');
      return;
    }

    try {
      await markAttendanceMutation.mutateAsync({
        date: selectedDate,
        attendanceList
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleMonthlyDayChange = (driverId, field, value) => {
    if (!canEdit) return;
    const num = Math.max(0, Math.min(totalDaysInSelectedMonth, parseInt(value, 10) || 0));
    setMonthlyEditState(prev => {
      const cur = prev[driverId] || { presentDays: 0, absentDays: 0, halfDays: 0 };
      const next = { ...cur, [field]: num };
      if (field === 'presentDays') {
        next.absentDays = Math.max(0, totalDaysInSelectedMonth - num);
      } else if (field === 'absentDays') {
        next.presentDays = Math.max(0, totalDaysInSelectedMonth - num);
      }
      return {
        ...prev,
        [driverId]: next,
      };
    });
  };

  const handleFillAllMonthly = (presentCount) => {
    if (!canEdit) return;
    const p = Math.min(totalDaysInSelectedMonth, Math.max(0, presentCount));
    const a = Math.max(0, totalDaysInSelectedMonth - p);
    setMonthlyEditState(prev => {
      const next = { ...prev };
      filteredSummary.forEach(row => {
        next[row._id] = { presentDays: p, absentDays: a, halfDays: 0 };
      });
      return next;
    });
    toast.success(`Set ${p} present / ${a} absent days for all drivers in filter`);
  };

  const handleCancelMonthlyEdit = () => {
    if (summaryResp?.data) {
      const state = {};
      summaryResp.data.forEach(row => {
        state[row._id] = {
          presentDays: row.presentDays || 0,
          absentDays: row.absentDays || 0,
          halfDays: row.halfDays || 0,
        };
      });
      setMonthlyEditState(state);
    }
    setIsEditMode(false);
  };

  const handleSaveMonthlyAttendance = async () => {
    if (!canEdit) {
      toast.error('Unauthorized to edit monthly attendance');
      return;
    }

    const records = Object.entries(monthlyEditState).map(([driverId, vals]) => ({
      driverId,
      presentDays: vals.presentDays ?? 0,
      absentDays: vals.absentDays ?? 0,
      halfDays: vals.halfDays ?? 0,
    }));

    if (records.length === 0) {
      toast.error('No drivers available to save attendance.');
      return;
    }

    try {
      await saveMonthlyMutation.mutateAsync({
        month: summaryMonth,
        year: summaryYear,
        records,
      });
      setIsEditMode(false);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Driver Attendance</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage daily presence logs and monthly working day summaries</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto">
        <button
          onClick={() => setActiveTab('mark')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap
            ${activeTab === 'mark' ? 'border-brand text-brand bg-brand/5' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
        >
          <ClipboardList size={16} /> Mark Attendance
        </button>
        <button
          onClick={() => setActiveTab('summary')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap
            ${activeTab === 'summary' ? 'border-brand text-brand bg-brand/5' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
        >
          <Users size={16} /> Monthly Summary
        </button>
      </div>

      {/* Mark Attendance Tab */}
      {activeTab === 'mark' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Calendar size={16} className="text-slate-400" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={e => setSelectedDate(e.target.value)}
                  className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div className="relative min-w-[200px] max-w-xs">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={markSearch}
                  onChange={e => setMarkSearch(e.target.value)}
                  placeholder="Search by name, ID..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition"
                />
              </div>

              <select
                value={selectedPlant}
                onChange={e => setSelectedPlant(e.target.value)}
                className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="">All Plants</option>
                {plantsList.map(p => (
                  <option key={p._id || p.name} value={p.name}>{p.name}</option>
                ))}
              </select>
            </div>

            {/* Quick Actions */}
            {canEdit && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleMarkAll('present')}
                  disabled={markAttendanceMutation.isPending}
                  className="text-xs px-2.5 py-1.5 rounded bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 transition font-medium disabled:opacity-50"
                >
                  {markAttendanceMutation.isPending ? 'Saving...' : 'Mark All Present'}
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkAll('absent')}
                  disabled={markAttendanceMutation.isPending}
                  className="text-xs px-2.5 py-1.5 rounded bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 transition font-medium disabled:opacity-50"
                >
                  {markAttendanceMutation.isPending ? 'Saving...' : 'Mark All Absent'}
                </button>
              </div>
            )}
          </div>

          {/* Table list */}
          {driversLoading || dailyRecordsLoading ? (
            <div className="flex justify-center py-12">
              <div className="loader-spinner animate-spin rounded-full h-8 w-8 border-t-2 border-brand" />
            </div>
          ) : filteredMarkDrivers.length === 0 ? (
            <div className="card py-12 text-center text-slate-400 text-sm">
              No active drivers found.
            </div>
          ) : (
            <div className="card p-0 overflow-hidden border border-slate-100">
              <div className="overflow-x-auto">
                <table className="table w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      <th className="p-3 font-semibold text-slate-500">Employee ID</th>
                      <th className="p-3 font-semibold text-slate-500">Driver Name</th>
                      <th className="p-3 font-semibold text-slate-500">Phone</th>
                      <th className="p-3 font-semibold text-slate-500 text-center">Status</th>
                      {canEdit && <th className="p-3 font-semibold text-slate-500 text-center">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMarkDrivers.map(d => {
                      const currentStatus = attendanceState[d._id] || 'present';
                      return (
                        <tr key={d._id} className="hover:bg-slate-50/50">
                          <td className="p-3 font-mono font-bold text-slate-700">{d.employeeId}</td>
                          <td className="p-3 font-semibold text-slate-800">
                            <div className="flex items-center gap-2">
                              <DriverAvatar
                                photoUrl={d.documents?.driverPhoto?.fileUrl}
                                name={d.name}
                                size="sm"
                                borderClass="border border-slate-200"
                              />
                              <span>{d.name}</span>
                              {(d.assignedPlant || d.currentVehicle?.currentLocation || d.currentVehicle?.plant) && (
                                <span className="ml-2 text-[10px] text-brand bg-brand/10 border border-brand/20 px-1.5 py-0.5 rounded font-medium">
                                  {d.assignedPlant || d.currentVehicle?.currentLocation || d.currentVehicle?.plant}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-slate-500">{d.phone}</td>
                          <td className="p-3 text-center">
                            <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider
                              ${currentStatus === 'present'
                                ? 'bg-green-100 text-green-700'
                                : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {currentStatus}
                            </span>
                          </td>
                          {canEdit && (
                            <td className="p-3 text-center">
                              <div className="inline-flex rounded-lg overflow-hidden border border-slate-200">
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(d._id, 'present')}
                                  className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1 transition
                                    ${currentStatus === 'present'
                                      ? 'bg-green-600 text-white'
                                      : 'bg-white text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                  <Check size={12} /> Present
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(d._id, 'absent')}
                                  className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1 transition
                                    ${currentStatus === 'absent'
                                      ? 'bg-red-600 text-white'
                                      : 'bg-white text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                  <X size={12} /> Absent
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Save Button */}
          {canEdit && filteredMarkDrivers.length > 0 && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleSubmitAttendance}
                disabled={markAttendanceMutation.isPending}
                className="btn btn-primary btn-sm flex items-center gap-1.5 font-semibold"
              >
                <Save size={15} /> {markAttendanceMutation.isPending ? 'Saving...' : 'Save Attendance'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Monthly Summary Tab */}
      {activeTab === 'summary' && (
        <div className="space-y-4">
          {/* Filters & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={summaryMonth}
                onChange={e => setSummaryMonth(Number(e.target.value))}
                className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 outline-none focus:ring-2 focus:ring-brand/20"
              >
                {MONTHS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              <select
                value={summaryYear}
                onChange={e => setSummaryYear(Number(e.target.value))}
                className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 outline-none focus:ring-2 focus:ring-brand/20"
              >
                {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
              <select
                value={selectedPlant}
                onChange={e => setSelectedPlant(e.target.value)}
                className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="">All Plants</option>
                {plantsList.map(p => (
                  <option key={p._id || p.name} value={p.name}>{p.name}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] max-w-xs">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={summarySearch}
                  onChange={e => setSummarySearch(e.target.value)}
                  placeholder="Search by name, ID..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition"
                />
              </div>

              {canEdit && (
                <div className="flex items-center gap-2">
                  {!isEditMode ? (
                    <button
                      type="button"
                      onClick={() => setIsEditMode(true)}
                      className="text-xs px-3 py-2 rounded-lg bg-brand/10 text-brand border border-brand/20 hover:bg-brand/20 transition font-semibold flex items-center gap-1.5"
                    >
                      <Edit3 size={14} /> Edit Attendance
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleFillAllMonthly(26)}
                        className="text-xs px-2.5 py-2 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition font-medium"
                        title={`Set 26 present and ${Math.max(0, totalDaysInSelectedMonth - 26)} absent for all drivers`}
                      >
                        Fill 26 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFillAllMonthly(totalDaysInSelectedMonth)}
                        className="text-xs px-2.5 py-2 rounded-lg bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 transition font-medium"
                        title="Set all days present for current month"
                      >
                        Full Month ({totalDaysInSelectedMonth}d)
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelMonthlyEdit}
                        className="text-xs px-2.5 py-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 transition font-medium flex items-center gap-1"
                      >
                        <RotateCcw size={13} /> Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveMonthlyAttendance}
                        disabled={saveMonthlyMutation.isPending}
                        className="btn btn-primary btn-sm flex items-center gap-1.5 font-semibold text-xs"
                      >
                        <Save size={14} /> {saveMonthlyMutation.isPending ? 'Saving...' : 'Save Changes'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Table summary */}
          {summaryLoading ? (
            <div className="flex justify-center py-12">
              <div className="loader-spinner animate-spin rounded-full h-8 w-8 border-t-2 border-brand" />
            </div>
          ) : filteredSummary.length === 0 ? (
            <div className="card py-12 text-center text-slate-400 text-sm">
              No summary logs found for this period.
            </div>
          ) : (
            <>
              <div className="card p-0 overflow-hidden border border-slate-100">
              <div className="overflow-x-auto">
                <table className="table w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      <th className="p-3 font-semibold text-slate-500">Employee ID</th>
                      <th className="p-3 font-semibold text-slate-500">Driver Name</th>
                      <th className="p-3 font-semibold text-slate-500">Plant</th>
                      <th className="p-3 font-semibold text-slate-500">Phone</th>
                      <th className="p-3 font-semibold text-slate-500 text-center">
                        {isEditMode ? `Days Present (Max ${totalDaysInSelectedMonth})` : 'Days Present'}
                      </th>
                      <th className="p-3 font-semibold text-slate-500 text-center">Days Absent</th>
                      <th className="p-3 font-semibold text-slate-500 text-center">Total Working Days</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedSummary.map(row => {
                      const editVals = monthlyEditState[row._id] || {
                        presentDays: row.presentDays || 0,
                        absentDays: row.absentDays || 0,
                        halfDays: row.halfDays || 0,
                      };
                      const workingDays = isEditMode
                        ? (Number(editVals.presentDays) || 0) + ((Number(editVals.halfDays) || 0) * 0.5)
                        : row.totalWorkingDays;

                      return (
                        <tr key={row._id} className="hover:bg-slate-50/50">
                          <td className="p-3 font-mono font-bold text-slate-700">{row.employeeId}</td>
                          <td className="p-3 font-semibold text-slate-800">
                             <div className="flex items-center gap-2">
                               <DriverAvatar
                                 photoUrl={row.documents?.driverPhoto?.fileUrl}
                                 name={row.name}
                                 size="sm"
                                 borderClass="border border-slate-200"
                               />
                               <span>{row.name}</span>
                             </div>
                           </td>
                          <td className="p-3">
                            <span className="text-xs text-brand font-medium">
                              {row.assignedPlant || <span className="text-slate-400 italic">Unassigned</span>}
                            </span>
                          </td>
                          <td className="p-3 text-slate-500 font-mono">{row.phone}</td>
                          <td className="p-3 text-center">
                            {isEditMode ? (
                              <input
                                type="number"
                                min="0"
                                max={totalDaysInSelectedMonth}
                                value={editVals.presentDays}
                                onChange={e => handleMonthlyDayChange(row._id, 'presentDays', e.target.value)}
                                className="w-16 text-center border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-green-700 bg-white focus:ring-2 focus:ring-brand/20 outline-none"
                              />
                            ) : (
                              <span className="text-green-600 font-bold">{row.presentDays}</span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            {isEditMode ? (
                              <input
                                type="number"
                                min="0"
                                max={totalDaysInSelectedMonth}
                                value={editVals.absentDays}
                                onChange={e => handleMonthlyDayChange(row._id, 'absentDays', e.target.value)}
                                className="w-16 text-center border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-red-600 bg-white focus:ring-2 focus:ring-brand/20 outline-none"
                              />
                            ) : (
                              <span className="text-red-500 font-bold">{row.absentDays}</span>
                            )}
                          </td>
                          <td className="p-3 text-center text-brand font-extrabold">{workingDays}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom Edit Bar */}
            {isEditMode && canEdit && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                <div className="text-xs text-slate-500">
                  Selected period: <span className="font-semibold text-slate-700">{MONTHS.find(m => m.value === summaryMonth)?.label} {summaryYear}</span> ({totalDaysInSelectedMonth} total days)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCancelMonthlyEdit}
                    className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveMonthlyAttendance}
                    disabled={saveMonthlyMutation.isPending}
                    className="btn btn-primary btn-sm flex items-center gap-1.5 font-semibold text-xs"
                  >
                    <Save size={14} /> {saveMonthlyMutation.isPending ? 'Saving...' : 'Save Monthly Attendance'}
                  </button>
                </div>
              </div>
            )}

            {filteredSummary.length > 0 && (
              <Pagination
                currentPage={summaryPage}
                totalPages={totalSummaryPages}
                totalEntries={filteredSummary.length}
                onPageChange={setSummaryPage}
                entityLabel="driver(s)"
              />
            )}
          </>
        )}
        </div>
      )}
    </div>
  );
}
