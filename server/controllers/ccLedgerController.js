const CCLedgerEntry = require('../models/CCLedgerEntry');

exports.getCCLedger = async (req, res, next) => {
  try {
    const filter = {};
    const { search, entryType, paymentMode, dateFrom, dateTo } = req.query;

    if (entryType) {
      filter.entryType = entryType;
    }
    if (paymentMode) {
      filter.paymentMode = paymentMode;
    }

    if (dateFrom || dateTo) {
      filter.transactionDate = {};
      if (dateFrom) filter.transactionDate.$gte = new Date(dateFrom);
      if (dateTo) {
        const toD = new Date(dateTo);
        toD.setHours(23, 59, 59, 999);
        filter.transactionDate.$lte = toD;
      }
    }

    let entries = await CCLedgerEntry.find(filter)
      .populate('createdBy', 'name email')
      .sort({ transactionDate: -1, createdAt: -1 });

    if (search) {
      const q = search.toLowerCase();
      entries = entries.filter((e) => {
        const desc = (e.description || '').toLowerCase();
        const ref = (e.reference || '').toLowerCase();
        const mode = (e.paymentMode || '').toLowerCase();
        const num = (e.entryNumber || '').toLowerCase();
        return desc.includes(q) || ref.includes(q) || mode.includes(q) || num.includes(q);
      });
    }

    res.status(200).json({
      success: true,
      count: entries.length,
      data: entries,
    });
  } catch (err) {
    next(err);
  }
};

exports.getCCLedgerEntry = async (req, res, next) => {
  try {
    const entry = await CCLedgerEntry.findById(req.params.id).populate('createdBy', 'name email');
    if (!entry) {
      return res.status(404).json({ success: false, message: 'CC Ledger entry not found.' });
    }
    res.status(200).json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
};

exports.createCCLedgerEntry = async (req, res, next) => {
  try {
    const {
      transactionDate,
      description,
      entryType,
      debitAmount,
      creditAmount,
      paymentMode,
      reference,
      narration,
    } = req.body;

    const dAmt = Number(debitAmount) || 0;
    const cAmt = Number(creditAmount) || 0;

    let derivedType = entryType;
    if (!derivedType) {
      if (dAmt > 0 && cAmt === 0) derivedType = 'debit';
      else if (cAmt > 0 && dAmt === 0) derivedType = 'credit';
      else derivedType = 'debit';
    }

    const payload = {
      transactionDate: transactionDate ? new Date(transactionDate) : new Date(),
      description: description ? description.trim() : '',
      entryType: derivedType,
      debitAmount: dAmt,
      creditAmount: cAmt,
      amount: dAmt > 0 ? dAmt : cAmt,
      paymentMode: paymentMode || 'bank_transfer',
      reference: reference ? reference.trim() : '',
      narration: narration ? narration.trim() : '',
      createdBy: req.user ? req.user.id : null,
      createdByName: req.user?.name || null,
      createdAt: new Date(),
    };

    const entry = await CCLedgerEntry.create(payload);
    res.status(201).json({
      success: true,
      message: 'CC Ledger entry created successfully.',
      data: entry,
    });
  } catch (err) {
    next(err);
  }
};

exports.updateCCLedgerEntry = async (req, res, next) => {
  try {
    const allowed = [
      'transactionDate',
      'description',
      'entryType',
      'debitAmount',
      'creditAmount',
      'amount',
      'paymentMode',
      'reference',
      'narration',
    ];
    const updates = {};
    allowed.forEach((f) => {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    });

    if (updates.transactionDate) {
      updates.transactionDate = new Date(updates.transactionDate);
    }
    if (updates.debitAmount !== undefined) updates.debitAmount = Number(updates.debitAmount) || 0;
    if (updates.creditAmount !== undefined) updates.creditAmount = Number(updates.creditAmount) || 0;
    if (updates.debitAmount !== undefined || updates.creditAmount !== undefined) {
      const d = updates.debitAmount !== undefined ? updates.debitAmount : 0;
      const c = updates.creditAmount !== undefined ? updates.creditAmount : 0;
      updates.amount = d > 0 ? d : c;
    }

    const entry = await CCLedgerEntry.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!entry) {
      return res.status(404).json({ success: false, message: 'CC Ledger entry not found.' });
    }

    res.status(200).json({
      success: true,
      message: 'CC Ledger entry updated successfully.',
      data: entry,
    });
  } catch (err) {
    next(err);
  }
};

exports.deleteCCLedgerEntry = async (req, res, next) => {
  try {
    const entry = await CCLedgerEntry.findByIdAndDelete(req.params.id);
    if (!entry) {
      return res.status(404).json({ success: false, message: 'CC Ledger entry not found.' });
    }
    res.status(200).json({
      success: true,
      message: 'CC Ledger entry deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
};

exports.bulkDeleteCCLedgerEntries = async (req, res, next) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'No IDs provided for bulk deletion.' });
    }
    await CCLedgerEntry.deleteMany({ _id: { $in: ids } });
    res.status(200).json({
      success: true,
      message: `${ids.length} CC Ledger entries deleted successfully.`,
    });
  } catch (err) {
    next(err);
  }
};
