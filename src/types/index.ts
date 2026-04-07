import { Types, Document } from "mongoose";

// Platform Enums

export enum TransactionType {
	SHORT_TERM_RENTAL = "short_term_rental", // Airbnb-style nightly booking
	LONG_TERM_LEASE = "long_term_lease", // Monthly tenancy
	PURCHASE = "purchase", // Property sale
}

export enum BookingStatus {
	PENDING = "pending", // Guest requested, awaiting host approval
	CONFIRMED = "confirmed", // Host approved
	ACTIVE = "active", // Stay/lease in progress
	COMPLETED = "completed", // Transaction finished — review window opens
	CANCELLED = "cancelled", // Cancelled before completion
	DISPUTED = "disputed", // Under dispute resolution
}

// Conversation Enums

export enum ConversationType {
	ENQUIRY = "enquiry", // Pre-booking questions about a listing
	BOOKING = "booking", // Conversation tied to a confirmed booking
	SUPPORT = "support", // Platform support conversation
}

export enum ConversationStatus {
	ACTIVE = "active",
	CLOSED = "closed", // Transaction ended, conversation read-only
	ARCHIVED = "archived", // Manually archived by a participant
}

// Message Enums 

export enum MessageType {
	TEXT = "text",
	IMAGE = "image",
	FILE = "file",
	SYSTEM = "system", // Platform-generated: "Booking confirmed", "Check-in tomorrow"
}

// Review Enums

export enum ReviewStatus {
	PENDING = "pending",
	APPROVED = "approved",
	REJECTED = "rejected",
	FLAGGED = "flagged",
}

// Blind review visibility — neither party sees the other's review
// until both submit or the window closes
export enum ReviewVisibilityStatus {
	SUBMITTED = "submitted", // This party submitted, waiting for counterpart
	REVEALED = "revealed", // Both submitted or window closed
	WINDOW_CLOSED = "window_closed", // Window expired without counterpart submitting
}

export enum FlagReason {
	SPAM = "spam",
	INAPPROPRIATE = "inappropriate",
	OFFENSIVE = "offensive",
	FAKE = "fake",
	HARASSMENT = "harassment",
	OTHER = "other",
}

// Tags for listing reviews
export enum ListingReviewTag {
	GREAT_LOCATION = "great_location",
	SPOTLESS = "spotless",
	ACCURATE_LISTING = "accurate_listing",
	GREAT_VALUE = "great_value",
	RESPONSIVE_HOST = "responsive_host",
	SMOOTH_CHECK_IN = "smooth_check_in",
}

// Tags for guest/buyer reviews
export enum PartyReviewTag {
	RESPECTFUL = "respectful",
	COMMUNICATIVE = "communicative",
	LEFT_PLACE_CLEAN = "left_place_clean",
	FOLLOWED_RULES = "followed_rules",
	LATE_PAYMENT = "late_payment",
	CAUSED_DAMAGE = "caused_damage",
	UNRELIABLE = "unreliable",
}

// Notification Enums

export enum NotificationType {
	// Messaging
	NEW_MESSAGE = "new_message",
	NEW_CONVERSATION = "new_conversation",
	MESSAGE_READ = "message_read",
	// Booking lifecycle
	BOOKING_REQUESTED = "booking_requested",
	BOOKING_CONFIRMED = "booking_confirmed",
	BOOKING_CANCELLED = "booking_cancelled",
	BOOKING_COMPLETED = "booking_completed",
	// Review lifecycle
	REVIEW_WINDOW_OPENED = "review_window_opened", // Booking completed — you can now review
	REVIEW_SUBMITTED = "review_submitted", // Counterpart submitted — submit yours
	REVIEW_REVEALED = "review_revealed", // Both reviews now visible
	REVIEW_RECEIVED = "review_received", // Your listing/profile got a review
	REVIEW_FLAGGED = "review_flagged", // Moderator alert
	REVIEW_MODERATED = "review_moderated", // Outcome of moderation
	// Reminders
	CHECK_IN_REMINDER = "check_in_reminder",
	CHECK_OUT_REMINDER = "check_out_reminder",
	LEASE_EXPIRY_WARNING = "lease_expiry_warning",
}

export enum NotificationChannel {
	IN_APP = "in_app",
	EMAIL = "email",
	PUSH = "push",
}

export enum UserRole {
	RENTER = "renter",
	HOST = "host",
	ADMIN = "admin",
}

// Shared Subdocument Interfaces

export interface IParticipant {
	user: Types.ObjectId;
	role: UserRole ; 
	unreadCount: number;
	lastReadAt: Date | null;
	isArchived: boolean;
	joinedAt: Date;
}

export interface ILastMessage {
	content: string;
	sender: Types.ObjectId;
	sentAt: Date;
	type: MessageType;
}

export interface IAttachment {
	url: string;
	filename: string;
	mimeType: string;
	size: number;
}

export interface IReadReceipt {
	user: Types.ObjectId;
	readAt: Date;
}

export interface IModerationFlag {
	flaggedBy: Types.ObjectId;
	reason: FlagReason;
	details?: string;
	flaggedAt: Date;
}

// Listing Rating Dimensions

export interface IListingRatings {
	overall: number;
	cleanliness: number; // How clean was the property
	accuracy: number; // Did it match the listing description
	checkIn: number; // How smooth was the check-in process
	communication: number; // How responsive was the host
	location: number; // Quality of the location
	value: number; // Worth the price paid
}

// Conversation Document

export interface IConversation extends Document {
	_id: Types.ObjectId;
	participants: IParticipant[];
	type: ConversationType;
	status: ConversationStatus;

	// Context — what this conversation is about
	listing: Types.ObjectId; // Always linked to a listing
	booking?: Types.ObjectId; // Linked once a booking exists
	transactionType: TransactionType;

	lastMessage?: ILastMessage;
	metadata: Map<string, string>;
	createdAt: Date;
	updatedAt: Date;

	// Methods
	getParticipant(userId: string | Types.ObjectId): IParticipant | undefined;
	hasParticipant(userId: string | Types.ObjectId): boolean;
	markAsRead(userId: string | Types.ObjectId): Promise<IConversation>;
	incrementUnread(senderId: string | Types.ObjectId): void;
	close(): Promise<IConversation>;
}

// Message Document

export interface IMessage extends Document {
	_id: Types.ObjectId;
	conversation: Types.ObjectId;
	sender: Types.ObjectId;
	content?: string;
	type: MessageType;
	attachments: IAttachment[];
	readBy: IReadReceipt[];
	replyTo: Types.ObjectId | null;
	isEdited: boolean;
	editedAt: Date | null;
	isDeleted: boolean;
	deletedAt: Date | null;
	systemEvent?: string; // For MessageType.SYSTEM — 'booking_confirmed', 'check_in_reminder'
	createdAt: Date;
	updatedAt: Date;
	metadata?: Record<string, string>,

	// Methods
	isReadBy(userId: string | Types.ObjectId): boolean;
	markReadBy(userId: string | Types.ObjectId): IMessage;
	softDelete(): Promise<IMessage>;
}

// Booking Document

export interface IBooking extends Document {
	_id: Types.ObjectId;
	listing: Types.ObjectId;
	guest: Types.ObjectId;
	host: Types.ObjectId;
	transactionType: TransactionType;
	status: BookingStatus;

	// Dates
	startDate: Date; // Check-in / lease start / purchase agreement date
	endDate: Date; // Check-out / lease end / purchase completion date

	// Financial
	totalPrice: number;
	currency: string;

	// Review tracking — who has submitted reviews
	guestReviewedListing: boolean; // Guest reviewed the listing
	hostReviewedGuest: boolean; // Host reviewed the guest

	reviewWindowExpiresAt: Date; // 14 days after endDate
	conversation?: Types.ObjectId; // The conversation tied to this booking

	createdAt: Date;
	updatedAt: Date;

	// Methods
	isReviewWindowOpen(): boolean;
	openReviewWindow(): Promise<IBooking>;
}

// Listing Review Document

export interface IListingReview extends Document {
	_id: Types.ObjectId;
	booking: Types.ObjectId;
	listing: Types.ObjectId;
	reviewer: Types.ObjectId; // The guest
	host: Types.ObjectId; // For notifications + display

	transactionType: TransactionType;
	ratings: IListingRatings;
	comment?: string;
	tags: ListingReviewTag[];
	photos: string[];

	// Blind review
	visibilityStatus: ReviewVisibilityStatus;
	isVisible: boolean;

	// Moderation
	status: ReviewStatus;
	flags: IModerationFlag[];
	moderatedBy: Types.ObjectId | null;
	moderatedAt: Date | null;
	moderationNote: string | null;

	isAnonymous: boolean;
	createdAt: Date;
	updatedAt: Date;

	// Methods
	reveal(): Promise<IListingReview>;
	addFlag(
		userId: string | Types.ObjectId,
		reason: FlagReason,
		details?: string,
	): Promise<IListingReview>;
	moderate(
		moderatorId: string | Types.ObjectId,
		decision: "approved" | "rejected",
		note?: string,
	): Promise<IListingReview>;
}

export interface IListingReviewModel {
	getListingStats(listingId: string | Types.ObjectId): Promise<{
		avgOverall: number;
		avgCleanliness: number;
		avgAccuracy: number;
		avgCheckIn: number;
		avgCommunication: number;
		avgLocation: number;
		avgValue: number;
		count: number;
	}>;
}

// Party Review Document (host reviews guest, seller reviews buyer)

export interface IPartyReview extends Document {
	_id: Types.ObjectId;
	booking: Types.ObjectId;
	reviewer: Types.ObjectId; // Host or seller
	reviewee: Types.ObjectId; // Guest or buyer
	transactionType: TransactionType;

	rating: number;
	comment?: string;
	tags: PartyReviewTag[];

	// Blind review
	visibilityStatus: ReviewVisibilityStatus;
	isVisible: boolean;

	// Moderation
	status: ReviewStatus;
	flags: IModerationFlag[];
	moderatedBy: Types.ObjectId | null;
	moderatedAt: Date | null;
	moderationNote: string | null;

	isAnonymous: boolean;
	createdAt: Date;
	updatedAt: Date;

	addFlag(
		userId: string | Types.ObjectId,
		reason: FlagReason,
		details?: string,
	): Promise<IPartyReview>;
	moderate(
		moderatorId: string | Types.ObjectId,
		decision: "approved" | "rejected",
		note?: string,
	): Promise<IPartyReview>;
}

export interface IPartyReviewModel {
	getGuestStats(
		guestId: string | Types.ObjectId,
	): Promise<{ avgRating: number; count: number }>;
}

// Notification Document

export interface INotification extends Document {
	_id: Types.ObjectId;
	recipient: Types.ObjectId;
	type: NotificationType;
	title: string;
	body: string;
	data: Map<string, unknown>;
	isRead: boolean;
	readAt: Date | null;
	channels: NotificationChannel[];
	deliveredAt: Date | null;
	createdAt: Date;
	updatedAt: Date;

	markRead(): Promise<INotification>;
}

export interface INotificationModel {
	getUnreadCount(userId: string | Types.ObjectId): Promise<number>;
	markAllRead(
		userId: string | Types.ObjectId,
	): Promise<{ modifiedCount: number }>;
}

// JWT
export interface JwtPayload {
	id: string;
	role: UserRole | null;
	name: string;
	email: string;
	iat?: number;
	exp?: number;
}

//  Notification Service Payloads
export interface NewMessagePayload {
	recipientId: string | Types.ObjectId;
	senderId: string | Types.ObjectId;
	senderName: string;
	conversationId: string | Types.ObjectId;
	listingTitle: string;
	messagePreview: string;
}

export interface NewConversationPayload {
  recipientId:      string | Types.ObjectId;
  initiatorName:    string;
  conversationId:   string | Types.ObjectId;
  conversationType: ConversationType;
  listingTitle:     string;
}

export interface BookingRequestedPayload {
	hostId: string | Types.ObjectId;
	guestName: string;
	bookingId: string | Types.ObjectId;
	listingTitle: string;
	startDate: Date;
	endDate: Date;
	transactionType: TransactionType;
}

export interface BookingStatusPayload {
	recipientId: string | Types.ObjectId;
	bookingId: string | Types.ObjectId;
	listingTitle: string;
	transactionType: TransactionType;
}

export interface ReviewWindowOpenedPayload {
	recipientId: string | Types.ObjectId;
	bookingId: string | Types.ObjectId;
	listingTitle: string;
	reviewType: "listing" | "renter";
	windowExpiresAt: Date;
}

export interface ReviewSubmittedPayload {
	recipientId: string | Types.ObjectId;
	bookingId: string | Types.ObjectId;
	listingTitle: string;
}

export interface ReviewRevealedPayload {
	recipientId: string | Types.ObjectId;
	bookingId: string | Types.ObjectId;
	listingTitle: string;
	reviewType: "listing" | "renter";
}

export interface ReviewFlaggedPayload {
	moderatorIds: Array<string | Types.ObjectId>;
	reviewId: string | Types.ObjectId;
	reviewType: "listing" | "renter";
	flagCount: number;
}

export interface ReviewModeratedPayload {
	recipientId: string | Types.ObjectId;
	reviewId: string | Types.ObjectId;
	decision: "approved" | "rejected";
	moderationNote?: string | null;
}

export interface MessageReadPayload {
	recipientId: string | Types.ObjectId;
	readerId: string | Types.ObjectId;
	readerName: string;
	conversationId: string | Types.ObjectId;
}

// API Response Shapes

export interface ApiResponse<T = unknown> {
	success: boolean;
	message?: string;
	data?: T;
}

export interface PaginatedResponse<T = unknown> extends ApiResponse<T[]> {
	pagination: {
		page: number;
		limit: number;
		total: number;
		pages: number;
	};
}
