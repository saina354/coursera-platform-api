const crypto = require("crypto");
const { v4: uuidv4 } = require("uuid");
const User = require("../models/User.model");
const { generateTokens } = require("../middleware/auth.middleware");
const { sendEmail } = require("../utils/email.util");

// ─── Register ─────────────────────────────────────────────────────────────────
exports.register = async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    // Block direct admin registration
    const assignedRole = role === "admin" ? "student" : role || "student";

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ success: false, message: "Email already registered." });
    }

    const verifyToken = uuidv4();
    const user = await User.create({
      name, email, password,
      role: assignedRole,
      emailVerifyToken: crypto.createHash("sha256").update(verifyToken).digest("hex"),
      emailVerifyExpire: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
    });

    // Send verification email
    const verifyUrl = `${process.env.FRONTEND_URL}/verify-email/${verifyToken}`;
    await sendEmail({
      to: email,
      subject: "Verify Your Email - CourseraClone",
      html: `
        <h2>Welcome to CourseraClone, ${name}! 🎓</h2>
        <p>Please verify your email to get started.</p>
        <a href="${verifyUrl}" style="background:#0056D2;color:white;padding:12px 24px;border-radius:4px;text-decoration:none;">Verify Email</a>
        <p>Link expires in 24 hours.</p>
      `,
    });

    const { accessToken, refreshToken } = generateTokens(user._id);

    res.status(201).json({
      success: true,
      message: "Registration successful! Please verify your email.",
      accessToken,
      refreshToken,
      user: user.toPublicProfile(),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Login ────────────────────────────────────────────────────────────────────
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: "Email and password are required." });
    }

    const user = await User.findOne({ email }).select("+password");
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ success: false, message: "Invalid email or password." });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: "Account deactivated. Contact support." });
    }

    user.lastLogin = new Date();
    await user.save({ validateBeforeSave: false });

    const { accessToken, refreshToken } = generateTokens(user._id);

    res.json({
      success: true,
      message: "Login successful!",
      accessToken,
      refreshToken,
      user: user.toPublicProfile(),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Refresh Token ────────────────────────────────────────────────────────────
exports.refreshToken = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(400).json({ success: false, message: "Refresh token required." });

    const jwt = require("jsonwebtoken");
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const user = await User.findById(decoded.id);
    if (!user) return res.status(401).json({ success: false, message: "Invalid refresh token." });

    const tokens = generateTokens(user._id);
    res.json({ success: true, ...tokens });
  } catch {
    res.status(401).json({ success: false, message: "Invalid or expired refresh token." });
  }
};

// ─── Get Me ───────────────────────────────────────────────────────────────────
exports.getMe = async (req, res) => {
  const user = await User.findById(req.user._id)
    .populate("enrolledCourses", "title thumbnail slug")
    .populate("wishlist", "title thumbnail slug price");
  res.json({ success: true, user: user.toPublicProfile() });
};

// ─── Verify Email ─────────────────────────────────────────────────────────────
exports.verifyEmail = async (req, res) => {
  try {
    const hashedToken = crypto.createHash("sha256").update(req.params.token).digest("hex");
    const user = await User.findOne({
      emailVerifyToken: hashedToken,
      emailVerifyExpire: { $gt: Date.now() },
    });

    if (!user) return res.status(400).json({ success: false, message: "Invalid or expired verification link." });

    user.isEmailVerified = true;
    user.emailVerifyToken = undefined;
    user.emailVerifyExpire = undefined;
    await user.save({ validateBeforeSave: false });

    res.json({ success: true, message: "Email verified successfully! You can now login." });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Forgot Password ──────────────────────────────────────────────────────────
exports.forgotPassword = async (req, res) => {
  try {
    const user = await User.findOne({ email: req.body.email });
    if (!user) return res.status(404).json({ success: false, message: "No account with that email." });

    const resetToken = uuidv4();
    user.resetPasswordToken = crypto.createHash("sha256").update(resetToken).digest("hex");
    user.resetPasswordExpire = Date.now() + 60 * 60 * 1000; // 1 hour
    await user.save({ validateBeforeSave: false });

    const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;
    await sendEmail({
      to: user.email,
      subject: "Reset Your Password - CourseraClone",
      html: `
        <h2>Password Reset Request</h2>
        <p>Click the button below to reset your password. Link expires in 1 hour.</p>
        <a href="${resetUrl}" style="background:#0056D2;color:white;padding:12px 24px;border-radius:4px;text-decoration:none;">Reset Password</a>
        <p>If you didn't request this, please ignore this email.</p>
      `,
    });

    res.json({ success: true, message: "Password reset link sent to your email." });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Reset Password ───────────────────────────────────────────────────────────
exports.resetPassword = async (req, res) => {
  try {
    const hashedToken = crypto.createHash("sha256").update(req.params.token).digest("hex");
    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpire: { $gt: Date.now() },
    });

    if (!user) return res.status(400).json({ success: false, message: "Invalid or expired reset link." });

    user.password = req.body.password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    await user.save();

    res.json({ success: true, message: "Password reset successful! Please login." });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Change Password ──────────────────────────────────────────────────────────
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id).select("+password");

    if (!(await user.comparePassword(currentPassword))) {
      return res.status(400).json({ success: false, message: "Current password is incorrect." });
    }

    user.password = newPassword;
    await user.save();
    res.json({ success: true, message: "Password changed successfully." });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Become Instructor ────────────────────────────────────────────────────────
exports.becomeInstructor = async (req, res) => {
  try {
    const { bio, headline, expertise, website } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { role: "instructor", bio, headline, expertise, website, isInstructorApproved: false },
      { new: true }
    );
    res.json({
      success: true,
      message: "Instructor application submitted! Awaiting admin approval.",
      user: user.toPublicProfile(),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
