import { Schema, model, Model, Types } from "mongoose";
import {
	IListingReview,
	IListingReviewModel,
	IListingRatings,
	IModerationFlag,
	ReviewStatus,
	ReviewVisibilityStatus,
	FlagReason,
	ListingReviewTag,
	TransactionType,
} from "../types";

type ListingReviewModelType = Model<IListingReview> & IListingReviewModel;

const ratingsSchema = new Schema<IListingRatings>(
	{
		overall: { type: Number, required: true, min: 1, max: 5 },
		cleanliness: { type: Number, required: true, min: 1, max: 5 },
		accuracy: { type: Number, required: true, min: 1, max: 5 },
		checkIn: { type: Number, required: true, min: 1, max: 5 },
		communication: { type: Number, required: true, min: 1, max: 5 },
		location: { type: Number, required: true, min: 1, max: 5 },
		value: { type: Number, required: true, min: 1, max: 5 },
	},
	{ _id: false },
);

const moderationFlagSchema = new Schema<IModerationFlag>(
	{
		flaggedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
		reason: { type: String, enum: Object.values(FlagReason), required: true },
		details: { type: String, trim: true, maxlength: 500 },
		flaggedAt: { type: Date, default: Date.now },
	},
	{ _id: false },
);

const listingReviewSchema = new Schema<IListingReview, ListingReviewModelType>(
	{
		booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true },
		listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
		reviewer: { type: Schema.Types.ObjectId, ref: "User", required: true },
		host: { type: Schema.Types.ObjectId, ref: "User", required: true },
		transactionType: {
			type: String,
			enum: Object.values(TransactionType),
			required: true,
		},

		ratings: { type: ratingsSchema, required: true },
		comment: { type: String, trim: true, maxlength: 2000 },
		tags: [{ type: String, enum: Object.values(ListingReviewTag) }],
		photos: [{ type: String }],

		visibilityStatus: {
			type: String,
			enum: Object.values(ReviewVisibilityStatus),
			default: ReviewVisibilityStatus.SUBMITTED,
		},
		isVisible: { type: Boolean, default: false },

		status: {
			type: String,
			enum: Object.values(ReviewStatus),
			default: ReviewStatus.PENDING,
		},
		flags: { type: [moderationFlagSchema], default: [] },
		moderatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
		moderatedAt: { type: Date, default: null },
		moderationNote: { type: String, trim: true, maxlength: 500, default: null },
		isAnonymous: { type: Boolean, default: false },
	},
	{ timestamps: true },
);

// Indexes
listingReviewSchema.index({ booking: 1, reviewer: 1 }, { unique: true });
listingReviewSchema.index({ listing: 1, status: 1, isVisible: 1 });
listingReviewSchema.index({ listing: 1, "ratings.overall": -1 });
listingReviewSchema.index({ host: 1, status: 1 });
listingReviewSchema.index({ status: 1, createdAt: -1 });

// Pre-save: auto-approve reviews with overall rating ≥ 3
listingReviewSchema.pre("save", function (next) {
	if (this.isNew && this.flags.length === 0 && this.ratings.overall >= 3) {
		this.status = ReviewStatus.APPROVED;
	}
	// Note: isVisible stays false until blind review is revealed
	next();
});

// Instance Methods
listingReviewSchema.methods.reveal = async function (
	this: IListingReview,
): Promise<IListingReview> {
	this.visibilityStatus = ReviewVisibilityStatus.REVEALED;
	// Only make visible if approved
	this.isVisible = this.status === ReviewStatus.APPROVED;
	return this.save();
};

listingReviewSchema.methods.addFlag = async function (
	this: IListingReview,
	userId: string | Types.ObjectId,
	reason: FlagReason,
	details?: string,
): Promise<IListingReview> {
	const alreadyFlagged = this.flags.some(
		(f) => f.flaggedBy.toString() === userId.toString(),
	);
	if (alreadyFlagged) throw new Error("You have already flagged this review.");

	this.flags.push({
		flaggedBy: new Types.ObjectId(userId.toString()),
		reason,
		flaggedAt: new Date(),
		...(details ? { details } : {}),
	});

	if (this.flags.length >= 3) {
		this.status = ReviewStatus.FLAGGED;
		this.isVisible = false;
	}
	return this.save();
};

listingReviewSchema.methods.moderate = async function (
	this: IListingReview,
	moderatorId: string | Types.ObjectId,
	decision: "approved" | "rejected",
	note = "",
): Promise<IListingReview> {
	this.status =
		decision === "approved" ? ReviewStatus.APPROVED : ReviewStatus.REJECTED;
	this.isVisible =
		decision === "approved" &&
		this.visibilityStatus === ReviewVisibilityStatus.REVEALED;
	this.moderatedBy = new Types.ObjectId(moderatorId.toString());
	this.moderatedAt = new Date();
	this.moderationNote = note || null;
	return this.save();
};

// Static Methods
listingReviewSchema.statics.getListingStats = async function (
	listingId: string | Types.ObjectId,
) {
	const result = await this.aggregate([
		{
			$match: {
				listing: new Types.ObjectId(listingId.toString()),
				status: ReviewStatus.APPROVED,
				isVisible: true,
			},
		},
		{
			$group: {
				_id: "$listing",
				avgOverall: { $avg: "$ratings.overall" },
				avgCleanliness: { $avg: "$ratings.cleanliness" },
				avgAccuracy: { $avg: "$ratings.accuracy" },
				avgCheckIn: { $avg: "$ratings.checkIn" },
				avgCommunication: { $avg: "$ratings.communication" },
				avgLocation: { $avg: "$ratings.location" },
				avgValue: { $avg: "$ratings.value" },
				count: { $sum: 1 },
			},
		},
	]);

	const [first] = result;
	return (
		first ?? {
			avgOverall: 0,
			avgCleanliness: 0,
			avgAccuracy: 0,
			avgCheckIn: 0,
			avgCommunication: 0,
			avgLocation: 0,
			avgValue: 0,
			count: 0,
		}
	);
};

export const ListingReview = model<IListingReview, ListingReviewModelType>(
	"ListingReview",
	listingReviewSchema,
);
