const User         = require("../models/User.model");
const Course       = require("../models/Course.model");
const ActivityLog  = require("../models/ActivityLog.model");
const { Enrollment, Booking, Review, Category } = require("../models/index");
const { logActivity }  = require("../utils/activity.util");
const { sendEmail }    = require("../utils/email.util");

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN DASHBOARD
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/admin/dashboard
exports.getDashboard = async (req, res) => {
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo  = new Date(Date.now() -  7 * 24 * 60 * 60 * 1000);

    const [
      totalStudents, totalInstructors, totalCourses,
      totalEnrollments, totalBookings,
      newUsersThisMonth, newEnrollmentsThisMonth,
      pendingCourses, pendingInstructors,
      activeBookings, completedBookings,
    ] = await Promise.all([
      User.countDocuments({ role: "student" }),
      User.countDocuments({ role: "instructor", isInstructorApproved: true }),
      Course.countDocuments({ status: "published" }),
      Enrollment.countDocuments(),
      Booking.countDocuments(),
      User.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
      Enrollment.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
      Course.countDocuments({ status: "pending" }),
      User.countDocuments({ role: "instructor", isInstructorApproved: false }),
      Booking.countDocuments({ status: { $in: ["pending", "confirmed"] }, date: { $gte: new Date() } }),
      Booking.countDocuments({ status: "completed" }),
    ]);

    // Revenue
    const revenueAgg = await Enrollment.aggregate([
      { $group: { _id: null, total: { $sum: "$amountPaid" } } },
    ]);
    const totalRevenue = revenueAgg[0]?.total || 0;

    // Monthly revenue (last 6 months)
    const monthlyRevenue = await Enrollment.aggregate([
      { $match: { createdAt: { $gte: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) } } },
      {
        $group: {
          _id:     { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } },
          revenue: { $sum: "$amountPaid" },
          count:   { $sum: 1 },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ]);

    // Top courses by enrollment
    const topCourses = await Course.find({ status: "published" })
      .sort("-enrollmentCount")
      .limit(5)
      .select("title thumbnail enrollmentCount averageRating totalRevenue")
      .populate("instructor", "name");

    // Recent signups
    const recentUsers = await User.find()
      .sort("-createdAt")
      .limit(5)
      .select("name email avatar role createdAt");

    // Recent bookings
    const recentBookings = await Booking.find()
      .sort("-createdAt")
      .limit(5)
      .populate("student",    "name email avatar")
      .populate("instructor", "name email avatar");

    res.json({
      success: true,
      dashboard: {
        stats: {
          totalStudents, totalInstructors, totalCourses,
          totalEnrollments, totalBookings, totalRevenue,
          newUsersThisMonth, newEnrollmentsThisMonth,
          pendingCourses, pendingInstructors,
          activeBookings, completedBookings,
        },
        monthlyRevenue,
        topCourses,
        recentUsers,
        recentBookings,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN — USER MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/admin/users
exports.getAllUsers = async (req, res) => {
  try {
    const { role, page = 1, limit = 20, search, isActive, sort = "-createdAt" } = req.query;
    const query = {};

    if (role)     query.role     = role;
    if (isActive !== undefined) query.isActive = isActive === "true";
    if (search)   query.$or = [
      { name:  { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
    ];

    const skip = (Number(page) - 1) * Number(limit);
    const [users, total] = await Promise.all([
      User.find(query).select("-password").sort(sort).skip(skip).limit(Number(limit)),
      User.countDocuments(query),
    ]);

    res.json({
      success: true, users, total,
      page: Number(page), pages: Math.ceil(total / Number(limit)),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/admin/users/:id
exports.getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select("-password");
    if (!user) return res.status(404).json({ success: false, message: "User not found." });

    const [enrollments, bookings, reviews] = await Promise.all([
      Enrollment.find({ student: user._id })
        .populate("course", "title thumbnail slug")
        .sort("-enrolledAt").limit(10),
      Booking.find({ $or: [{ student: user._id }, { instructor: user._id }] })
        .populate("student",    "name avatar")
        .populate("instructor", "name avatar")
        .sort("-date").limit(10),
      Review.find({ student: user._id })
        .populate("course", "title").sort("-createdAt").limit(5),
    ]);

    const stats = {
      totalEnrollments: await Enrollment.countDocuments({ student: user._id }),
      totalBookings:    await Booking.countDocuments({ student: user._id }),
      totalReviews:     await Review.countDocuments({ student: user._id }),
    };

    res.json({ success: true, user: user.toPublicProfile(), enrollments, bookings, reviews, stats });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/users/:id/status  — activate/deactivate
exports.toggleUserStatus = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    if (user.role === "admin") return res.status(403).json({ success: false, message: "Cannot modify admin account." });

    user.isActive = !user.isActive;
    await user.save({ validateBeforeSave: false });

    await logActivity({
      userId: req.user._id,
      type:   user.isActive ? "ADMIN_USER_ACTIVATED" : "ADMIN_USER_DEACTIVATED",
      title:  `User ${user.isActive ? "activated" : "deactivated"}: ${user.name}`,
      metadata: { userId: user._id },
      req,
    });

    res.json({ success: true, message: `User ${user.isActive ? "activated" : "deactivated"}.`, isActive: user.isActive });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/users/:id/role  — change role
exports.changeUserRole = async (req, res) => {
  try {
    const { role } = req.body;
    if (!["student", "instructor", "admin"].includes(role)) {
      return res.status(400).json({ success: false, message: "Invalid role." });
    }
    const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true }).select("-password");
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    res.json({ success: true, message: `Role changed to ${role}.`, user: user.toPublicProfile() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/instructors/:id/approve
exports.approveInstructor = async (req, res) => {
  try {
    const { action, reason } = req.body; // "approve" | "reject"
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found." });

    user.isInstructorApproved = action === "approve";
    user.role                 = action === "approve" ? "instructor" : "student";
    await user.save({ validateBeforeSave: false });

    await logActivity({
      userId: req.user._id,
      type:   "ADMIN_INSTRUCTOR_APPROVED",
      title:  `Instructor ${action}d: ${user.name}`,
      metadata: { userId: user._id },
      req,
    });

    await sendEmail({
      to:      user.email,
      subject: `Instructor Application ${action === "approve" ? "Approved 🎉" : "Rejected"}`,
      html:    `<h2>Hi ${user.name},</h2>
                <p>Your instructor application has been <strong>${action === "approve" ? "approved" : "rejected"}</strong>.</p>
                ${reason ? `<p>Reason: ${reason}</p>` : ""}
                ${action === "approve" ? "<p>You can now create and publish courses!</p>" : ""}`,
    });

    res.json({ success: true, message: `Instructor ${action}d.`, user: user.toPublicProfile() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE /api/admin/users/:id
exports.deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    if (user.role === "admin") return res.status(403).json({ success: false, message: "Cannot delete admin." });

    await Promise.all([
      user.deleteOne(),
      Enrollment.deleteMany({ student: user._id }),
      Booking.deleteMany({ $or: [{ student: user._id }, { instructor: user._id }] }),
      ActivityLog.deleteMany({ user: user._id }),
    ]);

    res.json({ success: true, message: "User and all associated data deleted." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/admin/users/:id/activity
exports.getUserActivity = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const [activities, total] = await Promise.all([
      ActivityLog.find({ user: req.params.id })
        .sort("-createdAt")
        .skip(skip)
        .limit(Number(limit)),
      ActivityLog.countDocuments({ user: req.params.id }),
    ]);

    res.json({ success: true, activities, total, pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN — COURSE MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/admin/courses
exports.getAllCourses = async (req, res) => {
  try {
    const { status, page = 1, limit = 20, search, sort = "-createdAt" } = req.query;
    const query = {};
    if (status) query.status = status;
    if (search) query.$or = [{ title: { $regex: search, $options: "i" } }];

    const skip = (Number(page) - 1) * Number(limit);
    const [courses, total] = await Promise.all([
      Course.find(query)
        .populate("instructor", "name email avatar")
        .populate("category",   "name")
        .sort(sort)
        .skip(skip)
        .limit(Number(limit))
        .select("-curriculum"),
      Course.countDocuments(query),
    ]);

    res.json({ success: true, courses, total, pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/courses/:id/approve
exports.approveCourse = async (req, res) => {
  try {
    const { action, reason } = req.body;
    const validActions = ["approve", "reject", "archive"];
    if (!validActions.includes(action)) return res.status(400).json({ success: false, message: "Invalid action." });

    const statusMap = { approve: "published", reject: "rejected", archive: "archived" };
    const course = await Course.findByIdAndUpdate(
      req.params.id,
      { status: statusMap[action], publishedAt: action === "approve" ? new Date() : undefined },
      { new: true }
    ).populate("instructor", "name email");

    if (!course) return res.status(404).json({ success: false, message: "Course not found." });

    await logActivity({
      userId: req.user._id,
      type:   action === "approve" ? "ADMIN_COURSE_APPROVED" : "ADMIN_COURSE_REJECTED",
      title:  `Course ${action}d: ${course.title}`,
      metadata: { courseId: course._id },
      req,
    });

    await sendEmail({
      to:      course.instructor.email,
      subject: `Your course "${course.title}" has been ${action === "approve" ? "Approved 🎉" : action}d`,
      html:    `<h2>Hi ${course.instructor.name},</h2>
                <p>Your course <strong>${course.title}</strong> has been <strong>${action}d</strong>.</p>
                ${reason ? `<p>Reason: ${reason}</p>` : ""}`,
    });

    res.json({ success: true, message: `Course ${action}d.`, course });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/courses/:id/feature
exports.toggleFeature = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });

    const { field = "isFeatured" } = req.body; // isFeatured | isBestseller | isNewAndNoteworthy
    course[field] = !course[field];
    await course.save();

    res.json({ success: true, message: `${field} toggled to ${course[field]}.`, course });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE /api/admin/courses/:id
exports.deleteCourse = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });

    await Promise.all([
      course.deleteOne(),
      Enrollment.deleteMany({ course: course._id }),
      Review.deleteMany({ course: course._id }),
    ]);

    res.json({ success: true, message: "Course and all related data deleted." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN — BOOKING MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/admin/bookings
exports.getAllBookings = async (req, res) => {
  try {
    const {
      status, page = 1, limit = 20,
      startDate, endDate, instructorId, studentId,
      sort = "-createdAt",
    } = req.query;

    const query = {};
    if (status)      query.status      = status;
    if (instructorId) query.instructor  = instructorId;
    if (studentId)   query.student     = studentId;
    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate)   query.date.$lte = new Date(endDate);
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [bookings, total] = await Promise.all([
      Booking.find(query)
        .populate("student",    "name email avatar")
        .populate("instructor", "name email avatar")
        .populate("course",     "title thumbnail slug")
        .sort(sort)
        .skip(skip)
        .limit(Number(limit)),
      Booking.countDocuments(query),
    ]);

    // Summary counts
    const [pending, confirmed, completed, cancelled, noShow] = await Promise.all([
      Booking.countDocuments({ status: "pending" }),
      Booking.countDocuments({ status: "confirmed" }),
      Booking.countDocuments({ status: "completed" }),
      Booking.countDocuments({ status: "cancelled" }),
      Booking.countDocuments({ status: "no_show" }),
    ]);

    res.json({
      success: true, bookings, total,
      pagination: { page: Number(page), pages: Math.ceil(total / Number(limit)) },
      summary: { pending, confirmed, completed, cancelled, noShow },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/admin/bookings/:id
exports.getBookingById = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate("student",    "name email avatar")
      .populate("instructor", "name email avatar headline")
      .populate("course",     "title thumbnail slug");

    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    res.json({ success: true, booking });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/bookings/:id/cancel
exports.adminCancelBooking = async (req, res) => {
  try {
    const { reason } = req.body;
    const booking = await Booking.findById(req.params.id)
      .populate("student",    "name email")
      .populate("instructor", "name email");

    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (["completed", "cancelled"].includes(booking.status)) {
      return res.status(400).json({ success: false, message: "Cannot cancel this booking." });
    }

    booking.status           = "cancelled";
    booking.cancelledBy      = "admin";
    booking.cancellationNote = reason || "Cancelled by admin";
    booking.cancelledAt      = new Date();
    await booking.save();

    await logActivity({
      userId: req.user._id,
      type:   "ADMIN_BOOKING_CANCELLED",
      title:  `Booking cancelled by admin`,
      metadata: { bookingId: booking._id },
      req,
    });

    await Promise.all([
      sendEmail({
        to:      booking.student.email,
        subject: "Your Session Has Been Cancelled",
        html:    `<h2>Session Cancelled</h2><p>Reason: ${reason || "Admin action"}</p>`,
      }),
      sendEmail({
        to:      booking.instructor.email,
        subject: "A Session Has Been Cancelled",
        html:    `<h2>Session Cancelled</h2><p>Reason: ${reason || "Admin action"}</p>`,
      }),
    ]);

    res.json({ success: true, message: "Booking cancelled.", booking });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/bookings/:id/status  — force any status change
exports.forceBookingStatus = async (req, res) => {
  try {
    const { status, notes } = req.body;
    const validStatuses = ["pending", "confirmed", "cancelled", "completed", "no_show"];
    if (!validStatuses.includes(status)) return res.status(400).json({ success: false, message: "Invalid status." });

    const booking = await Booking.findByIdAndUpdate(
      req.params.id,
      { status, ...(notes && { sessionNotes: notes }) },
      { new: true }
    )
      .populate("student",    "name email")
      .populate("instructor", "name email");

    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    res.json({ success: true, message: `Booking status updated to ${status}.`, booking });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/admin/bookings/calendar?month=3&year=2026
exports.getAdminCalendar = async (req, res) => {
  try {
    const { month = new Date().getMonth() + 1, year = new Date().getFullYear() } = req.query;
    const startDate = new Date(year, month - 1, 1);
    const endDate   = new Date(year, month,     0, 23, 59, 59);

    const bookings = await Booking.find({ date: { $gte: startDate, $lte: endDate } })
      .populate("student",    "name avatar")
      .populate("instructor", "name avatar")
      .sort("date");

    const calendar = {};
    bookings.forEach(b => {
      const key = b.date.toISOString().split("T")[0];
      if (!calendar[key]) calendar[key] = [];
      calendar[key].push(b);
    });

    res.json({ success: true, calendar, totalBookings: bookings.length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN — ACTIVITY LOGS
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/admin/activity
exports.getAllActivity = async (req, res) => {
  try {
    const { page = 1, limit = 30, type, userId } = req.query;
    const query = {};
    if (type)   query.type = type;
    if (userId) query.user = userId;

    const skip = (Number(page) - 1) * Number(limit);
    const [activities, total] = await Promise.all([
      ActivityLog.find(query)
        .sort("-createdAt")
        .skip(skip)
        .limit(Number(limit))
        .populate("user", "name email avatar role"),
      ActivityLog.countDocuments(query),
    ]);

    res.json({ success: true, activities, total, pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN — REVIEWS MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/admin/reviews
exports.getAllReviews = async (req, res) => {
  try {
    const { page = 1, limit = 20, isApproved } = req.query;
    const query = {};
    if (isApproved !== undefined) query.isApproved = isApproved === "true";

    const skip = (Number(page) - 1) * Number(limit);
    const [reviews, total] = await Promise.all([
      Review.find(query)
        .populate("student", "name avatar email")
        .populate("course",  "title thumbnail slug")
        .sort("-createdAt")
        .skip(skip)
        .limit(Number(limit)),
      Review.countDocuments(query),
    ]);

    res.json({ success: true, reviews, total, pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/reviews/:id/approve
exports.toggleReviewApproval = async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) return res.status(404).json({ success: false, message: "Review not found." });
    review.isApproved = !review.isApproved;
    await review.save();
    res.json({ success: true, message: `Review ${review.isApproved ? "approved" : "hidden"}.` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN — CATEGORY MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/admin/categories
exports.getAdminCategories = async (req, res) => {
  try {
    const categories = await Category.find().sort("order name");
    res.json({ success: true, categories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/categories/:id
exports.updateCategory = async (req, res) => {
  try {
    const category = await Category.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!category) return res.status(404).json({ success: false, message: "Category not found." });
    res.json({ success: true, category });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE /api/admin/categories/:id
exports.deleteCategory = async (req, res) => {
  try {
    await Category.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: "Category deleted." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN — ENROLLMENTS
// ═══════════════════════════════════════════════════════════════════════════════

// GET /api/admin/enrollments
exports.getAllEnrollments = async (req, res) => {
  try {
    const { page = 1, limit = 20, courseId, studentId, status } = req.query;
    const query = {};
    if (courseId)  query.course  = courseId;
    if (studentId) query.student = studentId;
    if (status)    query.status  = status;

    const skip = (Number(page) - 1) * Number(limit);
    const [enrollments, total] = await Promise.all([
      Enrollment.find(query)
        .populate("student", "name email avatar")
        .populate("course",  "title thumbnail slug")
        .sort("-enrolledAt")
        .skip(skip)
        .limit(Number(limit)),
      Enrollment.countDocuments(query),
    ]);

    res.json({ success: true, enrollments, total, pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE /api/admin/enrollments/:id  — revoke enrollment
exports.revokeEnrollment = async (req, res) => {
  try {
    const enrollment = await Enrollment.findByIdAndDelete(req.params.id);
    if (!enrollment) return res.status(404).json({ success: false, message: "Enrollment not found." });

    await Promise.all([
      Course.findByIdAndUpdate(enrollment.course, { $inc: { enrollmentCount: -1 } }),
      User.findByIdAndUpdate(enrollment.student, { $pull: { enrolledCourses: enrollment.course } }),
    ]);

    res.json({ success: true, message: "Enrollment revoked." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
