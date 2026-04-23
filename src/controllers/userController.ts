import { Request, Response } from "express";
import User from "../models/User";
import cloudinary from "../config/cloudinary";
import { AuthenticatedRequest } from "../types/auth.types";

export const getMe = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        message: "Not authenticated",
      });
    }

    const user = await User.findById(req.user.id).select(
      "-password -verificationCode -verificationCodeExpires -__v -resetPasswordToken -resetPasswordExpire",
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        displayName: user.displayName,
        businessName: user.businessName,
        phone: user.phone,
        avatar: user.avatar,
        hostApplicationStatus: user.hostApplicationStatus,
        isVerified: user.isVerified,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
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

export const applyToBeHost = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        message: "Not authenticated",
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.role === "host") {
      return res.status(400).json({
        success: false,
        message: "You are already a host",
      });
    }

    if (user.hostApplicationStatus === "pending") {
      return res.status(400).json({
        success: false,
        message: "Application already pending",
      });
    }

    user.hostApplicationStatus = "pending";
    await user.save();

    return res.status(200).json({
      success: true,
      message:
        "Application submitted successfully. Waiting for admin approval.",
      data: {
        hostApplicationStatus: user.hostApplicationStatus,
      },
    });
  } catch (error: any) {
    console.error("applyToBeHost error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Server error during application",
    });
  }
};

export const updateMe = async (
  req: AuthenticatedRequest & { file?: Express.Multer.File },
  res: Response,
) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        message: "Not authenticated",
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const { displayName, businessName, phone } = req.body;

    if (displayName !== undefined) {
      user.displayName = displayName.trim() || undefined;
    }
    if (businessName !== undefined) {
      user.businessName = businessName.trim() || undefined;
    }
    if (phone !== undefined) {
      user.phone = phone.trim() || undefined;
    }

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
              if (!result?.secure_url)
                return reject(new Error("No secure_url returned"));
              resolve(result as any);
            },
          );

          uploadStream.end(req.file!.buffer);
        },
      );

      user.avatar = uploadResult.secure_url;
    }

    await user.save();

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      data: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        displayName: user.displayName,
        businessName: user.businessName,
        phone: user.phone,
        avatar: user.avatar,
        hostApplicationStatus: user.hostApplicationStatus,
        updatedAt: user.updatedAt,
      },
    });
  } catch (error: any) {
    console.error("updateMe error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Server error during profile update",
    });
  }
};
