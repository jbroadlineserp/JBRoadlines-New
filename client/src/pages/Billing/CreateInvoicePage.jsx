import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useForm, useFieldArray } from 'react-hook-form';
import { useCustomers, useCreateInvoice, usePlants } from '@hooks/useData';
import { useTrips } from '@hooks/useTrips';
import { formatDate } from '@utils';
import { FaArrowLeft, FaSave, FaPlus, FaTrashAlt, FaFileInvoiceDollar } from 'react-icons/fa';
import toast from 'react-hot-toast';

const getFormattedMonthYear = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();
};

// Resolve company name from plant name using keyword detection
const resolveCompanyName = (plantName, plantObj) => {
  if (!plantName) return '';
  const upper = plantName.toUpperCase();
  if (upper.includes('IOCL') || upper.includes('INDIAN OIL') || upper.includes('INDANE'))
    return 'M/S.INDIAN OIL CORPORATION LIMITED';
  if (upper.includes('BPCL') || upper.includes('BHARAT PETROLEUM'))
    return 'M/S.BHARAT PETROLEUM CORPORATION LIMITED';
  if (upper.includes('HPCL') || upper.includes('HINDUSTAN PETROLEUM'))
    return 'M/S.HINDUSTAN PETROLEUM CORPORATION LIMITED';
  // Fall back to plantObj.customerName if set, then construct from plant name
  return (plantObj?.customerName || '').trim() || `M/S.${plantName.toUpperCase()}`;
};

export default function CreateInvoicePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const createInvoiceMutation = useCreateInvoice();

  const preselectedTrip = location.state?.preselectedTrip;
  const [isPreselectedInitialized, setIsPreselectedInitialized] = useState(false);

  const [selectedPlant, setSelectedPlant] = useState('');
  const [previousPlant, setPreviousPlant] = useState('');
  const [selectedTripIds, setSelectedTripIds] = useState([]);
  const [resolvedCustomer, setResolvedCustomer] = useState(null);
  const [billingMode, setBillingMode] = useState('trips'); // 'trips' | 'direct'

  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    trigger,
    formState: { errors, isSubmitting }
  } = useForm({
    defaultValues: {
      customer: '',
      trip: null,
      invoiceType: 'tax_invoice',
      invoiceNumber: '',
      invoiceDate: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      supplyType: 'intrastate',
      placeOfSupply: '',
      reverseCharge: false,
      description: '',
      workOrderNumber: '',
      workOrderDate: new Date().toISOString().split('T')[0],
      recipientAddress: '',
      recipientState: 'Gujarat',
      recipientName: '',
      lineItems: [
        {
          description: 'Transport Freight Charges',
          hsnSacCode: '996791',
          quantity: 1,
          unit: 'trip',
          rate: 0,
          gstRate: 18
        }
      ],
      notes: '',
      termsConditions: 'GST payable on Reverse Charge (RCM) basis by the recipient if applicable.'
    }
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'lineItems'
  });

  const [descriptionMode, setDescriptionMode] = useState('option1');
  const selectedCustomerId = watch('customer');
  const selectedSupplyType = watch('supplyType');
  const selectedRcm = watch('reverseCharge');
  const watchLineItems = watch('lineItems');
  const watchInvoiceDate = watch('invoiceDate');

  useEffect(() => {
    const formattedDate = getFormattedMonthYear(watchInvoiceDate);
    if (!formattedDate) return;
    
    let newDesc = '';
    if (descriptionMode === 'option1') {
      newDesc = `TRANSPORTATION CHARGES OF LPG CYLINDER FOR THE MONTH OF ${formattedDate}`;
    } else if (descriptionMode === 'option2') {
      newDesc = `REIBRUSMENT FOR THE MONTH OF ${formattedDate}`;
    }

    if (newDesc) {
      setValue('description', newDesc);
      const currentLineDesc = watchLineItems?.[0]?.description;
      if (!currentLineDesc || currentLineDesc === 'Transport Freight Charges' || billingMode === 'direct' ||
          currentLineDesc.startsWith('TRANSPORTATION') || currentLineDesc.startsWith('REIBRUSMENT')) {
        setValue('lineItems.0.description', newDesc);
      }
    }
  }, [watchInvoiceDate, descriptionMode, billingMode, setValue]);

  useEffect(() => {
    if (billingMode === 'direct') {
      const currentDesc = watch('description');
      const currentLineDesc = watchLineItems?.[0]?.description;
      if (currentDesc && (!currentLineDesc || currentLineDesc === 'Transport Freight Charges')) {
        setValue('lineItems.0.description', currentDesc);
      }
    }
  }, [billingMode, watch, setValue]);

  // Load clients, plants & unbilled trips (all statuses, not just completed)
  const { data: customersResponse } = useCustomers({ limit: 100 });
  const { data: plantsResponse } = usePlants({ limit: 100 });
  const customers = customersResponse?.data || [];
  const plants = plantsResponse?.data || [];

  const selectedPlantObj = useMemo(() => {
    return plants.find(p => p.name === selectedPlant || p._id === selectedPlant);
  }, [plants, selectedPlant]);

  const { data: tripsResponse } = useTrips({
    pickupPlant: selectedPlant || undefined,
    pickupPlantId: selectedPlantObj?._id || undefined,
    invoice: 'null',
    limit: 100
  });

  const trips = tripsResponse?.data || [];

  // Memoized list of trips strictly belonging to the selected pickup plant
  const plantTrips = useMemo(() => {
    if (!selectedPlant) return [];

    const targetId = selectedPlantObj?._id ? String(selectedPlantObj._id) : null;
    const targetName = (selectedPlant || '').trim().toLowerCase();

    // Extract distinctive location tokens from the selected plant (excluding common generic words)
    const commonWords = new Set(['iocl', 'bpcl', 'hpcl', 'lpg', 'bottling', 'plant', 'm/s', 'depot', 'terminal', 'ltd', 'limited', 'corporation']);
    const distinctiveTokens = targetName
      .split(/[\s\-_/,]+/)
      .map(t => t.trim().toLowerCase())
      .filter(t => t.length > 2 && !commonWords.has(t));

    return trips.filter((tr) => {
      // 1. Direct plant ID match
      const tripPlantId = tr.pickupPlantId?._id ? String(tr.pickupPlantId._id) : tr.pickupPlantId ? String(tr.pickupPlantId) : null;
      if (targetId && tripPlantId && tripPlantId === targetId) {
        return true;
      }

      // 2. Exact or normalized plant name match
      const tripPlantName = (tr.pickupPlant || '').trim().toLowerCase();
      if (tripPlantName) {
        if (tripPlantName === targetName) return true;

        if (distinctiveTokens.length > 0) {
          const hasMatchingToken = distinctiveTokens.some(tok => tripPlantName.includes(tok));
          if (hasMatchingToken) return true;
        }
      }

      // 3. Fallback: origin city match
      const originCity = (tr.origin?.city || '').trim().toLowerCase();
      if (originCity && distinctiveTokens.length > 0) {
        if (distinctiveTokens.some(tok => originCity.includes(tok))) return true;
      }

      return false;
    });
  }, [trips, selectedPlant, selectedPlantObj]);

  // Reset selected trips and customer when plant selection changes
  useEffect(() => {
    if (selectedPlant !== previousPlant) {
      setSelectedTripIds([]);
      setValue('customer', '');
      setValue('lineItems', [
        {
          description: 'Transport Freight Charges',
          hsnSacCode: '996791',
          quantity: 1,
          unit: 'trip',
          rate: 0,
          gstRate: 18
        }
      ]);
      if (billingMode === 'direct' && selectedPlant) {
        const plantObj = plants.find(p => p.name === selectedPlant);
        if (plantObj) {
          setValue('recipientAddress', plantObj.address || '');
          setValue('recipientState', plantObj.state || 'Gujarat');
          setValue('placeOfSupply', plantObj.state || 'Gujarat');
          setValue('recipientName', resolveCompanyName(selectedPlant, plantObj));
          if (plantObj.plantCode) setValue('plantCode', plantObj.plantCode);
          if (plantObj.workOrderNumber) setValue('workOrderNumber', plantObj.workOrderNumber);
          if (plantObj.workOrderDate) {
            const woD = plantObj.workOrderDate.includes('T') ? plantObj.workOrderDate.split('T')[0] : plantObj.workOrderDate;
            setValue('workOrderDate', woD);
          }
        }
      }
      setPreviousPlant(selectedPlant);
    }
  }, [selectedPlant, previousPlant, billingMode, plants, setValue]);

  // When switching to direct mode, auto-fill address, state and work order if plant is already selected
  useEffect(() => {
    if (billingMode === 'direct' && selectedPlant) {
      const plantObj = plants.find(p => p.name === selectedPlant);
      if (plantObj) {
        if (!watch('recipientAddress')) setValue('recipientAddress', plantObj.address || '');
        if (!watch('recipientState')) setValue('recipientState', plantObj.state || 'Gujarat');
        if (!watch('placeOfSupply')) setValue('placeOfSupply', plantObj.state || 'Gujarat');
        if (!watch('recipientName')) setValue('recipientName', resolveCompanyName(selectedPlant, plantObj));
        if (plantObj.plantCode && !watch('plantCode')) setValue('plantCode', plantObj.plantCode);
        if (plantObj.workOrderNumber && !watch('workOrderNumber')) setValue('workOrderNumber', plantObj.workOrderNumber);
        if (plantObj.workOrderDate && !watch('workOrderDate')) {
          const woD = plantObj.workOrderDate.includes('T') ? plantObj.workOrderDate.split('T')[0] : plantObj.workOrderDate;
          setValue('workOrderDate', woD);
        }
      }
    }
  }, [billingMode, selectedPlant, plants, setValue, watch]);

  // Auto-fill plantCode whenever selected plant changes
  useEffect(() => {
    if (selectedPlantObj?.plantCode) {
      setValue('plantCode', selectedPlantObj.plantCode);
    }
  }, [selectedPlantObj, setValue]);

  // Pre-populate fields if a trip was preselected (e.g. from TripDetailPage)
  useEffect(() => {
    if (preselectedTrip && !isPreselectedInitialized) {
      setSelectedPlant(preselectedTrip.pickupPlantId?.name || preselectedTrip.pickupPlant || '');
      setSelectedTripIds([preselectedTrip._id]);
      if (preselectedTrip.customer) {
        const custId = preselectedTrip.customer._id || preselectedTrip.customer;
        setValue('customer', custId);
        if (typeof preselectedTrip.customer === 'object') {
          setResolvedCustomer(preselectedTrip.customer);
          if (preselectedTrip.customer.billingAddress) {
            setValue('placeOfSupply', preselectedTrip.customer.billingAddress.city || '');
          }
        }
      }

      setIsPreselectedInitialized(true);
    }
  }, [preselectedTrip, isPreselectedInitialized, setValue]);

  // Find selected customer details to autofill Place of Supply
  useEffect(() => {
    if (selectedCustomerId) {
      const cust = customers.find((c) => c._id === selectedCustomerId);
      if (cust) {
        setResolvedCustomer(cust);
        if (cust.billingAddress) {
          setValue('placeOfSupply', cust.billingAddress.city || '');
        }
      } else if (preselectedTrip && preselectedTrip.customer && (preselectedTrip.customer._id === selectedCustomerId || preselectedTrip.customer === selectedCustomerId)) {
        const custObj = typeof preselectedTrip.customer === 'object' ? preselectedTrip.customer : null;
        if (custObj) {
          setResolvedCustomer(custObj);
          if (custObj.billingAddress) {
            setValue('placeOfSupply', custObj.billingAddress.city || '');
          }
        }
      }
    } else {
      setResolvedCustomer(null);
    }
  }, [selectedCustomerId, customers, preselectedTrip, setValue]);

  // Log and toast any form validation errors to prevent silent failures
  useEffect(() => {
    if (Object.keys(errors).length > 0) {
      console.error('Invoice Form Validation Errors:', errors);
      const firstErrorKey = Object.keys(errors)[0];
      const firstError = errors[firstErrorKey];
      toast.error(`Validation Error: ${firstError?.message || `${firstErrorKey} is invalid`}`);
    }
  }, [errors]);

  // Build a single consolidated line item from a list of selected trip IDs
  const buildConsolidatedLineItem = (tripIdList, allTrips, plant) => {
    if (tripIdList.length === 0) {
      return [{
        description: 'Transport Freight Charges',
        hsnSacCode: '996791',
        quantity: 1,
        unit: 'trip',
        rate: 0,
        gstRate: 18
      }];
    }
    const selectedTrips = allTrips.filter(t => tripIdList.includes(t._id));
    const totalFreight = selectedTrips.reduce((sum, t) => sum + (t.freight?.amount || 0), 0);

    const dates = selectedTrips
      .map(t => t.scheduledDeparture ? new Date(t.scheduledDeparture) : null)
      .filter(d => d !== null);
    const refDate = dates.length > 0 ? new Date(Math.min(...dates)) : new Date();

    const y = refDate.getFullYear();
    const m = refDate.getMonth();
    const day = refDate.getDate();
    const pad = (n) => String(n).padStart(2, '0');

    let startDate, endDate;
    if (day <= 15) {
      startDate = `01-${pad(m + 1)}-${y}`;
      endDate = `15-${pad(m + 1)}-${y}`;
    } else {
      startDate = `16-${pad(m + 1)}-${y}`;
      const lastDay = new Date(y, m + 1, 0).getDate();
      endDate = `${pad(lastDay)}-${pad(m + 1)}-${y}`;
    }

    const monthsShort = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const monthLabel = `${monthsShort[m]}-${y}`;
    const plantUpper = (plant || 'PLANT').toUpperCase();

    return [{
      description: `${plantUpper} PLANT REIBRUSMENT AS PER MONTH ${monthLabel} FORTNIGHT ${startDate} TO ${endDate} NO- {{INVOICE_NUMBER_SUFFIX}}`,
      hsnSacCode: '996791',
      quantity: 1,
      unit: 'trip',
      rate: totalFreight,
      gstRate: 18
    }];
  };

  // Declaratively update line items whenever selected trips or unbilled trips array changes
  useEffect(() => {
    if (selectedTripIds.length > 0 && plantTrips.length > 0) {
      setValue('lineItems', buildConsolidatedLineItem(selectedTripIds, plantTrips, selectedPlant));
    }
  }, [selectedTripIds, plantTrips, selectedPlant, setValue]);

  const handleToggleTrip = (trip) => {
    const isSelected = selectedTripIds.includes(trip._id);
    const tripCustomer = trip.customer?._id || trip.customer || '';

    let updatedIds;
    if (isSelected) {
      // Uncheck: remove from selection
      updatedIds = selectedTripIds.filter(id => id !== trip._id);
      if (updatedIds.length === 0) {
        setValue('customer', '');
      }
    } else {
      // Check: add to selection
      if (!selectedCustomerId && trip.customer) {
        setValue('customer', tripCustomer);
      }
      updatedIds = [...selectedTripIds, trip._id];
    }

    setSelectedTripIds(updatedIds);
    setValue('lineItems', buildConsolidatedLineItem(updatedIds, plantTrips, selectedPlant));
  };

  // Dynamic calculations of subTotal, totalGst, and grandTotal
  let subTotal = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalGst = 0;
  let grandTotal = 0;

  const processedLines = (watchLineItems || []).map((item) => {
    const qty = Number(item.quantity) || 0;
    const rate = Number(item.rate) || 0;
    const amount = qty * rate;
    const gstRate = Number(item.gstRate) || 0;

    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (!selectedRcm) {
      if (selectedSupplyType === 'intrastate') {
        cgst = amount * (gstRate / 2) / 100;
        sgst = amount * (gstRate / 2) / 100;
      } else {
        igst = amount * gstRate / 100;
      }
    }

    const totalWithGst = amount + cgst + sgst + igst;

    subTotal += amount;
    totalCgst += cgst;
    totalSgst += sgst;
    totalIgst += igst;
    totalGst += (cgst + sgst + igst);
    grandTotal += totalWithGst;

    return {
      ...item,
      amount,
      cgst,
      sgst,
      igst,
      totalWithGst
    };
  });

  const onSubmit = async (data) => {
    if (billingMode === 'trips' && selectedTripIds.length === 0) {
      toast.error('Please select at least one trip to generate an invoice.');
      return;
    }

    if (!selectedPlant) {
      toast.error('Please select a pickup plant.');
      return;
    }

    if (billingMode === 'direct' && subTotal <= 0) {
      toast.error('Please enter a valid bill amount/rate for the line item.');
      return;
    }

    // Clean up empty trip ID and customer ID to prevent casting error
    const cleanedTrip = data.trip || (selectedTripIds.length > 0 ? selectedTripIds[0] : null);
    const cleanedCustomer = (data.customer && data.customer !== 'null' && String(data.customer).trim() !== '') ? data.customer : null;

    // In direct mode: use user-entered recipientAddress & recipientState or selected plant's stored data.
    // In trip mode: use the resolved customer's data (unchanged behaviour).
    const selectedPlantObj = billingMode === 'direct'
      ? (plants.find(p => p.name === selectedPlant) || null)
      : null;

    const recipientDetails = (billingMode === 'direct')
      ? {
          name: (data.recipientName || '').trim() || resolveCompanyName(selectedPlant, selectedPlantObj),
          gstin: selectedPlantObj?.gstNumber || '',
          address: (data.recipientAddress || '').trim() || selectedPlantObj?.address || '',
          state: (data.recipientState || '').trim() || selectedPlantObj?.state || 'Gujarat',
          stateCode: selectedPlantObj?.stateCode || (selectedPlantObj?.gstNumber ? String(selectedPlantObj.gstNumber).slice(0, 2) : '24')
        }
      : {
          name: (resolvedCustomer?.companyName || '').trim() || resolveCompanyName(selectedPlant, null),
          gstin: (resolvedCustomer?.gstin || '').trim() || '',
          address: [
              resolvedCustomer?.billingAddress?.street,
              resolvedCustomer?.billingAddress?.city,
              resolvedCustomer?.billingAddress?.state,
              resolvedCustomer?.billingAddress?.pincode
            ].filter(Boolean).join(', ').trim() || '',
          state: resolvedCustomer?.billingAddress?.state || 'Gujarat',
          stateCode: resolvedCustomer?.gstin?.slice(0, 2) || '24'
        };

    const payload = {
      ...data,
      plantCode: (data.plantCode || selectedPlantObj?.plantCode || '').trim(),
      pickupPlant: selectedPlant || '',
      pickupPlantId: selectedPlantObj?._id || undefined,
      customer: cleanedCustomer,
      trip: cleanedTrip,
      trips: selectedTripIds,
      lineItems: processedLines,
      subTotal,
      totalCgst,
      totalSgst,
      totalIgst,
      totalGst,
      grandTotal: parseFloat(grandTotal.toFixed(2)),
      roundOff: 0,
      // In direct mode override placeOfSupply from state if not manually set
      placeOfSupply: (billingMode === 'direct')
        ? (data.placeOfSupply || data.recipientState || selectedPlantObj?.state || 'Gujarat')
        : data.placeOfSupply,
      billerDetails: {
        name: 'J. B. Roadlines',
        gstin: '24AAKFJ1232B1Z1',
        address: 'Near Sidhdhi Vinayak Hotel, NH-8, Talaja Bhavnagar High Way, VI- BUDHEL, Ta.Di.Bhavnagar.',
        stateCode: '24',
        pan: 'AAKFJ1232B'
      },
      recipientDetails,
    };


    try {
      await createInvoiceMutation.mutateAsync(payload);
      navigate('/invoices');
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/invoices')} title="Back">
              <FaArrowLeft />
            </button>
            <h1>Create GST Tax Invoice</h1>
          </div>
          <p>Construct itemized billing invoice, compute SGST/CGST, and configure RCM options</p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="card" style={{ maxWidth: '950px', margin: '0 auto' }}>
        {/* Billing Mode Selector */}
        <div style={{
          display: 'flex',
          gap: '12px',
          marginBottom: 'var(--space-md)',
          background: 'var(--color-bg-secondary)',
          padding: '6px',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--color-border)'
        }}>
          <button
            type="button"
            className={`btn ${billingMode === 'trips' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1, justifyContent: 'center', fontWeight: 600, padding: '10px 16px' }}
            onClick={() => setBillingMode('trips')}
          >
            🚚 From Unbilled Trips (Trip-based)
          </button>
          <button
            type="button"
            className={`btn ${billingMode === 'direct' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1, justifyContent: 'center', fontWeight: 600, padding: '10px 16px' }}
            onClick={() => setBillingMode('direct')}
          >
            🏢 Direct Plant Charge (No Trips Required)
          </button>
        </div>

        <h3 style={{ marginBottom: 'var(--space-md)', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          <FaFileInvoiceDollar style={{ color: 'var(--color-brand)' }} /> Invoice Properties
        </h3>

        {/* Invoice Metadata */}
        <div className="grid grid-3 gap-sm">
          {/* Pickup Plant */}
          <div className="form-group">
            <label className="form-label" htmlFor="plant">Select Pickup Plant *</label>
            <select
              id="plant"
              className="form-select"
              value={selectedPlant}
              onChange={(e) => setSelectedPlant(e.target.value)}
              required
            >
              <option value="">-- Choose Pickup Plant --</option>
              {plants.map((p) => (
                <option key={p._id} value={p.name}>{p.name}</option>
              ))}
            </select>
          </div>

          {/* Plant Code */}
          <div className="form-group">
            <label className="form-label" htmlFor="plantCode">Plant Code</label>
            <input
              id="plantCode"
              type="text"
              placeholder="e.g. 3176"
              className="form-input"
              {...register('plantCode')}
            />
          </div>

          {/* Hidden Agency Recipient registration */}
          <input type="hidden" {...register('customer')} />

          {/* Invoice Date */}
          <div className="form-group">
            <label className="form-label" htmlFor="invoiceDate">Invoice Date *</label>
            <input type="date" id="invoiceDate" className="form-input" {...register('invoiceDate', { required: true })} />
          </div>

          {/* Due Date */}
          <div className="form-group">
            <label className="form-label" htmlFor="dueDate">Due Settlement Date *</label>
            <input type="date" id="dueDate" className="form-input" {...register('dueDate', { required: true })} />
          </div>

          {/* Supply Type */}
          <div className="form-group">
            <label className="form-label" htmlFor="supplyType">Supply Type *</label>
            <select id="supplyType" className="form-select" {...register('supplyType')}>
              <option value="intrastate">Intrastate (CGST + SGST)</option>
              <option value="interstate">Interstate (IGST)</option>
            </select>
          </div>

          {/* Place of Supply */}
          <div className="form-group">
            <label className="form-label" htmlFor="placeOfSupply">Place of Supply *</label>
            <input
              id="placeOfSupply"
              type="text"
              placeholder="e.g. Maharashtra"
              className={`form-input ${errors.placeOfSupply ? 'error' : ''}`}
              {...register('placeOfSupply', { required: 'Place of supply is required' })}
            />
            {errors.placeOfSupply && <span className="form-error">{errors.placeOfSupply.message}</span>}
          </div>

          {/* Invoice Number */}
          <div className="form-group">
            <label className="form-label" htmlFor="invoiceNumber">Invoice Number *</label>
            <input
              id="invoiceNumber"
              type="text"
              placeholder="e.g. JBR/INV/26-27/00001"
              className={`form-input ${errors.invoiceNumber ? 'error' : ''}`}
              {...register('invoiceNumber', { required: 'Invoice number is required' })}
            />
            {errors.invoiceNumber && <span className="form-error">{errors.invoiceNumber.message}</span>}
          </div>
        </div>

        {/* GTA / RCM Details Field */}
        <div className="form-group" style={{ marginBottom: 'var(--space-lg)', marginTop: 'var(--space-md)' }}>
          <label className="form-label" htmlFor="termsConditions" style={{ fontWeight: 600 }}>
            GTA / RCM Details & Remarks
          </label>
          <input
            id="termsConditions"
            type="text"
            className="form-input"
            placeholder="e.g. GST payable on Reverse Charge (RCM) basis by the recipient if applicable."
            {...register('termsConditions')}
          />
          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '4px', display: 'block' }}>
            Enter Goods Transport Agency (GTA) / RCM declaration notes for this invoice.
          </span>
        </div>

        {/* Section: Description Banner */}
        <h3 style={{ marginBottom: 'var(--space-md)', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px', marginTop: 'var(--space-lg)' }}>
          Invoice Description Banner
        </h3>

        <div style={{
          background: 'var(--color-bg-secondary)',
          padding: '16px',
          borderRadius: 'var(--radius-md)',
          marginBottom: 'var(--space-lg)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}>
          <div>
            <label className="form-label" style={{ fontWeight: 600, marginBottom: '6px' }}>Predefined Templates</label>
            <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.875rem' }}>
                <input
                  type="radio"
                  name="descriptionMode"
                  checked={descriptionMode === 'option1'}
                  onChange={() => setDescriptionMode('option1')}
                  style={{ width: '16px', height: '16px' }}
                />
                Transportation Charges Template
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.875rem' }}>
                <input
                  type="radio"
                  name="descriptionMode"
                  checked={descriptionMode === 'option2'}
                  onChange={() => setDescriptionMode('option2')}
                  style={{ width: '16px', height: '16px' }}
                />
                Toll Reimbursement Template
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.875rem' }}>
                <input
                  type="radio"
                  name="descriptionMode"
                  checked={descriptionMode === 'custom'}
                  onChange={() => setDescriptionMode('custom')}
                  style={{ width: '16px', height: '16px' }}
                />
                Custom / Manual Input
              </label>
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Banner Description text (rendered in the yellow header banner on PDF)</label>
            <textarea
              rows="2"
              className="form-textarea"
              placeholder="Enter custom banner description..."
              {...register('description')}
              onChange={(e) => {
                setDescriptionMode('custom');
                register('description').onChange(e);
                const val = e.target.value;
                const currentLineDesc = watchLineItems?.[0]?.description;
                if (!currentLineDesc || currentLineDesc === 'Transport Freight Charges' || billingMode === 'direct') {
                  setValue('lineItems.0.description', val);
                }
              }}
            />
          </div>
        </div>

        {/* Section: Select Trips to Invoice */}
        <h3 style={{ marginBottom: 'var(--space-md)', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px', marginTop: 'var(--space-lg)' }}>
          Select Trips to Invoice {billingMode === 'direct' && <span style={{ fontSize: '0.8rem', fontWeight: 400, color: 'var(--color-text-muted)' }}>(Bypassed in Direct Plant Mode)</span>}
        </h3>

        {billingMode === 'direct' ? (
          <div style={{
            padding: '16px',
            background: 'var(--color-bg-secondary)',
            borderLeft: '4px solid var(--color-brand)',
            borderRadius: 'var(--radius-md)',
            marginBottom: 'var(--space-lg)'
          }}>
            <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--color-text-primary)', marginBottom: '8px' }}>
              🏢 Direct Plant Charge Mode Active
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '12px' }}>
              No trip selection is required for this invoice. Select a pickup plant above and manually enter your bill amount, description, SAC/HSN code, and GST rate in the <strong>Line Items Billing</strong> section below (e.g. for Toll fees or standalone plant charges).
            </div>
            {/* Work Order fields for direct mode */}
            <div className="grid grid-2 gap-sm" style={{ marginTop: '8px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Work Order Ref. No.</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. WRCC/2023-24/PT-C/94-SANAND"
                  {...register('workOrderNumber')}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Work Order Date</label>
                <input
                  type="date"
                  className="form-input"
                  {...register('workOrderDate')}
                />
              </div>
            </div>

            {/* Recipient Name field for direct mode */}
            <div className="form-group" style={{ marginTop: '10px', marginBottom: 0 }}>
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Recipient Company Name (auto-filled from plant)</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. M/S.INDIAN OIL CORPORATION LIMITED"
                {...register('recipientName')}
              />
              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '3px', display: 'block' }}>
                Auto-detected from plant name. Edit if needed.
              </span>
            </div>

            {/* Recipient Address & State fields for direct mode */}
            <div className="grid grid-2 gap-sm" style={{ marginTop: '10px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Recipient Address (Plant / Delivery Address)</label>
                <textarea
                  rows="2"
                  className="form-textarea"
                  placeholder="e.g. LPG BOTTLING PLANT SANAND,PLANT CODE: 3172 GUJARAT - 394510"
                  {...register('recipientAddress')}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Recipient State</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Gujarat"
                  {...register('recipientState')}
                />
              </div>
            </div>
          </div>
        ) : !selectedPlant ? (
          <div style={{ padding: '16px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-md)', color: 'var(--color-text-muted)', textAlign: 'center', marginBottom: 'var(--space-lg)' }}>
            Please select a pickup plant to load unbilled trips.
          </div>
        ) : plantTrips.length === 0 ? (
          <div style={{ padding: '16px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-md)', color: 'var(--color-text-muted)', textAlign: 'center', marginBottom: 'var(--space-lg)' }}>
            No unbilled trips found for this plant.
          </div>
        ) : (
          <div style={{ background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-md)', padding: '16px', marginBottom: 'var(--space-lg)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                Found {plantTrips.length} unbilled trips.
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const allSelected = selectedTripIds.length === plantTrips.length && plantTrips.length > 0;
                  if (allSelected) {
                    setSelectedTripIds([]);
                    setValue('customer', '');
                    setValue('lineItems', [{
                      description: 'Transport Freight Charges',
                      hsnSacCode: '996791',
                      quantity: 1,
                      unit: 'trip',
                      rate: 0,
                      gstRate: 18
                    }]);
                  } else {
                    const allIds = plantTrips.map(t => t._id);
                    setSelectedTripIds(allIds);
                    if (plantTrips.length > 0 && !selectedCustomerId) {
                      setValue('customer', plantTrips[0].customer?._id || plantTrips[0].customer || '');
                    }
                    // Single consolidated line item for all trips
                    setValue('lineItems', buildConsolidatedLineItem(allIds, plantTrips, selectedPlant));
                  }
                }}
              >
                {selectedTripIds.length === plantTrips.length && plantTrips.length > 0 ? 'Deselect All' : 'Select All'}
              </button>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '200px', overflowY: 'auto', paddingRight: '4px' }}>
              {plantTrips.map((tr) => {
                const isSelected = selectedTripIds.includes(tr._id);
                return (
                  <div
                    key={tr._id}
                    onClick={() => handleToggleTrip(tr)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '10px 12px',
                      background: isSelected ? 'var(--color-brand-glow)' : 'var(--color-bg-primary)',
                      border: isSelected ? '1px solid var(--color-brand-light)' : '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-sm)',
                      cursor: 'pointer',
                      transition: 'all 0.2s'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      readOnly
                      style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                          {tr.tripNumber?.split('-').pop() || tr.tripNumber} {tr.customer?.companyName && `- ${tr.customer.companyName}`}
                        </span>
                        <span style={{ fontWeight: 700, color: 'var(--color-brand-light)' }}>
                          ₹{(tr.freight?.amount || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                        <span>
                          {tr.pickupPlant} ({tr.origin?.city || 'Origin'}) → {tr.destinationAgency || tr.destination?.city || 'Destination'}
                        </span>
                        <span>
                          {tr.scheduledDeparture ? formatDate(tr.scheduledDeparture) : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Section: Line Items */}
        <h3 style={{ marginBottom: 'var(--space-md)', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
          Line Items Billing
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: 'var(--space-lg)' }}>
          {fields.map((item, index) => (
            <div key={item.id} className="grid grid-4 gap-sm" style={{ gridTemplateColumns: '4fr 1fr 1fr 1fr 50px', alignItems: 'center' }}>
              {/* Hidden HSN code for backend/PDF compatibility */}
              <input type="hidden" {...register(`lineItems.${index}.hsnSacCode`)} defaultValue="996791" />

              {/* Description */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '0.75rem' }}>Description</label>
                <input type="text" className="form-input" {...register(`lineItems.${index}.description`)} />
              </div>

              {/* Quantity */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '0.75rem' }}>Qty</label>
                <input type="number" step="any" className="form-input" {...register(`lineItems.${index}.quantity`)} />
              </div>

              {/* Rate */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '0.75rem' }}>Rate (INR)</label>
                <input type="number" step="any" className="form-input" {...register(`lineItems.${index}.rate`)} />
              </div>

              {/* GST Rate */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '0.75rem' }}>GST %</label>
                <select className="form-select" {...register(`lineItems.${index}.gstRate`)}>
                  <option value="18">18%</option>
                  <option value="12">12%</option>
                  <option value="5">5%</option>
                  <option value="0">0%</option>
                </select>
              </div>

              {/* Delete button */}
              <button
                type="button"
                className="btn btn-danger btn-sm"
                style={{ alignSelf: 'flex-end', height: '38px', padding: '10px' }}
                onClick={() => {
                  const item = watchLineItems[index];
                  if (item && item.tripId) {
                    setSelectedTripIds(prev => prev.filter(id => id !== item.tripId));
                  }
                  remove(index);
                }}
              >
                <FaTrashAlt />
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ marginBottom: 'var(--space-lg)' }}
          onClick={() => append({ description: 'Extra Charges', hsnSacCode: '996791', quantity: 1, unit: 'trip', rate: 0, gstRate: 18 })}
        >
          <FaPlus /> Add Line Item
        </button>

        {/* Billing Cost Summaries */}
        <div className="card" style={{ background: 'var(--color-bg-secondary)', maxWidth: '400px', marginLeft: 'auto', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '8px' }}>
            <span>Subtotal:</span>
            <span style={{ fontWeight: 600 }}>₹{subTotal.toFixed(2)}</span>
          </div>
          {selectedRcm ? (
            <div style={{ fontSize: '0.75rem', color: 'var(--color-accent-orange)', marginBottom: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '8px' }}>
              ⚠️ Reverse Charge Active. Tax amount of ₹{(subTotal * 0.18).toFixed(2)} will not be billed.
            </div>
          ) : (
            <>
              {selectedSupplyType === 'intrastate' ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '8px' }}>
                    <span>CGST:</span>
                    <span>₹{totalCgst.toFixed(2)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '8px' }}>
                    <span>SGST:</span>
                    <span>₹{totalSgst.toFixed(2)}</span>
                  </div>
                </>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '8px' }}>
                  <span>IGST:</span>
                  <span>₹{totalIgst.toFixed(2)}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '8px' }}>
                <span>Total GST:</span>
                <span>₹{totalGst.toFixed(2)}</span>
              </div>
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1rem', fontWeight: 800 }}>
            <span>Grand Total:</span>
            <span>₹{grandTotal.toFixed(2)}</span>
          </div>
        </div>

        <div className="form-group" style={{ marginTop: 'var(--space-md)' }}>
          <label className="form-label">Internal Billing Notes</label>
          <textarea rows="2" placeholder="Private internal invoice remarks..." className="form-textarea" {...register('notes')} />
        </div>

        {/* Actions */}
        <div style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '12px',
          borderTop: '1px solid var(--color-border)',
          paddingTop: 'var(--space-md)',
          marginTop: 'var(--space-lg)'
        }}>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/invoices')}>
            Cancel
          </button>
          <button 
            type="submit" 
            className="btn btn-primary" 
            disabled={isSubmitting || createInvoiceMutation.isPending}
            onClick={async (e) => {
              console.log("Generate Invoice button clicked!");
              const isValid = await trigger();
              if (isValid) {
                handleSubmit(onSubmit)(e);
              } else {
                console.error("Form is invalid! Errors:", errors);
                const latestErrors = errors;
                if (Object.keys(latestErrors).length > 0) {
                  const firstErrorKey = Object.keys(latestErrors)[0];
                  const firstError = latestErrors[firstErrorKey];
                  toast.error(`Validation Error: ${firstError?.message || `${firstErrorKey} is invalid`}`);
                }
              }
            }}
          >
            <FaSave /> {isSubmitting || createInvoiceMutation.isPending ? 'Generating...' : 'Generate Invoice'}
          </button>
        </div>
      </form>
    </div>
  );
}
