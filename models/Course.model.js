const mongoose = require("mongoose");
const slugify = require("slugify");

const courseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Course title is required"],
      trim: true,
      maxlength: [200, "Title cannot exceed 200 characters"],
    },
    slug: { type: String, unique: true },
    subtitle: { type: String, maxlength: 300 },
    description: { type: String, required: [true, "Description is required"] },
    instructor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    subcategory: String,
    tags: [String],

    // ─── Media ────────────────────────────────────────────
    thumbnail: {
      public_id: String,
      url: { type: String, default: "https://via.placeholder.com/800x450?text=Course+Thumbnail" },
    },
    previewVideo: {
      public_id: String,
      url: String,
      duration: Number,
    },

    // ─── Pricing ──────────────────────────────────────────
    price: { type: Number, required: true, min: 0 },
    discountPrice: { type: Number, default: 0 },
    isFree: { type: Boolean, default: false },
    currency: { type: String, default: "INR" },

    // ─── Course Details ───────────────────────────────────
    level: {
      type: String,
      enum: ["Beginner", "Intermediate", "Advanced", "All Levels"],
      default: "All Levels",
    },
    language: { type: String, default: "English" },
    duration: { type: Number, default: 0 }, // total hours
    totalLessons: { type: Number, default: 0 },
    totalSections: { type: Number, default: 0 },

    // ─── What Students Learn ─────────────────────────────
    learningOutcomes: [String], // "You will learn React from scratch"
    requirements: [String],    // "Basic JavaScript knowledge"
    targetAudience: [String],

    // ─── Sections & Lessons (curriculum) ─────────────────
    curriculum: [
      {
        sectionTitle: { type: String, required: true },
        sectionOrder: Number,
        lessons: [{ type: mongoose.Schema.Types.ObjectId, ref: "Lesson" }],
      },
    ],

    // ─── Stats ────────────────────────────────────────────
    enrollmentCount: { type: Number, default: 0 },
    averageRating:   { type: Number, default: 0, min: 0, max: 5 },
    totalReviews:    { type: Number, default: 0 },
    totalRevenue:    { type: Number, default: 0 },

    // ─── Status ───────────────────────────────────────────
    status: {
      type: String,
      enum: ["draft", "pending", "published", "rejected", "archived"],
      default: "draft",
    },
    isFeatured:    { type: Boolean, default: false },
    isBestseller:  { type: Boolean, default: false },
    isNewAndNoteworthy: { type: Boolean, default: false },
    publishedAt: Date,

    // ─── Certificate ──────────────────────────────────────
    hasCertificate: { type: Boolean, default: true },
    completionThreshold: { type: Number, default: 80 }, // % lessons to complete
  },
  { timestamps: true }
);

// Auto-generate slug from title
courseSchema.pre("save", function (next) {
  if (this.isModified("title")) {
    this.slug = slugify(this.title, { lower: true, strict: true }) + "-" + Date.now();
  }
  next();
});

// Virtual: discounted price percentage
courseSchema.virtual("discountPercent").get(function () {
  if (this.discountPrice && this.price > 0) {
    return Math.round(((this.price - this.discountPrice) / this.price) * 100);
  }
  return 0;
});

courseSchema.set("toJSON", { virtuals: true });
courseSchema.set("toObject", { virtuals: true });

module.exports = mongoose.model("Course", courseSchema);
