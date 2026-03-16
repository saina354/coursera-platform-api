const express = require("express");
const router  = express.Router();
const ctrl    = require("../controllers/admin.controller");
const { protect, authorize } = require("../middleware/auth.middleware");

router.use(protect, authorize("admin"));

// Dashboard
router.get("/dashboard", ctrl.getDashboard);

// User Management
router.get(    "/users",               ctrl.getAllUsers);
router.get(    "/users/:id",           ctrl.getUserById);
router.put(    "/users/:id/status",    ctrl.toggleUserStatus);
router.put(    "/users/:id/role",      ctrl.changeUserRole);
router.delete( "/users/:id",           ctrl.deleteUser);
router.get(    "/users/:id/activity",  ctrl.getUserActivity);

// Instructor Approval
router.put("/instructors/:id/approve", ctrl.approveInstructor);

// Course Management
router.get(    "/courses",             ctrl.getAllCourses);
router.put(    "/courses/:id/approve", ctrl.approveCourse);
router.put(    "/courses/:id/feature", ctrl.toggleFeature);
router.delete( "/courses/:id",         ctrl.deleteCourse);

// Booking Management
router.get("/bookings",                ctrl.getAllBookings);
router.get("/bookings/calendar",       ctrl.getAdminCalendar);
router.get("/bookings/:id",            ctrl.getBookingById);
router.put("/bookings/:id/cancel",     ctrl.adminCancelBooking);
router.put("/bookings/:id/status",     ctrl.forceBookingStatus);

// Enrollments
router.get(    "/enrollments",         ctrl.getAllEnrollments);
router.delete( "/enrollments/:id",     ctrl.revokeEnrollment);

// Reviews
router.get("/reviews",                 ctrl.getAllReviews);
router.put("/reviews/:id/approve",     ctrl.toggleReviewApproval);

// Categories
router.get(    "/categories",          ctrl.getAdminCategories);
router.put(    "/categories/:id",      ctrl.updateCategory);
router.delete( "/categories/:id",      ctrl.deleteCategory);

// Activity Logs
router.get("/activity",               ctrl.getAllActivity);

module.exports = router;
