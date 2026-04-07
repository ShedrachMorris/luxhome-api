import { Request, Response } from "express";
import { Notification } from "../models/Notification";
import { NotFoundError } from "../utils/errors";
import { asyncHandler } from "../middleware/errorHandler";

/**
 * GET /api/v1/notifications
 */
export const getNotifications = asyncHandler(
	async (req: Request, res: Response) => {
		const page = Math.max(1, Number(req.query["page"] ?? 1));
		const limit = Math.min(100, Math.max(1, Number(req.query["limit"] ?? 20)));
		const skip = (page - 1) * limit;
		const unreadOnly = req.query["unreadOnly"] === "true";

		const filter: Record<string, unknown> = { recipient: req.user.id };
		if (unreadOnly) filter["isRead"] = false;

		const [notifications, total, unreadCount] = await Promise.all([
			Notification.find(filter)
				.sort({ createdAt: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			Notification.countDocuments(filter),
			Notification.getUnreadCount(req.user.id),
		]);

		res.status(200).json({
			success: true,
			data: notifications,
			unreadCount,
			pagination: { page, limit, total, pages: Math.ceil(total / limit) },
		});
	},
);

/**
 * GET /api/v1/notifications/unread-count
 */
export const getUnreadCount = asyncHandler(
	async (req: Request, res: Response) => {
		const count = await Notification.getUnreadCount(req.user.id);
		res.status(200).json({ success: true, data: { unreadCount: count } });
	},
);

/**
 * PATCH /api/v1/notifications/read-all
 */
export const markAllNotificationsRead = asyncHandler(
	async (req: Request, res: Response) => {
		const result = await Notification.markAllRead(req.user.id);
		res.status(200).json({
			success: true,
			message: "All notifications marked as read.",
			data: { modifiedCount: result.modifiedCount },
		});
	},
);

/**
 * PATCH /api/v1/notifications/:id/read
 */
export const markNotificationRead = asyncHandler(
	async (req: Request, res: Response) => {
		const notification = await Notification.findOne({
			_id: req.params["id"],
			recipient: req.user.id,
		});

		if (!notification) throw new NotFoundError("Notification");

		await notification.markRead();
		res
			.status(200)
			.json({ success: true, message: "Notification marked as read." });
	},
);

/**
 * DELETE /api/v1/notifications/:id
 */
export const deleteNotification = asyncHandler(
	async (req: Request, res: Response) => {
		const result = await Notification.findOneAndDelete({
			_id: req.params["id"],
			recipient: req.user.id,
		});

		if (!result) throw new NotFoundError("Notification");
		res.status(200).json({ success: true, message: "Notification deleted." });
	},
);
