import { Schema, model, Model, Types } from "mongoose";
import {
	INotification,
	INotificationModel,
	NotificationType,
	NotificationChannel,
} from "../types";

type NotificationModelType = Model<INotification> & INotificationModel;

const notificationSchema = new Schema<INotification, NotificationModelType>(
	{
		recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
		type: {
			type: String,
			enum: Object.values(NotificationType),
			required: true,
		},
		title: { type: String, required: true, trim: true, maxlength: 200 },
		body: { type: String, required: true, trim: true, maxlength: 500 },
		data: { type: Map, of: Schema.Types.Mixed, default: () => new Map() },
		isRead: { type: Boolean, default: false },
		readAt: { type: Date, default: null },
		channels: [{ type: String, enum: Object.values(NotificationChannel) }],
		deliveredAt: { type: Date, default: null },
	},
	{ timestamps: true },
);

// Indexes
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, type: 1 });
notificationSchema.index(
	{ createdAt: 1 },
	{ expireAfterSeconds: 90 * 24 * 60 * 60 },
); // TTL: 90 days

// Instance methods
notificationSchema.methods.markRead = async function (
	this: INotification,
): Promise<INotification> {
	this.isRead = true;
	this.readAt = new Date();
	return this.save();
};

// Static methods
notificationSchema.statics.getUnreadCount = function (
	userId: string | Types.ObjectId,
): Promise<number> {
	return this.countDocuments({ recipient: userId, isRead: false });
};

notificationSchema.statics.markAllRead = function (
	userId: string | Types.ObjectId,
): Promise<{ modifiedCount: number }> {
	return this.updateMany(
		{ recipient: userId, isRead: false },
		{ $set: { isRead: true, readAt: new Date() } },
	);
};

export const Notification = model<INotification, NotificationModelType>(
	"Notification",
	notificationSchema,
);
