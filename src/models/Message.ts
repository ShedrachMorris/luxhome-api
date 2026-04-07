import { Schema, model, Model, Types } from "mongoose";
import { IMessage, IAttachment, IReadReceipt, MessageType } from "../types";

type MessageModel = Model<IMessage>;

const attachmentSchema = new Schema<IAttachment>(
	{
		url: { type: String, required: true },
		filename: { type: String, required: true },
		mimeType: { type: String, required: true },
		size: { type: Number, required: true },
	},
	{ _id: false },
);

const readReceiptSchema = new Schema<IReadReceipt>(
	{
		user: { type: Schema.Types.ObjectId, ref: "User", required: true },
		readAt: { type: Date, default: Date.now },
	},
	{ _id: false },
);

const messageSchema = new Schema<IMessage, MessageModel>(
	{
		conversation: {
			type: Schema.Types.ObjectId,
			ref: "Conversation",
			required: true,
		},
		sender: {
			type: Schema.Types.ObjectId,
			ref: "User",
			required: true,
		},
		content: {
			type: String,
			trim: true,
			maxlength: [5000, "Message content cannot exceed 5000 characters"],
		},
		type: {
			type: String,
			enum: Object.values(MessageType),
			default: MessageType.TEXT,
		},
		attachments: { type: [attachmentSchema], default: [] },
		readBy: { type: [readReceiptSchema], default: [] },
		replyTo: { type: Schema.Types.ObjectId, ref: "Message", default: null },
		isEdited: { type: Boolean, default: false },
		editedAt: { type: Date, default: null },
		isDeleted: { type: Boolean, default: false },
		deletedAt: { type: Date, default: null },
		metadata: { type: Map, of: String, default: () => new Map() },
	},
	{ timestamps: true },
);

// Indexes
messageSchema.index({ conversation: 1, createdAt: -1 });
messageSchema.index({ conversation: 1, isDeleted: 1, createdAt: -1 });
messageSchema.index({ sender: 1, createdAt: -1 });

// Pre-validate: text messages require content
messageSchema.pre("validate", function (next) {
	if (this.type === MessageType.TEXT && !this.content) {
		return next(new Error("Text messages must have content."));
	}
	next();
});

// Instance methods
messageSchema.methods.isReadBy = function (
	this: IMessage,
	userId: string | Types.ObjectId,
): boolean {
	return this.readBy.some((r) => r.user.toString() === userId.toString());
};

messageSchema.methods.markReadBy = function (
	this: IMessage,
	userId: string | Types.ObjectId,
): IMessage {
	if (!this.isReadBy(userId)) {
		this.readBy.push({
			user: new Types.ObjectId(userId.toString()),
			readAt: new Date(),
		});
	}
	return this;
};

messageSchema.methods.softDelete = async function (
	this: IMessage,
): Promise<IMessage> {
	this.isDeleted = true;
	this.deletedAt = new Date();
	this.content = "[Message deleted]";
	this.attachments = [];
	return this.save();
};

export const Message = model<IMessage, MessageModel>("Message", messageSchema);
