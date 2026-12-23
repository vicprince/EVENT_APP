const crypto = require("crypto");
import { Types } from "mongoose";
import Event from "../models/events.model";
import Payment from "../models/payment.model";
import Ticket from "../models/tickets.model";
import { issueTicketForPayment } from "./ticket.service";

const paystackService = require("./paystack.service");
const logger = require("../utils/logger");

const CURRENCY = "NGN";


// Errors that are safe to show to the user carry a status < 500.
function fail(message: string, status = 400): Error {
  const err: any = new Error(message);
  err.status = status;
  return err;
}

function newReference(): string {
  return `EVT-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
}

// ---------------------------------------------------------------------------
// Start a payment. Everything that matters (price, status, event) comes from the DB.
// ---------------------------------------------------------------------------
const initiatePayment = async (
  user: { _id: Types.ObjectId | string; email: string; role?: string },
  eventId: string,
) => {
  if (!user?._id || !user.email) throw fail("Authentication required", 401);

  // Only attendees buy tickets. The Buy button is already hidden for creators, but the
  // button is not a security control: this check is.
  if (user.role !== "attendee") {
    throw fail("Only attendee accounts can buy tickets", 403);
  }

  if (!eventId || !Types.ObjectId.isValid(eventId))
    throw fail("Invalid event ID");

  const event: any = await Event.findById(eventId);
  if (!event) throw fail("Event not found", 404);
  if (event.status !== "open")
    throw fail("This event is closed for registration");
  if (new Date(event.endDate) <= new Date())
    throw fail("This event has already ended");

  const price = Number(event.price);
  if (!Number.isFinite(price) || price <= 0) {
    throw fail("This event is free, so there is nothing to pay for");
  }

  // One paid ticket per user per event.
  const alreadyPaid = await Payment.exists({
    user: user._id,
    event: event._id,
    status: "successful",
  });
  if (alreadyPaid) throw fail("You already have a ticket for this event");

  // Capacity is counted from successful payments.
  if (event.capacity) {
    const sold = await Payment.countDocuments({
      event: event._id,
      status: "successful",
    });
    if (sold >= event.capacity) throw fail("This event is sold out");
  }

  const reference = newReference();

  // Record first (pending), then call Paystack, so every reference we hand out is on file.
  const payment = await Payment.create({
    user: user._id,
    event: event._id,
    reference,
    amount: price,
    currency: CURRENCY,
    status: "pending",
  });

  try {
    const result = await paystackService.initializeTransaction({
      email: user.email,
      amount: price,
      reference,
      metadata: { eventId: String(event._id), userId: String(user._id) },
    });
    return {
      paymentId: payment._id,
      reference,
      authorizationUrl: result.data.authorization_url,
    };
  } catch (error: any) {
    payment.status = "failed";
    // payment.gatewayResponse = error.message;
    await payment.save();
    logger.error("initiatePayment: Paystack initialization failed", {
      reference,
      message: error.message,
    });
    throw fail("Unable to start payment. Please try again.", 502);
  }
};

// ---------------------------------------------------------------------------
// Ticket issuance hook. Runs whenever a payment is known to be successful, including the
// "already confirmed" early return in finalizePayment, so a failed attempt is simply retried
// by the next callback or webhook. A failure here is logged and never turns a confirmed
// payment into an error for the user. Issuance is idempotent, so calling it again is safe.
// ---------------------------------------------------------------------------
const ensureTicket = async (payment: any): Promise<void> => {
  if (!payment || payment.status !== "successful") return;
  try {
    await issueTicketForPayment(payment._id);
  } catch (error: any) {
    logger.error("finalizePayment: ticket issuance failed", {
      reference: payment.reference,
      message: error.message,
    });
  }
};

// ---------------------------------------------------------------------------
// Confirm a payment with Paystack and persist the result.
// Safe to call many times (callback redirect + webhook): success is written once.
// ---------------------------------------------------------------------------
const finalizePayment = async (reference: string) => {
  if (!reference || typeof reference !== "string")
    throw fail("Missing payment reference");

  const payment: any = await Payment.findOne({ reference });
  if (!payment) throw fail("Payment not found", 404);
  if (payment.status === "successful") {
    // Already confirmed, so nothing to verify. Still make sure the ticket exists.
    await ensureTicket(payment);
    return payment;
  }

  const data = await paystackService.verifyTransaction(reference);

  if (data.status === "success") {
    const expectedKobo = Math.round(payment.amount * 100);
    if (data.amount !== expectedKobo || data.currency !== payment.currency) {
      logger.error("finalizePayment: amount/currency mismatch", {
        reference,
        expectedKobo,
        paidKobo: data.amount,
        currency: data.currency,
      });
      return (
        (await Payment.findOneAndUpdate(
          { reference, status: { $ne: "successful" } },
          {
            $set: {
              status: "failed",
              gatewayResponse: "Amount or currency mismatch",
            },
          },
          { new: true },
        )) ?? (await Payment.findOne({ reference }))
      );
    }

    // Atomic: only one caller can flip a non-success payment to success.
    const updated = await Payment.findOneAndUpdate(
      { reference, status: { $ne: "successful" } },
      {
        $set: {
          status: "successful",
          paidAt: data.paid_at ? new Date(data.paid_at) : new Date(),
          gatewayResponse: data.gateway_response ?? null,
        },
      },
      { new: true },
    );
    const settled = updated ?? (await Payment.findOne({ reference }));

    // Whichever caller got here (the one that flipped the status or the one that lost the
    // race), the ticket is issued exactly once thanks to the unique index on Ticket.payment.
    await ensureTicket(settled);
    return settled;
  }

  // Not successful (yet). Never downgrade a success.
  let status: "pending" | "failed" = "pending";

  if (
    data.status === "failed" ||
    data.status === "reversed" ||
    data.status === "abandoned"
  ) {
    status = "failed";
  }

  return (
    (await Payment.findOneAndUpdate(
      { reference, status: { $ne: "successful" } },
      { $set: { status, gatewayResponse: data.gateway_response ?? null } },
      { new: true },
    )) ?? (await Payment.findOne({ reference }))
  );
};

// Payment history: strictly the caller's own records.
const getUserPayments = async (userId: string) => {
  if (!Types.ObjectId.isValid(userId)) throw fail("Invalid user ID");
  return await Payment.find({ user: userId })
    .populate("event", "title")
    .sort({ createdAt: -1 });
};

// ---------------------------------------------------------------------------
// Creator dashboard: money received per event (own events only).
// ---------------------------------------------------------------------------
// Finds which field on the Event schema stores the creator, so this works
// whatever the model calls it.
const OWNER_FIELD_CANDIDATES = [
  "createdBy",
  "creator",
  "organizer",
  "organiser",
  "owner",
  "user",
  "userId",
  "host",
];

function eventOwnerField(): string {
  const field = OWNER_FIELD_CANDIDATES.find((f) => (Event as any).schema.path(f));
  if (!field) {
    throw new Error(
      "Event model has no creator field. Expected one of: " +
        OWNER_FIELD_CANDIDATES.join(", "),
    );
  }
  return field;
}

const getCreatorSalesSummary = async (creatorId: string) => {
  if (!Types.ObjectId.isValid(creatorId)) throw fail("Invalid user ID");

  const events: any[] = await Event.find({ [eventOwnerField()]: creatorId })
    .select("title status capacity")
    .sort({ createdAt: -1 })
    .lean();

  if (events.length === 0) {
    return {
      events: [],
      totals: {
        totalAmount: 0,
        eventCount: 0,
        openEvents: 0,
        ticketsSold: 0,
        ticketsScanned: 0,
      },
    };
  }

  const eventIds = events.map((e) => e._id);

  // Existing sales aggregation (unchanged) and the new check-in count run together.
  const [sales, scans] = await Promise.all([
    // Only successful payments count as sales.
    Payment.aggregate([
      {
        $match: {
          event: { $in: eventIds },
          status: "successful",
        },
      },
      {
        $group: {
          _id: "$event",
          totalAmount: { $sum: "$amount" },
          ticketsSold: { $sum: 1 },
          buyers: { $addToSet: "$user" },
          lastPurchaseAt: { $max: "$paidAt" },
        },
      },
      {
        $project: {
          totalAmount: 1,
          ticketsSold: 1,
          lastPurchaseAt: 1,
          attendees: { $size: "$buyers" },
        },
      },
    ]),

    // Tickets Scanned: tickets whose status is "used", per event. A ticket is one document
    // and the atomic check-in flips it to "used" only once, so each ticket counts at most once.
    // Invalid scans and repeat scans never touch a ticket, and cancelled tickets don't match.
    // Served by the existing { event: 1, status: 1 } index on Ticket.
    Ticket.aggregate([
      { $match: { event: { $in: eventIds }, status: "used" } },
      { $group: { _id: "$event", ticketsScanned: { $sum: 1 } } },
    ]),
  ]);

  const byEvent = new Map<string, any>(sales.map((s: any) => [String(s._id), s]));
  const scannedByEvent = new Map<string, number>(
    scans.map((s: any) => [String(s._id), s.ticketsScanned as number]),
  );

  const rows = events.map((e) => {
    const s = byEvent.get(String(e._id));
    return {
      _id: e._id,
      title: e.title,
      status: e.status,
      capacity: e.capacity || 0,
      attendees: s?.attendees ?? 0,
      ticketsSold: s?.ticketsSold ?? 0,
      ticketsScanned: scannedByEvent.get(String(e._id)) ?? 0,
      totalAmount: s?.totalAmount ?? 0, // naira, same unit as Payment.amount
      lastPurchaseAt: s?.lastPurchaseAt ?? null,
    };
  });

  return {
    events: rows,
    totals: {
      totalAmount: rows.reduce((sum, r) => sum + r.totalAmount, 0),
      eventCount: rows.length,
      openEvents: rows.filter((r) => r.status === "open").length,
      ticketsSold: rows.reduce((sum, r) => sum + r.ticketsSold, 0),
      ticketsScanned: rows.reduce((sum, r) => sum + r.ticketsScanned, 0),
    },
  };
};

// Paystack signs the raw webhook body with HMAC-SHA512 using the secret key.
const isValidWebhookSignature = (
  rawBody: Buffer | undefined,
  signature: string | undefined,
): boolean => {
  if (!rawBody || !signature || !process.env.PAYSTACK_SECRET_KEY) return false;
  const expected = crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY)
    .update(rawBody)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

module.exports = {
  initiatePayment,
  finalizePayment,
  getUserPayments,
  getCreatorSalesSummary,
  isValidWebhookSignature,
};