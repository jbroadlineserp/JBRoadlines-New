import { useState, useMemo, useRef, useEffect } from 'react';
import { usePlants, useCreatePlant, useUpdatePlant, useDeletePlant, useVehicles, useAssignVehicles, useUpdateVehicleGeneral, useDrivers, useFreightRates, usePlantDocuments, useCreatePlantDocument, useDeletePlantDocument } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { Plus, Search, Edit2, Trash2, Power, PowerOff, Building2, MapPin, Hash, Check, X, ShieldAlert, Save, Truck, Info, Eye, FileText, Upload, Calendar, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import ConfirmModal from '@components/shared/ConfirmModal';
import Pagination from '@components/shared/Pagination';
import { uploadAPI } from '@api';
import { formatDate } from '@utils';

export default function PlantMasterPage() {
  const { user } = useAuth();
  const isAdminOrManager = ['admin', 'superadmin', 'manager'].includes(user?.role);

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [editingPlant, setEditingPlant] = useState(null);
  const [deletePlantId, setDeletePlantId] = useState(null);

  const [selectedPlantId, setSelectedPlantId] = useState('');
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [checkedVehicles, setCheckedVehicles] = useState([]);
  const assignVehiclesMutation = useAssignVehicles();

  const [viewVehicle, setViewVehicle] = useState(null);
  const [editAssignVehicle, setEditAssignVehicle] = useState(null);
  const [assignEditDriverId, setAssignEditDriverId] = useState('');
  const [assignEditAgency, setAssignEditAgency] = useState('');

  // Document state
  const [showDocModal, setShowDocModal] = useState(false);
  const [docPlantId, setDocPlantId] = useState('');
  const [docStartDate, setDocStartDate] = useState('');
  const [docEndDate, setDocEndDate] = useState('');
  const [docFile, setDocFile] = useState(null);
  const [docUploading, setDocUploading] = useState(false);
  const [viewDocsPlant, setViewDocsPlant] = useState(null);
  const docFileRef = useRef(null);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    plantCode: '',
    address: '',
    state: '',
    stateCode: '',
    gstNumber: '',
    workOrderNumber: '',
    workOrderDate: '',
    isActive: true,
    loadingPrice342: 0,
    loadingPrice525: 0,
    driverLoadingPrice342: 0,
    driverLoadingPrice525: 0,
  });

  const { data: plantsResp, isLoading, refetch } = usePlants({ limit: 100 });
  const createPlantMutation = useCreatePlant();
  const updatePlantMutation = useUpdatePlant();
  const deletePlantMutation = useDeletePlant();
  const updateVehicleMutation = useUpdateVehicleGeneral();
  const createDocMutation = useCreatePlantDocument();
  const deleteDocMutation = useDeletePlantDocument();

  // Fetch documents for the plant whose docs we are currently viewing
  const { data: viewPlantDocs = [], isLoading: docsLoading } = usePlantDocuments(
    viewDocsPlant?._id,
    { enabled: !!viewDocsPlant }
  );

  const { data: vehiclesData } = useVehicles({ limit: 500 });
  const allVehicles = vehiclesData?.data || [];

  const { data: driversResp } = useDrivers({ limit: 500 });
  const allDrivers = driversResp?.data || [];

  const { data: ratesResp } = useFreightRates({ limit: 1000 });
  const allRates = ratesResp?.data || [];

  const plants = plantsResp?.data || [];

  const selectedPlant = useMemo(() => {
    return plants.find(p => p._id === selectedPlantId);
  }, [plants, selectedPlantId]);

  const assignedVehiclesToSelectedPlant = useMemo(() => {
    if (!selectedPlant) return [];
    return allVehicles.filter(v => {
      const plantId = typeof v.assignedPlant === 'object' ? v.assignedPlant?._id : v.assignedPlant;
      return (
        (plantId && String(plantId) === String(selectedPlant._id)) ||
        (v.currentLocation && v.currentLocation.trim().toLowerCase() === selectedPlant.name.trim().toLowerCase())
      );
    });
  }, [allVehicles, selectedPlant]);

  const uniqueAgencies = useMemo(() => {
    if (!selectedPlant) return [];
    const names = allRates
      .filter(r => (r.pickupPlant?._id === selectedPlant._id || r.pickupPlant === selectedPlant._id) && r.destinationName)
      .map(r => r.destinationName);
    return [...new Set(names)];
  }, [allRates, selectedPlant]);

  const filteredPlants = useMemo(() => {
    const q = search.toLowerCase();
    return plants.filter(p =>
      p.name?.toLowerCase().includes(q) ||
      p.plantCode?.toLowerCase().includes(q) ||
      p.gstNumber?.toLowerCase().includes(q) ||
      p.state?.toLowerCase().includes(q) ||
      p.workOrderNumber?.toLowerCase().includes(q)
    );
  }, [plants, search]);

  const PER_PAGE = 15;
  const totalPages = Math.ceil(filteredPlants.length / PER_PAGE) || 1;
  const paginatedPlants = useMemo(() => {
    return filteredPlants.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  }, [filteredPlants, page]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const handleOpenAdd = () => {
    setEditingPlant(null);
    setFormData({
      name: '',
      plantCode: '',
      address: '',
      state: '',
      stateCode: '',
      gstNumber: '',
      workOrderNumber: '',
      workOrderDate: '',
      isActive: true,
      loadingPrice342: 0,
      loadingPrice525: 0,
      driverLoadingPrice342: 0,
      driverLoadingPrice525: 0,
    });
    setShowModal(true);
  };

  const handleOpenEdit = (plant) => {
    setEditingPlant(plant);
    setFormData({
      name: plant.name || '',
      plantCode: plant.plantCode || '',
      address: plant.address || '',
      state: plant.state || '',
      stateCode: plant.stateCode || '',
      gstNumber: plant.gstNumber || '',
      workOrderNumber: plant.workOrderNumber || '',
      workOrderDate: plant.workOrderDate ? (plant.workOrderDate.includes('T') ? plant.workOrderDate.split('T')[0] : plant.workOrderDate) : '',
      isActive: plant.isActive !== false,
      loadingPrice342: plant.loadingPrice342 || 0,
      loadingPrice525: plant.loadingPrice525 || 0,
      driverLoadingPrice342: plant.driverLoadingPrice342 || 0,
      driverLoadingPrice525: plant.driverLoadingPrice525 || 0,
    });
    setShowModal(true);
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isAdminOrManager) {
      toast.error('Unauthorized');
      return;
    }

    try {
      if (editingPlant) {
        await updatePlantMutation.mutateAsync({ id: editingPlant._id, ...formData });
      } else {
        await createPlantMutation.mutateAsync(formData);
      }
      setShowModal(false);
      refetch();
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleActive = async (plant) => {
    if (!isAdminOrManager) return;
    try {
      await updatePlantMutation.mutateAsync({
        id: plant._id,
        ...plant,
        isActive: !plant.isActive
      });
      refetch();
      toast.success(`Plant ${plant.name} is now ${!plant.isActive ? 'Active' : 'Inactive'}`);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletePlantId) return;
    try {
      await deletePlantMutation.mutateAsync(deletePlantId);
      setDeletePlantId(null);
      refetch();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 font-heading">LPG Plant Master Settings</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage source pickup LPG plants, addressing, codes, states, and GST registrations</p>
        </div>
        <div className="flex items-center gap-2">
          {isAdminOrManager && (
            <button
              onClick={() => {
                setDocPlantId('');
                setDocStartDate('');
                setDocEndDate('');
                setDocFile(null);
                setShowDocModal(true);
              }}
              className="btn btn-secondary btn-sm flex items-center gap-1.5 font-semibold"
            >
              <FileText size={16} /> Add Document
            </button>
          )}
          {isAdminOrManager && (
            <button onClick={handleOpenAdd} className="btn btn-primary btn-sm flex items-center gap-1.5 font-semibold">
              <Plus size={16} /> Add Pickup Plant
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
        <div className="relative min-w-[240px] max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search plants by name, code, GST..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand/20 focus:border-brand outline-none transition"
          />
        </div>
      </div>

      {/* Assigned Vehicles Explorer */}
      <div className="card p-5 bg-white border border-slate-200/80 rounded-xl shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-brand/10 text-brand rounded-lg">
              <Truck size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800">Plant-wise Assigned Vehicles</h2>
              <p className="text-[11px] text-slate-500">Select a plant to manage and view its fleet</p>
            </div>
          </div>
          <div className="min-w-[200px]">
            <select
              value={selectedPlantId}
              onChange={e => setSelectedPlantId(e.target.value)}
              className="w-full p-2 border border-slate-200 rounded-lg text-xs outline-none focus:border-brand bg-slate-50 text-slate-700 font-medium"
            >
              <option value="">-- Select Plant to View Assigned Vehicles --</option>
              {plants.filter(p => p.isActive).map(plant => (
                <option key={plant._id} value={plant._id}>{plant.name}</option>
              ))}
            </select>
          </div>
        </div>

        {selectedPlant ? (
          <div className="space-y-3 animate-in fade-in-50 duration-200">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">
                Assigned Vehicles for <span className="text-slate-800 font-bold">{selectedPlant.name}</span> ({assignedVehiclesToSelectedPlant.length})
              </p>
              {isAdminOrManager && (
                <button
                  onClick={() => {
                    setCheckedVehicles(assignedVehiclesToSelectedPlant.map(v => v._id));
                    setShowAssignModal(true);
                  }}
                  className="btn btn-secondary btn-xs flex items-center gap-1 font-semibold"
                >
                  <Plus size={12} /> Assign / Manage Vehicles
                </button>
              )}
            </div>

            {assignedVehiclesToSelectedPlant.length > 0 ? (
              <div className="overflow-x-auto border border-slate-100 rounded-lg">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                      <th className="p-2.5">Vehicle Number</th>
                      <th className="p-2.5">Type / Make</th>
                      <th className="p-2.5">Driver</th>
                      <th className="p-2.5">Agency Name</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right pr-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {assignedVehiclesToSelectedPlant.map(v => (
                      <tr key={v._id} className="hover:bg-slate-50/50">
                        <td className="p-2.5 font-mono font-bold text-slate-800">{v.registrationNumber}</td>
                        <td className="p-2.5 text-slate-600 capitalize">{v.vehicleType} / {v.make}</td>
                        <td className="p-2.5 text-slate-600">
                          {v.currentDriver ? (
                            <span className="font-medium text-slate-700">{v.currentDriver.name}</span>
                          ) : (
                            <span className="text-slate-400 italic">No driver</span>
                          )}
                        </td>
                        <td className="p-2.5 text-slate-600 font-medium">{v.assignedAgency || <span className="text-slate-400 italic">No agency</span>}</td>
                        <td className="p-2.5">
                          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase border
                            ${v.status === 'idle' || v.status === 'available'
                              ? 'bg-green-50 text-green-700 border-green-200'
                              : v.status === 'in_transit'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            {v.status ? v.status.replace('_', ' ') : 'idle'}
                          </span>
                        </td>
                        <td className="p-2.5 text-right pr-4 space-x-1.5 whitespace-nowrap">
                          {/* Action 1: See Details */}
                          <button
                            onClick={() => setViewVehicle(v)}
                            className="btn btn-secondary !p-1 btn-xs inline-flex items-center justify-center"
                            title="See Vehicle Details"
                          >
                            <Eye size={12} />
                          </button>

                          {/* Action 2: Edit */}
                          {isAdminOrManager && (
                            <button
                              onClick={() => {
                                setEditAssignVehicle(v);
                                setAssignEditDriverId(v.currentDriver?._id || v.currentDriver || '');
                                setAssignEditAgency(v.assignedAgency || '');
                              }}
                              className="btn btn-secondary !p-1 btn-xs inline-flex items-center justify-center text-blue-600 hover:text-blue-750"
                              title="Edit Assignment"
                            >
                              <Edit2 size={12} />
                            </button>
                          )}

                          {/* Action 3: Delete */}
                          {isAdminOrManager && (
                            <button
                              onClick={async () => {
                                if (window.confirm(`Are you sure you want to unassign vehicle ${v.registrationNumber} from ${selectedPlant.name}?`)) {
                                  try {
                                    await updateVehicleMutation.mutateAsync({
                                      id: v._id,
                                      currentLocation: '',
                                      assignedPlant: null,
                                      assignedAgency: null
                                    });
                                    toast.success(`Vehicle ${v.registrationNumber} unassigned successfully.`);
                                    refetch();
                                  } catch (err) {
                                    console.error(err);
                                  }
                                }
                              }}
                              disabled={updateVehicleMutation.isPending}
                              className="btn btn-secondary !p-1 btn-xs inline-flex items-center justify-center text-red-650 hover:text-red-800"
                              title="Delete/Unassign Vehicle"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-lg">
                <Truck size={24} className="mx-auto mb-2 text-slate-300" />
                <p className="text-xs">No vehicles assigned to this plant yet.</p>
              </div>
            )}
          </div>
        ) : (
          <div className="py-4 text-center text-slate-400">
            <p className="text-xs">Select a plant from the dropdown menu above to view and assign vehicles.</p>
          </div>
        )}
      </div>

      {/* Plants Grid/List */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="loader-spinner animate-spin rounded-full h-8 w-8 border-t-2 border-brand" />
        </div>
      ) : filteredPlants.length === 0 ? (
        <div className="card py-16 text-center text-slate-400">
          <Building2 size={40} className="mx-auto mb-3 text-slate-350" />
          <p className="text-sm">No pickup plants found matching filters.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginatedPlants.map((plant) => (
            <div key={plant._id} className={`card p-5 hover:shadow-lg transition relative overflow-hidden border ${plant.isActive ? 'border-slate-200/80' : 'border-slate-200 bg-slate-50/50 opacity-70'}`}>
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <div className={`p-2 rounded-lg ${plant.isActive ? 'bg-brand/10 text-brand' : 'bg-slate-200 text-slate-500'}`}>
                    <Building2 size={18} />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm">{plant.name}</h3>
                    <p className="font-mono text-[10px] text-slate-400 uppercase tracking-wider">{plant.plantCode}</p>
                  </div>
                </div>
                <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase border
                  ${plant.isActive 
                    ? 'bg-green-50 text-green-700 border-green-200' 
                    : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {plant.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div className="space-y-2 text-xs text-slate-600 mb-3">
                <div className="flex items-start gap-1.5">
                  <MapPin size={13} className="text-slate-400 shrink-0 mt-0.5" />
                  <span>{plant.address || <span className="text-slate-400 italic">No address provided</span>}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-semibold">State / Code</p>
                    <p className="font-medium text-slate-700">{plant.state || '—'} ({plant.stateCode || '—'})</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-semibold">GSTIN</p>
                    <p className="font-mono font-bold text-slate-700">{plant.gstNumber || '—'}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100/50 mt-1">
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-semibold">Loading Price (342)</p>
                    <p className="font-semibold text-brand">₹{plant.loadingPrice342 || 0}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-semibold">Loading Price (525)</p>
                    <p className="font-semibold text-orange-400">₹{plant.loadingPrice525 || 0}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100/50 mt-1">
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-semibold">Driver Loading (342)</p>
                    <p className="font-semibold text-emerald-600">₹{plant.driverLoadingPrice342 || 0}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-semibold">Driver Loading (525)</p>
                    <p className="font-semibold text-emerald-600">₹{plant.driverLoadingPrice525 || 0}</p>
                  </div>
                </div>
                {(plant.workOrderNumber || plant.workOrderDate) && (
                  <div className="p-2 bg-blue-50/60 rounded-lg border border-blue-100/80 text-[11px] mt-2 space-y-0.5">
                    {plant.workOrderNumber && (
                      <p className="text-slate-700 font-medium"><strong>Work Order:</strong> <span className="font-mono text-blue-900">{plant.workOrderNumber}</span></p>
                    )}
                    {plant.workOrderDate && (
                      <p className="text-slate-500"><strong>WO Date:</strong> {formatDate(plant.workOrderDate)}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Assigned Vehicles */}
              {(() => {
                const plantVehicles = allVehicles.filter(v => {
                  const plantId = typeof v.assignedPlant === 'object' ? v.assignedPlant?._id : v.assignedPlant;
                  return (
                    (plantId && String(plantId) === String(plant._id)) ||
                    (v.currentLocation && v.currentLocation.trim().toLowerCase() === plant.name.trim().toLowerCase())
                  );
                });
                return plantVehicles.length > 0 ? (
                  <div className="mb-3 p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <Truck size={11} /> Assigned Vehicles ({plantVehicles.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {plantVehicles.map(v => (
                        <span key={v._id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-brand/10 text-brand font-mono text-[10px] font-semibold border border-brand/20">
                          {v.registrationNumber}
                          <span className={`w-1.5 h-1.5 rounded-full ${v.status === 'idle' || v.status === 'available' ? 'bg-green-500' : v.status === 'in_transit' ? 'bg-amber-500' : 'bg-slate-400'}`} />
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mb-3 p-2 bg-slate-50 rounded-lg border border-slate-100 flex items-center gap-1.5">
                    <Truck size={12} className="text-slate-400" />
                    <p className="text-[10px] text-slate-400 italic">No vehicles assigned</p>
                  </div>
                );
              })()}

              {isAdminOrManager && (
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 mt-2">
                  {/* Docs Button */}
                  <button
                    onClick={() => setViewDocsPlant(plant)}
                    className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-500 hover:text-blue-600 transition"
                    title="View Documents"
                  >
                    <FileText size={14} />
                  </button>
                  <button
                    onClick={() => handleOpenEdit(plant)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-brand transition"
                    title="Edit Plant"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    onClick={() => setDeletePlantId(plant._id)}
                    className="p-1.5 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600 transition"
                    title="Delete Plant"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {filteredPlants.length > 0 && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalEntries={filteredPlants.length}
            onPageChange={setPage}
            entityLabel="plant(s)"
          />
        )}
      </>
    )}

      {/* Edit/Add Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs p-4 sm:p-6 flex justify-center items-start animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-md my-6 sm:my-10 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-white">
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-1.5">
                <Building2 size={18} className="text-brand" /> {editingPlant ? 'Edit Pickup Plant' : 'Add Pickup Plant'}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Company / Plant Name *</label>
                <input
                  type="text"
                  required
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  placeholder="e.g. Indane LPG Plant"
                  className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Plant Code *</label>
                  <input
                    type="text"
                    required
                    name="plantCode"
                    value={formData.plantCode}
                    onChange={handleInputChange}
                    placeholder="e.g. PLT-402"
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">GSTIN *</label>
                  <input
                    type="text"
                    required
                    name="gstNumber"
                    value={formData.gstNumber}
                    onChange={handleInputChange}
                    placeholder="e.g. 29AAAAA0000A1Z5"
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Address *</label>
                <textarea
                  required
                  name="address"
                  value={formData.address}
                  onChange={handleInputChange}
                  placeholder="Street details..."
                  rows="2"
                  className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">State *</label>
                  <input
                    type="text"
                    required
                    name="state"
                    value={formData.state}
                    onChange={handleInputChange}
                    placeholder="e.g. Gujarat"
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">State Code *</label>
                  <input
                    type="text"
                    required
                    name="stateCode"
                    value={formData.stateCode}
                    onChange={handleInputChange}
                    placeholder="e.g. 24"
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Work Order Ref. No.</label>
                  <input
                    type="text"
                    name="workOrderNumber"
                    value={formData.workOrderNumber}
                    onChange={handleInputChange}
                    placeholder="e.g. WRCC/2023-24/PT-C/94"
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Work Order Date</label>
                  <input
                    type="date"
                    name="workOrderDate"
                    value={formData.workOrderDate}
                    onChange={handleInputChange}
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Loading Price 342 (₹) *</label>
                  <input
                    type="number"
                    required
                    name="loadingPrice342"
                    value={formData.loadingPrice342}
                    onChange={handleInputChange}
                    placeholder="e.g. 500"
                    min="0"
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Loading Price 525 (₹) *</label>
                  <input
                    type="number"
                    required
                    name="loadingPrice525"
                    value={formData.loadingPrice525}
                    onChange={handleInputChange}
                    placeholder="e.g. 600"
                    min="0"
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Driver Loading Price 342 (₹)</label>
                  <input
                    type="number"
                    name="driverLoadingPrice342"
                    value={formData.driverLoadingPrice342}
                    onChange={handleInputChange}
                    placeholder="e.g. 100"
                    min="0"
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Driver Loading Price 525 (₹)</label>
                  <input
                    type="number"
                    name="driverLoadingPrice525"
                    value={formData.driverLoadingPrice525}
                    onChange={handleInputChange}
                    placeholder="e.g. 150"
                    min="0"
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isActive"
                  name="isActive"
                  checked={formData.isActive}
                  onChange={handleInputChange}
                  className="text-brand focus:ring-brand rounded border-slate-300"
                />
                <label htmlFor="isActive" className="text-slate-600 font-medium cursor-pointer">
                  Mark this plant as Active
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100 mt-2">
                <button type="button" onClick={() => setShowModal(false)} className="btn btn-secondary btn-sm">Cancel</button>
                <button type="submit" className="btn btn-primary btn-sm flex items-center gap-1.5" disabled={createPlantMutation.isPending || updatePlantMutation.isPending}>
                  <Save size={14} /> Save Plant
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Vehicles Modal */}
      {showAssignModal && selectedPlant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-1.5">
                <Truck size={18} className="text-brand" /> Assign Vehicles to {selectedPlant.name}
              </h2>
              <button onClick={() => setShowAssignModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="p-5 text-xs space-y-4 max-h-[350px] overflow-y-auto">
              <p className="text-slate-500 mb-2">Check the vehicles you want to assign to <strong className="text-slate-700">{selectedPlant.name}</strong>. Unchecking a vehicle will remove it from this plant.</p>
              <div className="space-y-2">
                {allVehicles.length === 0 ? (
                  <p className="text-slate-400 italic">No vehicles available in the system.</p>
                ) : (
                  allVehicles.map(v => {
                    const currentPlantId = typeof v.assignedPlant === 'object' ? v.assignedPlant?._id : v.assignedPlant;
                    const currentPlantName = v.currentLocation || (v.assignedPlant ? v.assignedPlant.name : '');
                    const isAssignedToThisPlant = (currentPlantId && String(currentPlantId) === String(selectedPlant._id)) ||
                      (currentPlantName && currentPlantName.trim().toLowerCase() === selectedPlant.name.trim().toLowerCase());
                    const isAssignedToOtherPlant = !isAssignedToThisPlant && (
                      (currentPlantId && String(currentPlantId) !== String(selectedPlant._id)) ||
                      (v.currentLocation && v.currentLocation.trim() !== '' && v.currentLocation.trim().toLowerCase() !== selectedPlant.name.trim().toLowerCase())
                    );
                    if (isAssignedToOtherPlant) return null;

                    const isChecked = checkedVehicles.includes(v._id);
                    
                    return (
                      <div key={v._id} className="flex items-center justify-between p-2 hover:bg-slate-50 rounded-lg border border-slate-100">
                        <label className="flex items-center gap-2.5 font-medium text-slate-700 cursor-pointer select-none w-full">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setCheckedVehicles(prev => [...prev, v._id]);
                              } else {
                                setCheckedVehicles(prev => prev.filter(id => id !== v._id));
                              }
                            }}
                            className="text-brand focus:ring-brand rounded border-slate-300 h-4 w-4"
                          />
                          <div>
                            <span className="font-mono font-bold text-slate-800 text-xs">{v.registrationNumber}</span>
                            <span className="text-[10px] text-slate-400 ml-1.5 capitalize">({v.vehicleType} • {v.make})</span>
                          </div>
                        </label>
                        {currentPlantName && currentPlantName !== selectedPlant.name && (
                          <span className="text-[9px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded border border-slate-200/50">
                            At: {currentPlantName}
                          </span>
                        )}
                        {currentPlantName === selectedPlant.name && (
                          <span className="text-[9px] bg-brand/10 text-brand px-1.5 py-0.5 rounded border border-brand/20 font-semibold">
                            Assigned
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="btn btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await assignVehiclesMutation.mutateAsync({
                      plantId: selectedPlant._id,
                      vehicleIds: checkedVehicles,
                    });
                    setShowAssignModal(false);
                    refetch();
                  } catch (err) {
                    console.error(err);
                  }
                }}
                disabled={assignVehiclesMutation.isPending}
                className="btn btn-primary btn-sm flex items-center gap-1.5 font-semibold"
              >
                <Save size={14} /> {assignVehiclesMutation.isPending ? 'Saving...' : 'Save Assignments'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Vehicle Details Modal */}
      {viewVehicle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/50">
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Truck size={16} className="text-brand" /> Vehicle Details
              </h2>
              <button onClick={() => setViewVehicle(null)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="p-5 text-xs space-y-3.5 text-slate-700">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <div className="w-10 h-10 rounded-full bg-brand/10 text-brand flex items-center justify-center font-bold text-base uppercase">
                  <Truck size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-800">{viewVehicle.registrationNumber}</h3>
                  <p className="text-[10px] text-slate-400 font-mono capitalize">{viewVehicle.vehicleType} • {viewVehicle.make}</p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <p className="text-[9px] text-slate-400 uppercase font-semibold">Vehicle Number</p>
                    <p className="font-mono font-bold text-slate-700">{viewVehicle.registrationNumber}</p>
                  </div>
                  <div>
                    <p className="text-[9px] text-slate-400 uppercase font-semibold">Type</p>
                    <p className="font-medium text-slate-700 capitalize">{viewVehicle.vehicleType} / {viewVehicle.make} {viewVehicle.model || ''}</p>
                  </div>
                  <div>
                    <p className="text-[9px] text-slate-400 uppercase font-semibold">Driver</p>
                    <p className="font-medium text-slate-700">{viewVehicle.currentDriver?.name || 'No driver assigned'}</p>
                  </div>
                  <div>
                    <p className="text-[9px] text-slate-400 uppercase font-semibold">Agency Name</p>
                    <p className="font-medium text-slate-700">{viewVehicle.assignedAgency || 'No agency assigned'}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[9px] text-slate-400 uppercase font-semibold">Status</p>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase border mt-0.5
                      ${viewVehicle.status === 'idle' || viewVehicle.status === 'available'
                        ? 'bg-green-50 text-green-700 border-green-200'
                        : viewVehicle.status === 'in_transit'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {viewVehicle.status ? viewVehicle.status.replace('_', ' ') : 'idle'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-100 bg-slate-50">
              <button
                type="button"
                onClick={() => setViewVehicle(null)}
                className="btn btn-secondary btn-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Assignment Modal */}
      {editAssignVehicle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Edit2 size={16} className="text-brand" /> Edit Assignment for {editAssignVehicle.registrationNumber}
              </h2>
              <button onClick={() => setEditAssignVehicle(null)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="p-5 text-xs space-y-4">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Assign Driver</label>
                <select
                  value={assignEditDriverId}
                  onChange={(e) => setAssignEditDriverId(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-xs bg-slate-50 text-slate-700 font-medium"
                >
                  <option value="">-- No Driver (Unassign) --</option>
                  {allDrivers.map(drv => (
                    <option key={drv._id} value={drv._id}>
                      {drv.name} ({drv.employeeId})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Assign Agency</label>
                <select
                  value={assignEditAgency}
                  onChange={(e) => setAssignEditAgency(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-xs bg-slate-50 text-slate-700 font-medium"
                >
                  <option value="">-- No Agency (Unassign) --</option>
                  {uniqueAgencies.map(agency => (
                    <option key={agency} value={agency}>
                      {agency}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50">
              <button
                type="button"
                onClick={() => setEditAssignVehicle(null)}
                className="btn btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await updateVehicleMutation.mutateAsync({
                      id: editAssignVehicle._id,
                      currentDriver: assignEditDriverId || null,
                      assignedAgency: assignEditAgency || null
                    });
                    toast.success('Assignment updated successfully.');
                    setEditAssignVehicle(null);
                    refetch();
                  } catch (err) {
                    console.error(err);
                  }
                }}
                disabled={updateVehicleMutation.isPending}
                className="btn btn-primary btn-sm flex items-center gap-1.5 font-semibold"
              >
                <Save size={14} /> {updateVehicleMutation.isPending ? 'Saving...' : 'Save Updates'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmModal
        open={!!deletePlantId}
        onClose={() => setDeletePlantId(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Pickup Plant"
        message="Are you sure you want to delete this pickup plant? This action will permanently remove it from setting selectors."
        confirmLabel="Delete"
        loading={deletePlantMutation.isPending}
      />

      {/* ── Add Document Modal ──────────────────────────────────────────────── */}
      {showDocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-1.5">
                <FileText size={18} className="text-brand" /> Add Plant Document
              </h2>
              <button onClick={() => setShowDocModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* Plant Selector */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Select Plant *</label>
                <select
                  value={docPlantId}
                  onChange={(e) => setDocPlantId(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-xs bg-slate-50 text-slate-700 font-medium"
                >
                  <option value="">-- Select a Plant --</option>
                  {plants.map(plant => (
                    <option key={plant._id} value={plant._id}>{plant.name}</option>
                  ))}
                </select>
              </div>

              {/* Date Range */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1 flex items-center gap-1">
                    <Calendar size={11} /> Start Date *
                  </label>
                  <input
                    type="date"
                    value={docStartDate}
                    onChange={(e) => setDocStartDate(e.target.value)}
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1 flex items-center gap-1">
                    <Calendar size={11} /> End Date *
                  </label>
                  <input
                    type="date"
                    value={docEndDate}
                    min={docStartDate}
                    onChange={(e) => setDocEndDate(e.target.value)}
                    className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-brand text-xs"
                  />
                </div>
              </div>

              {/* File Upload */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1 flex items-center gap-1">
                  <Upload size={11} /> Upload Document *
                </label>
                <div
                  className="border-2 border-dashed border-slate-200 rounded-lg p-4 text-center cursor-pointer hover:border-brand/40 hover:bg-brand/5 transition"
                  onClick={() => docFileRef.current?.click()}
                >
                  {docFile ? (
                    <div className="flex items-center justify-center gap-2 text-slate-700">
                      <FileText size={16} className="text-brand" />
                      <span className="font-medium truncate max-w-[220px]">{docFile.name}</span>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setDocFile(null); if (docFileRef.current) docFileRef.current.value = ''; }}
                        className="text-red-400 hover:text-red-600 ml-1"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ) : (
                    <div className="text-slate-400">
                      <Upload size={20} className="mx-auto mb-1 text-slate-300" />
                      <p className="text-xs">Click to select file (PDF, image, etc.)</p>
                    </div>
                  )}
                  <input
                    ref={docFileRef}
                    type="file"
                    className="hidden"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xlsx,.xls"
                    onChange={(e) => setDocFile(e.target.files[0] || null)}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowDocModal(false)}
                className="btn btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={docUploading || !docPlantId || !docStartDate || !docEndDate || !docFile}
                onClick={async () => {
                  if (!docPlantId || !docStartDate || !docEndDate || !docFile) {
                    toast.error('Please fill all fields and select a file.');
                    return;
                  }
                  setDocUploading(true);
                  try {
                    // 1. Upload file to Firebase Storage
                    const uploadResp = await uploadAPI.single('plant-docs', docFile);
                    const { fileUrl, originalName, size } = uploadResp.data.data;

                    // 2. Find plant name for denormalization
                    const selectedPlantObj = plants.find(p => p._id === docPlantId);

                    // 3. Save metadata
                    await createDocMutation.mutateAsync({
                      plantId: docPlantId,
                      plantName: selectedPlantObj?.name || '',
                      startDate: docStartDate,
                      endDate: docEndDate,
                      fileUrl,
                      originalName,
                      fileSize: size,
                    });

                    setShowDocModal(false);
                    setDocFile(null);
                    setDocPlantId('');
                    setDocStartDate('');
                    setDocEndDate('');
                    if (docFileRef.current) docFileRef.current.value = '';
                  } catch (err) {
                    console.error(err);
                    toast.error('Upload failed. Please try again.');
                  } finally {
                    setDocUploading(false);
                  }
                }}
                className="btn btn-primary btn-sm flex items-center gap-1.5 font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Upload size={14} />
                {docUploading ? 'Uploading...' : 'Upload & Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── View Documents Modal ────────────────────────────────────────────── */}
      {viewDocsPlant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-1.5">
                <FileText size={18} className="text-brand" />
                Documents — {viewDocsPlant.name}
              </h2>
              <button onClick={() => setViewDocsPlant(null)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="p-5 max-h-[420px] overflow-y-auto">
              {docsLoading ? (
                <div className="flex justify-center py-8">
                  <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-brand" />
                </div>
              ) : viewPlantDocs.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  <FileText size={32} className="mx-auto mb-2 text-slate-300" />
                  <p className="text-sm font-medium">No documents uploaded yet</p>
                  <p className="text-xs mt-1">Use the "Add Document" button to upload documents for this plant.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {viewPlantDocs.map((doc) => (
                    <div
                      key={doc._id}
                      className="flex items-center justify-between p-3 border border-slate-100 rounded-lg hover:bg-slate-50 transition"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="p-1.5 bg-brand/10 text-brand rounded-lg shrink-0">
                          <FileText size={14} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 truncate max-w-[220px]">
                            {doc.originalName}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {formatDate(doc.startDate)}
                            {' → '}
                            {formatDate(doc.endDate)}
                          </p>
                          {doc.createdAt && (
                            <p className="text-[9px] text-slate-300 mt-0.5">
                              Uploaded: {formatDate(doc.createdAt)}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {/* View/Download */}
                        <a
                          href={doc.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary !p-1.5 btn-xs inline-flex items-center justify-center text-blue-600 hover:text-blue-800"
                          title="View / Download"
                        >
                          <ExternalLink size={12} />
                        </a>
                        {/* Delete */}
                        {isAdminOrManager && (
                          <button
                            onClick={async () => {
                              if (window.confirm(`Delete "${doc.originalName}"? This cannot be undone.`)) {
                                try {
                                  await deleteDocMutation.mutateAsync({ id: doc._id, plantId: viewDocsPlant._id });
                                } catch (err) {
                                  console.error(err);
                                }
                              }
                            }}
                            disabled={deleteDocMutation.isPending}
                            className="btn btn-secondary !p-1.5 btn-xs inline-flex items-center justify-center text-red-500 hover:text-red-700"
                            title="Delete Document"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-between items-center px-5 py-3 border-t border-slate-100 bg-slate-50">
              <p className="text-[10px] text-slate-400">
                {viewPlantDocs.length} document{viewPlantDocs.length !== 1 ? 's' : ''} found
              </p>
              <button
                type="button"
                onClick={() => setViewDocsPlant(null)}
                className="btn btn-secondary btn-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
