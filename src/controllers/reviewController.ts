import { Request, Response } from "express";
import { Server as SocketServer } from "socket.io";
import { ListingReview } from "../models/ListingReview";
import { PartyReview } from "../models/PartyReview";
import { Booking } from "../models/Booking";
import {
	FlagReason,
	ReviewStatus,
	BookingStatus,
	ListingReviewTag,
	PartyReviewTag,
	TransactionType,
	UserRole,
} from "../types";
import {
	NotFoundError,
	ForbiddenError,
	AppError,
	ConflictError,
} from "../utils/errors";
import { asyncHandler } from "../middleware/errorHandler";
import {
	notifyReviewFlagged,
	notifyReviewModerated,
	safeNotify,
} from "../services/notificationService";
import { checkAndRevealReviews } from "../services/blindReviewService";
import { env } from "../config/env";

const getIo = (req: Request): SocketServer | null =>
	(req.app.get("io") as SocketServer) ?? null;

// Shared booking validation

const validateBookingForReview = async (
	bookingId: string,
	requesterId: string,
	requiredRole: "renter" | "host",
) => {
	const booking = await Booking.findById(bookingId).populate(
		"listing",
		"title",
	);
	if (!booking) throw new NotFoundError("Booking");

	if (requiredRole === "renter" && booking.guest.toString() !== requesterId) {
		throw new ForbiddenError(
			"Only the guest on this booking can submit a listing review.",
		);
	}
	if (requiredRole === "host" && booking.host.toString() !== requesterId) {
		throw new ForbiddenError(
			"Only the host on this booking can submit a party review.",
		);
	}
	if (booking.status !== BookingStatus.COMPLETED) {
		throw new AppError("You can only review a completed booking.", 403);
	}
	if (!booking.isReviewWindowOpen()) {
		throw new ForbiddenError("The review window for this booking has closed.");
	}
	return booking;
};

const getListingTitle = (listing: unknown): string => {
	if (listing && typeof listing === "object" && "title" in listing) {
		return (listing as { title: string }).title;
	}
	return "your property";
};

// Listing Review Controllers

export const submitListingReview = asyncHandler(
	async (req: Request, res: Response) => {
		const { bookingId, ratings, comment, tags, photos, isAnonymous } =
			req.body as {
				bookingId: string;
				ratings: {
					overall: number;
					cleanliness: number;
					accuracy: number;
					checkIn: number;
					communication: number;
					location: number;
					value: number;
				};
				comment?: string;
				tags?: ListingReviewTag[];
				photos?: string[];
				isAnonymous?: boolean;
			};
		const io = getIo(req);

		const booking = await validateBookingForReview(
			bookingId,
			req.user.id,
			"renter",
		);

		if (booking.guestReviewedListing) {
			throw new ConflictError("You have already reviewed this booking.");
		}

		const listing = booking.listing as unknown as
			| { _id: unknown; title: string }
			| string;
		const listingId =
			typeof listing === "object" && "_id" in listing ? listing._id : listing;

		const review = await ListingReview.create({
			booking: bookingId,
			listing: listingId,
			reviewer: req.user.id,
			host: booking.host,
			transactionType: booking.transactionType,
			ratings,
			comment,
			tags: tags ?? [],
			photos: photos ?? [],
			isAnonymous: isAnonymous ?? false,
		});

		booking.guestReviewedListing = true;
		await booking.save();

		await review.populate("reviewer", "name avatar");

		const listingTitle = getListingTitle(booking.listing);
		await checkAndRevealReviews(io, bookingId, listingTitle);

		res.status(201).json({ success: true, data: review });
	},
);

export const getListingReviews = asyncHandler(
	async (req: Request, res: Response) => {
		const { listingId } = req.params as { listingId: string };
		const page = Math.max(1, Number(req.query["page"] ?? 1));
		const limit = Math.min(100, Math.max(1, Number(req.query["limit"] ?? 20)));
		const skip = (page - 1) * limit;

		const [reviews, total, stats] = await Promise.all([
			ListingReview.find({
				listing: listingId,
				status: ReviewStatus.APPROVED,
				isVisible: true,
			})
				.sort({ createdAt: -1 })
				.skip(skip)
				.limit(limit)
				.populate("reviewer", "name avatar")
				.lean(),
			ListingReview.countDocuments({
				listing: listingId,
				status: ReviewStatus.APPROVED,
				isVisible: true,
			}),
			ListingReview.getListingStats(listingId),
		]);

		const sanitized = reviews.map((r) => ({
			...r,
			reviewer: r.isAnonymous ? { name: "Anonymous" } : r.reviewer,
		}));

		res.status(200).json({
			success: true,
			data: sanitized,
			stats,
			pagination: { page, limit, total, pages: Math.ceil(total / limit) },
		});
	},
);

export const getListingReview = asyncHandler(
	async (req: Request, res: Response) => {
		const review = await ListingReview.findById(req.params["id"])
			.populate("reviewer", "name avatar")
			.populate("host", "name avatar");
		if (!review) throw new NotFoundError("Review");

		const isMod = req.user.role === UserRole.ADMIN;
		if (
			!isMod &&
			(!review.isVisible || review.status !== ReviewStatus.APPROVED)
		) {
			throw new ForbiddenError("Review not available.");
		}
		res.status(200).json({ success: true, data: review });
	},
);

export const flagListingReview = asyncHandler(
	async (req: Request, res: Response) => {
		const { reason, details } = req.body as {
			reason: FlagReason;
			details?: string;
		};
		const io = getIo(req);

		const review = await ListingReview.findById(req.params["id"]);
		if (!review) throw new NotFoundError("Review");
		if (review.status === ReviewStatus.REJECTED) {
			throw new AppError("This review has already been rejected.", 400);
		}

		try {
			await review.addFlag(req.user.id, reason, details);
		} catch (e) {
			throw new ConflictError((e as Error).message);
		}

		if (review.flags.length >= 3) {
			await safeNotify(
				() =>
					notifyReviewFlagged(io, {
						moderatorIds: env.MODERATOR_IDS,
						reviewId: review._id,
						reviewType: "listing",
						flagCount: review.flags.length,
					}),
				"flagListingReview",
			);
		}

		res.status(200).json({
			success: true,
			message: "Review flagged. Our moderation team will review it.",
			data: { flagCount: review.flags.length, status: review.status },
		});
	},
);

export const getPendingListingReviews = asyncHandler(
	async (req: Request, res: Response) => {
		const page = Math.max(1, Number(req.query["page"] ?? 1));
		const limit = Math.min(100, Math.max(1, Number(req.query["limit"] ?? 20)));
		const skip = (page - 1) * limit;
		const status =
			req.query["status"] === ReviewStatus.PENDING
				? ReviewStatus.PENDING
				: ReviewStatus.FLAGGED;

		const [reviews, total] = await Promise.all([
			ListingReview.find({ status })
				.sort({ updatedAt: -1 })
				.skip(skip)
				.limit(limit)
				.populate("reviewer", "name email avatar")
				.populate("host", "name email avatar")
				.populate("flags.flaggedBy", "name email")
				.lean(),
			ListingReview.countDocuments({ status }),
		]);

		res.status(200).json({
			success: true,
			data: reviews,
			pagination: { page, limit, total, pages: Math.ceil(total / limit) },
		});
	},
);

export const moderateListingReview = asyncHandler(
	async (req: Request, res: Response) => {
		const { decision, moderationNote } = req.body as {
			decision: "approved" | "rejected";
			moderationNote?: string;
		};
		const io = getIo(req);

		const review = await ListingReview.findById(req.params["id"]);
		if (!review) throw new NotFoundError("Review");

		await review.moderate(req.user.id, decision, moderationNote);
		await safeNotify(
			() =>
				notifyReviewModerated(io, {
					recipientId: review.reviewer,
					reviewId: review._id,
					decision,
					moderationNote: moderationNote ?? null,
				}),
			"moderateListingReview",
		);

		res
			.status(200)
			.json({
				success: true,
				message: `Review ${decision} successfully.`,
				data: review,
			});
	},
);

// Party Review Controllers

export const submitPartyReview = asyncHandler(
	async (req: Request, res: Response) => {
		const { bookingId, rating, comment, tags, isAnonymous } = req.body as {
			bookingId: string;
			rating: number;
			comment?: string;
			tags?: PartyReviewTag[];
			isAnonymous?: boolean;
		};
		const io = getIo(req);

		const booking = await validateBookingForReview(
			bookingId,
			req.user.id,
			"host",
		);

		if (booking.hostReviewedGuest) {
			throw new ConflictError(
				"You have already reviewed the guest for this booking.",
			);
		}

		const review = await PartyReview.create({
			booking: bookingId,
			reviewer: req.user.id,
			reviewee: booking.guest,
			transactionType: booking.transactionType,
			rating,
			comment,
			tags: tags ?? [],
			isAnonymous: isAnonymous ?? false,
		});

		booking.hostReviewedGuest = true;
		await booking.save();

		await review.populate("reviewer", "name avatar");
		await review.populate("reviewee", "name avatar");

		const listingTitle = getListingTitle(booking.listing);
		await checkAndRevealReviews(io, bookingId, listingTitle);

		res.status(201).json({ success: true, data: review });
	},
);

export const getPartyReviews = asyncHandler(
	async (req: Request, res: Response) => {
		const { userId } = req.params as { userId: string };
		const page = Math.max(1, Number(req.query["page"] ?? 1));
		const limit = Math.min(100, Math.max(1, Number(req.query["limit"] ?? 20)));
		const skip = (page - 1) * limit;

		const [reviews, total, stats] = await Promise.all([
			PartyReview.find({
				reviewee: userId,
				status: ReviewStatus.APPROVED,
				isVisible: true,
			})
				.sort({ createdAt: -1 })
				.skip(skip)
				.limit(limit)
				.populate("reviewer", "name avatar")
				.lean(),
			PartyReview.countDocuments({
				reviewee: userId,
				status: ReviewStatus.APPROVED,
				isVisible: true,
			}),
			PartyReview.getGuestStats(userId),
		]);

		const sanitized = reviews.map((r) => ({
			...r,
			reviewer: r.isAnonymous ? { name: "Anonymous" } : r.reviewer,
		}));

		res.status(200).json({
			success: true,
			data: sanitized,
			stats,
			pagination: { page, limit, total, pages: Math.ceil(total / limit) },
		});
	},
);

export const getPartyReview = asyncHandler(
	async (req: Request, res: Response) => {
		const review = await PartyReview.findById(req.params["id"])
			.populate("reviewer", "name avatar")
			.populate("reviewee", "name avatar");
		if (!review) throw new NotFoundError("Review");

		const isMod = req.user.role === UserRole.ADMIN;
		if (
			!isMod &&
			(!review.isVisible || review.status !== ReviewStatus.APPROVED)
		) {
			throw new ForbiddenError("Review not available.");
		}
		res.status(200).json({ success: true, data: review });
	},
);

export const flagPartyReview = asyncHandler(
	async (req: Request, res: Response) => {
		const { reason, details } = req.body as {
			reason: FlagReason;
			details?: string;
		};
		const io = getIo(req);

		const review = await PartyReview.findById(req.params["id"]);
		if (!review) throw new NotFoundError("Review");
		if (review.status === ReviewStatus.REJECTED) {
			throw new AppError("This review has already been rejected.", 400);
		}

		try {
			await review.addFlag(req.user.id, reason, details);
		} catch (e) {
			throw new ConflictError((e as Error).message);
		}

		if (review.flags.length >= 3) {
			await safeNotify(
				() =>
					notifyReviewFlagged(io, {
						moderatorIds: env.MODERATOR_IDS,
						reviewId: review._id,
						reviewType: "renter",
						flagCount: review.flags.length,
					}),
				"flagPartyReview",
			);
		}

		res.status(200).json({
			success: true,
			message: "Review flagged. Our moderation team will review it.",
			data: { flagCount: review.flags.length, status: review.status },
		});
	},
);

export const getPendingPartyReviews = asyncHandler(
	async (req: Request, res: Response) => {
		const page = Math.max(1, Number(req.query["page"] ?? 1));
		const limit = Math.min(100, Math.max(1, Number(req.query["limit"] ?? 20)));
		const skip = (page - 1) * limit;
		const status =
			req.query["status"] === ReviewStatus.PENDING
				? ReviewStatus.PENDING
				: ReviewStatus.FLAGGED;

		const [reviews, total] = await Promise.all([
			PartyReview.find({ status })
				.sort({ updatedAt: -1 })
				.skip(skip)
				.limit(limit)
				.populate("reviewer", "name email avatar")
				.populate("reviewee", "name email avatar")
				.populate("flags.flaggedBy", "name email")
				.lean(),
			PartyReview.countDocuments({ status }),
		]);

		res.status(200).json({
			success: true,
			data: reviews,
			pagination: { page, limit, total, pages: Math.ceil(total / limit) },
		});
	},
);

export const moderatePartyReview = asyncHandler(
	async (req: Request, res: Response) => {
		const { decision, moderationNote } = req.body as {
			decision: "approved" | "rejected";
			moderationNote?: string;
		};
		const io = getIo(req);

		const review = await PartyReview.findById(req.params["id"]);
		if (!review) throw new NotFoundError("Review");

		await review.moderate(req.user.id, decision, moderationNote);
		await safeNotify(
			() =>
				notifyReviewModerated(io, {
					recipientId: review.reviewer,
					reviewId: review._id,
					decision,
					moderationNote: moderationNote ?? null,
				}),
			"moderatePartyReview",
		);

		res
			.status(200)
			.json({
				success: true,
				message: `Review ${decision} successfully.`,
				data: review,
			});
	},
);
