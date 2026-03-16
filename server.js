const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
require("dotenv").config();

const app = express();

// ─── Security Middleware ───────────────────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL || "*", credentials: true }));
app.use(morgan("dev"));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: { success: false, message: "Too many requests. Please try again later." },
});
app.use("/api/", limiter);

// ─── MongoDB Connection ────────────────────────────────────────────────────────
mongoose
  .connect(process.env.MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  })
  .then(() => console.log("✅ MongoDB Connected Successfully"))
  .catch((err) => {
    console.error("❌ MongoDB Connection Error:", err.message);
    process.exit(1);
  });

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use("/api/auth",        require("./routes/auth.routes"));
app.use("/api/user",        require("./routes/user.routes"));       // USER full flow
app.use("/api/admin",       require("./routes/admin.routes"));      // ADMIN full flow
app.use("/api/courses",     require("./routes/course.routes"));
app.use("/api/lessons",     require("./routes/lesson.routes"));
app.use("/api/enrollments", require("./routes/enrollment.routes"));
app.use("/api/bookings",    require("./routes/booking.routes"));
app.use("/api/reviews",     require("./routes/review.routes"));
app.use("/api/categories",  require("./routes/category.routes"));

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "🎓 Coursera Clone API is Running!",
    version: "1.0.0",
    endpoints: {
      auth:        "/api/auth        — Register, Login, JWT",
      user:        "/api/user        — Profile, Bookings, Courses, Activity (User Flow)",
      admin:       "/api/admin       — Dashboard, Users, Courses, Bookings, Activity (Admin Flow)",
      courses:     "/api/courses     — Browse, Search, CRUD",
      lessons:     "/api/lessons     — Lesson CRUD",
      enrollments: "/api/enrollments — Enroll, Progress, Certificates",
      bookings:    "/api/bookings    — Instructor Calendar Booking",
      reviews:     "/api/reviews     — Course Reviews",
      categories:  "/api/categories  — Browse Categories",
    },
  });
});

// ─── 404 Handler ──────────────────────────────────────────────────────────────
app.use("*", (req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} not found` });
});

// ─── Global Error Handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error("🔴 Error:", err.stack);
  res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || "Internal Server Error",
  });
});

// ─── Start Server ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🌍 Environment: ${process.env.NODE_ENV || "development"}`);
});

module.exports = app;
