import { Resend } from "resend";
import dotenv from "dotenv";

dotenv.config();

const resend = new Resend(process.env.RESEND_API_KEY);

export const sendVerificationCode = async (email: string, code: string) => {
  try {
    const { data, error } = await resend.emails.send({
      from: process.env.EMAIL_FROM as string,
      to: [email],
      subject: "Your LuxHomes Verification Code",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 30px; background-color: #f9f9f9;">
          <h2 style="color: #000;">Welcome to LuxHomes!</h2>
          <p>Your verification code is:</p>
          <h1 style="font-size: 48px; letter-spacing: 10px; color: #000; margin: 20px 0;">
            ${code}
          </h1>
          <p>This code expires in <strong>10 minutes</strong>.</p>
          <p style="color: #666;">If you didn't request this code, please ignore this email.</p>
        </div>
      `,
      text: `Your verification code is: ${code}. This code expires in 10 minutes.`,
    });

    if (error) {
      console.error("Resend Error:", error);
      throw new Error(`Failed to send verification email: ${error.message}`);
    }

    console.log(`✅ Verification email sent to ${email} (ID: ${data?.id})`);
  } catch (err: any) {
    console.error("❌ Failed to send verification email:", err.message);
    throw err;
  }
};

export const sendPasswordResetLink = async (
  email: string,
  resetLink: string,
) => {
  try {
    const { data, error } = await resend.emails.send({
      from: process.env.EMAIL_FROM as string,
      to: [email],
      subject: "Reset Your LuxHomes Password",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 30px; background-color: #f9f9f9;">
          <h2 style="color: #000;">Password Reset Request</h2>
          <p>Click the button below to reset your password:</p>
          <a href="${resetLink}" 
             style="display: inline-block; margin: 20px 0; padding: 14px 32px; background: #000; color: #fff; text-decoration: none; border-radius: 8px; font-weight: 600;">
            Reset Password
          </a>
          <p>This link expires in <strong>1 hour</strong>.</p>
          <p style="color: #666;">If you didn't request a password reset, please ignore this email.</p>
        </div>
      `,
      text: `Reset your password here: ${resetLink}. This link expires in 1 hour.`,
    });

    if (error) {
      console.error("Resend Error:", error);
      throw new Error(`Failed to send password reset email: ${error.message}`);
    }

    console.log(`✅ Password reset link sent to ${email} (ID: ${data?.id})`);
  } catch (err: any) {
    console.error("❌ Failed to send reset email:", err.message);
    throw err;
  }
};

export const sendPropertyStatusEmail = async (
  email: string,
  hostName: string,
  propertyTitle: string,
  status: "verified" | "rejected",
  rejectionReason?: string,
) => {
  try {
    const isApproved = status === "verified";
    const subject = isApproved
      ? `Property Approved: ${propertyTitle}`
      : `Property Update Needed: ${propertyTitle}`;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 30px; background-color: #f9f9f9; border-radius: 12px; border: 1px solid #eee;">
        <h2 style="color: #000;">Hi ${hostName},</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #333;">
          We have reviewed your property listing: <strong>"${propertyTitle}"</strong>.
        </p>
        
        <div style="margin: 25px 0; padding: 20px; border-radius: 8px; background-color: ${isApproved ? "#f0fdf4" : "#fef2f2"}; border: 1px solid ${isApproved ? "#bbf7d0" : "#fecaca"};">
          <p style="margin: 0; font-size: 18px; font-weight: bold; color: ${isApproved ? "#166534" : "#991b1b"};">
            Status: ${isApproved ? "Approved & Verified" : "Action Required"}
          </p>
          ${
            !isApproved && rejectionReason
              ? `
            <p style="margin-top: 10px; font-size: 14px; color: #991b1b;">
              <strong>Reason:</strong> ${rejectionReason}
            </p>
          `
              : ""
          }
        </div>

        <p style="font-size: 14px; line-height: 1.6; color: #666;">
          ${
            isApproved
              ? "Congratulations! Your property is now live and visible to potential renters on LuxHomes."
              : "Please review the feedback above and update your listing. Once updated, our team will re-review it."
          }
        </p>

        <a href="${process.env.FRONTEND_URL}/users/my-properties" 
           style="display: inline-block; margin: 20px 0; padding: 14px 32px; background: #000; color: #fff; text-decoration: none; border-radius: 8px; font-weight: 600;">
          Go to My Properties
        </a>
        
        <p style="margin-top: 30px; font-size: 12px; color: #999; border-top: 1px solid #eee; pt: 20px;">
          Best regards,<br>The LuxHomes Team
        </p>
      </div>
    `;

    const { data, error } = await resend.emails.send({
      from: process.env.EMAIL_FROM as string,
      to: [email],
      subject,
      html,
    });

    if (error) {
      console.error("Resend Error:", error);
      throw new Error(`Failed to send property status email: ${error.message}`);
    }

    console.log(`✅ Property status email (${status}) sent to ${email}`);
  } catch (err: any) {
    console.error("❌ Failed to send property status email:", err.message);
  }
};

export const sendNewMessageNotification = async (
  receiverEmail: string,
  receiverName: string,
  senderName: string,
  messageContent: string,
  conversationId: string,
) => {
  try {
    const { data, error } = await resend.emails.send({
      from: process.env.EMAIL_FROM as string,
      to: [receiverEmail],
      subject: `New message from ${senderName} on LuxHomes`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 30px; background-color: #f9f9f9; border-radius: 12px; border: 1px solid #eee;">
          <h2 style="color: #000;">Hi ${receiverName},</h2>
          <p style="font-size: 16px; line-height: 1.6; color: #333;">
            You have received a new message from <strong>${senderName}</strong>:
          </p>
          
          <div style="margin: 25px 0; padding: 20px; border-radius: 8px; background-color: #fff; border: 1px solid #ddd; font-style: italic; color: #555;">
            "${messageContent.length > 100 ? messageContent.substring(0, 100) + "..." : messageContent}"
          </div>

          <p style="font-size: 14px; line-height: 1.6; color: #666;">
            Log in to your account to reply and continue the conversation.
          </p>

          <a href="${process.env.FRONTEND_URL}/users/messages?conversation=${conversationId}" 
             style="display: inline-block; margin: 20px 0; padding: 14px 32px; background: #000; color: #fff; text-decoration: none; border-radius: 8px; font-weight: 600;">
            View Message & Reply
          </a>
          
          <p style="margin-top: 30px; font-size: 12px; color: #999; border-top: 1px solid #eee; padding-top: 20px;">
            Best regards,<br>The LuxHomes Team
          </p>
        </div>
      `,
      text: `Hi ${receiverName}, you have a new message from ${senderName}: "${messageContent}". View it here: ${process.env.FRONTEND_URL}/messages?conversation=${conversationId}`,
    });

    if (error) {
      console.error("Resend Error:", error);
      throw new Error(
        `Failed to send message notification email: ${error.message}`,
      );
    }

    console.log(`✅ Message notification email sent to ${receiverEmail}`);
  } catch (err: any) {
    console.error("❌ Failed to send message notification email:", err.message);
  }
};
