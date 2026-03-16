const express = require("express");
const router  = express.Router();
const ctrl    = require("../controllers/booking.controller");
const { protect, authorize } = require("../middleware/auth.middleware");

// Availability (public + instructor)
router.get( "/availability/:instructorId",    ctrl.getInstructorAvailability);
router.put( "/availability",   protect, authorize("instructor"), ctrl.updateAvailability);

// Booking CRUD
router.post("/",               protect, authorize("student","admin"), ctrl.createBooking);
router.get( "/my",             protect, ctrl.getMyBookings);
router.get( "/sessions",       protect, authorize("instructor","admin"), ctrl.getInstructorSessions);
router.get( "/calendar",       protect, ctrl.getCalendarBookings);
router.get( "/:id",            protect, ctrl.getBooking);
router.put( "/:id/confirm",    protect, authorize("instructor","admin"), ctrl.confirmBooking);
router.put( "/:id/cancel",     protect, ctrl.cancelBooking);
router.put( "/:id/complete",   protect, authorize("instructor","admin"), ctrl.completeBooking);

module.exports = router;
