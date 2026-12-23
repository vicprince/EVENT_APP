import { Types } from "mongoose";
import Event from "../models/events.model";
import Payment from "../models/payment.model";
import Ticket, { ITicket, TicketStatus } from "../models/tickets.model";
import { AppError } from "./event.service";
import {
  generateQrDataUrl,
  generateTicketNumber,
  generateTicketToken,
  isWellFormedToken,
} from "./qr.service";
import { TICKET_CACHE_SECONDS, userTicketsKey  } from './ticket.cache';


const { getCache, setCache } = require("./cache.services");
const logger = require("../utils/logger");

// A token or ticket-number collision is astronomically unlikely, but it is handled anyway.
const MAX_ISSUE_ATTEMPTS = 5;

export interface IssueTicketResult {
  ticket: ITicket;
  created: boolean;
}

// If an insert fails on a unique index, returns the field that collided ("payment", "token",
// "ticketNumber"). Returns null when the error is not a duplicate-key error at all.
const duplicateKeyField = (error: unknown): string | null => {
  if (typeof error !== "object" || error === null) return null;
  const { code, keyPattern } = error as {
    code?: number;
    keyPattern?: Record<string, unknown>;
  };
  if (code !== 11000) return null;
  return Object.keys(keyPattern ?? {})[0] ?? "unknown";
};

// ---------------------------------------------------------------------------
// Issue the ticket for a successful payment. Safe to call any number of times, from any
// number of places at once: the unique index on Ticket.payment guarantees one ticket per
// payment, and every call after the first just returns the existing ticket.
// ---------------------------------------------------------------------------
export const issueTicketForPayment = async (
  paymentId: Types.ObjectId | string,
): Promise<IssueTicketResult> => {
  if (!Types.ObjectId.isValid(paymentId)) throw new AppError("Invalid payment ID");

  // Fast path: repeat callbacks and webhooks land here after the first one succeeds.
  const existing = await Ticket.findOne({ payment: paymentId });
  if (existing) return { ticket: existing, created: false };

  // Re-read the payment from the database instead of trusting whatever the caller holds.
  // Only a payment that is `successful` in MongoDB can produce a ticket.
  const payment = await Payment.findById(paymentId);
  if (!payment) throw new AppError("Payment not found", 404);
  if (payment.status !== "successful") {
    throw new AppError("Tickets are only issued for successful payments", 409);
  }

  // The event could have been removed (only possible if a payment completed after deletion).
  const eventExists = await Event.exists({ _id: payment.event });
  if (!eventExists) {
    throw new AppError("The event for this payment no longer exists", 409);
  }

  for (let attempt = 1; attempt <= MAX_ISSUE_ATTEMPTS; attempt++) {
    try {
      const ticket = await Ticket.create({
        user: payment.user,
        event: payment.event,
        payment: payment._id,
        ticketNumber: generateTicketNumber(),
        token: generateTicketToken(),
        status: "valid",
        issuedAt: new Date(),
      });

      logger.info("issueTicketForPayment: ticket issued", {
        ticketId: String(ticket._id),
        paymentId: String(payment._id),
        userId: String(payment.user),
        eventId: String(payment.event),
      });
      return { ticket, created: true };
    } catch (error: unknown) {
      const field = duplicateKeyField(error);
      if (field === null) throw error; // a real failure (database down, validation, ...)

      if (field === "payment") {
        // Another request issued this payment's ticket between our check and our insert.
        const winner = await Ticket.findOne({ payment: payment._id });
        if (winner) return { ticket: winner, created: false };
      }
      // Otherwise the random token or ticket number collided: loop and generate new ones.
    }
  }

  throw new Error("Unable to generate a unique ticket after several attempts");
};

// ---------------------------------------------------------------------------
// Attendee's Tickets page: every ticket the signed-in user owns, with the event, attendee
// and price details the ticket design needs.
//
// The user id always comes from the session (never from the URL or body), so one attendee
// can never read another's tickets. The secret token is read only to draw the QR image and
// is never part of the returned object.
// ---------------------------------------------------------------------------
interface PopulatedEvent {
  title: string;
  description: string;
  location: string;
  startDate: Date;
  endDate: Date;
  price: number;
}

interface PopulatedUser {
  username: string;
  email: string;
  fullName?: string;
  occupation?: string;
}

interface PopulatedPayment {
  amount: number;
  currency: string;
}

export interface TicketView {
  _id: string;
  ticketNumber: string;
  status: TicketStatus;
  issuedAt: Date;
  checkedInAt: Date | null;
  // PNG data URL of the QR code. Only built for tickets that can still be scanned (status
  // "valid"); null for used or cancelled tickets, or if drawing the image failed.
  qrCode: string | null;
  price: number;
  currency: string;
  // null when the event has been removed since the ticket was issued.
  event: {
    title: string;
    description: string;
    location: string;
    startDate: Date;
    endDate: Date;
  } | null;
  attendee: {
    name: string;
    email: string;
    // null for accounts created before the field existed.
    occupation: string | null;
  };
}

// The slow-changing part of a ticket, and the only part stored in Redis.
// No token, QR code or status in here.
type TicketDetails = Omit<TicketView, "status" | "checkedInAt" | "qrCode">;

const loadTicketDetails = async (
  userId: Types.ObjectId | string,
): Promise<Record<string, TicketDetails>> => {
  const tickets = await Ticket.find({ user: userId })
    .populate<{ event: PopulatedEvent | null }>(
      "event",
      "title description location startDate endDate price",
    )
    .populate<{ user: PopulatedUser | null }>("user", "username email fullName occupation")
    .populate<{ payment: PopulatedPayment | null }>("payment", "amount currency")
    .lean();

  const details: Record<string, TicketDetails> = {};
  for (const ticket of tickets) {
    const { event, user, payment } = ticket;
    details[String(ticket._id)] = {
      _id: String(ticket._id),
      ticketNumber: ticket.ticketNumber,
      issuedAt: ticket.issuedAt,
      // What was actually paid, so the ticket stays right if the creator edits the price later.
      price: payment?.amount ?? event?.price ?? 0,
      currency: payment?.currency ?? "NGN",
      event: event
        ? {
            title: event.title,
            description: event.description,
            location: event.location,
            startDate: event.startDate,
            endDate: event.endDate,
          }
        : null,
      attendee: {
        name: user?.fullName?.trim() || user?.username || "Attendee",
        email: user?.email ?? "",
        occupation: user?.occupation?.trim() || null,
      },
    };
  }
  return details;
};


export const getTicketsForUser = async (
  userId: Types.ObjectId | string,
): Promise<TicketView[]> => {
  if (!Types.ObjectId.isValid(userId)) throw new AppError("Invalid user ID");

  // Always read from MongoDB: which tickets exist, their status and the QR secret.
  // A new ticket or a check-in therefore shows immediately.
  const live = await Ticket.find({ user: userId })
    .select("status checkedInAt +token")
    .sort({ createdAt: -1 })
    .lean();
  if (live.length === 0) return [];

  const key = userTicketsKey(userId);
  let details: Record<string, TicketDetails> = (await getCache(key)) ?? {};
  if (!live.every((t) => details[String(t._id)])) {
    details = await loadTicketDetails(userId);
    await setCache(key, details, TICKET_CACHE_SECONDS);
  }

  return Promise.all(
    live
      .filter((t) => details[String(t._id)])
      .map(async (ticket): Promise<TicketView> => {
        let qrCode: string | null = null;
        if (ticket.status === "valid") {
          try {
            qrCode = await generateQrDataUrl(ticket.token);
          } catch (error: unknown) {
            // One bad QR must not hide the rest of the attendee's tickets.
            logger.error("getTicketsForUser: QR generation failed", {
              ticketId: String(ticket._id),
              message: error instanceof Error ? error.message : String(error),
            });
          }
        }
        return {
          ...details[String(ticket._id)],
          status: ticket.status,
          checkedInAt: ticket.checkedInAt ?? null,
          qrCode,
        };
      }),
  );
};
// export const getTicketsForUser = async (
//   userId: Types.ObjectId | string,
// ): Promise<TicketView[]> => {
//   if (!Types.ObjectId.isValid(userId)) throw new AppError("Invalid user ID");

//   const tickets = await Ticket.find({ user: userId })
//     .select("+token")
//     .sort({ createdAt: -1 })
//     .populate<{ event: PopulatedEvent | null }>(
//       "event",
//       "title description location startDate endDate price",
//     )
//     .populate<{ user: PopulatedUser | null }>("user", "username email fullName occupation")
//     .populate<{ payment: PopulatedPayment | null }>("payment", "amount currency")
//     .lean();

//   return Promise.all(
//     tickets.map(async (ticket): Promise<TicketView> => {
//       const { event, user, payment } = ticket;

//       let qrCode: string | null = null;
//       if (ticket.status === "valid") {
//         try {
//           qrCode = await generateQrDataUrl(ticket.token);
//         } catch (error: unknown) {
//           // One bad QR must not hide the rest of the attendee's tickets.
//           logger.error("getTicketsForUser: QR generation failed", {
//             ticketId: String(ticket._id),
//             message: error instanceof Error ? error.message : String(error),
//           });
//         }
//       }

//       return {
//         _id: String(ticket._id),
//         ticketNumber: ticket.ticketNumber,
//         status: ticket.status,
//         issuedAt: ticket.issuedAt,
//         checkedInAt: ticket.checkedInAt ?? null,
//         qrCode,
//         // What was actually paid, so the ticket stays right if the creator edits the price later.
//         price: payment?.amount ?? event?.price ?? 0,
//         currency: payment?.currency ?? "NGN",
//         event: event
//           ? {
//               title: event.title,
//               description: event.description,
//               location: event.location,
//               startDate: event.startDate,
//               endDate: event.endDate,
//             }
//           : null,
//         attendee: {
//           name: user?.fullName?.trim() || user?.username || "Attendee",
//           email: user?.email ?? "",
//           occupation: user?.occupation?.trim() || null,
//         },
//       };
//     }),
//   );
// };

// ---------------------------------------------------------------------------
// Creator check-in (Scan Events)
// ---------------------------------------------------------------------------

// Policy knob: check-in opens this long before the event starts and closes when it ends.
// Closing an event (status "closed") only stops registrations, so it does NOT block check-in.
const CHECK_IN_OPENS_BEFORE_MS = 6 * 60 * 60 * 1000;

export type CheckInWindow = "not_yet" | "open" | "ended";

const checkInWindow = (
  event: { startDate: Date; endDate: Date },
  now: Date = new Date(),
): CheckInWindow => {
  if (now.getTime() > event.endDate.getTime()) return "ended";
  if (now.getTime() < event.startDate.getTime() - CHECK_IN_OPENS_BEFORE_MS) return "not_yet";
  return "open";
};

export interface ScannableEvent {
  _id: string;
  title: string;
  location: string;
  startDate: Date;
  endDate: Date;
  checkIn: CheckInWindow;
}

// The creator's own events only: the filter is createdBy = session user.
export const getScannableEvents = async (
  creatorId: Types.ObjectId | string,
): Promise<ScannableEvent[]> => {
  if (!Types.ObjectId.isValid(creatorId)) throw new AppError("Invalid user ID");

  const events = await Event.find({ createdBy: creatorId })
    .select("title location startDate endDate")
    .sort({ startDate: -1 })
    .lean();

  const now = new Date();
  return events.map((e) => ({
    _id: String(e._id),
    title: e.title,
    location: e.location,
    startDate: e.startDate,
    endDate: e.endDate,
    checkIn: checkInWindow(e, now),
  }));
};

export type CheckInOutcome =
  | "checked_in"
  | "invalid"
  | "wrong_event"
  | "already_used"
  | "cancelled"
  | "payment_unconfirmed"
  | "event_not_open";

export interface CheckInTicketSummary {
  ticketNumber: string;
  checkedInAt: Date | null;
  attendee: { name: string; occupation: string | null };
  event: { title: string; location: string; startDate: Date };
}

export interface CheckInResult {
  outcome: CheckInOutcome;
  message: string;
  // Only present when the ticket belongs to the selected event. Never contains the token.
  ticket?: CheckInTicketSummary;
}

// ---------------------------------------------------------------------------
// Validate a scanned token for one event and, if everything checks out, mark it used.
//
// Order matters:
//   1. The caller must own the event (else AppError 404, same message for "missing" and
//      "not yours", so nothing leaks about other creators' events).
//   2. The event must be inside its check-in window.
//   3. The token must be well formed (stops non-string / operator-object input).
//   4. The ticket must exist AND belong to this event, before any attendee data is read out.
//   5. Not cancelled, not already used, payment still `successful`.
//   6. One atomic update flips valid -> used. If two devices scan at the same instant,
//      only one update matches; the loser re-reads and gets "already_used".
// ---------------------------------------------------------------------------
export const checkInTicket = async (
  creatorId: Types.ObjectId | string,
  eventId: unknown,
  token: unknown,
): Promise<CheckInResult> => {
  if (!Types.ObjectId.isValid(creatorId)) throw new AppError("Invalid user ID");
  if (typeof eventId !== "string" || !Types.ObjectId.isValid(eventId)) {
    throw new AppError("Invalid event ID");
  }

  // 1. Ownership, enforced on the server for every scan.
  const event = await Event.findOne({ _id: eventId, createdBy: creatorId })
    .select("title location startDate endDate")
    .lean();
  if (!event) throw new AppError("Event not found or you don't have permission", 404);

  // 2. Eligibility
  const window = checkInWindow(event);
  if (window !== "open") {
    return {
      outcome: "event_not_open",
      message:
        window === "ended"
          ? "This event has ended, so check-in is closed."
          : "Check-in for this event hasn't opened yet.",
    };
  }

  // 3. Shape
  if (!isWellFormedToken(token)) {
    return { outcome: "invalid", message: "This QR code is not a valid ticket." };
  }

  // 4. Lookup. Filtering on `token` works even though the field is select:false.
  const ticket = await Ticket.findOne({ token })
    .populate<{ user: PopulatedUser | null }>("user", "username email fullName occupation")
    .lean();

  if (!ticket) {
    logger.warn("checkInTicket: unknown token", { creatorId: String(creatorId), eventId });
    return { outcome: "invalid", message: "Ticket not found. This QR code is not valid." };
  }

  if (String(ticket.event) !== String(event._id)) {
    // Deliberately says nothing about which event the ticket is for.
    logger.warn("checkInTicket: ticket scanned at the wrong event", {
      creatorId: String(creatorId),
      ticketId: String(ticket._id),
      scannedAtEventId: eventId,
    });
    return { outcome: "wrong_event", message: "This ticket is for a different event." };
  }

  const summary = (checkedInAt: Date | null): CheckInTicketSummary => ({
    ticketNumber: ticket.ticketNumber,
    checkedInAt,
    attendee: {
      name: ticket.user?.fullName?.trim() || ticket.user?.username || "Attendee",
      occupation: ticket.user?.occupation?.trim() || null, // old accounts have none
    },
    event: { title: event.title, location: event.location, startDate: event.startDate },
  });

  // 5. Status and payment
  if (ticket.status === "cancelled") {
    return { outcome: "cancelled", message: "This ticket has been cancelled.", ticket: summary(null) };
  }
  if (ticket.status === "used") {
    return {
      outcome: "already_used",
      message: "This ticket has already been scanned.",
      ticket: summary(ticket.checkedInAt ?? null),
    };
  }

  const paid = await Payment.exists({ _id: ticket.payment, status: "successful" });
  if (!paid) {
    logger.warn("checkInTicket: ticket has no successful payment", {
      ticketId: String(ticket._id),
    });
    return {
      outcome: "payment_unconfirmed",
      message: "The payment for this ticket is not confirmed.",
      ticket: summary(null),
    };
  }

  // 6. Atomic check-in. The filter (status: "valid") is the lock.
  const checkedInAt = new Date();
  const updated = await Ticket.findOneAndUpdate(
    { _id: ticket._id, event: event._id, status: "valid" },
    { $set: { status: "used", checkedInAt, checkedInBy: creatorId } },
    { new: true },
  ).lean();

  if (!updated) {
    // Lost a race, or the status changed since we read it. Report the truth.
    const current = await Ticket.findById(ticket._id).select("status checkedInAt").lean();
    if (current?.status === "used") {
      return {
        outcome: "already_used",
        message: "This ticket has already been scanned.",
        ticket: summary(current.checkedInAt ?? null),
      };
    }
    if (current?.status === "cancelled") {
      return { outcome: "cancelled", message: "This ticket has been cancelled.", ticket: summary(null) };
    }
    return { outcome: "invalid", message: "Ticket not found. This QR code is not valid." };
  }

  logger.info("checkInTicket: checked in", {
    ticketId: String(ticket._id),
    eventId: String(event._id),
    checkedInBy: String(creatorId),
  });

  return {
    outcome: "checked_in",
    message: "Valid ticket. Welcome in!",
    ticket: summary(updated.checkedInAt ?? checkedInAt),
  };
};
