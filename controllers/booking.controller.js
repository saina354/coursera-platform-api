const { Booking } = require("../models/index");
const User = require("../models/User.model");
const { sendEmail } = require("../utils/email.util");
const { v4: uuidv4 } = require("uuid");

// ─── Get Instructor Availability ──────────────────────────────────────────────
exports.getInstructorAvailability = async (req, res) => {
  try {
    const instructor = await User.findById(req.params.instructorId).select(
      "name avatar headline availability sessionPrice sessionDuration"
    );
    if (!instructor || instructor.role !== "instructor") {
      return res.status(404).json({ success: false, message: "Instructor not found." });
    }

    // Get already booked slots for a specific date range
    const { startDate, endDate } = req.query;
    const bookedSlots = await Booking.find({
      instructor: req.params.instructorId,
      status: { $in: ["pending", "confirmed"] },
      date: {
        $gte: new Date(startDate || Date.now()),
        $lte: new Date(endDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
      },
    }).select("date startTime endTime status");

    res.json({
      success: true,
      instructor: {
        _id:             instructor._id,
        name:            instructor.name,
        avatar:          instructor.avatar,
        headline:        instructor.headline,
        sessionPrice:    instructor.sessionPrice,
        sessionDuration: instructor.sessionDuration,
        availability:    instructor.availability,
      },
      bookedSlots,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Update My Availability (Instructor) ─────────────────────────────────────
exports.updateAvailability = async (req, res) => {
  try {
    const { availability, sessionPrice, sessionDuration } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { availability, sessionPrice, sessionDuration },
      { new: true }
    ).select("availability sessionPrice sessionDuration");

    res.json({ success: true, message: "Availability updated.", user });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Book a Session ────────────────────────────────────────────────────────────
exports.createBooking = async (req, res) => {
  try {
    const { instructorId, date, startTime, endTime, title, description, courseId, studentNotes } = req.body;

    // Check instructor exists
    const instructor = await User.findById(instructorId);
    if (!instructor || instructor.role !== "instructor") {
      return res.status(404).json({ success: false, message: "Instructor not found." });
    }

    // Check slot conflict
    const conflict = await Booking.findOne({
      instructor: instructorId,
      date: new Date(date),
      startTime,
      status: { $in: ["pending", "confirmed"] },
    });
    if (conflict) {
      return res.status(409).json({ success: false, message: "This time slot is already booked. Please choose another." });
    }

    // Generate meeting link (placeholder - integrate Zoom/Google Meet API)
    const meetingId = uuidv4().substring(0, 12);
    const meetingLink = `https://meet.google.com/${meetingId}`;

    const booking = await Booking.create({
      student:    req.user._id,
      instructor: instructorId,
      course:     courseId || null,
      title:      title || `Session with ${instructor.name}`,
      description,
      date:       new Date(date),
      startTime,
      endTime,
      duration:   instructor.sessionDuration || 60,
      amount:     instructor.sessionPrice || 0,
      meetingLink,
      meetingId,
      studentNotes,
      status: instructor.sessionPrice > 0 ? "pending" : "confirmed",
      paymentStatus: instructor.sessionPrice > 0 ? "pending" : "free",
    });

    await booking.populate([
      { path: "student",    select: "name email avatar" },
      { path: "instructor", select: "name email avatar" },
    ]);

    // Send confirmation emails
    await Promise.all([
      sendEmail({
        to: req.user.email,
        subject: `Session Booked - ${booking.title}`,
        html: bookingEmailTemplate(booking, "student"),
      }),
      sendEmail({
        to: instructor.email,
        subject: `New Session Request from ${req.user.name}`,
        html: bookingEmailTemplate(booking, "instructor"),
      }),
    ]);

    res.status(201).json({ success: true, message: "Session booked successfully!", booking });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get My Bookings (Student) ─────────────────────────────────────────────────
exports.getMyBookings = async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const query = { student: req.user._id };
    if (status) query.status = status;

    const skip = (Number(page) - 1) * Number(limit);
    const [bookings, total] = await Promise.all([
      Booking.find(query)
        .populate("instructor", "name avatar headline")
        .populate("course", "title thumbnail slug")
        .sort("-date")
        .skip(skip)
        .limit(Number(limit)),
      Booking.countDocuments(query),
    ]);

    res.json({ success: true, bookings, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get My Sessions (Instructor) ─────────────────────────────────────────────
exports.getInstructorSessions = async (req, res) => {
  try {
    const { status, page = 1, limit = 10, date } = req.query;
    const query = { instructor: req.user._id };
    if (status) query.status = status;
    if (date) {
      const d = new Date(date);
      query.date = { $gte: d, $lt: new Date(d.getTime() + 86400000) };
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [sessions, total] = await Promise.all([
      Booking.find(query)
        .populate("student", "name email avatar")
        .populate("course", "title thumbnail slug")
        .sort("date")
        .skip(skip)
        .limit(Number(limit)),
      Booking.countDocuments(query),
    ]);

    // Upcoming count
    const upcomingCount = await Booking.countDocuments({
      instructor: req.user._id,
      status: "confirmed",
      date: { $gte: new Date() },
    });

    res.json({ success: true, sessions, total, upcomingCount, pages: Math.ceil(total / Number(limit)) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Get Single Booking ────────────────────────────────────────────────────────
exports.getBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate("student",    "name email avatar")
      .populate("instructor", "name email avatar headline")
      .populate("course",     "title thumbnail slug");

    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });

    // Only student, instructor, or admin can view
    const isAllowed =
      booking.student._id.toString()    === req.user._id.toString() ||
      booking.instructor._id.toString() === req.user._id.toString() ||
      req.user.role === "admin";
    if (!isAllowed) return res.status(403).json({ success: false, message: "Not authorized." });

    res.json({ success: true, booking });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Confirm Booking (Instructor) ─────────────────────────────────────────────
exports.confirmBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id).populate("student", "name email");
    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (booking.instructor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }
    if (booking.status !== "pending") {
      return res.status(400).json({ success: false, message: "Booking is not in pending state." });
    }

    booking.status = "confirmed";
    await booking.save();

    await sendEmail({
      to: booking.student.email,
      subject: "Session Confirmed! 🎉",
      html: `<h2>Your session has been confirmed!</h2>
             <p>Join here: <a href="${booking.meetingLink}">${booking.meetingLink}</a></p>
             <p>Date: ${new Date(booking.date).toDateString()} at ${booking.startTime}</p>`,
    });

    res.json({ success: true, message: "Booking confirmed.", booking });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Cancel Booking ────────────────────────────────────────────────────────────
exports.cancelBooking = async (req, res) => {
  try {
    const { reason } = req.body;
    const booking = await Booking.findById(req.params.id)
      .populate("student",    "name email")
      .populate("instructor", "name email");

    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });

    const isStudent    = booking.student._id.toString()    === req.user._id.toString();
    const isInstructor = booking.instructor._id.toString() === req.user._id.toString();
    if (!isStudent && !isInstructor && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }
    if (["completed", "cancelled"].includes(booking.status)) {
      return res.status(400).json({ success: false, message: "Cannot cancel this booking." });
    }

    booking.status            = "cancelled";
    booking.cancelledBy       = req.user.role === "admin" ? "admin" : isStudent ? "student" : "instructor";
    booking.cancellationNote  = reason;
    booking.cancelledAt       = new Date();
    await booking.save();

    // Notify both parties
    const otherParty = isStudent ? booking.instructor : booking.student;
    await sendEmail({
      to: otherParty.email,
      subject: "Session Cancelled",
      html: `<h2>Session Cancelled</h2><p>Reason: ${reason || "No reason provided"}</p>`,
    });

    res.json({ success: true, message: "Booking cancelled.", booking });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Complete Booking & Add Notes ─────────────────────────────────────────────
exports.completeBooking = async (req, res) => {
  try {
    const { sessionNotes, recordingUrl } = req.body;
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (booking.instructor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "Only instructor can mark as complete." });
    }

    booking.status       = "completed";
    booking.sessionNotes = sessionNotes;
    booking.recordingUrl = recordingUrl;
    await booking.save();

    res.json({ success: true, message: "Session marked as completed.", booking });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Calendar View - Get bookings by month ────────────────────────────────────
exports.getCalendarBookings = async (req, res) => {
  try {
    const { month, year } = req.query;
    const startDate = new Date(year, month - 1, 1);
    const endDate   = new Date(year, month, 0);

    const query = {
      $or: [{ student: req.user._id }, { instructor: req.user._id }],
      date: { $gte: startDate, $lte: endDate },
    };

    const bookings = await Booking.find(query)
      .populate("student",    "name avatar")
      .populate("instructor", "name avatar")
      .sort("date");

    // Group by date
    const calendar = {};
    bookings.forEach((b) => {
      const key = b.date.toISOString().split("T")[0];
      if (!calendar[key]) calendar[key] = [];
      calendar[key].push(b);
    });

    res.json({ success: true, calendar, bookings });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Email Template Helper ────────────────────────────────────────────────────
function bookingEmailTemplate(booking, role) {
  return `
    <div style="font-family:sans-serif;max-width:600px;margin:auto;border:1px solid #eee;border-radius:8px;overflow:hidden;">
      <div style="background:#0056D2;padding:24px;color:white;">
        <h2>Session ${role === "student" ? "Booking Confirmed" : "New Session Request"}</h2>
      </div>
      <div style="padding:24px;">
        <h3>${booking.title}</h3>
        <p><strong>Date:</strong> ${new Date(booking.date).toDateString()}</p>
        <p><strong>Time:</strong> ${booking.startTime} - ${booking.endTime}</p>
        <p><strong>Duration:</strong> ${booking.duration} minutes</p>
        <p><strong>Meeting Link:</strong> <a href="${booking.meetingLink}">${booking.meetingLink}</a></p>
        ${booking.description ? `<p><strong>Notes:</strong> ${booking.description}</p>` : ""}
        <p style="color:#666;font-size:12px;">CourseraClone Platform</p>
      </div>
    </div>
  `;
}
