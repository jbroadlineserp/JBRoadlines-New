const express = require('express');
const router = express.Router();
const Enquiry = require('../models/Enquiry');
const { protect } = require('../middleware/auth');

router.use(protect);

// GET /api/enquiries - Fetch all enquiries
router.get('/', async (req, res) => {
  try {
    const docs = await Enquiry.find({});
    // Sort descending by date
    docs.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    res.json({
      success: true,
      count: docs.length,
      data: docs,
    });
  } catch (err) {
    console.error('Error fetching enquiries:', err);
    res.status(500).json({ success: false, message: 'Server error fetching enquiries' });
  }
});

// PATCH /api/enquiries/:id/status - Update status of an enquiry
router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!status) {
      return res.status(400).json({ success: false, message: 'Status is required' });
    }
    const enquiry = await Enquiry.findByIdAndUpdate(req.params.id, { status });
    if (!enquiry) {
      return res.status(404).json({ success: false, message: 'Enquiry not found' });
    }
    res.json({ success: true, data: enquiry });
  } catch (err) {
    console.error('Error updating enquiry status:', err);
    res.status(500).json({ success: false, message: 'Server error updating status' });
  }
});

module.exports = router;
