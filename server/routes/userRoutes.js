const express = require('express');
const router = express.Router();
const { getUsers, getUser, getMe, updateUser, updateMe, toggleUserStatus } = require('../controllers/userController');
const { protect, authorize } = require('../middleware/auth');
const { validate, userUpdateValidator, profileUpdateValidator, mongoIdValidator } = require('../validators/validators');

router.use(protect);

router.get('/me',          getMe);
router.put('/me',          profileUpdateValidator, validate, updateMe);
router.route('/')
  .get(authorize('admin', 'superadmin'), getUsers);

router.route('/:id')
  .get(authorize('admin', 'superadmin'), mongoIdValidator, validate, getUser)
  .put(authorize('admin', 'superadmin'), mongoIdValidator, validate, userUpdateValidator, validate, updateUser);

router.patch('/:id/toggle-status', authorize('admin', 'superadmin'), mongoIdValidator, validate, toggleUserStatus);

module.exports = router;
