import { Router } from "express";
import { param } from "express-validator";
import { protect, authorize } from "../middleware/authMiddleware";
import {
	validate,
	submitListingReviewRules,
	submitPartyReviewRules,
	flagReviewRules,
	moderateReviewRules,
	paginationRules,
} from "../middleware/validate";
import {
	submitListingReview,
	getListingReviews,
	getListingReview,
	flagListingReview,
	getPendingListingReviews,
	moderateListingReview,
	submitPartyReview,
	getPartyReviews,
	getPartyReview,
	flagPartyReview,
	getPendingPartyReviews,
	moderatePartyReview,
} from "../controllers/reviewController";
import { UserRole } from "../types";

const router = Router();
router.use(protect);

// Reusable param rule
const reviewIdParam = [
	param("id")
		.isMongoId()
		.withMessage("Review ID must be a valid MongoDB ObjectId."),
];

// Listing Review Routes
router.post(
	"/listings",
	submitListingReviewRules,
	validate,
	submitListingReview,
);
router.get(
	"/listings/listing/:listingId",
	paginationRules,
	validate,
	getListingReviews,
);
router.get(
	"/listings/pending",
	authorize(UserRole.ADMIN),
	paginationRules,
	validate,
	getPendingListingReviews,
);
router.get("/listings/:id", reviewIdParam, validate, getListingReview);
router.post(
	"/listings/:id/flag",
	[...reviewIdParam, ...flagReviewRules],
	validate,
	flagListingReview,
);
router.patch(
	"/listings/:id/moderate",
	authorize(UserRole.ADMIN),
	[...reviewIdParam, ...moderateReviewRules],
	validate,
	moderateListingReview,
);

// Party Review Routes
router.post("/party", submitPartyReviewRules, validate, submitPartyReview);
router.get("/party/user/:userId", paginationRules, validate, getPartyReviews);
router.get(
	"/party/pending",
	authorize(UserRole.ADMIN),
	paginationRules,
	validate,
	getPendingPartyReviews,
);
router.get("/party/:id", reviewIdParam, validate, getPartyReview);
router.post(
	"/party/:id/flag",
	[...reviewIdParam, ...flagReviewRules],
	validate,
	flagPartyReview,
);
router.patch(
	"/party/:id/moderate",
	authorize(UserRole.ADMIN),
	[...reviewIdParam, ...moderateReviewRules],
	validate,
	moderatePartyReview,
);

export default router;
