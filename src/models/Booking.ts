import mongoose, { Schema, Document, Model, Types } from "mongoose";

export interface IBooking extends Document {
  property: Types.ObjectId;
  user: Types.ObjectId;
  startDate: Date;
  endDate: Date;
  totalPrice: number;
  status: "pending" | "confirmed" | "cancelled" | "completed";
  stripeSessionId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const BookingSchema = new Schema<IBooking>(
  {
    property: {
      type: Schema.Types.ObjectId,
      ref: "Property",
      required: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    totalPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ["pending", "confirmed", "cancelled", "completed"],
      default: "pending",
    },
    stripeSessionId: {
      type: String,
    },
  },
  { timestamps: true },
);

BookingSchema.index({ property: 1 });
BookingSchema.index({ user: 1 });
BookingSchema.index({ status: 1 });
BookingSchema.index({ startDate: 1, endDate: 1 });

const Booking: Model<IBooking> = mongoose.model<IBooking>(
  "Booking",
  BookingSchema,
);

export default Booking;
