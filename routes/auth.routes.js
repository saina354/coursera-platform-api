// ─────────────────────────────────────────────────────────────────────────────
// routes/auth.routes.js
// ─────────────────────────────────────────────────────────────────────────────
const express = require("express");
const router  = express.Router();
const auth    = require("../controllers/auth.controller");
const { protect } = require("../middleware/auth.middleware");

router.post("/register",           auth.register);
router.post("/login",              auth.login);
router.post("/refresh-token",      auth.refreshToken);
router.get( "/me",                 protect, auth.getMe);
router.get( "/verify/:token",      auth.verifyEmail);
router.post("/forgot-password",    auth.forgotPassword);
router.put( "/reset-password/:token", auth.resetPassword);
router.put( "/change-password",    protect, auth.changePassword);
router.post("/become-instructor",  protect, auth.becomeInstructor);

module.exports = router;
