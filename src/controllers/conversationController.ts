import { Request, Response } from "express";
import { Server as SocketServer } from "socket.io";
import { Conversation } from "../models/Conversation";
import { Message } from "../models/Message";
import {
	ConversationType,
	ConversationStatus,
	TransactionType,
} from "../types";
import { NotFoundError, ForbiddenError, AppError } from "../utils/errors";
import { asyncHandler } from "../middleware/errorHandler";
import {
	notifyNewConversation,
	safeNotify,
} from "../services/notificationService";

const getIo = (req: Request): SocketServer | null =>
	(req.app.get("io") as SocketServer) ?? null;

/**
 * POST /api/v1/conversations
 * Create a conversation — always linked to a listing and a transaction type.
 * For ENQUIRY type: prevents duplicate active enquiries per guest+listing pair.
 * For BOOKING type: links the conversation to a confirmed booking.
 */
export const createConversation = asyncHandler(
	async (req: Request, res: Response) => {
		const {
			participants,
			type = ConversationType.ENQUIRY,
			transactionType,
			listingId,
			bookingId,
			metadata,
		} = req.body as {
			participants: string[];
			type?: ConversationType;
			transactionType: TransactionType;
			listingId: string;
			bookingId?: string;
			metadata?: Record<string, string>;
		};
		const io = getIo(req);
		const currentUserId = req.user.id;

		if (!listingId) throw new AppError("listingId is required.", 400);
		if (!transactionType)
			throw new AppError("transactionType is required.", 400);

		if (type === ConversationType.BOOKING && !bookingId) {
			throw new AppError(
				"bookingId is required for booking conversations.",
				400,
			);
		}

		const allParticipants = [...new Set([currentUserId, ...participants])];

		// Determine each participant's role in this conversation
		// Convention: the initiating user is a guest in an enquiry/booking context
		const participantDocs = allParticipants.map((uid, index) => ({
			user: uid,
			role: index === 0 ? "guest" : "host",
		}));

		// Prevent duplicate active enquiry conversations
		if (type === ConversationType.ENQUIRY) {
			const existing = await Conversation.findOne({
				listing: listingId,
				type: ConversationType.ENQUIRY,
				status: ConversationStatus.ACTIVE,
				"participants.user": { $all: allParticipants },
			}).populate("participants.user", "name email avatar");

			if (existing) {
				res
					.status(200)
					.json({ success: true, data: existing, isExisting: true });
				return;
			}
		}

		const conversation = await Conversation.create({
			participants: participantDocs,
			type,
			status: ConversationStatus.ACTIVE,
			transactionType,
			listing: listingId,
			booking: bookingId ?? null,
			metadata: metadata ? new Map(Object.entries(metadata)) : undefined,
		});

		await conversation.populate("participants.user", "name email avatar");
		await conversation.populate("listing", "title");

		const listing = conversation.listing as unknown as { title?: string } | null;
		const listingTitle = listing?.title ?? "a listing";

		// Notify participants other than the creator
		const others = allParticipants.filter((id) => id !== currentUserId);
		await Promise.allSettled(
			others.map((recipientId) =>
				safeNotify(
					() =>
						notifyNewConversation(io, {
							recipientId,
							initiatorName: req.user.name,
							conversationId: conversation._id,
							conversationType: type,
							listingTitle: listingTitle ?? "a listing",
						}),
					`notifyNewConversation:${recipientId}`,
				),
			),
		);

		res
			.status(201)
			.json({ success: true, data: conversation, isExisting: false });
	},
);

/**
 * GET /api/v1/conversations
 * Get all active conversations for the authenticated user.
 * Supports filtering by type, listing, and booking.
 */
export const getUserConversations = asyncHandler(
	async (req: Request, res: Response) => {
		const page = Math.max(1, Number(req.query["page"] ?? 1));
		const limit = Math.min(100, Math.max(1, Number(req.query["limit"] ?? 20)));
		const skip = (page - 1) * limit;
		const userId = req.user.id;

		// Optional filters
		const type = req.query["type"] as ConversationType | undefined;
		const listingId = req.query["listingId"] as string | undefined;
		const bookingId = req.query["bookingId"] as string | undefined;

		const filter: Record<string, unknown> = {
			"participants.user": userId,
			status: { $ne: ConversationStatus.ARCHIVED },
		};
		if (type) filter["type"] = type;
		if (listingId) filter["listing"] = listingId;
		if (bookingId) filter["booking"] = bookingId;

		const [conversations, total] = await Promise.all([
			Conversation.find(filter)
				.sort({ updatedAt: -1 })
				.skip(skip)
				.limit(limit)
				.populate("participants.user", "name email avatar")
				.populate("listing", "title address")
				.populate("booking", "status transactionType startDate endDate")
				.lean(),
			Conversation.countDocuments(filter),
		]);

		const enriched = conversations.map((conv) => {
			const me = conv.participants.find((p) => p.user.toString() === userId);
			return { ...conv, myUnreadCount: me?.unreadCount ?? 0 };
		});

		res.status(200).json({
			success: true,
			data: enriched,
			pagination: { page, limit, total, pages: Math.ceil(total / limit) },
		});
	},
);

/**
 * GET /api/v1/conversations/:id
 * Get a single conversation. Only participants can access it.
 */
export const getConversation = asyncHandler(
	async (req: Request, res: Response) => {
		const conversation = await Conversation.findById(req.params["id"])
			.populate("participants.user", "name email avatar")
			.populate("listing", "title address photos")
			.populate(
				"booking",
				"status transactionType startDate endDate totalPrice",
			)
			.lean();

		if (!conversation) throw new NotFoundError("Conversation");

		const isMember = conversation.participants.some(
			(p) => p.user.toString() === req.user.id,
		);
		if (!isMember) throw new ForbiddenError();

		res.status(200).json({ success: true, data: conversation });
	},
);

/**
 * PATCH /api/v1/conversations/:id/read
 * Reset unread count and bulk-mark all messages as read for the requesting user.
 */
export const markConversationRead = asyncHandler(
	async (req: Request, res: Response) => {
		const conversation = await Conversation.findById(req.params["id"]);
		if (!conversation) throw new NotFoundError("Conversation");
		if (!conversation.hasParticipant(req.user.id)) throw new ForbiddenError();

		await conversation.markAsRead(req.user.id);

		await Message.updateMany(
			{
				conversation: conversation._id,
				"readBy.user": { $ne: req.user.id },
				isDeleted: false,
			},
			{ $addToSet: { readBy: { user: req.user.id, readAt: new Date() } } },
		);

		res
			.status(200)
			.json({ success: true, message: "Conversation marked as read." });
	},
);

/**
 * DELETE /api/v1/conversations/:id
 * Archive the conversation for the requesting user only.
 */
export const archiveConversation = asyncHandler(
	async (req: Request, res: Response) => {
		const conversation = await Conversation.findById(req.params["id"]);
		if (!conversation) throw new NotFoundError("Conversation");

		const participant = conversation.getParticipant(req.user.id);
		if (!participant) throw new ForbiddenError();

		participant.isArchived = true;
		await conversation.save();

		res.status(200).json({ success: true, message: "Conversation archived." });
	},
);
