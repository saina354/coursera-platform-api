const Course = require("../models/Course.model");
const User = require("../models/User.model");
const { Enrollment, Review } = require("../models/index");

// ─── Create Course ────────────────────────────────────────────────────────────
exports.createCourse = async (req, res) => {
  try {
    const courseData = { ...req.body, instructor: req.user._id };
    const course = await Course.create(courseData);

    await User.findByIdAndUpdate(req.user._id, { $inc: { totalCourses: 1 } });

    res.status(201).json({ success: true, message: "Course created successfully.", course });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get All Courses (Public + Filters + Pagination) ──────────────────────────
exports.getAllCourses = async (req, res) => {
  try {
    const {
      page = 1, limit = 12,
      category, level, language, minPrice, maxPrice,
      search, sort = "-createdAt",
      isFree, isFeatured, instructor,
    } = req.query;

    const query = { status: "published" };

    if (search) {
      query.$or = [
        { title:       { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
        { tags:        { $in: [new RegExp(search, "i")] } },
      ];
    }
    if (category)   query.category = category;
    if (level)      query.level = level;
    if (language)   query.language = language;
    if (isFree === "true") query.isFree = true;
    if (isFeatured === "true") query.isFeatured = true;
    if (instructor) query.instructor = instructor;
    if (minPrice || maxPrice) {
      query.price = {};
      if (minPrice) query.price.$gte = Number(minPrice);
      if (maxPrice) query.price.$lte = Number(maxPrice);
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [courses, total] = await Promise.all([
      Course.find(query)
        .populate("instructor", "name avatar headline averageRating totalStudents")
        .populate("category", "name slug")
        .sort(sort)
        .skip(skip)
        .limit(Number(limit))
        .select("-curriculum"),
      Course.countDocuments(query),
    ]);

    res.json({
      success: true,
      courses,
      pagination: {
        total, page: Number(page),
        pages: Math.ceil(total / Number(limit)),
        limit: Number(limit),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get Single Course ────────────────────────────────────────────────────────
exports.getCourse = async (req, res) => {
  try {
    const course = await Course.findOne({ slug: req.params.slug, status: "published" })
      .populate("instructor", "name avatar bio headline averageRating totalStudents totalCourses socialLinks")
      .populate("category", "name slug")
      .populate({
        path: "curriculum.lessons",
        select: "title type duration isPreview order",
      });

    if (!course) return res.status(404).json({ success: false, message: "Course not found." });

    // Check if user is enrolled
    let isEnrolled = false;
    let enrollment = null;
    if (req.user) {
      enrollment = await Enrollment.findOne({ student: req.user._id, course: course._id });
      isEnrolled = !!enrollment;
    }

    // Fetch reviews
    const reviews = await Review.find({ course: course._id, isApproved: true })
      .populate("student", "name avatar")
      .sort("-createdAt")
      .limit(10);

    res.json({ success: true, course, isEnrolled, enrollment, reviews });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Update Course ────────────────────────────────────────────────────────────
exports.updateCourse = async (req, res) => {
  try {
    let course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });

    if (course.instructor.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Not authorized to update this course." });
    }

    course = await Course.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    res.json({ success: true, message: "Course updated.", course });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Delete Course ────────────────────────────────────────────────────────────
exports.deleteCourse = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });

    if (course.instructor.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }

    await course.deleteOne();
    res.json({ success: true, message: "Course deleted successfully." });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Publish Course ───────────────────────────────────────────────────────────
exports.publishCourse = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });
    if (course.instructor.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }

    course.status = "pending"; // Goes to admin for approval
    course.publishedAt = new Date();
    await course.save();

    res.json({ success: true, message: "Course submitted for review. Admin will approve shortly." });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get Instructor's Courses ──────────────────────────────────────────────────
exports.getMyCourses = async (req, res) => {
  try {
    const courses = await Course.find({ instructor: req.user._id })
      .populate("category", "name")
      .sort("-createdAt");
    res.json({ success: true, count: courses.length, courses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Add Section & Lesson to Curriculum ──────────────────────────────────────
exports.addCurriculumSection = async (req, res) => {
  try {
    const { sectionTitle, sectionOrder } = req.body;
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });

    course.curriculum.push({ sectionTitle, sectionOrder: sectionOrder || course.curriculum.length + 1, lessons: [] });
    await course.save();

    res.json({ success: true, message: "Section added.", curriculum: course.curriculum });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Featured / Bestseller (Admin) ────────────────────────────────────────────
exports.toggleFeatured = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });
    course.isFeatured = !course.isFeatured;
    await course.save();
    res.json({ success: true, message: `Course ${course.isFeatured ? "featured" : "unfeatured"}.` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get Course Stats (Instructor Dashboard) ──────────────────────────────────
exports.getCourseStats = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });
    if (course.instructor.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }

    const enrollments = await Enrollment.find({ course: course._id });
    const completedCount = enrollments.filter(e => e.status === "completed").length;
    const avgProgress = enrollments.reduce((acc, e) => acc + e.progressPercent, 0) / (enrollments.length || 1);

    res.json({
      success: true,
      stats: {
        totalEnrollments: enrollments.length,
        completedStudents: completedCount,
        averageProgress: Math.round(avgProgress),
        totalRevenue: course.totalRevenue,
        averageRating: course.averageRating,
        totalReviews: course.totalReviews,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
