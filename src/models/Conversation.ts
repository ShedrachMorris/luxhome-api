import { Schema, model, Model, Types } from "mongoose";
import {
	IConversation,
	IParticipant,
	ILastMessage,
	ConversationType,
	ConversationStatus,
	TransactionType,
	MessageType,
} from "../types";

type ConversationModelType = Model<IConversation>;

const participantSchema = new Schema<IParticipant>(
	{
		user: { type: Schema.Types.ObjectId, ref: "User", required: true },
		role: {
			type: String,
			enum: ["renter", "admin", "host",],
			required: true,
		},
		unreadCount: { type: Number, default: 0, min: 0 },
		lastReadAt: { type: Date, default: null },
		isArchived: { type: Boolean, default: false },
		joinedAt: { type: Date, default: Date.now },
	},
	{ _id: false },
);

const lastMessageSchema = new Schema<ILastMessage>(
	{
		content: { type: String },
		sender: { type: Schema.Types.ObjectId, ref: "User" },
		sentAt: { type: Date },
		type: { type: String, enum: Object.values(MessageType) },
	},
	{ _id: false },
);

const conversationSchema = new Schema<IConversation, ConversationModelType>(
	{
		participants: {
			type: [participantSchema],
			validate: {
				validator: (v: IParticipant[]) => v.length >= 2,
				message: "A conversation must have at least 2 participants.",
			},
		},
		type: {
			type: String,
			enum: Object.values(ConversationType),
			required: true,
		},
		status: {
			type: String,
			enum: Object.values(ConversationStatus),
			default: ConversationStatus.ACTIVE,
		},
		transactionType: {
			type: String,
			enum: Object.values(TransactionType),
			required: true,
		},

		// Context
		listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
		booking: { type: Schema.Types.ObjectId, ref: "Booking", default: null },

		lastMessage: { type: lastMessageSchema, default: undefined },
		metadata: { type: Map, of: String, default: () => new Map() },
	},
	{ timestamps: true },
);

// Indexes
conversationSchema.index({ "participants.user": 1, status: 1 });
conversationSchema.index({ listing: 1 });
conversationSchema.index({ booking: 1 });
conversationSchema.index({ "participants.user": 1, listing: 1 });
conversationSchema.index({ updatedAt: -1 });

// Only one active enquiry per guest per listing
conversationSchema.index(
	{ listing: 1, "participants.user": 1, type: 1 },
	{
		unique: true,
		partialFilterExpression: {
			type: ConversationType.ENQUIRY,
			status: ConversationStatus.ACTIVE,
		},
	},
);

// Instance Methods

conversationSchema.methods.getParticipant = function (
	this: IConversation,
	userId: string | Types.ObjectId,
): IParticipant | undefined {
	return this.participants.find((p) => p.user.toString() === userId.toString());
};

conversationSchema.methods.hasParticipant = function (
	this: IConversation,
	userId: string | Types.ObjectId,
): boolean {
	return this.participants.some((p) => p.user.toString() === userId.toString());
};

conversationSchema.methods.markAsRead = async function (
	this: IConversation,
	userId: string | Types.ObjectId,
): Promise<IConversation> {
	const participant = this.getParticipant(userId);
	if (participant) {
		participant.unreadCount = 0;
		participant.lastReadAt = new Date();
	}
	return this.save();
};

conversationSchema.methods.incrementUnread = function (
	this: IConversation,
	senderId: string | Types.ObjectId,
): void {
	this.participants.forEach((p) => {
		if (p.user.toString() !== senderId.toString()) {
			p.unreadCount += 1;
		}
	});
};

// Called when booking completes — conversation becomes read-only
conversationSchema.methods.close = async function (
	this: IConversation,
): Promise<IConversation> {
	this.status = ConversationStatus.CLOSED;
	return this.save();
};

export const Conversation = model<IConversation, ConversationModelType>(
	"Conversation",
	conversationSchema,
);
