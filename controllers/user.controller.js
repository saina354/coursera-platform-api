const User       = require("../models/User.model");
const Course     = require("../models/Course.model");
const { Enrollment, Booking, Review } = require("../models/index");
const ActivityLog = require("../models/ActivityLog.model");
const { logActivity } = require("../utils/activity.util");

// ═══════════════════════════════════════════════════════════════════════════════
// USER PROFILE
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/user/profile
exports.getMyProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select("-password -resetPasswordToken -resetPasswordExpire -emailVerifyToken")
      .populate("enrolledCourses", "title thumbnail slug level averageRating")
      .populate("wishlist",        "title thumbnail slug price discountPrice");

    // Stats
    const [totalBookings, completedBookings, completedCourses, totalReviews] = await Promise.all([
      Booking.countDocuments({ student: req.user._id }),
      Booking.countDocuments({ student: req.user._id, status: "completed" }),
      Enrollment.countDocuments({ student: req.user._id, status: "completed" }),
      Review.countDocuments({ student: req.user._id }),
    ]);

    res.json({
      success: true,
      user,
      stats: { totalBookings, completedBookings, completedCourses, totalReviews },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/user/profile
exports.updateMyProfile = async (req, res) => {
  try {
    const allowed = ["name", "bio", "headline", "website", "socialLinks", "expertise"];
    const updates = {};
    allowed.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });

    const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true, runValidators: true })
      .select("-password");

    await logActivity({
      userId: req.user._id, type: "PROFILE_UPDATED",
      title: "Profile updated", req,
    });

    res.json({ success: true, message: "Profile updated successfully.", user: user.toPublicProfile() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/user/public/:id  — public profile of any user
exports.getPublicProfile = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select("name avatar bio headline expertise totalStudents totalCourses averageRating totalReviews socialLinks website role createdAt");
    if (!user) return res.status(404).json({ success: false, message: "User not found." });

    const courses = user.role === "instructor"
      ? await Course.find({ instructor: user._id, status: "published" })
          .select("title thumbnail slug price discountPrice averageRating enrollmentCount level")
          .limit(8)
      : [];

    res.json({ success: true, user, courses });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// USER BOOKINGS
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/user/bookings
exports.getMyBookings = async (req, res) => {
  try {
    const { status, page = 1, limit = 10, upcoming } = req.query;
    const query = { student: req.user._id };

    if (status)           query.status = status;
    if (upcoming === "true") {
      query.date   = { $gte: new Date() };
      query.status = { $in: ["pending", "confirmed"] };
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [bookings, total] = await Promise.all([
      Booking.find(query)
        .populate("instructor", "name avatar headline sessionPrice")
        .populate("course",     "title thumbnail slug")
        .sort({ date: upcoming === "true" ? 1 : -1 })
        .skip(skip)
        .limit(Number(limit)),
      Booking.countDocuments(query),
    ]);

    // Summary counts
    const [pending, confirmed, completed, cancelled] = await Promise.all([
      Booking.countDocuments({ student: req.user._id, status: "pending" }),
      Booking.countDocuments({ student: req.user._id, status: "confirmed" }),
      Booking.countDocuments({ student: req.user._id, status: "completed" }),
      Booking.countDocuments({ student: req.user._id, status: "cancelled" }),
    ]);

    res.json({
      success: true,
      bookings,
      pagination: { total, page: Number(page), pages: Math.ceil(total / Number(limit)) },
      summary: { pending, confirmed, completed, cancelled },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/user/bookings/:id
exports.getMyBookingById = async (req, res) => {
  try {
    const booking = await Booking.findOne({ _id: req.params.id, student: req.user._id })
      .populate("instructor", "name avatar headline bio socialLinks")
      .populate("course",     "title thumbnail slug description");

    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    res.json({ success: true, booking });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/user/bookings  — create booking
exports.createBooking = async (req, res) => {
  try {
    const { instructorId, date, startTime, endTime, title, description, courseId, studentNotes } = req.body;

    const instructor = await User.findById(instructorId);
    if (!instructor || instructor.role !== "instructor") {
      return res.status(404).json({ success: false, message: "Instructor not found." });
    }

    // Conflict check
    const conflict = await Booking.findOne({
      instructor: instructorId,
      date:       new Date(date),
      startTime,
      status:     { $in: ["pending", "confirmed"] },
    });
    if (conflict) {
      return res.status(409).json({ success: false, message: "Slot already booked. Please choose another time." });
    }

    const { v4: uuidv4 } = require("uuid");
    const meetingId   = uuidv4().substring(0, 12);
    const meetingLink = `https://meet.google.com/${meetingId}`;

    const booking = await Booking.create({
      student:       req.user._id,
      instructor:    instructorId,
      course:        courseId || null,
      title:         title || `Session with ${instructor.name}`,
      description,
      date:          new Date(date),
      startTime,
      endTime,
      duration:      instructor.sessionDuration || 60,
      amount:        instructor.sessionPrice    || 0,
      currency:      "INR",
      meetingLink,
      meetingId,
      studentNotes,
      status:        instructor.sessionPrice > 0 ? "pending"  : "confirmed",
      paymentStatus: instructor.sessionPrice > 0 ? "pending"  : "free",
    });

    await booking.populate([
      { path: "student",    select: "name email avatar" },
      { path: "instructor", select: "name email avatar" },
    ]);

    await logActivity({
      userId: req.user._id,
      type:   "BOOKING_CREATED",
      title:  `Session booked with ${instructor.name}`,
      description: `Date: ${date} at ${startTime}`,
      metadata: { bookingId: booking._id, userId: instructor._id },
      req,
    });

    const { sendEmail } = require("../utils/email.util");
    await Promise.all([
      sendEmail({
        to:      req.user.email,
        subject: `Session Booked — ${booking.title}`,
        html:    bookingEmailHtml(booking, "student"),
      }),
      sendEmail({
        to:      instructor.email,
        subject: `New Session Request from ${req.user.name}`,
        html:    bookingEmailHtml(booking, "instructor"),
      }),
    ]);

    res.status(201).json({ success: true, message: "Session booked successfully!", booking });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/user/bookings/:id/cancel
exports.cancelMyBooking = async (req, res) => {
  try {
    const { reason } = req.body;
    const booking = await Booking.findOne({ _id: req.params.id, student: req.user._id })
      .populate("instructor", "name email");

    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (["completed", "cancelled"].includes(booking.status)) {
      return res.status(400).json({ success: false, message: "Cannot cancel this booking." });
    }

    // Must cancel 1 hour before session
    const sessionTime = new Date(`${booking.date.toDateString()} ${booking.startTime}`);
    if (sessionTime - Date.now() < 60 * 60 * 1000) {
      return res.status(400).json({ success: false, message: "Cannot cancel within 1 hour of session start." });
    }

    booking.status           = "cancelled";
    booking.cancelledBy      = "student";
    booking.cancellationNote = reason;
    booking.cancelledAt      = new Date();
    await booking.save();

    await logActivity({
      userId: req.user._id,
      type:   "BOOKING_CANCELLED",
      title:  `Booking cancelled`,
      metadata: { bookingId: booking._id },
      req,
    });

    const { sendEmail } = require("../utils/email.util");
    await sendEmail({
      to:      booking.instructor.email,
      subject: "Session Cancelled by Student",
      html:    `<h2>Session Cancelled</h2><p>Student: ${req.user.name}</p><p>Reason: ${reason || "No reason given"}</p>`,
    });

    res.json({ success: true, message: "Booking cancelled.", booking });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/user/bookings/calendar?month=3&year=2026
exports.getMyCalendar = async (req, res) => {
  try {
    const { month = new Date().getMonth() + 1, year = new Date().getFullYear() } = req.query;
    const startDate = new Date(year, month - 1, 1);
    const endDate   = new Date(year, month,     0, 23, 59, 59);

    const bookings = await Booking.find({
      student: req.user._id,
      date:    { $gte: startDate, $lte: endDate },
    })
      .populate("instructor", "name avatar")
      .sort("date");

    // Group by day
    const calendar = {};
    bookings.forEach(b => {
      const key = b.date.toISOString().split("T")[0];
      if (!calendar[key]) calendar[key] = [];
      calendar[key].push({
        _id:          b._id,
        title:        b.title,
        startTime:    b.startTime,
        endTime:      b.endTime,
        status:       b.status,
        meetingLink:  b.meetingLink,
        instructor:   b.instructor,
      });
    });

    res.json({ success: true, calendar, totalBookings: bookings.length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// USER COURSES
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/user/courses   — all enrolled courses with progress
exports.getMyEnrolledCourses = async (req, res) => {
  try {
    const { status, page = 1, limit = 12 } = req.query;
    const query = { student: req.user._id };
    if (status) query.status = status;

    const skip = (Number(page) - 1) * Number(limit);
    const [enrollments, total] = await Promise.all([
      Enrollment.find(query)
        .populate({
          path:   "course",
          select: "title thumbnail slug duration totalLessons level instructor",
          populate: { path: "instructor", select: "name avatar" },
        })
        .populate("lastLesson", "title")
        .sort("-lastAccessedAt")
        .skip(skip)
        .limit(Number(limit)),
      Enrollment.countDocuments(query),
    ]);

    // Summary
    const [inProgress, completed, notStarted] = await Promise.all([
      Enrollment.countDocuments({ student: req.user._id, progressPercent: { $gt: 0, $lt: 100 } }),
      Enrollment.countDocuments({ student: req.user._id, status: "completed" }),
      Enrollment.countDocuments({ student: req.user._id, progressPercent: 0 }),
    ]);

    res.json({
      success: true,
      enrollments,
      pagination: { total, page: Number(page), pages: Math.ceil(total / Number(limit)) },
      summary: { inProgress, completed, notStarted },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/user/courses/:courseId  — single course with full progress
exports.getMyCourseDetail = async (req, res) => {
  try {
    const enrollment = await Enrollment.findOne({
      student: req.user._id,
      course:  req.params.courseId,
    })
      .populate({
        path:   "course",
        populate: [
          { path: "instructor", select: "name avatar headline bio" },
          { path: "category",   select: "name slug" },
          { path: "curriculum.lessons", select: "title type duration isPreview order" },
        ],
      })
      .populate("completedLessons", "_id");

    if (!enrollment) return res.status(404).json({ success: false, message: "Not enrolled in this course." });
    res.json({ success: true, enrollment });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/user/wishlist
exports.getMyWishlist = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .populate({
        path:   "wishlist",
        select: "title thumbnail slug price discountPrice averageRating enrollmentCount level instructor",
        populate: { path: "instructor", select: "name avatar" },
      });
    res.json({ success: true, wishlist: user.wishlist });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/user/wishlist/:courseId
exports.toggleWishlist = async (req, res) => {
  try {
    const user        = await User.findById(req.user._id);
    const courseId    = req.params.courseId;
    const isWishlisted = user.wishlist.map(id => id.toString()).includes(courseId);

    isWishlisted ? user.wishlist.pull(courseId) : user.wishlist.push(courseId);
    await user.save();

    await logActivity({
      userId: req.user._id,
      type:   isWishlisted ? "WISHLIST_REMOVED" : "WISHLIST_ADDED",
      title:  isWishlisted ? "Removed from wishlist" : "Added to wishlist",
      metadata: { courseId },
      req,
    });

    res.json({ success: true, isWishlisted: !isWishlisted, message: isWishlisted ? "Removed from wishlist" : "Added to wishlist" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/user/certificates
exports.getMyCertificates = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).populate("certificates.course", "title thumbnail slug instructor");
    res.json({ success: true, certificates: user.certificates });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// USER ACTIVITY
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/user/activity
exports.getMyActivity = async (req, res) => {
  try {
    const { page = 1, limit = 20, type } = req.query;
    const query = { user: req.user._id };
    if (type) query.type = type;

    const skip = (Number(page) - 1) * Number(limit);
    const [activities, total] = await Promise.all([
      ActivityLog.find(query)
        .sort("-createdAt")
        .skip(skip)
        .limit(Number(limit))
        .populate("metadata.courseId",  "title thumbnail slug")
        .populate("metadata.bookingId", "title date startTime status"),
      ActivityLog.countDocuments(query),
    ]);

    res.json({
      success: true,
      activities,
      pagination: { total, page: Number(page), pages: Math.ceil(total / Number(limit)) },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/user/dashboard   — combined snapshot for user homepage
exports.getUserDashboard = async (req, res) => {
  try {
    const userId = req.user._id;

    const [
      upcomingBookings,
      recentEnrollments,
      recentActivity,
      totalCompleted,
      totalCertificates,
    ] = await Promise.all([
      Booking.find({
        student: userId,
        status:  { $in: ["pending", "confirmed"] },
        date:    { $gte: new Date() },
      })
        .populate("instructor", "name avatar headline")
        .sort("date")
        .limit(3),

      Enrollment.find({ student: userId })
        .populate("course", "title thumbnail slug totalLessons")
        .sort("-lastAccessedAt")
        .limit(4),

      ActivityLog.find({ user: userId })
        .sort("-createdAt")
        .limit(10),

      Enrollment.countDocuments({ student: userId, status: "completed" }),

      User.findById(userId).select("certificates").then(u => u?.certificates?.length || 0),
    ]);

    res.json({
      success: true,
      dashboard: {
        upcomingBookings,
        recentEnrollments,
        recentActivity,
        stats: {
          totalCompleted,
          totalCertificates,
          totalEnrolled:       recentEnrollments.length,
          upcomingSessionCount: upcomingBookings.length,
        },
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── Email Template ────────────────────────────────────────────────────────────
function bookingEmailHtml(booking, role) {
  return `
  <div style="font-family:sans-serif;max-width:580px;margin:auto;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
    <div style="background:#0056D2;padding:28px 24px;">
      <h2 style="color:white;margin:0;">🎓 ${role === "student" ? "Session Booked!" : "New Session Request"}</h2>
    </div>
    <div style="padding:28px 24px;">
      <h3 style="margin-top:0;">${booking.title}</h3>
      <table style="width:100%;border-collapse:collapse;">
        <tr><td style="padding:8px 0;color:#6b7280;">📅 Date</td><td style="padding:8px 0;font-weight:600;">${new Date(booking.date).toDateString()}</td></tr>
        <tr><td style="padding:8px 0;color:#6b7280;">⏰ Time</td><td style="padding:8px 0;font-weight:600;">${booking.startTime} – ${booking.endTime}</td></tr>
        <tr><td style="padding:8px 0;color:#6b7280;">⏱ Duration</td><td style="padding:8px 0;font-weight:600;">${booking.duration} minutes</td></tr>
        <tr><td style="padding:8px 0;color:#6b7280;">💰 Amount</td><td style="padding:8px 0;font-weight:600;">₹${booking.amount || "Free"}</td></tr>
      </table>
      <div style="margin-top:20px;padding:16px;background:#f0f9ff;border-radius:8px;">
        <p style="margin:0;color:#0369a1;font-weight:600;">Meeting Link</p>
        <a href="${booking.meetingLink}" style="color:#0056D2;">${booking.meetingLink}</a>
      </div>
      ${booking.description ? `<p style="color:#374151;margin-top:16px;"><strong>Notes:</strong> ${booking.description}</p>` : ""}
    </div>
    <div style="padding:16px 24px;background:#f9fafb;text-align:center;color:#9ca3af;font-size:12px;">CourseraClone Platform — All rights reserved</div>
  </div>`;
}
