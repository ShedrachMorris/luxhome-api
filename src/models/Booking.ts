import { Schema, model, Model } from "mongoose";
import { IBooking, BookingStatus, TransactionType } from "../types";

const REVIEW_WINDOW_DAYS = 14;

type BookingModelType = Model<IBooking>;

const bookingSchema = new Schema<IBooking, BookingModelType>(
	{
		listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
		guest: { type: Schema.Types.ObjectId, ref: "User", required: true },
		host: { type: Schema.Types.ObjectId, ref: "User", required: true },

		transactionType: {
			type: String,
			enum: Object.values(TransactionType),
			required: true,
		},

		status: {
			type: String,
			enum: Object.values(BookingStatus),
			default: BookingStatus.PENDING,
		},

		startDate: { type: Date, required: true },
		endDate: { type: Date, required: true },

		totalPrice: { type: Number, required: true, min: 0 },
		currency: {
			type: String,
			required: true,
			default: "NGN",
			uppercase: true,
			trim: true,
		},

		// Review tracking
		guestReviewedListing: { type: Boolean, default: false },
		hostReviewedGuest: { type: Boolean, default: false },
		reviewWindowExpiresAt: { type: Date, default: null },

		conversation: {
			type: Schema.Types.ObjectId,
			ref: "Conversation",
			default: null,
		},
	},
	{ timestamps: true },
);

// Indexes
bookingSchema.index({ guest: 1, status: 1 });
bookingSchema.index({ host: 1, status: 1 });
bookingSchema.index({ listing: 1, status: 1 });
bookingSchema.index({ status: 1, reviewWindowExpiresAt: 1 }); // For review window cron jobs
bookingSchema.index(
	{ guest: 1, listing: 1 },
	{
		unique: true,
		partialFilterExpression: {
			// Only one active booking per guest per listing
			status: {
				$in: [
					BookingStatus.PENDING,
					BookingStatus.CONFIRMED,
					BookingStatus.ACTIVE,
				],
			},
		},
	},
);

// Validation
bookingSchema.pre("validate", function (next) {
	if (this.endDate <= this.startDate) {
		return next(new Error("endDate must be after startDate."));
	}
	next();
});

// Instance Methods

bookingSchema.methods.isReviewWindowOpen = function (this: IBooking): boolean {
	if (!this.reviewWindowExpiresAt) return false;
	return (
		this.status === BookingStatus.COMPLETED &&
		new Date() < this.reviewWindowExpiresAt
	);
};

// Called when booking transitions to COMPLETED
bookingSchema.methods.openReviewWindow = async function (
	this: IBooking,
): Promise<IBooking> {
	this.status = BookingStatus.COMPLETED;
	this.reviewWindowExpiresAt = new Date(
		Date.now() + REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000,
	);
	return this.save();
};

export const Booking = model<IBooking, BookingModelType>(
	"Booking",
	bookingSchema,
);
