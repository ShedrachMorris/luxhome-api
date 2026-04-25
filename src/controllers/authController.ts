import { Request, Response } from "express";
import User from "../models/User";
import PendingUser from "../models/PendingUser";
import jwt, { SignOptions } from "jsonwebtoken";
import crypto from "crypto";
import cloudinary from "../config/cloudinary";
import multer from "multer";
import {
  sendVerificationCode,
  sendPasswordResetLink,
} from "../utils/emailService";

const JWT_SECRET = process.env.JWT_SECRET!;
if (!JWT_SECRET) throw new Error("JWT_SECRET is required");

const FRONTEND_URL = process.env.FRONTEND_URL;

const ONBOARDING_TOKEN_EXPIRY = "1h";
const ACCESS_TOKEN_EXPIRY = process.env.JWT_EXPIRES_IN || "7d";

const generateOnboardingToken = (userId: string): string =>
  jwt.sign({ id: userId, type: "onboarding" }, JWT_SECRET, {
    expiresIn: ONBOARDING_TOKEN_EXPIRY,
  });

const generateAccessToken = (userId: string, role: string): string =>
  jwt.sign({ id: userId, role }, JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_EXPIRY,
  } as SignOptions);

const storage = multer.memoryStorage();
export const upload = multer({ storage });

export const register = async (req: Request, res: Response) => {
  try {
    const { username, email, password } = req.body;

    if (!username?.trim() || !email?.trim() || !password?.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "All fields required" });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedUsername = username.trim();

    const existingUser = await User.findOne({
      $or: [{ email: trimmedEmail }, { username: trimmedUsername }],
    });
    const existingPending = await PendingUser.findOne({
      $or: [{ email: trimmedEmail }, { username: trimmedUsername }],
    });

    if (existingUser || existingPending) {
      return res
        .status(409)
        .json({ success: false, message: "Username or email taken" });
    }

    const code = crypto.randomInt(100000, 999999).toString();
    const expires = new Date(Date.now() + 10 * 60 * 1000);

    const pendingUser = await PendingUser.create({
      username: trimmedUsername,
      email: trimmedEmail,
      password,
      verificationCode: code,
      verificationCodeExpires: expires,
    });

    await sendVerificationCode(pendingUser.email, code);

    return res.status(201).json({
      success: true,
      message: "Verification code sent",
      userId: pendingUser._id,
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

export const verifyEmail = async (req: Request, res: Response) => {
  try {
    const { email, code } = req.body;
    if (!email?.trim() || !code?.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Email and code required" });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const codeTrimmed = code.trim();

    const pendingUser = await PendingUser.findOne({
      email: trimmedEmail,
    }).select("+password");
    if (
      !pendingUser ||
      pendingUser.verificationCode !== codeTrimmed ||
      pendingUser.verificationCodeExpires < new Date()
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid/expired code" });
    }

    const existingUser = await User.findOne({
      $or: [{ email: pendingUser.email }, { username: pendingUser.username }],
    });
    if (existingUser) {
      await pendingUser.deleteOne();
      return res
        .status(409)
        .json({ success: false, message: "Account already exists" });
    }

    const user = await User.create({
      username: pendingUser.username,
      email: pendingUser.email,
      password: pendingUser.password,
      isVerified: true,
      role: null,
    });

    await pendingUser.deleteOne();

    const onboardingToken = generateOnboardingToken(user._id.toString());

    return res.json({
      success: true,
      message: "Email verified. Proceed to set role.",
      onboardingToken,
      user: { id: user._id, email: user.email, isVerified: true },
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

export const setRole = async (req: Request, res: Response) => {
  try {
    if (!req.user || (req.user as any).type !== "onboarding") {
      return res
        .status(401)
        .json({ success: false, message: "Invalid onboarding session" });
    }

    const user = await User.findById(req.user.id);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "User not found" });

    if (user.role !== null) {
      return res
        .status(400)
        .json({ success: false, message: "Role already set" });
    }

    const { role } = req.body;
    if (!role || !["renter", "host"].includes(role)) {
      return res
        .status(400)
        .json({ success: false, message: "Role must be 'renter' or 'host'" });
    }

    user.role = role;
    await user.save();

    return res.json({
      success: true,
      message: "Role set successfully. Now complete your profile.",
      user: { id: user._id, role: user.role },
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

export const completeProfile = async (
  req: Request & { file?: Express.Multer.File },
  res: Response,
) => {
  try {
    if (!req.user || (req.user as any).type !== "onboarding") {
      return res.status(401).json({
        success: false,
        message: "Invalid onboarding session",
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    const { displayName, businessName, phone } = req.body;

    user.displayName = displayName?.trim() || undefined;
    user.businessName = businessName?.trim() || undefined;
    user.phone = phone?.trim() || undefined;

    if (req.file) {
      const uploadResult = await new Promise<{ secure_url: string }>(
        (resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            {
              folder: "luxhomes/avatars",
              resource_type: "image",
            },
            (error, result) => {
              if (error) return reject(error);
              resolve(result as any);
            },
          );

          uploadStream.end(req.file!.buffer);
        },
      );

      user.avatar = uploadResult.secure_url;
    }

    await user.save();

    const accessToken = generateAccessToken(user._id.toString(), user.role!);

    return res.json({
      success: true,
      message: "Profile completed. You are now fully logged in.",
      accessToken,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        displayName: user.displayName,
        businessName: user.businessName,
        phone: user.phone,
        avatar: user.avatar,
      },
    });
  } catch (err: any) {
    console.error("Complete profile error:", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Server error during profile completion",
    });
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { username, email, password } = req.body;

    if (!password?.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Password is required" });
    }

    if (!username?.trim() && !email?.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Username or email is required" });
    }

    const user = await User.findOne({
      $or: [
        { username: username?.trim() },
        { email: (email || username)?.trim().toLowerCase() },
      ],
    }).select("+password");

    if (!user || !(await user.comparePassword(password.trim()))) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid credentials" });
    }

    if (!user.isVerified) {
      return res
        .status(403)
        .json({ success: false, message: "Email not verified" });
    }

    if (!user.role && user.role !== "admin") {
      return res
        .status(403)
        .json({ success: false, message: "Please complete onboarding first" });
    }

    const token = generateAccessToken(user._id.toString(), user.role!);

    res.cookie("token", token, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: "/",
    });

    return res.json({
      success: true,
      message: "Login successful",
      accessToken: token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        displayName: user.displayName,
        businessName: user.businessName,
        phone: user.phone,
        avatar: user.avatar,
        isVerified: user.isVerified,
      },
    });
  } catch (err: any) {
    console.error("Login error:", err);
    return res
      .status(500)
      .json({ success: false, message: "Server error during login" });
  }
};

export const getMe = async (req: Request, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        message: "Not authenticated",
      });
    }

    const user = await User.findById(req.user.id).select(
      "-password -verificationCode -verificationCodeExpires -__v",
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        displayName: user.displayName,
        businessName: user.businessName,
        phone: user.phone,
        avatar: user.avatar,
        isVerified: user.isVerified,
        createdAt: user.createdAt,
      },
    });
  } catch (error: any) {
    console.error("getMe error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching profile",
    });
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const { email } = req.body;

    if (!email?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });

    if (!user) {
      return res.json({
        success: true,
        message: "If the email exists, a reset link has been sent.",
      });
    }

    const resetToken = jwt.sign({ id: user._id }, JWT_SECRET, {
      expiresIn: "1h",
    });

    const resetLink = `${FRONTEND_URL}/reset-password?token=${resetToken}`;

    await sendPasswordResetLink(user.email, resetLink);

    return res.json({
      success: true,
      message: "If the email exists, a reset link has been sent.",
    });
  } catch (error: any) {
    console.error("Forgot password error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

export const resetPassword = async (req: Request, res: Response) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Token and new password are required",
      });
    }

    let decoded: any;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset token",
      });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset token",
      });
    }

    user.password = newPassword.trim();
    await user.save();

    return res.json({
      success: true,
      message: "Password has been reset successfully. Please log in.",
    });
  } catch (error: any) {
    console.error("Reset password error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error during password reset",
    });
  }
};
