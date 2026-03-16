const nodemailer = require("nodemailer");

const createTransporter = () => {
  return nodemailer.createTransport({
    host:   process.env.EMAIL_HOST || "smtp.gmail.com",
    port:   Number(process.env.EMAIL_PORT) || 587,
    secure: false,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });
};

exports.sendEmail = async ({ to, subject, html, text }) => {
  try {
    // In development, log email instead of sending
    if (process.env.NODE_ENV === "development" && !process.env.EMAIL_USER) {
      console.log("📧 [DEV EMAIL]");
      console.log("To:", to);
      console.log("Subject:", subject);
      console.log("Body:", text || html?.replace(/<[^>]*>/g, "").trim());
      return { success: true, dev: true };
    }

    const transporter = createTransporter();
    const info = await transporter.sendMail({
      from:    `"CourseraClone" <${process.env.EMAIL_FROM || process.env.EMAIL_USER}>`,
      to, subject, html,
      text: text || html?.replace(/<[^>]*>/g, ""),
    });

    console.log("📧 Email sent:", info.messageId);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error("❌ Email error:", error.message);
    // Don't crash app on email failure
    return { success: false, error: error.message };
  }
};
