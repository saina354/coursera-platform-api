// ─── enrollment.routes.js ─────────────────────────────────────────────────────
const express = require("express");
const enrollRouter = express.Router();
const enroll = require("../controllers/enrollment.controller");
const { protect } = require("../middleware/auth.middleware");

enrollRouter.post("/:courseId",           protect, enroll.enrollCourse);
enrollRouter.get( "/my",                  protect, enroll.getMyEnrollments);
enrollRouter.put( "/:courseId/progress",  protect, enroll.updateProgress);
enrollRouter.get( "/:courseId/progress",  protect, enroll.getCourseProgress);
enrollRouter.get( "/:courseId/certificate", protect, enroll.getCertificate);
enrollRouter.get( "/verify/:certId",      enroll.verifyCertificate);

module.exports = { enrollRouter };

// ─── lesson.routes.js ─────────────────────────────────────────────────────────
const lessonRouter = express.Router();
const other = require("../controllers/other.controller");
const { protect: p2, authorize, optionalAuth } = require("../middleware/auth.middleware");

lessonRouter.post("/:courseId",   p2, authorize("instructor","admin"), other.createLesson);
lessonRouter.get( "/:id",         optionalAuth, other.getLesson);
lessonRouter.put( "/:id",         p2, authorize("instructor","admin"), other.updateLesson);
lessonRouter.delete("/:id",       p2, authorize("instructor","admin"), other.deleteLesson);

module.exports.lessonRouter = lessonRouter;

// ─── user.routes.js ──────────────────────────────────────────────────────────
const userRouter = express.Router();
const { protect: p3 } = require("../middleware/auth.middleware");

userRouter.put( "/profile",             p3, other.updateProfile);
userRouter.get( "/:id",                 other.getPublicProfile);
userRouter.put( "/wishlist/:courseId",  p3, other.toggleWishlist);

module.exports.userRouter = userRouter;

// ─── review.routes.js ─────────────────────────────────────────────────────────
const reviewRouter = express.Router();
const { protect: p4 } = require("../middleware/auth.middleware");

reviewRouter.post("/:courseId",   p4, other.createReview);
reviewRouter.get( "/:courseId",   other.getCourseReviews);
reviewRouter.put( "/:id",         p4, other.updateReview);
reviewRouter.delete("/:id",       p4, other.deleteReview);
reviewRouter.post("/:id/reply",   p4, other.replyToReview);

module.exports.reviewRouter = reviewRouter;

// ─── category.routes.js ───────────────────────────────────────────────────────
const categoryRouter = express.Router();
const { protect: p5, authorize: auth5 } = require("../middleware/auth.middleware");

categoryRouter.get( "/",    other.getCategories);
categoryRouter.post("/",    p5, auth5("admin"), other.createCategory);

module.exports.categoryRouter = categoryRouter;

// ─── admin.routes.js ──────────────────────────────────────────────────────────
const adminRouter = express.Router();
const { protect: p6, authorize: auth6 } = require("../middleware/auth.middleware");

adminRouter.use(p6, auth6("admin"));
adminRouter.get( "/stats",                    other.getDashboardStats);
adminRouter.get( "/users",                    other.getAllUsers);
adminRouter.put( "/users/:id/status",         other.toggleUserStatus);
adminRouter.put( "/courses/:id/approve",      other.approveCourse);
adminRouter.put( "/instructors/:id/approve",  other.approveInstructor);

module.exports.adminRouter = adminRouter;
