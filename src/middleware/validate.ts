import { Request, Response, NextFunction } from "express";
import {
	body,
	param,
	query,
	validationResult,
	ValidationChain,
} from "express-validator";
import {
	FlagReason,
	ListingReviewTag,
	PartyReviewTag,
	MessageType,
	ConversationType,
} from "../types";

/**
 * Runs validation results and forwards a 422 if any errors exist.
 */
export const validate = (
	req: Request,
	res: Response,
	next: NextFunction,
): void => {
	const errors = validationResult(req);
	if (!errors.isEmpty()) {
		res.status(422).json({
			success: false,
			message: "Validation failed.",
			errors: errors
				.array()
				.map((e) => ({
					field: e.type === "field" ? e.path : e.type,
					message: e.msg,
				})),
		});
		return;
	}
	next();
};

// Pagination
export const paginationRules: ValidationChain[] = [
	query("page")
		.optional()
		.isInt({ min: 1 })
		.withMessage("page must be a positive integer."),
	query("limit")
		.optional()
		.isInt({ min: 1, max: 100 })
		.withMessage("limit must be between 1 and 100."),
];

// Conversation
export const createConversationRules: ValidationChain[] = [
	body("participants")
		.isArray({ min: 1 })
		.withMessage("participants must be a non-empty array of user IDs."),
	body("participants.*")
		.isMongoId()
		.withMessage("Each participant must be a valid MongoDB ObjectId."),
	body("type")
		.optional()
		.isIn(Object.values(ConversationType))
		.withMessage(
			`type must be one of: ${Object.values(ConversationType).join(", ")}.`,
		),
	body("listingId")
		.isMongoId()
		.withMessage("listingId must be a valid MongoDB ObjectId."),
	body("transactionType")
		.notEmpty()
		.withMessage("transactionType is required.")
		.isIn(["short_term_rental", "long_term_lease", "purchase"])
		.withMessage(
			"transactionType must be short_term_rental, long_term_lease, or purchase.",
		),
	body("bookingId")
		.if(body("type").equals(ConversationType.BOOKING))
		.isMongoId()
		.withMessage(
			'bookingId must be a valid MongoDB ObjectId when type is "booking".',
		),
];

// Message
export const sendMessageRules: ValidationChain[] = [
	param("conversationId")
		.isMongoId()
		.withMessage("conversationId must be a valid MongoDB ObjectId."),
	body("content")
		.if(body("type").not().equals(MessageType.FILE))
		.notEmpty()
		.withMessage("content is required for non-file messages.")
		.isLength({ max: 5000 })
		.withMessage("content cannot exceed 5000 characters."),
	body("type")
		.optional()
		.isIn(Object.values(MessageType))
		.withMessage(
			`type must be one of: ${Object.values(MessageType).join(", ")}.`,
		),
	body("replyTo")
		.optional()
		.isMongoId()
		.withMessage("replyTo must be a valid MongoDB ObjectId."),
];

export const editMessageRules: ValidationChain[] = [
	param("id")
		.isMongoId()
		.withMessage("Message ID must be a valid MongoDB ObjectId."),
	body("content")
		.notEmpty()
		.withMessage("content is required.")
		.isLength({ max: 5000 })
		.withMessage("content cannot exceed 5000 characters."),
];

// Review

// Shared fields for both review types
const bookingIdRule: ValidationChain = body("bookingId")
	.isMongoId()
	.withMessage("bookingId must be a valid MongoDB ObjectId.");

const isAnonymousRule: ValidationChain = body("isAnonymous")
	.optional()
	.isBoolean()
	.withMessage("isAnonymous must be a boolean.");

const commentRule = (maxLength: number): ValidationChain =>
	body("comment")
		.optional()
		.isLength({ max: maxLength })
		.withMessage(`comment cannot exceed ${maxLength} characters.`);

// Guest reviews a listing — requires all 7 rating dimensions
export const submitListingReviewRules: ValidationChain[] = [
	bookingIdRule,
	body("ratings").notEmpty().withMessage("ratings is required."),
	body("ratings.overall")
		.isInt({ min: 1, max: 5 })
		.withMessage("ratings.overall must be between 1 and 5."),
	body("ratings.cleanliness")
		.isInt({ min: 1, max: 5 })
		.withMessage("ratings.cleanliness must be between 1 and 5."),
	body("ratings.accuracy")
		.isInt({ min: 1, max: 5 })
		.withMessage("ratings.accuracy must be between 1 and 5."),
	body("ratings.checkIn")
		.isInt({ min: 1, max: 5 })
		.withMessage("ratings.checkIn must be between 1 and 5."),
	body("ratings.communication")
		.isInt({ min: 1, max: 5 })
		.withMessage("ratings.communication must be between 1 and 5."),
	body("ratings.location")
		.isInt({ min: 1, max: 5 })
		.withMessage("ratings.location must be between 1 and 5."),
	body("ratings.value")
		.isInt({ min: 1, max: 5 })
		.withMessage("ratings.value must be between 1 and 5."),
	commentRule(2000),
	body("tags").optional().isArray().withMessage("tags must be an array."),
	body("tags.*")
		.optional()
		.isIn(Object.values(ListingReviewTag))
		.withMessage(
			`Invalid tag. Must be one of: ${Object.values(ListingReviewTag).join(", ")}.`,
		),
	body("photos").optional().isArray().withMessage("photos must be an array."),
	body("photos.*")
		.optional()
		.isURL()
		.withMessage("Each photo must be a valid URL."),
	isAnonymousRule,
];

// Host reviews a guest — single rating score
export const submitPartyReviewRules: ValidationChain[] = [
	bookingIdRule,
	body("rating")
		.isInt({ min: 1, max: 5 })
		.withMessage("rating must be an integer between 1 and 5."),
	commentRule(1000),
	body("tags").optional().isArray().withMessage("tags must be an array."),
	body("tags.*")
		.optional()
		.isIn(Object.values(PartyReviewTag))
		.withMessage(
			`Invalid tag. Must be one of: ${Object.values(PartyReviewTag).join(", ")}.`,
		),
	isAnonymousRule,
];

export const flagReviewRules: ValidationChain[] = [
	param("id")
		.isMongoId()
		.withMessage("Review ID must be a valid MongoDB ObjectId."),
	body("reason")
		.isIn(Object.values(FlagReason))
		.withMessage(
			`reason must be one of: ${Object.values(FlagReason).join(", ")}.`,
		),
	body("details")
		.optional()
		.isLength({ max: 500 })
		.withMessage("details cannot exceed 500 characters."),
];

export const moderateReviewRules: ValidationChain[] = [
	param("id")
		.isMongoId()
		.withMessage("Review ID must be a valid MongoDB ObjectId."),
	body("decision")
		.isIn(["approved", "rejected"])
		.withMessage('decision must be "approved" or "rejected".'),
	body("moderationNote")
		.optional()
		.isLength({ max: 500 })
		.withMessage("moderationNote cannot exceed 500 characters."),
];
