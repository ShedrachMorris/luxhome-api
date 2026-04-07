import { Request, Response } from "express";
import { Server as SocketServer } from "socket.io";
import { Conversation } from "../models/Conversation";
import { Message } from "../models/Message";
import { MessageType, ConversationStatus } from "../types";
import { NotFoundError, ForbiddenError, AppError } from "../utils/errors";
import { asyncHandler } from "../middleware/errorHandler";
import {
	notifyNewMessage,
	notifyMessageRead,
	safeNotify,
} from "../services/notificationService";

const EDIT_WINDOW_MS = 15 * 60 * 1000;

const getIo = (req: Request): SocketServer | null =>
	(req.app.get("io") as SocketServer) ?? null;

/**
 * POST /api/v1/conversations/:conversationId/messages
 * Send a message. Closed conversations reject new messages.
 */
export const sendMessage = asyncHandler(async (req: Request, res: Response) => {
	const { conversationId } = req.params as { conversationId: string };
	const {
		content,
		type = MessageType.TEXT,
		attachments = [],
		replyTo,
	} = req.body as {
		content?: string;
		type?: MessageType;
		attachments?: Array<{
			url: string;
			filename: string;
			mimeType: string;
			size: number;
		}>;
		replyTo?: string;
	};
	const io = getIo(req);
	const senderId = req.user.id;

	const conversation = await Conversation.findById(conversationId).populate(
		"listing",
		"title",
	);

	if (!conversation) throw new NotFoundError("Conversation");

	// Closed conversations are read-only archives — no new messages
	if (conversation.status === ConversationStatus.CLOSED) {
		throw new AppError(
			"This conversation is closed and no longer accepts messages.",
			403,
		);
	}

	if (!conversation.hasParticipant(senderId)) {
		throw new ForbiddenError("You are not a participant in this conversation.");
	}

	if (replyTo) {
		const parent = await Message.findOne({
			_id: replyTo,
			conversation: conversationId,
		});
		if (!parent)
			throw new AppError(
				"replyTo message not found in this conversation.",
				400,
			);
	}

	const message = await Message.create({
		conversation: conversationId,
		sender: senderId,
		content,
		type,
		attachments,
		replyTo: replyTo ?? null,
		readBy: [{ user: senderId, readAt: new Date() }],
	});

	// Update conversation's lastMessage snapshot and increment unread for others
	const listing = conversation.listing as unknown as { title?: string } | null;
	conversation.lastMessage = {
		content: type === MessageType.TEXT ? (content ?? "") : `[${type}]`,
		sender: message.sender,
		sentAt: new Date(),
		type,
	};
	conversation.incrementUnread(senderId);
	await conversation.save();

	await message.populate("sender", "name email avatar");
	if (replyTo) await message.populate("replyTo");

	if (io) {
		io.to(`conversation:${conversationId}`).emit("new_message", {
			conversationId,
			message: message.toObject(),
		});
	}

	const listingTitle = listing?.title ?? "your property";
	const recipients = conversation.participants.filter(
		(p) => p.user.toString() !== senderId,
	);

	await Promise.allSettled(
		recipients.map((p) =>
			safeNotify(
				() =>
					notifyNewMessage(io, {
						recipientId: p.user,
						senderId,
						senderName: req.user.name,
						conversationId,
						listingTitle,
						messagePreview:
							type === MessageType.TEXT ? (content ?? "") : `[${type}]`,
					}),
				`notifyNewMessage:${p.user.toString()}`,
			),
		),
	);

	res.status(201).json({ success: true, data: message });
});

/**
 * GET /api/v1/conversations/:conversationId/messages
 */
export const getMessages = asyncHandler(async (req: Request, res: Response) => {
	const { conversationId } = req.params as { conversationId: string };
	const page = Math.max(1, Number(req.query["page"] ?? 1));
	const limit = Math.min(100, Math.max(1, Number(req.query["limit"] ?? 50)));
	const skip = (page - 1) * limit;
	const before = req.query["before"] as string | undefined;

	const conversation = await Conversation.findById(conversationId);
	if (!conversation) throw new NotFoundError("Conversation");
	if (!conversation.hasParticipant(req.user.id)) throw new ForbiddenError();

	const filter: Record<string, unknown> = {
		conversation: conversationId,
		isDeleted: false,
	};
	if (before) filter["createdAt"] = { $lt: new Date(before) };

	const [messages, total] = await Promise.all([
		Message.find(filter)
			.sort({ createdAt: -1 })
			.skip(skip)
			.limit(limit)
			.populate("sender", "name email avatar")
			.populate("replyTo", "content sender type")
			.lean(),
		Message.countDocuments(filter),
	]);

	res.status(200).json({
		success: true,
		data: messages.reverse(),
		pagination: { page, limit, total, pages: Math.ceil(total / limit) },
	});
});

/**
 * PATCH /api/v1/messages/:id — Edit a message (15-minute window, sender only)
 */
export const editMessage = asyncHandler(async (req: Request, res: Response) => {
	const { content } = req.body as { content: string };
	const message = await Message.findById(req.params["id"]);

	if (!message || message.isDeleted) throw new NotFoundError("Message");
	if (message.sender.toString() !== req.user.id) {
		throw new ForbiddenError("You can only edit your own messages.");
	}
	if (message.type !== MessageType.TEXT) {
		throw new AppError("Only text messages can be edited.", 400);
	}
	if (Date.now() - message.createdAt.getTime() > EDIT_WINDOW_MS) {
		throw new ForbiddenError("Edit window has expired (15 minutes).");
	}

	message.content = content;
	message.isEdited = true;
	message.editedAt = new Date();
	await message.save();

	const io = getIo(req);
	if (io) {
		io.to(`conversation:${message.conversation.toString()}`).emit(
			"message_edited",
			{
				messageId: message._id,
				content: message.content,
				editedAt: message.editedAt,
			},
		);
	}

	res.status(200).json({ success: true, data: message });
});

/**
 * DELETE /api/v1/messages/:id — Soft-delete (sender only)
 */
export const deleteMessage = asyncHandler(
	async (req: Request, res: Response) => {
		const message = await Message.findById(req.params["id"]);

		if (!message || message.isDeleted) throw new NotFoundError("Message");
		if (message.sender.toString() !== req.user.id) {
			throw new ForbiddenError("You can only delete your own messages.");
		}

		await message.softDelete();

		const io = getIo(req);
		if (io) {
			io.to(`conversation:${message.conversation.toString()}`).emit(
				"message_deleted",
				{
					messageId: message._id,
					conversationId: message.conversation,
				},
			);
		}

		res.status(200).json({ success: true, message: "Message deleted." });
	},
);

/**
 * PATCH /api/v1/messages/:id/read — Mark as read (idempotent)
 */
export const markMessageRead = asyncHandler(
	async (req: Request, res: Response) => {
		const message = await Message.findById(req.params["id"]).populate(
			"sender",
			"name",
		);

		if (!message || message.isDeleted) throw new NotFoundError("Message");

		const conversation = await Conversation.findById(message.conversation);
		if (!conversation?.hasParticipant(req.user.id)) throw new ForbiddenError();

		const alreadyRead = message.isReadBy(req.user.id);

		if (!alreadyRead) {
			message.markReadBy(req.user.id);
			await message.save();

			const io = getIo(req);
			if (io) {
				io.to(`conversation:${message.conversation.toString()}`).emit(
					"message_read",
					{
						messageId: message._id,
						readBy: req.user.id,
						readAt: new Date(),
					},
				);
			}

			const sender = message.sender as unknown as {
				_id: { toString(): string };
				name: string;
			};
			if (sender._id.toString() !== req.user.id) {
				await safeNotify(
					() =>
						notifyMessageRead(getIo(req), {
							recipientId: sender._id.toString(),
							readerId: req.user.id,
							readerName: req.user.name,
							conversationId: message.conversation,
						}),
					`notifyMessageRead:${sender._id.toString()}`,
				);
			}
		}

		res.status(200).json({
			success: true,
			message: alreadyRead
				? "Already marked as read."
				: "Message marked as read.",
		});
	},
);

/**
 * GET /api/v1/conversations/:conversationId/messages/unread
 */
export const getUnreadCount = asyncHandler(
	async (req: Request, res: Response) => {
		const { conversationId } = req.params as { conversationId: string };

		const conversation = await Conversation.findById(conversationId);
		if (!conversation) throw new NotFoundError("Conversation");
		if (!conversation.hasParticipant(req.user.id)) throw new ForbiddenError();

		const participant = conversation.getParticipant(req.user.id);

		res.status(200).json({
			success: true,
			data: { unreadCount: participant?.unreadCount ?? 0 },
		});
	},
);
