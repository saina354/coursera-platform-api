const { Enrollment } = require("../models/index");
const Course = require("../models/Course.model");
const User   = require("../models/User.model");
const { v4: uuidv4 } = require("uuid");
const { sendEmail } = require("../utils/email.util");

// ─── Enroll in Course ─────────────────────────────────────────────────────────
exports.enrollCourse = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId);
    if (!course || course.status !== "published") {
      return res.status(404).json({ success: false, message: "Course not found." });
    }

    // Check already enrolled
    const existing = await Enrollment.findOne({ student: req.user._id, course: course._id });
    if (existing) return res.status(400).json({ success: false, message: "Already enrolled in this course." });

    const enrollment = await Enrollment.create({
      student:       req.user._id,
      course:        course._id,
      amountPaid:    course.isFree ? 0 : course.discountPrice || course.price,
      paymentMethod: course.isFree ? "free" : "razorpay",
    });

    // Update course + instructor stats
    await Promise.all([
      Course.findByIdAndUpdate(course._id, { $inc: { enrollmentCount: 1, totalRevenue: enrollment.amountPaid } }),
      User.findByIdAndUpdate(course.instructor, { $inc: { totalStudents: 1, totalRevenue: enrollment.amountPaid } }),
      User.findByIdAndUpdate(req.user._id, { $addToSet: { enrolledCourses: course._id } }),
    ]);

    // Welcome email
    await sendEmail({
      to: req.user.email,
      subject: `Welcome to ${course.title}! 🎉`,
      html: `<h2>You're enrolled in "${course.title}"!</h2>
             <p>Start learning now and earn your certificate upon completion.</p>`,
    });

    res.status(201).json({ success: true, message: "Enrolled successfully!", enrollment });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get My Enrollments ────────────────────────────────────────────────────────
exports.getMyEnrollments = async (req, res) => {
  try {
    const { status } = req.query;
    const query = { student: req.user._id };
    if (status) query.status = status;

    const enrollments = await Enrollment.find(query)
      .populate({
        path: "course",
        select: "title thumbnail slug duration totalLessons instructor level",
        populate: { path: "instructor", select: "name avatar" },
      })
      .sort("-enrolledAt");

    res.json({ success: true, count: enrollments.length, enrollments });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Update Lesson Progress ───────────────────────────────────────────────────
exports.updateProgress = async (req, res) => {
  try {
    const { lessonId } = req.body;
    const enrollment = await Enrollment.findOne({
      student: req.user._id,
      course:  req.params.courseId,
    });
    if (!enrollment) return res.status(404).json({ success: false, message: "Not enrolled in this course." });

    // Add lesson if not already completed
    if (!enrollment.completedLessons.includes(lessonId)) {
      enrollment.completedLessons.push(lessonId);
    }

    // Calculate progress
    const course = await Course.findById(req.params.courseId);
    enrollment.progressPercent = Math.round((enrollment.completedLessons.length / course.totalLessons) * 100);
    enrollment.lastAccessedAt  = new Date();
    enrollment.lastLesson      = lessonId;

    // Auto-complete if threshold reached
    if (enrollment.progressPercent >= course.completionThreshold) {
      enrollment.status = "completed";
      if (!enrollment.isCertificateIssued && course.hasCertificate) {
        enrollment.isCertificateIssued  = true;
        enrollment.certificateId        = `CERT-${uuidv4().substring(0, 8).toUpperCase()}`;
        enrollment.certificateIssuedAt  = new Date();

        // Update user certificates
        await User.findByIdAndUpdate(req.user._id, {
          $push: {
            certificates: {
              course:        course._id,
              certificateId: enrollment.certificateId,
              issuedAt:      new Date(),
            },
          },
        });

        // Send certificate email
        await sendEmail({
          to: req.user.email,
          subject: `Congratulations! Certificate Earned - ${course.title}`,
          html: `<h2>🎓 Certificate of Completion</h2>
                 <p>You've successfully completed "${course.title}"!</p>
                 <p>Certificate ID: <strong>${enrollment.certificateId}</strong></p>`,
        });
      }
    }

    await enrollment.save();
    res.json({
      success: true,
      message: "Progress updated.",
      progressPercent: enrollment.progressPercent,
      status: enrollment.status,
      certificateId: enrollment.certificateId || null,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get Course Progress ──────────────────────────────────────────────────────
exports.getCourseProgress = async (req, res) => {
  try {
    const enrollment = await Enrollment.findOne({
      student: req.user._id,
      course:  req.params.courseId,
    }).populate("completedLessons", "_id title");

    if (!enrollment) return res.status(404).json({ success: false, message: "Not enrolled." });
    res.json({ success: true, enrollment });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get Certificate ──────────────────────────────────────────────────────────
exports.getCertificate = async (req, res) => {
  try {
    const enrollment = await Enrollment.findOne({
      student:              req.user._id,
      course:               req.params.courseId,
      isCertificateIssued:  true,
    }).populate("course", "title").populate("student", "name");

    if (!enrollment) return res.status(404).json({ success: false, message: "Certificate not found." });

    res.json({
      success: true,
      certificate: {
        id:          enrollment.certificateId,
        studentName: enrollment.student.name,
        courseName:  enrollment.course.title,
        issuedAt:    enrollment.certificateIssuedAt,
        verifyUrl:   `${process.env.FRONTEND_URL}/verify/${enrollment.certificateId}`,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Verify Certificate (Public) ──────────────────────────────────────────────
exports.verifyCertificate = async (req, res) => {
  try {
    const enrollment = await Enrollment.findOne({ certificateId: req.params.certId })
      .populate("student", "name")
      .populate("course", "title instructor")
      .populate({ path: "course", populate: { path: "instructor", select: "name" } });

    if (!enrollment) return res.status(404).json({ success: false, message: "Certificate not found or invalid." });

    res.json({
      success: true,
      valid: true,
      certificate: {
        id:           enrollment.certificateId,
        studentName:  enrollment.student.name,
        courseName:   enrollment.course.title,
        instructorName: enrollment.course.instructor.name,
        issuedAt:     enrollment.certificateIssuedAt,
        completedAt:  enrollment.updatedAt,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
