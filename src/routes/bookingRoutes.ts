import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import { validate, paginationRules } from "../middleware/validate";
import { body, param } from "express-validator";
import {
	createBooking,
	getMyBookings,
	getBooking,
	confirmBooking,
	cancelBooking,
	activateBooking,
	completeBooking,
	getBookingReviewStatus,
} from "../controllers/bookingController";

const router = Router();
router.use(protect);

// Validation rule sets

const createBookingRules = [
	body("listingId")
		.isMongoId()
		.withMessage("listingId must be a valid MongoDB ObjectId."),
	body("hostId")
		.isMongoId()
		.withMessage("hostId must be a valid MongoDB ObjectId."),
	body("transactionType")
		.isIn(["short_term_rental", "long_term_lease", "purchase"])
		.withMessage(
			"transactionType must be short_term_rental, long_term_lease, or purchase.",
		),
	body("startDate")
		.isISO8601()
		.withMessage("startDate must be a valid ISO 8601 date.")
		.toDate(),
	body("endDate")
		.isISO8601()
		.withMessage("endDate must be a valid ISO 8601 date.")
		.toDate(),
	body("totalPrice")
		.isFloat({ min: 0 })
		.withMessage("totalPrice must be a non-negative number."),
	body("currency")
		.optional()
		.isLength({ min: 3, max: 3 })
		.withMessage("currency must be a 3-letter ISO code (e.g. USD, NGN)."),
];

const bookingIdParam = [
	param("id")
		.isMongoId()
		.withMessage("Booking ID must be a valid MongoDB ObjectId."),
];

// Routes

router.post("/", createBookingRules, validate, createBooking);
router.get("/", paginationRules, validate, getMyBookings);
router.get("/:id", bookingIdParam, validate, getBooking);
router.patch("/:id/confirm", bookingIdParam, validate, confirmBooking);
router.patch("/:id/cancel", bookingIdParam, validate, cancelBooking);
router.patch("/:id/activate", bookingIdParam, validate, activateBooking);
router.patch("/:id/complete", bookingIdParam, validate, completeBooking);
router.get(
	"/:id/review-status",
	bookingIdParam,
	validate,
	getBookingReviewStatus,
);

export default router;
