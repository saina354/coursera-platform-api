const ActivityLog = require("../models/ActivityLog.model");

/**
 * Log a user activity
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} params.type - ActivityLog type enum
 * @param {string} params.title
 * @param {string} [params.description]
 * @param {Object} [params.metadata]
 * @param {Object} [params.req] - Express request (for IP/UA)
 */
const logActivity = async ({ userId, type, title, description, metadata = {}, req }) => {
  try {
    await ActivityLog.create({
      user:        userId,
      type,
      title,
      description,
      metadata,
      ip:        req?.ip || req?.headers?.["x-forwarded-for"] || "unknown",
      userAgent: req?.headers?.["user-agent"] || "unknown",
    });
  } catch (err) {
    // Never crash app due to logging failure
    console.error("Activity log error:", err.message);
  }
};

module.exports = { logActivity };
