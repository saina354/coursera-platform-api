const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      maxlength: [100, "Name cannot exceed 100 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, "Please enter a valid email"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters"],
      select: false,
    },
    role: {
      type: String,
      enum: ["student", "instructor", "admin"],
      default: "student",
    },
    avatar: {
      public_id: String,
      url: { type: String, default: "https://ui-avatars.com/api/?name=User&background=0D8ABC&color=fff" },
    },
    bio: { type: String, maxlength: 500 },
    headline: { type: String, maxlength: 200 }, // "Senior Web Developer at Google"
    website: String,
    socialLinks: {
      linkedin: String,
      twitter: String,
      github: String,
      youtube: String,
    },

    // ─── Instructor Specific ──────────────────────────────
    expertise: [String],
    totalStudents: { type: Number, default: 0 },
    totalCourses:  { type: Number, default: 0 },
    averageRating: { type: Number, default: 0 },
    totalReviews:  { type: Number, default: 0 },
    totalRevenue:  { type: Number, default: 0 },

    // ─── Availability for Calendar Booking ───────────────
    availability: [
      {
        day: {
          type: String,
          enum: ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],
        },
        slots: [
          {
            startTime: String, // "09:00"
            endTime:   String, // "10:00"
            isBooked:  { type: Boolean, default: false },
          },
        ],
      },
    ],
    sessionPrice: { type: Number, default: 0 }, // per session price
    sessionDuration: { type: Number, default: 60 }, // minutes

    // ─── Student Specific ─────────────────────────────────
    enrolledCourses: [{ type: mongoose.Schema.Types.ObjectId, ref: "Course" }],
    wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: "Course" }],
    completedLessons: [{ type: mongoose.Schema.Types.ObjectId, ref: "Lesson" }],
    certificates: [
      {
        course:    { type: mongoose.Schema.Types.ObjectId, ref: "Course" },
        issuedAt:  { type: Date, default: Date.now },
        certificateId: String,
      },
    ],

    // ─── Account Status ───────────────────────────────────
    isEmailVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isInstructorApproved: { type: Boolean, default: false },
    emailVerifyToken: String,
    emailVerifyExpire: Date,
    resetPasswordToken: String,
    resetPasswordExpire: Date,
    lastLogin: Date,
  },
  { timestamps: true }
);

// Hash password before saving
userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Compare password
userSchema.methods.comparePassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Get public profile (remove sensitive fields)
userSchema.methods.toPublicProfile = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.resetPasswordToken;
  delete obj.resetPasswordExpire;
  delete obj.emailVerifyToken;
  return obj;
};

module.exports = mongoose.model("User", userSchema);
