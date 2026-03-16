// scripts/seed.js
// Run: node scripts/seed.js
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt   = require("bcryptjs");
const User     = require("../models/User.model");
const { Category } = require("../models/index");

const categories = [
  { name: "Web Development",      icon: "💻", order: 1 },
  { name: "Data Science",         icon: "📊", order: 2 },
  { name: "Mobile Development",   icon: "📱", order: 3 },
  { name: "Cloud Computing",      icon: "☁️",  order: 4 },
  { name: "Cybersecurity",        icon: "🔒", order: 5 },
  { name: "AI & Machine Learning",icon: "🤖", order: 6 },
  { name: "Design",               icon: "🎨", order: 7 },
  { name: "Business",             icon: "💼", order: 8 },
];

async function seed() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("✅ Connected to MongoDB");

    // Create Admin
    const existingAdmin = await User.findOne({ email: "admin@courseraclone.com" });
    if (!existingAdmin) {
      await User.create({
        name:            "Super Admin",
        email:           "admin@courseraclone.com",
        password:        "Admin@123456",
        role:            "admin",
        isEmailVerified: true,
        isActive:        true,
      });
      console.log("✅ Admin created → admin@courseraclone.com / Admin@123456");
    } else {
      console.log("ℹ️  Admin already exists");
    }

    // Create Categories
    for (const cat of categories) {
      const slug = cat.name.toLowerCase().replace(/\s+/g, "-").replace(/&/g, "and");
      await Category.findOneAndUpdate(
        { name: cat.name },
        { ...cat, slug },
        { upsert: true, new: true }
      );
    }
    console.log(`✅ ${categories.length} categories seeded`);

    // Create Sample Instructor
    const existingInstructor = await User.findOne({ email: "instructor@courseraclone.com" });
    if (!existingInstructor) {
      await User.create({
        name:                 "Demo Instructor",
        email:                "instructor@courseraclone.com",
        password:             "Instructor@123",
        role:                 "instructor",
        isEmailVerified:      true,
        isInstructorApproved: true,
        isActive:             true,
        bio:                  "Experienced software developer and educator.",
        headline:             "Senior Full Stack Developer",
        expertise:            ["JavaScript", "React", "Node.js"],
        sessionPrice:         500,
        sessionDuration:      60,
        availability: [
          { day: "Monday",    slots: [{ startTime: "09:00", endTime: "10:00" }, { startTime: "11:00", endTime: "12:00" }] },
          { day: "Wednesday", slots: [{ startTime: "14:00", endTime: "15:00" }, { startTime: "16:00", endTime: "17:00" }] },
          { day: "Friday",    slots: [{ startTime: "10:00", endTime: "11:00" }, { startTime: "15:00", endTime: "16:00" }] },
        ],
      });
      console.log("✅ Sample instructor created → instructor@courseraclone.com / Instructor@123");
    }

    // Create Sample Student
    const existingStudent = await User.findOne({ email: "student@courseraclone.com" });
    if (!existingStudent) {
      await User.create({
        name:            "Demo Student",
        email:           "student@courseraclone.com",
        password:        "Student@123",
        role:            "student",
        isEmailVerified: true,
        isActive:        true,
      });
      console.log("✅ Sample student created → student@courseraclone.com / Student@123");
    }

    console.log("\n🎉 Seeding complete!");
    console.log("─────────────────────────────────────────");
    console.log("Admin      → admin@courseraclone.com       / Admin@123456");
    console.log("Instructor → instructor@courseraclone.com  / Instructor@123");
    console.log("Student    → student@courseraclone.com     / Student@123");
    console.log("─────────────────────────────────────────");
    process.exit(0);
  } catch (err) {
    console.error("❌ Seed error:", err.message);
    process.exit(1);
  }
}

seed();
