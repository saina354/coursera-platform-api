const express = require("express");
const router  = express.Router();
const ctrl    = require("../controllers/user.controller");
const { protect } = require("../middleware/auth.middleware");

router.use(protect);

// Profile
router.get( "/profile",           ctrl.getMyProfile);
router.put( "/profile",           ctrl.updateMyProfile);
router.get( "/dashboard",         ctrl.getUserDashboard);
router.get( "/public/:id",        (req, res, next) => { req.skipAuth = true; next(); }, ctrl.getPublicProfile);

// Bookings
router.get( "/bookings",          ctrl.getMyBookings);
router.post("/bookings",          ctrl.createBooking);
router.get( "/bookings/calendar", ctrl.getMyCalendar);
router.get( "/bookings/:id",      ctrl.getMyBookingById);
router.put( "/bookings/:id/cancel", ctrl.cancelMyBooking);

// Enrolled Courses
router.get( "/courses",           ctrl.getMyEnrolledCourses);
router.get( "/courses/:courseId", ctrl.getMyCourseDetail);

// Wishlist
router.get( "/wishlist",          ctrl.getMyWishlist);
router.put( "/wishlist/:courseId",ctrl.toggleWishlist);

// Certificates
router.get( "/certificates",      ctrl.getMyCertificates);

// Activity
router.get( "/activity",          ctrl.getMyActivity);

module.exports = router;
