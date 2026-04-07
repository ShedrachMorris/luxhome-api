import { Types } from "mongoose";
import { Booking } from "../models/Booking";
import { ListingReview } from "../models/ListingReview";
import { PartyReview } from "../models/PartyReview";
import { ReviewVisibilityStatus } from "../types";
import { Server as SocketServer } from "socket.io";
import {
	notifyCounterpartReviewSubmitted,
	notifyReviewsRevealed,
	notifyReviewWindowOpened,
	safeNotify,
} from "./notificationService";
import { logger } from "../utils/logger";

/**
 * Called after booking transitions to COMPLETED.
 * Opens the review window and notifies both parties.
 */
export const openReviewWindow = async (
	io: SocketServer | null,
	bookingId: string | Types.ObjectId,
	listingTitle: string,
): Promise<void> => {
	const booking = await Booking.findById(bookingId);
	if (!booking) return;

	await booking.openReviewWindow();

	// Notify guest to review the listing
	await safeNotify(
		() =>
			notifyReviewWindowOpened(io, {
				recipientId: booking.guest,
				bookingId: booking._id,
				listingTitle,
				reviewType: "listing",
				windowExpiresAt: booking.reviewWindowExpiresAt,
			}),
		`reviewWindowOpened:guest:${booking.guest.toString()}`,
	);

	// Notify host to review the guest
	await safeNotify(
		() =>
			notifyReviewWindowOpened(io, {
				recipientId: booking.host,
				bookingId: booking._id,
				listingTitle,
				reviewType: "renter",
				windowExpiresAt: booking.reviewWindowExpiresAt,
			}),
		`reviewWindowOpened:host:${booking.host.toString()}`,
	);
};

/**
 * Called after either party submits a review.
 * Checks if both have submitted — if so, reveals both.
 * If only one has submitted, notifies the other party.
 */
export const checkAndRevealReviews = async (
	io: SocketServer | null,
	bookingId: string | Types.ObjectId,
	listingTitle: string,
): Promise<void> => {
	const booking = await Booking.findById(bookingId);
	if (!booking) return;

	const bothSubmitted =
		booking.guestReviewedListing && booking.hostReviewedGuest;
	const windowClosed = !booking.isReviewWindowOpen();

	if (bothSubmitted || windowClosed) {
		// Reveal both reviews simultaneously
		await Promise.allSettled([
			ListingReview.findOneAndUpdate(
				{
					booking: booking._id,
					visibilityStatus: ReviewVisibilityStatus.SUBMITTED,
				},
				{
					$set: {
						visibilityStatus: ReviewVisibilityStatus.REVEALED,
						isVisible: true,
					},
				},
			),
			PartyReview.findOneAndUpdate(
				{
					booking: booking._id,
					visibilityStatus: ReviewVisibilityStatus.SUBMITTED,
				},
				{
					$set: {
						visibilityStatus: ReviewVisibilityStatus.REVEALED,
						isVisible: true,
					},
				},
			),
		]);

		// Notify both parties that reviews are now public
		await Promise.allSettled([
			safeNotify(
				() =>
					notifyReviewsRevealed(io, {
						recipientId: booking.guest,
						bookingId: booking._id,
						listingTitle,
						reviewType: "listing",
					}),
				`reviewsRevealed:guest`,
			),
			safeNotify(
				() =>
					notifyReviewsRevealed(io, {
						recipientId: booking.host,
						bookingId: booking._id,
						listingTitle,
						reviewType: "renter",
					}),
				`reviewsRevealed:host`,
			),
		]);

		logger.info("Reviews revealed", {
			bookingId: bookingId.toString(),
			reason: bothSubmitted ? "both_submitted" : "window_closed",
		});
	} else {
		// Only one party submitted — notify the other
		const justSubmittedByGuest =
			booking.guestReviewedListing && !booking.hostReviewedGuest;

		const recipientId = justSubmittedByGuest ? booking.host : booking.guest;

		await safeNotify(
			() =>
				notifyCounterpartReviewSubmitted(io, {
					recipientId,
					bookingId: booking._id,
					listingTitle,
				}),
			`counterpartReviewSubmitted:${recipientId.toString()}`,
		);
	}
};

/**
 * Cron job target — called daily to close expired review windows.
 * Any SUBMITTED review whose window has closed gets revealed
 * even if the other party never submitted.
 */
export const closeExpiredReviewWindows = async (
	io: SocketServer | null,
): Promise<void> => {
	const expiredBookings = await Booking.find({
		reviewWindowExpiresAt: { $lte: new Date() },
		$or: [{ guestReviewedListing: false }, { hostReviewedGuest: false }],
	}).populate<{ listing: { title: string } }>("listing", "title");

	logger.info(`Closing ${expiredBookings.length} expired review windows`);

	for (const booking of expiredBookings) {
		const listingTitle = booking.listing
			? (booking.listing as unknown as { title: string }).title
			: "your property";

		await checkAndRevealReviews(io, booking._id, listingTitle);

		// Mark unsubmitted sides as window closed
		if (!booking.guestReviewedListing) {
			await ListingReview.findOneAndUpdate(
				{
					booking: booking._id,
					visibilityStatus: ReviewVisibilityStatus.SUBMITTED,
				},
				{ $set: { visibilityStatus: ReviewVisibilityStatus.WINDOW_CLOSED } },
			);
		}
		if (!booking.hostReviewedGuest) {
			await PartyReview.findOneAndUpdate(
				{
					booking: booking._id,
					visibilityStatus: ReviewVisibilityStatus.SUBMITTED,
				},
				{ $set: { visibilityStatus: ReviewVisibilityStatus.WINDOW_CLOSED } },
			);
		}
	}
};
