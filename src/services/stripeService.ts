import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string, {
  apiVersion: "2023-10-16" as any,
});

export const createCheckoutSession = async (
  bookingId: string,
  amount: number,
  currency: string = "usd",
  successUrl: string,
  cancelUrl: string,
) => {
  try {
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: currency,
            product_data: {
              name: "Property Booking",
              description: `Booking ID: ${bookingId}`,
            },
            unit_amount: Math.round(amount * 100),
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: {
        bookingId: bookingId,
      },
    });

    return session;
  } catch (error: any) {
    console.error("Stripe session creation error:", error);
    throw new Error(`Stripe error: ${error.message}`);
  }
};

export const verifyWebhookSignature = (
  payload: Buffer,
  sig: string,
  secret: string,
) => {
  return stripe.webhooks.constructEvent(payload, sig, secret);
};
