const mongoose = require("mongoose");

// ─────────────────────────────────────────────────────────────────────────────
// LESSON MODEL
// ─────────────────────────────────────────────────────────────────────────────
const lessonSchema = new mongoose.Schema(
  {
    title:    { type: String, required: true, trim: true },
    course:   { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    section:  { type: String, required: true },
    order:    { type: Number, default: 0 },
    type:     { type: String, enum: ["video", "article", "quiz", "assignment"], default: "video" },
    content:  { type: String }, // article text or quiz JSON
    video: {
      public_id: String,
      url:       String,
      duration:  Number, // seconds
    },
    resources: [
      {
        title: String,
        url:   String,
        type:  { type: String, enum: ["pdf", "zip", "link", "code"] },
      },
    ],
    isPreview:   { type: Boolean, default: false },
    isPublished: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// ─────────────────────────────────────────────────────────────────────────────
// ENROLLMENT MODEL
// ─────────────────────────────────────────────────────────────────────────────
const enrollmentSchema = new mongoose.Schema(
  {
    student:  { type: mongoose.Schema.Types.ObjectId, ref: "User",   required: true },
    course:   { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    enrolledAt: { type: Date, default: Date.now },
    expiresAt:  Date, // null = lifetime access

    // Payment
    amountPaid:    { type: Number, default: 0 },
    paymentMethod: { type: String, enum: ["free", "razorpay", "coupon", "admin"], default: "free" },
    transactionId: String,
    invoiceUrl:    String,

    // Progress
    completedLessons: [{ type: mongoose.Schema.Types.ObjectId, ref: "Lesson" }],
    progressPercent:  { type: Number, default: 0, min: 0, max: 100 },
    lastAccessedAt:   Date,
    lastLesson: { type: mongoose.Schema.Types.ObjectId, ref: "Lesson" },

    // Certificate
    isCertificateIssued: { type: Boolean, default: false },
    certificateId:       String,
    certificateIssuedAt: Date,

    status: { type: String, enum: ["active", "completed", "expired", "refunded"], default: "active" },
  },
  { timestamps: true }
);
enrollmentSchema.index({ student: 1, course: 1 }, { unique: true });

// ─────────────────────────────────────────────────────────────────────────────
// BOOKING MODEL  (Calendar Sessions)
// ─────────────────────────────────────────────────────────────────────────────
const bookingSchema = new mongoose.Schema(
  {
    student:    { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    course:     { type: mongoose.Schema.Types.ObjectId, ref: "Course" }, // optional context

    // Session Details
    title:       { type: String, default: "1:1 Mentorship Session" },
    description: String,
    date:        { type: Date, required: true },
    startTime:   { type: String, required: true }, // "14:00"
    endTime:     { type: String, required: true }, // "15:00"
    duration:    { type: Number, default: 60 }, // minutes
    timezone:    { type: String, default: "Asia/Kolkata" },

    // Meeting
    meetingLink: String,  // Google Meet / Zoom auto-generated
    meetingId:   String,
    meetingPlatform: { type: String, enum: ["google_meet", "zoom", "teams", "custom"], default: "google_meet" },

    // Payment
    amount:        { type: Number, default: 0 },
    currency:      { type: String, default: "INR" },
    paymentStatus: { type: String, enum: ["pending", "paid", "refunded", "free"], default: "free" },
    transactionId: String,

    // Status
    status: {
      type: String,
      enum: ["pending", "confirmed", "cancelled", "completed", "no_show"],
      default: "pending",
    },
    cancelledBy:     { type: String, enum: ["student", "instructor", "admin"] },
    cancellationNote: String,
    cancelledAt:      Date,

    // Notes
    studentNotes:    String,
    instructorNotes: String,
    sessionNotes:    String, // after session
    isRecorded:      { type: Boolean, default: false },
    recordingUrl:    String,

    // Reminders
    reminders: [
      {
        type:    { type: String, enum: ["24h", "1h", "15min"] },
        sentAt:  Date,
        channel: { type: String, enum: ["email", "sms"] },
      },
    ],
  },
  { timestamps: true }
);

// ─────────────────────────────────────────────────────────────────────────────
// REVIEW MODEL
// ─────────────────────────────────────────────────────────────────────────────
const reviewSchema = new mongoose.Schema(
  {
    student:   { type: mongoose.Schema.Types.ObjectId, ref: "User",   required: true },
    course:    { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    rating:    { type: Number, required: true, min: 1, max: 5 },
    title:     { type: String, maxlength: 200 },
    content:   { type: String, required: true, maxlength: 2000 },
    likes:     [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    isApproved: { type: Boolean, default: true },
    instructorReply: {
      content:   String,
      repliedAt: Date,
    },
  },
  { timestamps: true }
);
reviewSchema.index({ student: 1, course: 1 }, { unique: true });

// ─────────────────────────────────────────────────────────────────────────────
// CATEGORY MODEL
// ─────────────────────────────────────────────────────────────────────────────
const categorySchema = new mongoose.Schema(
  {
    name:        { type: String, required: true, unique: true, trim: true },
    slug:        { type: String, unique: true },
    description: String,
    icon:        String,
    image:       String,
    parent:      { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },
    isActive:    { type: Boolean, default: true },
    order:       { type: Number, default: 0 },
    courseCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = {
  Lesson:     mongoose.model("Lesson",     lessonSchema),
  Enrollment: mongoose.model("Enrollment", enrollmentSchema),
  Booking:    mongoose.model("Booking",    bookingSchema),
  Review:     mongoose.model("Review",     reviewSchema),
  Category:   mongoose.model("Category",   categorySchema),
};
