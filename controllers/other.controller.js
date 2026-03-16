const { Review, Lesson, Category, Enrollment } = require("../models/index");
const Course = require("../models/Course.model");
const User   = require("../models/User.model");

// ═══════════════════════════════════════════════════════════════════════════════
// REVIEW CONTROLLER
// ═══════════════════════════════════════════════════════════════════════════════
exports.createReview = async (req, res) => {
  try {
    const { rating, title, content } = req.body;
    const courseId = req.params.courseId;

    // Must be enrolled
    const enrollment = await Enrollment.findOne({ student: req.user._id, course: courseId });
    if (!enrollment) return res.status(403).json({ success: false, message: "Enroll in this course to review." });

    const existing = await Review.findOne({ student: req.user._id, course: courseId });
    if (existing) return res.status(400).json({ success: false, message: "You have already reviewed this course." });

    const review = await Review.create({ student: req.user._id, course: courseId, rating, title, content });

    // Update course average rating
    const reviews = await Review.find({ course: courseId, isApproved: true });
    const avgRating = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
    await Course.findByIdAndUpdate(courseId, { averageRating: avgRating.toFixed(1), totalReviews: reviews.length });

    await review.populate("student", "name avatar");
    res.status(201).json({ success: true, message: "Review submitted!", review });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getCourseReviews = async (req, res) => {
  try {
    const { page = 1, limit = 10, rating } = req.query;
    const query = { course: req.params.courseId, isApproved: true };
    if (rating) query.rating = Number(rating);

    const skip = (Number(page) - 1) * Number(limit);
    const [reviews, total] = await Promise.all([
      Review.find(query).populate("student", "name avatar").sort("-createdAt").skip(skip).limit(Number(limit)),
      Review.countDocuments(query),
    ]);
    res.json({ success: true, reviews, total, pages: Math.ceil(total / Number(limit)) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateReview = async (req, res) => {
  try {
    const review = await Review.findOne({ _id: req.params.id, student: req.user._id });
    if (!review) return res.status(404).json({ success: false, message: "Review not found." });
    Object.assign(review, req.body);
    await review.save();
    res.json({ success: true, review });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteReview = async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) return res.status(404).json({ success: false, message: "Review not found." });
    if (review.student.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }
    await review.deleteOne();
    res.json({ success: true, message: "Review deleted." });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.replyToReview = async (req, res) => {
  try {
    const review = await Review.findById(req.params.id).populate("course");
    if (!review) return res.status(404).json({ success: false, message: "Review not found." });
    if (review.course.instructor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "Only course instructor can reply." });
    }
    review.instructorReply = { content: req.body.content, repliedAt: new Date() };
    await review.save();
    res.json({ success: true, review });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// LESSON CONTROLLER
// ═══════════════════════════════════════════════════════════════════════════════
exports.createLesson = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId);
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });
    if (course.instructor.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }

    const lesson = await Lesson.create({ ...req.body, course: course._id });

    // Add lesson to curriculum section
    const sectionIdx = course.curriculum.findIndex(s => s.sectionTitle === req.body.section);
    if (sectionIdx >= 0) {
      course.curriculum[sectionIdx].lessons.push(lesson._id);
    }
    course.totalLessons += 1;
    await course.save();

    res.status(201).json({ success: true, lesson });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getLesson = async (req, res) => {
  try {
    const lesson = await Lesson.findById(req.params.id);
    if (!lesson) return res.status(404).json({ success: false, message: "Lesson not found." });

    // Check access: preview lessons are free, others need enrollment
    if (!lesson.isPreview && req.user) {
      const enrollment = await Enrollment.findOne({ student: req.user._id, course: lesson.course });
      if (!enrollment) return res.status(403).json({ success: false, message: "Enroll to access this lesson." });
    }

    res.json({ success: true, lesson });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateLesson = async (req, res) => {
  try {
    const lesson = await Lesson.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!lesson) return res.status(404).json({ success: false, message: "Lesson not found." });
    res.json({ success: true, lesson });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteLesson = async (req, res) => {
  try {
    const lesson = await Lesson.findByIdAndDelete(req.params.id);
    if (!lesson) return res.status(404).json({ success: false, message: "Lesson not found." });
    await Course.findByIdAndUpdate(lesson.course, { $inc: { totalLessons: -1 } });
    res.json({ success: true, message: "Lesson deleted." });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// USER CONTROLLER
// ═══════════════════════════════════════════════════════════════════════════════
exports.updateProfile = async (req, res) => {
  try {
    const allowedFields = ["name", "bio", "headline", "website", "socialLinks", "expertise"];
    const updates = {};
    allowedFields.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });
    const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true });
    res.json({ success: true, user: user.toPublicProfile() });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getPublicProfile = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select("name avatar bio headline expertise totalStudents totalCourses averageRating totalReviews socialLinks website");
    if (!user) return res.status(404).json({ success: false, message: "User not found." });

    const courses = await Course.find({ instructor: user._id, status: "published" })
      .select("title thumbnail slug price averageRating enrollmentCount level").limit(6);

    res.json({ success: true, user, courses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.toggleWishlist = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    const courseId = req.params.courseId;
    const isWishlisted = user.wishlist.includes(courseId);

    if (isWishlisted) {
      user.wishlist.pull(courseId);
    } else {
      user.wishlist.push(courseId);
    }
    await user.save();

    res.json({ success: true, message: isWishlisted ? "Removed from wishlist" : "Added to wishlist", isWishlisted: !isWishlisted });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// CATEGORY CONTROLLER
// ═══════════════════════════════════════════════════════════════════════════════
exports.getCategories = async (req, res) => {
  try {
    const categories = await Category.find({ isActive: true, parent: null }).sort("order name");
    res.json({ success: true, categories });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createCategory = async (req, res) => {
  try {
    const { name, description, icon, image, parent, order } = req.body;
    const slug = name.toLowerCase().replace(/\s+/g, "-");
    const category = await Category.create({ name, slug, description, icon, image, parent, order });
    res.status(201).json({ success: true, category });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN CONTROLLER
// ═══════════════════════════════════════════════════════════════════════════════
exports.getDashboardStats = async (req, res) => {
  try {
    const [
      totalUsers, totalCourses, totalEnrollments,
      totalInstructors, pendingCourses, pendingInstructors,
    ] = await Promise.all([
      User.countDocuments({ role: "student" }),
      Course.countDocuments({ status: "published" }),
      Enrollment.countDocuments(),
      User.countDocuments({ role: "instructor", isInstructorApproved: true }),
      Course.countDocuments({ status: "pending" }),
      User.countDocuments({ role: "instructor", isInstructorApproved: false }),
    ]);

    // Revenue
    const revenueData = await Enrollment.aggregate([
      { $group: { _id: null, total: { $sum: "$amountPaid" } } },
    ]);
    const totalRevenue = revenueData[0]?.total || 0;

    // Recent enrollments (last 30 days)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentEnrollments = await Enrollment.countDocuments({ createdAt: { $gte: thirtyDaysAgo } });

    res.json({
      success: true,
      stats: {
        totalUsers, totalCourses, totalEnrollments, totalInstructors,
        pendingCourses, pendingInstructors, totalRevenue, recentEnrollments,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.approveCourse = async (req, res) => {
  try {
    const { action, reason } = req.body; // action: "approve" | "reject"
    const course = await Course.findByIdAndUpdate(
      req.params.id,
      { status: action === "approve" ? "published" : "rejected" },
      { new: true }
    ).populate("instructor", "name email");

    if (!course) return res.status(404).json({ success: false, message: "Course not found." });

    const { sendEmail } = require("../utils/email.util");
    await sendEmail({
      to: course.instructor.email,
      subject: `Your course has been ${action === "approve" ? "approved" : "rejected"}`,
      html: `<h2>Course ${action === "approve" ? "Approved! 🎉" : "Rejected"}</h2>
             <p>Course: "${course.title}"</p>
             ${reason ? `<p>Reason: ${reason}</p>` : ""}`,
    });

    res.json({ success: true, message: `Course ${action}d successfully.`, course });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.approveInstructor = async (req, res) => {
  try {
    const { action } = req.body;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { isInstructorApproved: action === "approve", role: action === "approve" ? "instructor" : "student" },
      { new: true }
    );
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    res.json({ success: true, message: `Instructor ${action}d.`, user: user.toPublicProfile() });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getAllUsers = async (req, res) => {
  try {
    const { role, page = 1, limit = 20, search } = req.query;
    const query = {};
    if (role)   query.role = role;
    if (search) query.$or = [{ name: { $regex: search, $options: "i" } }, { email: { $regex: search, $options: "i" } }];

    const skip = (Number(page) - 1) * Number(limit);
    const [users, total] = await Promise.all([
      User.find(query).select("-password").sort("-createdAt").skip(skip).limit(Number(limit)),
      User.countDocuments(query),
    ]);

    res.json({ success: true, users, total, pages: Math.ceil(total / Number(limit)) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.toggleUserStatus = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    user.isActive = !user.isActive;
    await user.save({ validateBeforeSave: false });
    res.json({ success: true, message: `User ${user.isActive ? "activated" : "deactivated"}.` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
