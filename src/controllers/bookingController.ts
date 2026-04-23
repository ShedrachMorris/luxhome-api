import { Request, Response } from "express";
import Booking from "../models/Booking";
import Property from "../models/Property";
import { Types } from "mongoose";

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    role: "renter" | "host" | "admin" | null;
  };
}

export const createBooking = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { propertyId, startDate, endDate } = req.body;

    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    if (!propertyId || !startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: "Property ID, start date, and end date are required",
      });
    }

    const property = await Property.findById(propertyId);
    if (!property) {
      return res
        .status(404)
        .json({ success: false, message: "Property not found" });
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (start >= end) {
      return res.status(400).json({
        success: false,
        message: "Start date must be before end date",
      });
    }

    if (start < new Date()) {
      return res.status(400).json({
        success: false,
        message: "Start date cannot be in the past",
      });
    }

    const diffTime = Math.abs(end.getTime() - start.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    const totalPrice = diffDays * property.price;

    const overlapping = await Booking.findOne({
      property: propertyId,
      status: { $in: ["pending", "confirmed"] },
      $or: [
        { startDate: { $lt: end, $gte: start } },
        { endDate: { $gt: start, $lte: end } },
        { startDate: { $lte: start }, endDate: { $gte: end } },
      ],
    });

    if (overlapping) {
      return res.status(400).json({
        success: false,
        message: "Property is already booked for these dates",
      });
    }

    const booking = new Booking({
      property: propertyId,
      user: req.user.id,
      startDate: start,
      endDate: end,
      totalPrice,
      status: "pending",
    });

    await booking.save();

    return res.status(201).json({
      success: true,
      message: "Booking created successfully",
      booking,
    });
  } catch (err: any) {
    console.error("Create booking error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getMyBookings = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const bookings = await Booking.find({ user: req.user.id })
      .populate("property", "title location images price")
      .sort({ createdAt: -1 });

    return res.json({
      success: true,
      count: bookings.length,
      bookings,
    });
  } catch (err: any) {
    console.error("Get my bookings error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getBookingById = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { id } = req.params;

    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const booking = await Booking.findById(id)
      .populate("property")
      .populate("user", "username email displayName");

    if (!booking) {
      return res
        .status(404)
        .json({ success: false, message: "Booking not found" });
    }

    if (
      booking.user._id.toString() !== req.user.id &&
      req.user.role !== "admin"
    ) {
      const property = await Property.findById(booking.property);
      if (!property || property.owner.toString() !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Access denied" });
      }
    }

    return res.json({
      success: true,
      booking,
    });
  } catch (err: any) {
    console.error("Get booking by ID error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const cancelBooking = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { id } = req.params;

    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const booking = await Booking.findById(id);

    if (!booking) {
      return res
        .status(404)
        .json({ success: false, message: "Booking not found" });
    }

    if (booking.user.toString() !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "You can only cancel your own bookings",
      });
    }

    if (booking.status === "completed" || booking.status === "cancelled") {
      return res.status(400).json({
        success: false,
        message: `Cannot cancel a ${booking.status} booking`,
      });
    }

    booking.status = "cancelled";
    await booking.save();

    return res.json({
      success: true,
      message: "Booking cancelled successfully",
      booking,
    });
  } catch (err: any) {
    console.error("Cancel booking error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};
