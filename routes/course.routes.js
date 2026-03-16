const express = require("express");
const router  = express.Router();
const ctrl    = require("../controllers/course.controller");
const { protect, authorize, optionalAuth } = require("../middleware/auth.middleware");

// Public
router.get("/",            optionalAuth, ctrl.getAllCourses);
router.get("/:slug",       optionalAuth, ctrl.getCourse);

// Instructor
router.post("/",                    protect, authorize("instructor","admin"), ctrl.createCourse);
router.get( "/my/courses",          protect, authorize("instructor","admin"), ctrl.getMyCourses);
router.put( "/:id",                 protect, authorize("instructor","admin"), ctrl.updateCourse);
router.delete("/:id",               protect, authorize("instructor","admin"), ctrl.deleteCourse);
router.put( "/:id/publish",         protect, authorize("instructor","admin"), ctrl.publishCourse);
router.post("/:id/sections",        protect, authorize("instructor","admin"), ctrl.addCurriculumSection);
router.get( "/:id/stats",           protect, authorize("instructor","admin"), ctrl.getCourseStats);

// Admin
router.put("/:id/featured", protect, authorize("admin"), ctrl.toggleFeatured);

module.exports = router;
