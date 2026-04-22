import { Request, Response } from "express";
import Booking from "../models/Booking";
import {
  createCheckoutSession,
  verifyWebhookSignature,
} from "../services/stripeService";

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;

export const initiatePayment = async (req: Request, res: Response) => {
  try {
    const { bookingId } = req.params;

    const booking = await Booking.findById(bookingId).populate("property");
    if (!booking) {
      return res
        .status(404)
        .json({ success: false, message: "Booking not found" });
    }

    if (booking.user.toString() !== (req as any).user.id) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized" });
    }

    if (booking.status !== "pending") {
      return res
        .status(400)
        .json({ success: false, message: "Booking is not in pending status" });
    }

    const session = await createCheckoutSession(
      booking._id.toString(),
      booking.totalPrice,
      "usd",
      `${FRONTEND_URL}/payment-success?bookingId=${booking._id}`,
      `${FRONTEND_URL}/payment-cancel?bookingId=${booking._id}`,
    );

    booking.stripeSessionId = session.id;
    await booking.save();

    return res.json({
      success: true,
      sessionId: session.id,
      url: session.url,
    });
  } catch (error: any) {
    console.error("Initiate payment error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const handleWebhook = async (req: Request, res: Response) => {
  const sig = req.headers["stripe-signature"];

  if (!sig || !STRIPE_WEBHOOK_SECRET) {
    return res.status(400).send("Webhook Error: Missing signature or secret");
  }

  let event;

  try {
    event = verifyWebhookSignature(
      req.body,
      sig as string,
      STRIPE_WEBHOOK_SECRET,
    );
  } catch (err: any) {
    console.error("Webhook signature verification failed:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as any;
    const bookingId = session.metadata.bookingId;

    try {
      const booking = await Booking.findById(bookingId);
      if (booking) {
        booking.status = "confirmed";
        await booking.save();
        console.log(`Booking ${bookingId} confirmed via Stripe.`);
      }
    } catch (err) {
      console.error("Error updating booking status:", err);
    }
  }

  res.json({ received: true });
};
