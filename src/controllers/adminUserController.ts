import { Response } from "express";
import User from "../models/User";
import Property from "../models/Property";

import { AuthenticatedRequest } from "../types/auth.types";

export const getAllUsers = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      page = 1,
      limit = 10,
      role,
      search,
      hostApplicationStatus,
    } = req.query;

    const query: any = {};

    if (role && ["renter", "host", "admin"].includes(role as string)) {
      query.role = role;
    }

    if (hostApplicationStatus) {
      query.hostApplicationStatus = hostApplicationStatus;
    }

    if (search) {
      query.$or = [
        { username: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { displayName: { $regex: search, $options: "i" } },
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);

    const users = await User.find(query)
      .select("-password -verificationCode -verificationCodeExpires -__v")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    const total = await User.countDocuments(query);

    res.status(200).json({
      success: true,
      count: users.length,
      total,
      totalPages: Math.ceil(total / Number(limit)),
      currentPage: Number(page),
      data: users,
    });
  } catch (error: any) {
    console.error("getAllUsers error:", error);
    res.status(500).json({
      success: false,
      message: "Server error while fetching users",
    });
  }
};

export const getUserById = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = await User.findById(req.params.id).select(
      "-password -verificationCode -verificationCodeExpires -__v",
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

export const updateUserRole = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { role } = req.body;

    if (!["renter", "host", "admin"].includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid role. Allowed: renter, host, admin",
      });
    }

    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    user.role = role;
    if (role === "host") {
      user.hostApplicationStatus = "approved";
    } else if (role === "renter") {
      user.hostApplicationStatus = "none";
    }

    await user.save();

    const updatedUser = await User.findById(user._id).select(
      "-password -verificationCode -verificationCodeExpires",
    );

    res.status(200).json({
      success: true,
      message: `User role updated to ${role}`,
      data: updatedUser,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error.message || "Failed to update role",
    });
  }
};

export const deleteUser = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.role === "admin" && user._id.toString() !== req.user?.id) {
      return res.status(403).json({
        success: false,
        message: "Cannot delete another admin",
      });
    }

    await User.findByIdAndDelete(req.params.id);

    await Property.deleteMany({ owner: req.params.id });

    res.status(200).json({
      success: true,
      message: "User deleted successfully",
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: "Server error while deleting user",
    });
  }
};

export const rejectHostApplication = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    user.hostApplicationStatus = "rejected";
    await user.save();

    const updatedUser = await User.findById(user._id).select(
      "-password -verificationCode -verificationCodeExpires",
    );

    res.status(200).json({
      success: true,
      message: "Host application rejected",
      data: updatedUser,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error.message || "Failed to reject application",
    });
  }
};

export const toggleUserVerification = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    user.isVerified = !user.isVerified;
    await user.save();

    res.status(200).json({
      success: true,
      message: `User verification status set to ${user.isVerified}`,
      data: { id: user._id, isVerified: user.isVerified },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: "Failed to toggle verification",
    });
  }
};
