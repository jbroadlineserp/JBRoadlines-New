const express = require('express');
const router = express.Router();
const {
  register,
  login,
  logout,
  getMe,
  updatePassword,
  forgotPassword,
  resetPassword,
} = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { validate, registerValidator, loginValidator, changePasswordValidator } = require('../validators/validators');

router.post('/register',                       registerValidator, validate, register);
router.post('/login',                          loginValidator, validate, login);
router.post('/logout',            protect,     logout);
router.get('/me',                 protect,     getMe);
router.put('/change-password',    protect,     changePasswordValidator, validate, updatePassword);
router.put('/updatepassword',     protect,     changePasswordValidator, validate, updatePassword);
router.post('/forgotpassword',                 forgotPassword);
router.put('/resetpassword/:resettoken',       resetPassword);

module.exports = router;
