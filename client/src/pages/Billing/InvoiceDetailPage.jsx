import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useInvoice, useRecordPayment, useDeleteInvoice, usePlants } from '@hooks/useData';
import { useAuth } from '@hooks/useAuth';
import { formatDate, formatCurrency } from '@utils';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Printer, Download, Send, AlertTriangle, X, IndianRupee,
  CheckCircle2, Trash2
} from 'lucide-react';

// ── Number to Words (Indian numbering system) ──────────────────────────────
function numberToWordsINR(num) {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const toWords = (n) => {
    if (n === 0) return '';
    if (n < 20) return ones[n] + ' ';
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '') + ' ';
    if (n < 1000) {
      const hundredPart = ones[Math.floor(n / 100)] + ' Hundred';
      const remainder = n % 100;
      return hundredPart + (remainder ? ' and ' + toWords(remainder) : ' ');
    }
    if (n < 100000) return toWords(Math.floor(n / 1000)) + 'Thousand ' + toWords(n % 1000);
    if (n < 10000000) return toWords(Math.floor(n / 100000)) + 'Lakh ' + toWords(n % 100000);
    return toWords(Math.floor(n / 10000000)) + 'Crore ' + toWords(n % 10000000);
  };

  const integer = Math.floor(Math.abs(num));
  const decimal = Math.round((Math.abs(num) - integer) * 100);
  let result = (toWords(integer) || 'Zero ').trim() + ' Rupees';
  if (decimal > 0) {
    result += ` And ${toWords(decimal).trim()} Paisa`;
  }
  result += ' only';
  return result.replace(/\s+/g, ' ').trim();
}

const getInvoiceMonthYear = (dateStr) => {
  if (!dateStr) return 'APRIL - 2026';
  const date = new Date(dateStr);
  const monthNames = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
  return `${monthNames[date.getMonth()]} - ${date.getFullYear()}`;
};

// Extract numeric state code from GSTIN (first 2 digits)
const getStateCodeFromGSTIN = (gstin) => {
  if (!gstin || gstin.length < 2) return '';
  const code = gstin.substring(0, 2);
  return /^\d{2}$/.test(code) ? code : '';
};

// Format number to 2 decimal places without currency symbol
const fmtNum = (val) => {
  if (val === null || val === undefined || isNaN(val)) return '0.00';
  return Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export default function InvoiceDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const { data: invoice, isLoading, isError, refetch } = useInvoice(id);
  const recordPaymentMutation = useRecordPayment(id);
  const deleteMutation = useDeleteInvoice();
  const [paymentModal, setPaymentModal] = useState(false);

  // ⚠️ Must be here — hooks cannot be called after conditional returns
  const { data: plantsResponse } = usePlants({ limit: 100 });

  const handleDeleteInvoice = async () => {
    if (window.confirm(`Are you sure you want to delete invoice ${invoice.invoiceNumber}? This will reverse customer balances and unlink all associated trips.`)) {
      try {
        await deleteMutation.mutateAsync(id);
        navigate('/invoices');
      } catch (err) {
        console.error(err);
      }
    }
  };

  const isAccountantOrAdmin = ['admin', 'superadmin', 'accountant', 'manager'].includes(user?.role);

  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    defaultValues: { amount: '', paymentDate: new Date().toISOString().split('T')[0], mode: 'bank_transfer', reference: '', notes: '' }
  });

  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

  const handleDownloadPDF = async () => {
    const element = document.querySelector('.invoice-container');
    if (!element) {
      toast.error('Invoice element not found');
      return;
    }

    setIsGeneratingPDF(true);
    const toastId = toast.loading('Generating PDF matching preview...');

    try {
      // Ensure all images are fully loaded before capturing
      const images = element.querySelectorAll('img');
      await Promise.all(
        Array.from(images).map((img) => {
          if (img.complete && img.naturalHeight !== 0) return Promise.resolve();
          return new Promise((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          });
        })
      );

      const html2canvasModule = await import('html2canvas');
      const html2canvas = html2canvasModule.default || html2canvasModule;
      const { jsPDF } = await import('jspdf');

      const canvas = await html2canvas(element, {
        scale: 2.5,
        useCORS: true,
        logging: false,
        scrollY: -window.scrollY,
        scrollX: 0,
        backgroundColor: '#ffffff',
        windowWidth: 1200
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.98);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pdfPageW = pdf.internal.pageSize.getWidth();
      const pdfPageH = pdf.internal.pageSize.getHeight();
      const margin = 3;
      const availW = pdfPageW - (margin * 2);
      const availH = pdfPageH - (margin * 2);

      let printW = availW;
      let printH = (canvas.height * printW) / canvas.width;

      if (printH > availH) {
        printH = availH;
        printW = (canvas.width * printH) / canvas.height;
      }

      const offsetX = margin + (availW - printW) / 2;
      const offsetY = margin;

      pdf.addImage(imgData, 'JPEG', offsetX, offsetY, printW, printH);
      const fileName = `Invoice_${invoice.invoiceNumber || 'Draft'}.pdf`.replace(/[/\\?%*:|"<>]/g, '_');
      pdf.save(fileName);
      toast.success('PDF downloaded successfully!', { id: toastId });
    } catch (err) {
      console.error('Client PDF generation error, falling back to server API:', err);
      try {
        const { invoiceAPI } = await import('@api');
        const res = await invoiceAPI.getPDF(id);
        const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `Invoice_${invoice.invoiceNumber || 'Draft'}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        toast.success('PDF downloaded successfully', { id: toastId });
      } catch (fallbackErr) {
        console.error('Server PDF download also failed:', fallbackErr);
        toast.error('Failed to download PDF', { id: toastId });
      }
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const handlePrint = () => window.print();

  const handleWhatsApp = () => {
    const msg = `Invoice ${invoice.invoiceNumber}\nAmount: ₹${(invoice.grandTotal || 0).toLocaleString('en-IN')}\nDue: ${formatDate(invoice.dueDate)}\nFrom: JB Roadlines\n\nPlease process payment at earliest.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const onPaymentSubmit = async (data) => {
    try {
      await recordPaymentMutation.mutateAsync({
        amount: Number(data.amount),
        paymentDate: new Date(data.paymentDate),
        mode: data.mode,
        reference: data.reference,
        notes: data.notes,
      });
      setPaymentModal(false);
      reset();
      refetch();
    } catch { /* handled */ }
  };

  if (isLoading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (isError || !invoice) return (
    <div className="card py-16 text-center">
      <AlertTriangle size={48} className="mx-auto text-red-300 mb-4" />
      <h3 className="text-lg font-semibold text-slate-600">Invoice Not Found</h3>
      <button onClick={() => navigate('/invoices')} className="btn btn-secondary btn-sm mt-4">Back to Invoices</button>
    </div>
  );

  // Derive data
  const isInterstate = invoice.supplyType === 'interstate';
  const custName = (invoice.recipientDetails?.name || '').trim() || (invoice.customer?.companyName || '').trim() || 'M/S.INDIAN OIL CORPORATION LIMITED';
  const custGstin = (invoice.recipientDetails?.gstin || '').trim() || (invoice.customer?.gstin || '').trim() || '24AAAC11681G1ZV';
  const custAddr = (invoice.recipientDetails?.address || '').trim() ||
    [invoice.customer?.billingAddress?.street, invoice.customer?.billingAddress?.city, invoice.customer?.billingAddress?.state, invoice.customer?.billingAddress?.pincode]
      .filter(Boolean).join(', ').trim() ||
    'LPG BOTTLING PLANT, DUMAD LPG TERMINAL BARODA,PLANT CODE: 3176 GUJARAT - 394510';
  const custState = (invoice.recipientDetails?.state || '').trim() || (invoice.placeOfSupply || '').trim() || (invoice.customer?.billingAddress?.state || '').trim() || 'Gujarat';
  const custStateCode = getStateCodeFromGSTIN(custGstin) || (invoice.recipientDetails?.stateCode || '').trim() || '24';

  const workOrderNo = invoice.workOrderNumber
    || invoice.trip?.documents?.workOrderNumber
    || '';
  const workOrderDate = invoice.workOrderDate
    ? formatDate(invoice.workOrderDate)
    : (invoice.trip?.documents?.workOrderDate ? formatDate(invoice.trip.documents.workOrderDate) : '');

  // Vendor Code derivation
  const getVendorCode = () => {
    const customer = invoice.customer;
    // Use customer name if available, otherwise fall back to recipientDetails name
    const nameUpper = customer
      ? (customer.companyName || '').toUpperCase()
      : (invoice.recipientDetails?.name || '').toUpperCase();
    if (nameUpper.includes('INDIAN OIL') || nameUpper.includes('IOCL')) {
      return '11036986';
    }
    if (customer) {
      const notes = customer.notes || '';
      const match = notes.match(/Vendor\s*Code\s*:\s*(\d+)/i);
      if (match) return match[1];
    }
    // Default for direct plant invoices (always IOCL)
    return '11036986';
  };
  const vendorCode = getVendorCode();

  // Plant Code derivation
  const plants = plantsResponse?.data || [];

  const getPlantCode = () => {
    if (invoice.plantCode) return String(invoice.plantCode).trim();
    if (invoice.pickupPlantId?.plantCode) return String(invoice.pickupPlantId.plantCode).trim();
    if (invoice.trip?.pickupPlantId?.plantCode) return String(invoice.trip.pickupPlantId.plantCode).trim();

    // Match from plant name or recipient in Plant Master
    const plantName = (invoice.pickupPlant || invoice.plant || '').trim().toLowerCase();
    const recipientName = (invoice.recipientDetails?.name || '').trim().toLowerCase();
    const recipientAddr = (invoice.recipientDetails?.address || custAddr || '').toLowerCase();

    if (plantName && plants.length > 0) {
      const matched = plants.find(p => p.name?.toLowerCase() === plantName || p._id === invoice.pickupPlantId);
      if (matched?.plantCode) return matched.plantCode;
    }

    if (plants.length > 0) {
      const matched = plants.find(p => {
        const pName = (p.name || '').toLowerCase();
        return pName && (recipientName.includes(pName) || recipientAddr.includes(pName));
      });
      if (matched?.plantCode) return matched.plantCode;
    }

    // Try parsing from address (e.g. PLANT CODE: 3176)
    const combinedAddr = `${invoice.recipientDetails?.address || ''} ${custAddr || ''}`;
    const match = combinedAddr.match(/PLANT\s*CODE\s*:\s*([A-Za-z0-9]+)/i);
    if (match && match[1]) return match[1].trim();

    return '';
  };
  const plantCode = getPlantCode();

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/invoices')} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition">
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-800">Invoice {invoice.invoiceNumber}</h1>
            <p className="text-xs text-slate-400 font-mono">{formatDate(invoice.invoiceDate)}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={handlePrint} className="btn btn-secondary btn-sm flex items-center gap-1.5">
            <Printer size={14} /> Print
          </button>
          <button onClick={handleDownloadPDF} disabled={isGeneratingPDF} className="btn btn-secondary btn-sm flex items-center gap-1.5">
            <Download size={14} /> {isGeneratingPDF ? 'Generating...' : 'PDF'}
          </button>
          <button onClick={handleWhatsApp} className="btn btn-secondary btn-sm flex items-center gap-1.5 text-green-600">
            <Send size={14} /> WhatsApp
          </button>
          {isAccountantOrAdmin && invoice.balanceDue > 0 && (
            <button onClick={() => { setPaymentModal(true); reset({ amount: invoice.balanceDue, paymentDate: new Date().toISOString().split('T')[0], mode: 'bank_transfer', reference: '', notes: '' }); }}
              className="btn btn-primary btn-sm flex items-center gap-1.5">
              <CheckCircle2 size={14} /> Record Payment
            </button>
          )}
          {isAccountantOrAdmin && (
            <button onClick={handleDeleteInvoice} disabled={deleteMutation.isPending}
              className="btn btn-secondary btn-sm text-red-500 hover:bg-red-50/50 flex items-center gap-1.5 border-red-500/20">
              <Trash2 size={14} /> Delete
            </button>
          )}
        </div>
      </div>

      {/* ═══════════════ PRINTABLE INVOICE ═══════════════ */}
      <div className="invoice-container max-w-[210mm] mx-auto p-0 relative" style={{ fontFamily: "'Times New Roman', 'Georgia', serif", fontSize: '12px', backgroundColor: '#ffffff', color: '#000000', border: '2px solid #000000', colorScheme: 'light' }}>

        {/* ─── YELLOW HEADER BANNER ─── */}
        <div style={{ backgroundColor: '#F1C40F', position: 'relative', height: '115px', display: 'flex', flexDirection: 'row', alignItems: 'center', padding: '0 15px', boxSizing: 'border-box' }}>
          {/* LEFT COLUMN: Truck + IndianOil */}
          <div style={{ width: '200px', display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '10px' }}>
            <img src="/images/indian-oil-truck.jpeg" alt="Indian Oil Truck" style={{ width: '120px', height: '80px', objectFit: 'cover', display: 'block' }} />
            <img src="/images/IndianOil.png" alt="IndianOil Logo" style={{ width: '60px', height: '80px', objectFit: 'contain', mixBlendMode: 'multiply', display: 'block' }} />
          </div>

          {/* CENTER COLUMN: Company Info */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            {/* Phone Numbers */}
            <div style={{ fontWeight: 'bold', fontSize: '13px', color: '#000000', marginBottom: '2px' }}>
              Mo. 9879207843, 99245 87232
            </div>
            {/* Company Name */}
            <div style={{ marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <img src="/logo.jpeg" alt="JB Logo" style={{ height: '42px', width: 'auto', objectFit: 'contain', borderRadius: '4px' }} />
              <span style={{ fontFamily: "'Times New Roman', Georgia, serif", fontWeight: '900', fontSize: '34px', color: '#0C2340', letterSpacing: '-0.5px' }}>
                J. B. Roadlines
              </span>
            </div>
            {/* Red Pill Badge */}
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <span style={{ backgroundColor: '#C0392B', color: '#ffffff', fontWeight: 'bold', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.05em', padding: '3px 15px', borderRadius: '2px', whiteSpace: 'nowrap' }}>
                LPG. Transport Contractor &amp; Commission Agent
              </span>
            </div>
          </div>

          {/* RIGHT COLUMN: HP + BP */}
          <div style={{ width: '200px', display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
            <img src="/images/Hindustan_Petroleum.png" alt="HP Logo" style={{ width: '60px', height: '80px', objectFit: 'contain', mixBlendMode: 'multiply', display: 'block' }} />
            <img src="/images/Bharat_Petroleum.png" alt="Bharat Petroleum Logo" style={{ width: '60px', height: '80px', objectFit: 'contain', mixBlendMode: 'multiply', display: 'block' }} />
          </div>
        </div>

        {/* ─── ADDRESS BAR (Dark) ─── */}
        <div style={{ backgroundColor: '#2C3E50', color: '#ffffff', textAlign: 'center', fontWeight: 'bold', fontSize: '11px', padding: '4px 8px' }}>
          Near Sidhdhi Vinayak Hotel, NH-8, Talaja Bhavnagar High Way, VI- BUDHEL, Ta.Di.Bhavnagar.
        </div>

        {/* ─── CONTENT AREA ─── */}
        <div className="px-4 py-2">

          {/* TAX INVOICE Header Row */}
          <div className="border border-black">
            {/* Row 1: Ref. No. | TAX INVOICE | Date */}
            <div className="flex border-b border-black">
            <div className="w-[28%] p-1.5 border-r border-black text-[10px] font-bold overflow-hidden">
                <strong>Invoice Number : </strong><span style={{ whiteSpace: 'nowrap' }}>{invoice.invoiceNumber || '—'}</span>
              </div>
              <div className="flex-1 border-r border-black relative">
                <div className="flex items-center justify-between px-2 py-1">
                  <div className="text-[11px]">
                    <strong>GSTIN Number : </strong>{invoice.billerDetails?.gstin || '24AAKFJ1232B1Z1'}
                  </div>
                  <div className="font-extrabold text-[14px] tracking-wide" style={{ color: '#0C2340' }}>
                    TAX INVOICE
                  </div>
                  <div className="text-[11px] font-bold">Date</div>
                </div>
              </div>
              <div className="w-[8%] p-1.5 text-right text-[11px] font-bold">
                {/* page/date indicator */}
              </div>
            </div>

            {/* Row 2: Place of Service | Invoice Date */}
            <div className="flex border-b border-black text-[11px]">
              <div className="w-1/2 p-1.5 border-r border-black">
                <strong>Place of Service : </strong>{invoice.placeOfSupply || 'Gujarat'}
              </div>
              <div className="w-1/2 p-1.5 text-right">
                <strong>Invoice Date : </strong>{formatDate(invoice.invoiceDate)}
              </div>
            </div>

            {/* Row 3: Vendor Code | Plant Code */}
            <div className="flex text-[11px]">
              <div className="w-1/2 p-1.5 border-r border-black">
                <strong>Vendor Code: </strong>{vendorCode}
              </div>
              <div className="w-1/2 p-1.5">
                <strong>Plant Code: </strong>{plantCode || '—'}
              </div>
            </div>
          </div>

          {/* ─── DETAILS OF RECEIVER (BILLED TO) ─── */}
          <div style={{ border: '1px solid #000', borderTop: 'none' }}>
            <div style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #000', padding: '4px 0', textAlign: 'center', fontWeight: 'bold', fontSize: '12px', color: '#0C2340' }}>
              Details of Receiver (Billed To)
            </div>
            <div style={{ padding: '8px', fontSize: '11px' }}>
              <p style={{ marginBottom: '4px' }}><strong>Name : </strong>{custName.toUpperCase()}</p>
              <p style={{ marginBottom: '4px' }}><strong>Address :</strong>{custAddr}</p>
              <p style={{ marginBottom: '4px' }}><strong>State : </strong>{custState}</p>
              <p style={{ marginBottom: '4px' }}><strong>State Code : </strong>{custStateCode}</p>
              <p style={{ marginBottom: '4px' }}><strong>GSTIN Number : </strong>{custGstin}</p>
            </div>
            {/* Work Order Row */}
            <div style={{ display: 'flex', borderTop: '1px solid #000', fontSize: '11px' }}>
              <div style={{ flex: 1, padding: '6px', borderRight: '1px solid #000' }}>
                <strong>Work Order Ref. No: - </strong>{workOrderNo}
              </div>
              <div style={{ flex: 1, padding: '6px', textAlign: 'right' }}>
                <strong>WORK ORDER DATE: </strong>{workOrderDate}
              </div>
            </div>
          </div>

          {/* ─── TRANSPORTATION BANNER ─── */}
          <div style={{ borderLeft: '1px solid #000', borderRight: '1px solid #000', borderBottom: '1px solid #000', padding: '5px 8px', textAlign: 'center', fontWeight: 'bold', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#0C2340' }}>
            {invoice.description || `TRANSPORTATION CHARGES OF LPG CYLINDER FOR THE MONTH OF ${getInvoiceMonthYear(invoice.invoiceDate)}`}
          </div>
      {/* ─── LINE ITEMS TABLE ─── */}
          <div style={{ position: 'relative', borderLeft: '1px solid #000', borderRight: '1px solid #000', borderBottom: '1px solid #000', overflow: 'hidden' }}>
            {/* Gold Watermark */}
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', userSelect: 'none', zIndex: 0, opacity: 0.06 }}>
              <span style={{ fontSize: '140px', color: '#B8860B', fontFamily: "'Times New Roman', serif", fontWeight: '900', lineHeight: 1 }}>JB</span>
              <span style={{ fontSize: '18px', color: '#B8860B', fontWeight: 'bold', letterSpacing: '0.15em', marginTop: '4px' }}>GROUP BUDHEL</span>
            </div>

            {/* FLEXBOX TABLE HEADER */}
            <div style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #000', fontWeight: 'bold', fontSize: '10px', color: '#0C2340', display: 'flex', position: 'relative', zIndex: 10 }}>
              {/* Sr. No */}
              <div style={{ width: '5%', borderRight: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px 2px', textAlign: 'center', lineHeight: '1.2' }}>
                Sr.<br/>No.
              </div>
              {/* Description */}
              <div style={{ width: '28%', borderRight: '1px solid #000', display: 'flex', alignItems: 'center', padding: '6px 8px', textAlign: 'left', lineHeight: '1.2' }}>
                Description of Service
              </div>
              {/* SAC Code */}
              <div style={{ width: '9%', borderRight: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px 2px', textAlign: 'center', lineHeight: '1.2' }}>
                SAC Code
              </div>
              {/* QTY */}
              <div style={{ width: '5%', borderRight: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px 2px', textAlign: 'center', lineHeight: '1.2' }}>
                QTY
              </div>
              {/* Rate */}
              <div style={{ width: '10%', borderRight: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px 2px', textAlign: 'center', lineHeight: '1.2' }}>
                Rate
              </div>
              {/* Service Value */}
              <div style={{ width: '10%', borderRight: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px 2px', textAlign: 'center', lineHeight: '1.2' }}>
                Service<br/>Value
              </div>
              {/* GST Columns */}
              {isInterstate ? (
                <div style={{ width: '33%', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ borderBottom: '1px solid #000', padding: '3px', textAlign: 'center' }}>IGST</div>
                  <div style={{ display: 'flex', flex: 1 }}>
                    <div style={{ width: '35%', borderRight: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3px 2px', textAlign: 'center' }}>Rate<br/>%</div>
                    <div style={{ width: '65%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3px 2px', textAlign: 'center' }}>Amount</div>
                  </div>
                </div>
              ) : (
                <>
                  {/* CGST */}
                  <div style={{ width: '16.5%', borderRight: '1px solid #000', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ borderBottom: '1px solid #000', padding: '3px', textAlign: 'center' }}>CGST</div>
                    <div style={{ display: 'flex', flex: 1 }}>
                      <div style={{ width: '35%', borderRight: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3px 2px', textAlign: 'center' }}>Rate<br/>%</div>
                      <div style={{ width: '65%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3px 2px', textAlign: 'center' }}>Amount</div>
                    </div>
                  </div>
                  {/* SGST */}
                  <div style={{ width: '16.5%', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ borderBottom: '1px solid #000', padding: '3px', textAlign: 'center' }}>SGST</div>
                    <div style={{ display: 'flex', flex: 1 }}>
                      <div style={{ width: '35%', borderRight: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3px 2px', textAlign: 'center' }}>Rate<br/>%</div>
                      <div style={{ width: '65%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3px 2px', textAlign: 'center' }}>Amount</div>
                    </div>
                  </div>
                </>
              )}
            </div>

            <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse', position: 'relative', zIndex: 10, fontFamily: "'Times New Roman', Georgia, serif", color: '#000000', backgroundColor: 'transparent' }}>
              <tbody>
                {/* Empty space rows to give table height for watermark */}
                {(invoice.lineItems || []).length === 0 && (
                  <tr style={{ height: '200px' }}>
                    <td colSpan={isInterstate ? 8 : 10} className="text-center text-slate-300 italic p-4">No line items</td>
                  </tr>
                )}
                {(invoice.lineItems || []).map((item, idx) => (
                  <tr key={idx} className="border-b border-slate-300 align-top">
                    <td className="p-1.5 border-r border-black text-center" style={{ width: '5%' }}>{idx + 1}</td>
                    <td className="p-1.5 border-r border-black" style={{ width: '28%' }}>{item.description}</td>
                    <td className="p-1.5 border-r border-black text-center font-mono" style={{ width: '9%' }}>{item.hsnSacCode || '996791'}</td>
                    <td className="p-1.5 border-r border-black text-center" style={{ width: '5%' }}>{item.quantity}</td>
                    <td className="p-1.5 border-r border-black text-right" style={{ width: '10%' }}>{fmtNum(item.rate)}</td>
                    <td className="p-1.5 border-r border-black text-right" style={{ width: '10%' }}>{fmtNum(item.amount)}</td>
                    {isInterstate ? (
                      <>
                        <td className="p-1.5 border-r border-black text-center" style={{ width: '11.55%' }}>{item.gstRate || 18}</td>
                        <td className="p-1.5 border-black text-right" style={{ width: '21.45%' }}>{fmtNum(item.igst || 0)}</td>
                      </>
                    ) : (
                      <>
                        <td className="p-1.5 border-r border-black text-center" style={{ width: '5.77%' }}>{(item.gstRate || 18) / 2}</td>
                        <td className="p-1.5 border-r border-black text-right" style={{ width: '10.73%' }}>{fmtNum(item.cgst || 0)}</td>
                        <td className="p-1.5 border-r border-black text-center" style={{ width: '5.77%' }}>{(item.gstRate || 18) / 2}</td>
                        <td className="p-1.5 border-black text-right" style={{ width: '10.73%' }}>{fmtNum(item.sgst || 0)}</td>
                      </>
                    )}
                  </tr>
                ))}
                {/* Add padding rows so table has enough height for watermark */}
                {(invoice.lineItems || []).length > 0 && (invoice.lineItems || []).length < 4 && (
                  <tr style={{ height: `${Math.max(120, 200 - (invoice.lineItems || []).length * 40)}px` }}>
                    <td colSpan={isInterstate ? 8 : 10}></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* ─── TOTALS ROW (Below table) ─── */}
          <div style={{ borderLeft: '1px solid #000', borderRight: '1px solid #000', borderBottom: '1px solid #000', display: 'flex', fontSize: '11px', fontWeight: 'bold', backgroundColor: '#f8fafc', color: '#000000' }}>
            <div className="flex-1 p-1.5 border-r border-black" style={{ width: '57%' }}>
              {/* empty left side */}
            </div>
            <div className="p-1.5 border-r border-black text-right" style={{ width: '10%' }}>
              {fmtNum(invoice.subTotal)}
            </div>
            {isInterstate ? (
              <>
                <div className="p-1.5 border-r border-black text-center" style={{ width: '6%' }}></div>
                <div className="p-1.5 border-black text-right" style={{ width: '10%' }}>
                  {fmtNum(invoice.totalIgst)}
                </div>
              </>
            ) : (
              <>
                <div className="p-1.5 border-r border-black text-center" style={{ width: '5%' }}></div>
                <div className="p-1.5 border-r border-black text-right" style={{ width: '10%' }}>
                  {fmtNum(invoice.totalCgst)}
                </div>
                <div className="p-1.5 border-r border-black text-center" style={{ width: '5%' }}></div>
                <div className="p-1.5 border-black text-right" style={{ width: '10%' }}>
                  {fmtNum(invoice.totalSgst)}
                </div>
              </>
            )}
          </div>

          {/* ─── INVOICE VALUE + TOTALS SUMMARY ─── */}
          <div style={{ borderLeft: '1px solid #000', borderRight: '1px solid #000', borderBottom: '1px solid #000', display: 'flex', fontSize: '11px', color: '#000000' }}>
            {/* Left: Invoice Value in Words */}
            <div style={{ flex: 1, borderRight: '1px solid #000' }}>
              <div style={{ borderBottom: '1px solid #000', padding: '4px 8px', fontWeight: 'bold', fontSize: '11px', color: '#0C2340' }}>
                Invoice Value (In Words)
              </div>
              <div style={{ padding: '8px', fontWeight: 'bold', fontStyle: 'italic', fontSize: '11px', color: '#000000' }}>
                {numberToWordsINR(invoice.grandTotal)}
              </div>
            </div>
            {/* Right: Numeric Summary */}
            <div style={{ width: '35%', color: '#000000' }}>
              {/* Total */}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #000', padding: '4px 8px', fontWeight: 'bold' }}>
                <span>Total</span>
                <span>{fmtNum((invoice.subTotal || 0) + (invoice.totalGst || 0))}</span>
              </div>
              {/* Round Off */}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #000', padding: '4px 8px' }}>
                <span>{invoice.roundOff >= 0 ? 'Round Off add' : 'Round Off less'}</span>
                <span>{fmtNum(Math.abs(invoice.roundOff || 0))}</span>
              </div>
              {/* Invoice Total */}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 8px', fontWeight: 'bold', backgroundColor: '#f8fafc', color: '#0C2340' }}>
                <span>Invoice Total</span>
                <span>{fmtNum(invoice.grandTotal)}</span>
              </div>
            </div>
          </div>

          {/* ─── BOTTOM: DECLARATION + BANK DETAILS + SIGNATURE ─── */}
          <div style={{ borderLeft: '1px solid #000', borderRight: '1px solid #000', borderBottom: '1px solid #000', display: 'flex', fontSize: '11px', color: '#000000' }}>
            {/* Left: Declaration */}
            <div style={{ flex: 1, borderRight: '1px solid #000', padding: '8px' }}>
              <p style={{ fontWeight: 'bold', marginBottom: '8px', color: '#0C2340' }}>
                Certified that the Particulars given above are true and correct
              </p>
              <p style={{ fontSize: '10px', lineHeight: '1.5', color: '#444444' }}>
                Certified that the particulars given above are true &amp; correct and the amount indicated
                represents the price actually charged and there is no flow of additional consideration directly
                or indirectly from the buyer.
              </p>
            </div>
            {/* Right: Bank Details + Signature */}
            <div style={{ width: '45%' }}>
              {/* Bank Details Header */}
              <div style={{ borderBottom: '1px solid #000', padding: '4px 8px', fontWeight: 'bold', textAlign: 'center', fontSize: '11px', color: '#0C2340' }}>
                BANK DETAILS
              </div>
              {/* Bank fields */}
              <div style={{ padding: '6px 8px', fontSize: '10px', borderBottom: '1px solid #000' }}>
                <p style={{ marginBottom: '2px' }}><strong>BANK NAME - </strong>HDFC BANK LTD</p>
                <p style={{ marginBottom: '2px' }}><strong>A/C NO : </strong>50200062903702</p>
                <p style={{ marginBottom: '2px' }}><strong>BRANCH : </strong>BHAVNAGAR - VIJAYRAJ NAGAR</p>
                <p style={{ marginBottom: '2px' }}><strong>IFSC CODE : </strong>HDFC0008312</p>
              </div>
              {/* Signature */}
              <div style={{ padding: '6px 12px', textAlign: 'center' }}>
                <p style={{ fontWeight: 'bold', fontSize: '11px', marginBottom: '2px', color: '#000000' }}>For, J B ROADLINES</p>
                <div style={{ margin: '2px 0', display: 'flex', justifyContent: 'center' }}>
                  <img src="/images/signature_stamp.png" alt="J. B. Roadlines Partner Signature Stamp" style={{ height: '65px', width: 'auto', objectFit: 'contain', display: 'block', mixBlendMode: 'multiply' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '2px', fontSize: '10px', color: '#000000' }}>
                  <span>Signature :</span>
                  <div style={{ textAlign: 'right' }}>
                    <p style={{ fontSize: '9px', color: '#555555' }}>Authorised Signatory</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
        {/* End Content Area */}

        {/* Footer */}
        <div className="text-center text-[9px] text-slate-400 py-2 border-t border-slate-200 mt-2">
          Subject to Mumbai jurisdiction. E. &amp; O.E. &nbsp;|&nbsp; Computer-generated invoice by J. B. Roadlines
        </div>

        {/* Payments History (non-print) */}
        {invoice.payments && invoice.payments.length > 0 && (
          <div className="border-t border-slate-200 mx-4 mt-2 pt-4 pb-4 no-print">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3">Payment History</p>
            <div className="space-y-2">
              {invoice.payments.map((pmt, idx) => (
                <div key={idx} className="flex items-center justify-between bg-green-50 border border-green-100 rounded-lg px-3 py-2 text-xs" style={{ fontFamily: 'sans-serif' }}>
                  <div className="flex items-center gap-3">
                    <span>{formatDate(pmt.paymentDate)}</span>
                    <span className="font-semibold capitalize text-slate-600">{pmt.mode?.replace(/_/g, ' ')}</span>
                    {pmt.reference && <span className="text-slate-400">Ref: {pmt.reference}</span>}
                  </div>
                  <span className="font-bold text-green-700">+{formatCurrency(pmt.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Payment Modal */}
      {paymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <form onSubmit={handleSubmit(onPaymentSubmit)} className="bg-white rounded-xl shadow-xl w-full max-w-sm" style={{ fontFamily: 'sans-serif' }}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <IndianRupee size={18} className="text-brand" /> Record Payment
              </h3>
              <button type="button" onClick={() => setPaymentModal(false)} className="p-1 rounded hover:bg-slate-100 text-slate-400">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Amount (₹) * — Max: {formatCurrency(invoice.balanceDue)}</label>
                <input type="number" step="0.01" {...register('amount', { required: true, min: 1, max: invoice.balanceDue })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg outline-none ${errors.amount ? 'border-red-300' : 'border-slate-200 focus:ring-2 focus:ring-brand/20'}`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Payment Date *</label>
                <input type="date" {...register('paymentDate', { required: true })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Payment Mode *</label>
                <select {...register('mode')} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20">
                  <option value="bank_transfer">Bank Transfer / NEFT</option>
                  <option value="upi">UPI / QR</option>
                  <option value="cheque">Cheque</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Reference / UTR No.</label>
                <input type="text" placeholder="e.g. UTR123456" {...register('reference')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Notes</label>
                <input type="text" placeholder="Internal notes" {...register('notes')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-brand/20" />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
              <button type="button" onClick={() => setPaymentModal(false)} className="btn btn-secondary btn-sm">Cancel</button>
              <button type="submit" disabled={recordPaymentMutation.isPending} className="btn btn-primary btn-sm">
                {recordPaymentMutation.isPending ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Print styles */}
      <style>{`
        .invoice-container {
          color-scheme: light;
          background-color: #ffffff !important;
          color: #000000 !important;
        }
        .invoice-container * {
          color-scheme: light;
        }
        @media print {
          body * { visibility: hidden; }
          .invoice-container, .invoice-container * { visibility: visible; }
          .invoice-container {
            position: absolute;
            left: 0;
            top: 0;
            width: 210mm;
            border: 1px solid #000 !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .no-print { display: none !important; }
          @page { size: A4; margin: 5mm; }
        }
      `}</style>
    </div>
  );
}
