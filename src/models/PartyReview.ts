import { Schema, model, Model, Types } from "mongoose";
import {
	IPartyReview,
	IPartyReviewModel,
	IModerationFlag,
	ReviewStatus,
	ReviewVisibilityStatus,
	FlagReason,
	PartyReviewTag,
	TransactionType,
} from "../types";

type PartyReviewModelType = Model<IPartyReview> & IPartyReviewModel;

const moderationFlagSchema = new Schema<IModerationFlag>(
	{
		flaggedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
		reason: { type: String, enum: Object.values(FlagReason), required: true },
		details: { type: String, trim: true, maxlength: 500 },
		flaggedAt: { type: Date, default: Date.now },
	},
	{ _id: false },
);

const partyReviewSchema = new Schema<IPartyReview, PartyReviewModelType>(
	{
		booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true },
		reviewer: { type: Schema.Types.ObjectId, ref: "User", required: true },
		reviewee: { type: Schema.Types.ObjectId, ref: "User", required: true },
		transactionType: {
			type: String,
			enum: Object.values(TransactionType),
			required: true,
		},

		rating: { type: Number, required: true, min: 1, max: 5 },
		comment: { type: String, trim: true, maxlength: 1000 },
		tags: [{ type: String, enum: Object.values(PartyReviewTag) }],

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
partyReviewSchema.index({ booking: 1, reviewer: 1 }, { unique: true });
partyReviewSchema.index({ reviewee: 1, status: 1, isVisible: 1 });
partyReviewSchema.index({ reviewer: 1 });
partyReviewSchema.index({ status: 1, createdAt: -1 });

// Pre-save: auto-approve ratings ≥ 3
partyReviewSchema.pre("save", function (next) {
	if (this.isNew && this.flags.length === 0 && this.rating >= 3) {
		this.status = ReviewStatus.APPROVED;
	}
	next();
});

// Instance Methods
partyReviewSchema.methods.reveal = async function (
	this: IPartyReview,
): Promise<IPartyReview> {
	this.visibilityStatus = ReviewVisibilityStatus.REVEALED;
	this.isVisible = this.status === ReviewStatus.APPROVED;
	return this.save();
};

partyReviewSchema.methods.addFlag = async function (
	this: IPartyReview,
	userId: string | Types.ObjectId,
	reason: FlagReason,
	details?: string,
): Promise<IPartyReview> {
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

partyReviewSchema.methods.moderate = async function (
	this: IPartyReview,
	moderatorId: string | Types.ObjectId,
	decision: "approved" | "rejected",
	note = "",
): Promise<IPartyReview> {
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
partyReviewSchema.statics.getGuestStats = async function (
	guestId: string | Types.ObjectId,
): Promise<{ avgRating: number; count: number }> {
	const result = await this.aggregate<{ avgRating: number; count: number }>([
		{
			$match: {
				reviewee: new Types.ObjectId(guestId.toString()),
				status: ReviewStatus.APPROVED,
				isVisible: true,
			},
		},
		{
			$group: {
				_id: "$reviewee",
				avgRating: { $avg: "$rating" },
				count: { $sum: 1 },
			},
		},
	]);

	const [first] = result;
	return first ?? { avgRating: 0, count: 0 };
};

export const PartyReview = model<IPartyReview, PartyReviewModelType>(
	"PartyReview",
	partyReviewSchema,
);
