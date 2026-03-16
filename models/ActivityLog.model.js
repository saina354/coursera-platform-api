const mongoose = require("mongoose");

const activityLogSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: [
        // Auth
        "LOGIN", "LOGOUT", "REGISTER", "PASSWORD_CHANGED",
        // Courses
        "COURSE_ENROLLED", "COURSE_COMPLETED", "LESSON_COMPLETED",
        "COURSE_CREATED", "COURSE_UPDATED", "COURSE_PUBLISHED",
        // Bookings
        "BOOKING_CREATED", "BOOKING_CONFIRMED", "BOOKING_CANCELLED",
        "BOOKING_COMPLETED", "SESSION_JOINED",
        // Profile
        "PROFILE_UPDATED", "AVATAR_UPDATED",
        // Reviews
        "REVIEW_GIVEN", "REVIEW_UPDATED",
        // Certificates
        "CERTIFICATE_EARNED",
        // Wishlist
        "WISHLIST_ADDED", "WISHLIST_REMOVED",
        // Admin Actions
        "ADMIN_COURSE_APPROVED", "ADMIN_COURSE_REJECTED",
        "ADMIN_USER_DEACTIVATED", "ADMIN_USER_ACTIVATED",
        "ADMIN_INSTRUCTOR_APPROVED", "ADMIN_BOOKING_CANCELLED",
      ],
      required: true,
    },
    title:       { type: String, required: true },
    description: { type: String },
    metadata: {
      courseId:    { type: mongoose.Schema.Types.ObjectId, ref: "Course" },
      bookingId:   { type: mongoose.Schema.Types.ObjectId, ref: "Booking" },
      userId:      { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      lessonId:    { type: mongoose.Schema.Types.ObjectId, ref: "Lesson" },
      extra:       mongoose.Schema.Types.Mixed,
    },
    ip:        String,
    userAgent: String,
  },
  { timestamps: true }
);

// Auto-expire logs older than 6 months
activityLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 15552000 });
activityLogSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model("ActivityLog", activityLogSchema);
