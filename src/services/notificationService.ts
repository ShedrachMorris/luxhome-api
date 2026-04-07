import { Server as SocketServer } from "socket.io";
import { Notification } from "../models/Notification";
import {
	INotification,
	NotificationType,
	NotificationChannel,
	NewMessagePayload,
	BookingRequestedPayload,
	BookingStatusPayload,
	ReviewWindowOpenedPayload,
	ReviewSubmittedPayload,
	ReviewRevealedPayload,
	ReviewFlaggedPayload,
	ReviewModeratedPayload,
	MessageReadPayload,
	NewConversationPayload,
} from "../types";
import { logger } from "../utils/logger";

type IoInstance = SocketServer | null;

// Core helpers
const emitToUser = (
	io: IoInstance,
	userId: string,
	notification: INotification,
): void => {
	if (!io) return;
	io.to(`user:${userId}`).emit("notification", {
		id: notification._id,
		type: notification.type,
		title: notification.title,
		body: notification.body,
		data: Object.fromEntries(notification.data),
		createdAt: notification.createdAt,
	});
};

const createAndEmit = async (
	io: IoInstance,
	payload: {
		recipient: string;
		type: NotificationType;
		title: string;
		body: string;
		data: Map<string, unknown>;
		channels: NotificationChannel[];
	},
): Promise<INotification> => {
	const notification = await Notification.create(payload);
	emitToUser(io, payload.recipient, notification);
	return notification;
};

export const safeNotify = async <T>(
	fn: () => Promise<T>,
	context: string,
): Promise<T | null> => {
	try {
		return await fn();
	} catch (err) {
		logger.warn(`Notification failed [${context}]`, {
			error: (err as Error).message,
		});
		return null;
	}
};

// Messaging
export const notifyNewMessage = async (
	io: IoInstance,
	{
		recipientId,
		senderId,
		senderName,
		conversationId,
		listingTitle,
		messagePreview,
	}: NewMessagePayload,
): Promise<INotification> => {
	const preview =
		messagePreview.length > 80
			? `${messagePreview.slice(0, 80)}…`
			: messagePreview;

	return createAndEmit(io, {
		recipient: recipientId.toString(),
		type: NotificationType.NEW_MESSAGE,
		title: `New message from ${senderName}`,
		body: `Re: ${listingTitle} — ${preview}`,
		data: new Map([
			["senderId", senderId.toString()],
			["conversationId", conversationId.toString()],
			["listingTitle", listingTitle],
		]),
		channels: [NotificationChannel.IN_APP],
	});
};

export const notifyNewConversation = async (
	io: IoInstance,
	{
		recipientId,
		initiatorName,
		conversationId,
		conversationType,
		listingTitle,
	}: NewConversationPayload,
): Promise<INotification> => {
	const bodyMap: Record<string, string> = {
		enquiry: `${initiatorName} has a question about ${listingTitle}.`,
		booking: `${initiatorName} started a booking conversation for ${listingTitle}.`,
		support: `A support conversation has been opened regarding ${listingTitle}.`,
	};

	const body =
		bodyMap[conversationType] ??
		`${initiatorName} started a conversation about ${listingTitle}.`;

	return createAndEmit(io, {
		recipient: recipientId.toString(),
		type: NotificationType.NEW_CONVERSATION,
		title: "New conversation",
		body,
		data: new Map<string, unknown>([
			["conversationId", conversationId.toString()],
			["conversationType", conversationType],
			["listingTitle", listingTitle],
		]),
		channels: [NotificationChannel.IN_APP],
	});
};

// Booking lifecycle
export const notifyBookingRequested = async (
	io: IoInstance,
	{
		hostId,
		guestName,
		bookingId,
		listingTitle,
		startDate,
		endDate,
		transactionType,
	}: BookingRequestedPayload,
): Promise<INotification> => {
	return createAndEmit(io, {
		recipient: hostId.toString(),
		type: NotificationType.BOOKING_REQUESTED,
		title: "New booking request",
		body: `${guestName} has requested a ${transactionType.replace("_", " ")} at ${listingTitle}.`,
		data: new Map<string, unknown>([
			["bookingId", bookingId.toString()],
			["listingTitle", listingTitle],
			["guestName", guestName],
			["startDate", startDate.toISOString()],
			["endDate", endDate.toISOString()],
			["transactionType", transactionType],
		]),
		channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL],
	});
};

export const notifyBookingConfirmed = async (
	io: IoInstance,
	{
		recipientId,
		bookingId,
		listingTitle,
		transactionType,
	}: BookingStatusPayload,
): Promise<INotification> => {
	return createAndEmit(io, {
		recipient: recipientId.toString(),
		type: NotificationType.BOOKING_CONFIRMED,
		title: "Booking confirmed",
		body: `Your ${transactionType.replace("_", " ")} at ${listingTitle} has been confirmed.`,
		data: new Map<string, unknown>([
			["bookingId", bookingId.toString()],
			["listingTitle", listingTitle],
			["transactionType", transactionType],
		]),
		channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL],
	});
};

export const notifyBookingCancelled = async (
	io: IoInstance,
	{
		recipientId,
		bookingId,
		listingTitle,
		transactionType,
	}: BookingStatusPayload,
): Promise<INotification> => {
	return createAndEmit(io, {
		recipient: recipientId.toString(),
		type: NotificationType.BOOKING_CANCELLED,
		title: "Booking cancelled",
		body: `Your ${transactionType.replace("_", " ")} at ${listingTitle} has been cancelled.`,
		data: new Map<string, unknown>([
			["bookingId", bookingId.toString()],
			["listingTitle", listingTitle],
			["transactionType", transactionType],
		]),
		channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL],
	});
};

// Review lifecycle
// Fires for both guest and host when booking completes
export const notifyReviewWindowOpened = async (
	io: IoInstance,
	{
		recipientId,
		bookingId,
		listingTitle,
		reviewType,
		windowExpiresAt,
	}: ReviewWindowOpenedPayload,
): Promise<INotification> => {
	const subject = reviewType === "listing" ? listingTitle : "your guest";

	return createAndEmit(io, {
		recipient: recipientId.toString(),
		type: NotificationType.REVIEW_WINDOW_OPENED,
		title: "Leave a review",
		body: `Your stay at ${listingTitle} is complete. Share your experience about ${subject} before ${windowExpiresAt.toDateString()}.`,
		data: new Map<string, unknown>([
			["bookingId", bookingId.toString()],
			["listingTitle", listingTitle],
			["reviewType", reviewType],
			["windowExpiresAt", windowExpiresAt.toISOString()],
		]),
		channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL],
	});
};

// Fires when counterpart submits their review — nudge the other party
export const notifyCounterpartReviewSubmitted = async (
	io: IoInstance,
	{ recipientId, bookingId, listingTitle }: ReviewSubmittedPayload,
): Promise<INotification> => {
	return createAndEmit(io, {
		recipient: recipientId.toString(),
		type: NotificationType.REVIEW_SUBMITTED,
		title: "Your counterpart left a review",
		body: `A review has been submitted for your stay at ${listingTitle}. Submit yours to reveal both reviews.`,
		data: new Map<string, unknown>([
			["bookingId", bookingId.toString()],
			["listingTitle", listingTitle],
		]),
		channels: [NotificationChannel.IN_APP],
	});
};

// Fires for both parties when both reviews are revealed
export const notifyReviewsRevealed = async (
	io: IoInstance,
	{ recipientId, bookingId, listingTitle, reviewType }: ReviewRevealedPayload,
): Promise<INotification> => {
	return createAndEmit(io, {
		recipient: recipientId.toString(),
		type: NotificationType.REVIEW_REVEALED,
		title: "Reviews are now visible",
		body: `Both reviews for ${listingTitle} are now public.`,
		data: new Map<string, unknown>([
			["bookingId", bookingId.toString()],
			["listingTitle", listingTitle],
			["reviewType", reviewType],
		]),
		channels: [NotificationChannel.IN_APP],
	});
};

export const notifyReviewFlagged = async (
	io: IoInstance,
	{ moderatorIds, reviewId, reviewType, flagCount }: ReviewFlaggedPayload,
): Promise<INotification[]> => {
	const results = await Promise.allSettled(
		moderatorIds.map((modId) =>
			createAndEmit(io, {
				recipient: modId.toString(),
				type: NotificationType.REVIEW_FLAGGED,
				title: "Review flagged for moderation",
				body: `A ${reviewType} review has been flagged ${flagCount} time(s) and requires moderation.`,
				data: new Map<string, unknown>([
					["reviewId", reviewId.toString()],
					["reviewType", reviewType],
					["flagCount", flagCount],
				]),
				channels: [NotificationChannel.IN_APP],
			}),
		),
	);

	return results
		.filter(
			(r): r is PromiseFulfilledResult<INotification> =>
				r.status === "fulfilled",
		)
		.map((r) => r.value);
};

export const notifyReviewModerated = async (
	io: IoInstance,
	{ recipientId, reviewId, decision, moderationNote }: ReviewModeratedPayload,
): Promise<INotification> => {
	return createAndEmit(io, {
		recipient: recipientId.toString(),
		type: NotificationType.REVIEW_MODERATED,
		title: `Your review has been ${decision}`,
		body:
			moderationNote ?? `Your review has been ${decision} after moderation.`,
		data: new Map<string, unknown>([
			["reviewId", reviewId.toString()],
			["decision", decision],
		]),
		channels: [NotificationChannel.IN_APP],
	});
};

export const notifyMessageRead = async (
	io: IoInstance,
	{ recipientId, readerId, readerName, conversationId }: MessageReadPayload,
): Promise<INotification> => {
	return createAndEmit(io, {
		recipient: recipientId.toString(),
		type: NotificationType.MESSAGE_READ,
		title: `${readerName} read your message`,
		body: "Your message has been read.",
		data: new Map([
			["readerId", readerId.toString()],
			["conversationId", conversationId.toString()],
		]),
		channels: [NotificationChannel.IN_APP],
	});
};
