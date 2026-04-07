import { Request, Response } from "express";
import { Conversation } from "../models/Conversation";
import { Booking } from "../models/Booking";
import {
	BookingStatus,
	ConversationType,
	ConversationStatus,
	TransactionType,
} from "../types";
import {
	NotFoundError,
	ForbiddenError,
	AppError,
	ConflictError,
} from "../utils/errors";
import { asyncHandler } from "../middleware/errorHandler";
import {
	notifyBookingRequested,
	notifyBookingConfirmed,
	notifyBookingCancelled,
	safeNotify,
} from "../services/notificationService";
import { openReviewWindow } from "../services/blindReviewService";
import { Server as SocketServer } from "socket.io";

const getIo = (req: Request): SocketServer | null =>
	(req.app.get("io") as SocketServer) ?? null;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Derives a human-readable listing title from a populated listing field.
 * Falls back gracefully if the listing is not populated.
 */
const getListingTitle = (listing: unknown): string => {
	if (listing && typeof listing === "object" && "title" in listing) {
		return (listing as { title: string }).title;
	}
	return "your property";
};

// ─── Controllers ──────────────────────────────────────────────────────────────

/**
 * POST /api/v1/bookings
 * Guest requests a booking on a listing.
 * Creates the booking in PENDING state and notifies the host.
 */
export const createBooking = asyncHandler(
	async (req: Request, res: Response) => {
		const {
			listingId,
			hostId,
			transactionType,
			startDate,
			endDate,
			totalPrice,
			currency = "USD",
		} = req.body as {
			listingId: string;
			hostId: string;
			transactionType: TransactionType;
			startDate: string;
			endDate: string;
			totalPrice: number;
			currency?: string;
		};
		const io = getIo(req);
		const guestId = req.user.id;

		// Guests cannot book their own listing
		if (guestId === hostId) {
			throw new AppError("You cannot book your own listing.", 400);
		}

		const start = new Date(startDate);
		const end = new Date(endDate);

		if (end <= start) {
			throw new AppError("endDate must be after startDate.", 400);
		}

		// Check no active booking already exists for this guest on this listing
		const existing = await Booking.findOne({
			listing: listingId,
			guest: guestId,
			status: {
				$in: [
					BookingStatus.PENDING,
					BookingStatus.CONFIRMED,
					BookingStatus.ACTIVE,
				],
			},
		});

		if (existing) {
			throw new ConflictError(
				"You already have an active booking for this listing.",
			);
		}

		const booking = await Booking.create({
			listing: listingId,
			guest: guestId,
			host: hostId,
			transactionType,
			status: BookingStatus.PENDING,
			startDate: start,
			endDate: end,
			totalPrice,
			currency,
		});

		await booking.populate("listing", "title");

		const listingTitle = getListingTitle(booking.listing);

		// Create a linked enquiry conversation if one does not already exist
		const existingConversation = await Conversation.findOne({
			listing: listingId,
			"participants.user": { $all: [guestId, hostId] },
			type: ConversationType.ENQUIRY,
			status: ConversationStatus.ACTIVE,
		});

		if (!existingConversation) {
			await Conversation.create({
				participants: [
					{ user: guestId, role: "guest" },
					{ user: hostId, role: "host" },
				],
				type: ConversationType.ENQUIRY,
				status: ConversationStatus.ACTIVE,
				transactionType,
				listing: listingId,
			});
		}

		// Notify host of the booking request
		await safeNotify(
			() =>
				notifyBookingRequested(io, {
					hostId,
					guestName: req.user.name,
					bookingId: booking._id,
					listingTitle,
					startDate: start,
					endDate: end,
					transactionType,
				}),
			`notifyBookingRequested:${hostId}`,
		);

		res.status(201).json({ success: true, data: booking });
	},
);

/**
 * GET /api/v1/bookings
 * Get all bookings for the authenticated user (as guest or host).
 */
export const getMyBookings = asyncHandler(
	async (req: Request, res: Response) => {
		const page = Math.max(1, Number(req.query["page"] ?? 1));
		const limit = Math.min(100, Math.max(1, Number(req.query["limit"] ?? 20)));
		const skip = (page - 1) * limit;

		const status = req.query["status"] as BookingStatus | undefined;
		const role = req.query["role"] as "guest" | "host" | undefined;

		// Build filter: user can query as guest, host, or both
		const userFilter =
			role === "guest"
				? { guest: req.user.id }
				: role === "host"
					? { host: req.user.id }
					: { $or: [{ guest: req.user.id }, { host: req.user.id }] };

		const filter = {
			...userFilter,
			...(status ? { status } : {}),
		};

		const [bookings, total] = await Promise.all([
			Booking.find(filter)
				.sort({ createdAt: -1 })
				.skip(skip)
				.limit(limit)
				.populate("listing", "title address photos")
				.populate("guest", "name email avatar")
				.populate("host", "name email avatar")
				.lean(),
			Booking.countDocuments(filter),
		]);

		res.status(200).json({
			success: true,
			data: bookings,
			pagination: { page, limit, total, pages: Math.ceil(total / limit) },
		});
	},
);

/**
 * GET /api/v1/bookings/:id
 * Get a single booking. Only the host can access it.
 */
export const getBooking = asyncHandler(async (req: Request, res: Response) => {
	const booking = await Booking.findById(req.params["id"])
		.populate("listing", "title address photos")
		.populate("guest", "name email avatar")
		.populate("host", "name email avatar")
		.populate("conversation", "type status");

	if (!booking) throw new NotFoundError("Booking");

	const isParty =
		booking.guest.toString() === req.user.id ||
		booking.host.toString() === req.user.id;

	if (!isParty) throw new ForbiddenError();

	res.status(200).json({ success: true, data: booking });
});

/**
 * PATCH /api/v1/bookings/:id/confirm
 * Host confirms a pending booking.
 * Upgrades the linked conversation from ENQUIRY to BOOKING type.
 */
export const confirmBooking = asyncHandler(
	async (req: Request, res: Response) => {
		const io = getIo(req);
		const booking = await Booking.findById(req.params["id"]).populate(
			"listing",
			"title",
		);

		if (!booking) throw new NotFoundError("Booking");

		if (booking.host.toString() !== req.user.id) {
			throw new ForbiddenError("Only the host can confirm a booking.");
		}

		if (booking.status !== BookingStatus.PENDING) {
			throw new AppError(
				`Booking cannot be confirmed from status: ${booking.status}.`,
				400,
			);
		}

		booking.status = BookingStatus.CONFIRMED;
		await booking.save();

		// Upgrade conversation type to BOOKING and link the booking
		await Conversation.findOneAndUpdate(
			{
				listing: booking.listing,
				"participants.user": {
					$all: [booking.guest.toString(), booking.host.toString()],
				},
				status: ConversationStatus.ACTIVE,
			},
			{
				$set: {
					type: ConversationType.BOOKING,
					booking: booking._id,
				},
			},
		);

		const listingTitle = getListingTitle(booking.listing);

		await safeNotify(
			() =>
				notifyBookingConfirmed(io, {
					recipientId: booking.guest,
					bookingId: booking._id,
					listingTitle,
					transactionType: booking.transactionType,
				}),
			`notifyBookingConfirmed:${booking.guest.toString()}`,
		);

		// Emit real-time update to both parties
		if (io) {
			[booking.guest.toString(), booking.host.toString()].forEach((userId) => {
				io.to(`user:${userId}`).emit("booking_status_changed", {
					bookingId: booking._id,
					status: BookingStatus.CONFIRMED,
				});
			});
		}

		res.status(200).json({ success: true, data: booking });
	},
);

/**
 * PATCH /api/v1/bookings/:id/cancel
 * Either party can cancel. Closes the linked conversation.
 */
export const cancelBooking = asyncHandler(
	async (req: Request, res: Response) => {
		const io = getIo(req);
		const booking = await Booking.findById(req.params["id"]).populate(
			"listing",
			"title",
		);

		if (!booking) throw new NotFoundError("Booking");

		const isParty =
			booking.guest.toString() === req.user.id ||
			booking.host.toString() === req.user.id;

		if (!isParty) throw new ForbiddenError();

		const cancellableStatuses = [
			BookingStatus.PENDING,
			BookingStatus.CONFIRMED,
		];
		if (!cancellableStatuses.includes(booking.status)) {
			throw new AppError(
				`Booking cannot be cancelled from status: ${booking.status}.`,
				400,
			);
		}

		booking.status = BookingStatus.CANCELLED;
		await booking.save();

		// Close the conversation — no more messaging needed
		await Conversation.findOneAndUpdate(
			{ booking: booking._id },
			{ $set: { status: ConversationStatus.CLOSED } },
		);

		const listingTitle = getListingTitle(booking.listing);

		// Notify the other party
		const otherPartyId =
			booking.guest.toString() === req.user.id ? booking.host : booking.guest;

		await safeNotify(
			() =>
				notifyBookingCancelled(io, {
					recipientId: otherPartyId,
					bookingId: booking._id,
					listingTitle,
					transactionType: booking.transactionType,
				}),
			`notifyBookingCancelled:${otherPartyId.toString()}`,
		);

		if (io) {
			[booking.guest.toString(), booking.host.toString()].forEach((userId) => {
				io.to(`user:${userId}`).emit("booking_status_changed", {
					bookingId: booking._id,
					status: BookingStatus.CANCELLED,
				});
			});
		}

		res.status(200).json({ success: true, data: booking });
	},
);

/**
 * PATCH /api/v1/bookings/:id/activate
 * Mark a booking as ACTIVE when the stay/lease begins.
 * Typically called by the host or by an automated scheduler at startDate.
 */
export const activateBooking = asyncHandler(
	async (req: Request, res: Response) => {
		const booking = await Booking.findById(req.params["id"]);

		if (!booking) throw new NotFoundError("Booking");

		if (booking.host.toString() !== req.user.id) {
			throw new ForbiddenError("Only the host can activate a booking.");
		}

		if (booking.status !== BookingStatus.CONFIRMED) {
			throw new AppError(
				`Booking cannot be activated from status: ${booking.status}.`,
				400,
			);
		}

		booking.status = BookingStatus.ACTIVE;
		await booking.save();

		if (getIo(req)) {
			[booking.guest.toString(), booking.host.toString()].forEach((userId) => {
				getIo(req)!.to(`user:${userId}`).emit("booking_status_changed", {
					bookingId: booking._id,
					status: BookingStatus.ACTIVE,
				});
			});
		}

		res.status(200).json({ success: true, data: booking });
	},
);

/**
 * PATCH /api/v1/bookings/:id/complete
 * Mark a booking as COMPLETED.
 * This is the most important transition — it opens the 14-day review window,
 * closes the booking conversation, and notifies both parties.
 */
export const completeBooking = asyncHandler(
	async (req: Request, res: Response) => {
		const io = getIo(req);
		const booking = await Booking.findById(req.params["id"]).populate(
			"listing",
			"title",
		);

		if (!booking) throw new NotFoundError("Booking");

		if (booking.host.toString() !== req.user.id) {
			throw new ForbiddenError("Only the host can complete a booking.");
		}

		if (booking.status !== BookingStatus.ACTIVE) {
			throw new AppError(
				`Booking cannot be completed from status: ${booking.status}.`,
				400,
			);
		}

		// Opens review window (sets status to COMPLETED + sets reviewWindowExpiresAt)
		await booking.openReviewWindow();

		// Close the booking conversation — communication phase is done
		await Conversation.findOneAndUpdate(
			{ booking: booking._id },
			{ $set: { status: ConversationStatus.CLOSED } },
		);

		const listingTitle = getListingTitle(booking.listing);

		// Open review window — notifies both guest and host
		await openReviewWindow(io, booking._id, listingTitle);

		if (io) {
			[booking.guest.toString(), booking.host.toString()].forEach((userId) => {
				io.to(`user:${userId}`).emit("booking_status_changed", {
					bookingId: booking._id,
					status: BookingStatus.COMPLETED,
				});
			});
		}

		res.status(200).json({
			success: true,
			message: "Booking completed. Review window is now open for 14 days.",
			data: booking,
		});
	},
);

/**
 * GET /api/v1/bookings/:id/review-status
 * Check the review submission status for a completed booking.
 * Tells each party whether they and their counterpart have submitted reviews.
 */
export const getBookingReviewStatus = asyncHandler(
	async (req: Request, res: Response) => {
		const booking = await Booking.findById(req.params["id"]);

		if (!booking) throw new NotFoundError("Booking");

		const isParty =
			booking.guest.toString() === req.user.id ||
			booking.host.toString() === req.user.id;

		if (!isParty) throw new ForbiddenError();

		if (booking.status !== BookingStatus.COMPLETED) {
			throw new AppError(
				"Review status is only available for completed bookings.",
				400,
			);
		}

		const isGuest = booking.guest.toString() === req.user.id;
		const mySubmission = isGuest
			? booking.guestReviewedListing
			: booking.hostReviewedGuest;
		const theirSubmission = isGuest
			? booking.hostReviewedGuest
			: booking.guestReviewedListing;
		const windowOpen = booking.isReviewWindowOpen();

		res.status(200).json({
			success: true,
			data: {
				windowOpen,
				windowExpiresAt: booking.reviewWindowExpiresAt,
				iHaveReviewed: mySubmission,
				counterpartReviewed: theirSubmission,
				bothReviewed: mySubmission && theirSubmission,
				canStillReview: !mySubmission && windowOpen,
			},
		});
	},
);
