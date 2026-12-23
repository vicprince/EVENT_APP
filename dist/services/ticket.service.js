"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkInTicket = exports.getScannableEvents = exports.getTicketsForUser = exports.issueTicketForPayment = void 0;
const mongoose_1 = require("mongoose");
const events_model_1 = __importDefault(require("../models/events.model"));
const payment_model_1 = __importDefault(require("../models/payment.model"));
const tickets_model_1 = __importDefault(require("../models/tickets.model"));
const event_service_1 = require("./event.service");
const qr_service_1 = require("./qr.service");
const ticket_cache_1 = require("./ticket.cache");
const { getCache, setCache } = require("./cache.services");
const logger = require("../utils/logger");
const MAX_ISSUE_ATTEMPTS = 5;
const duplicateKeyField = (error) => {
    if (typeof error !== "object" || error === null)
        return null;
    const { code, keyPattern } = error;
    if (code !== 11000)
        return null;
    return Object.keys(keyPattern ?? {})[0] ?? "unknown";
};
const issueTicketForPayment = async (paymentId) => {
    if (!mongoose_1.Types.ObjectId.isValid(paymentId))
        throw new event_service_1.AppError("Invalid payment ID");
    const existing = await tickets_model_1.default.findOne({ payment: paymentId });
    if (existing)
        return { ticket: existing, created: false };
    const payment = await payment_model_1.default.findById(paymentId);
    if (!payment)
        throw new event_service_1.AppError("Payment not found", 404);
    if (payment.status !== "successful") {
        throw new event_service_1.AppError("Tickets are only issued for successful payments", 409);
    }
    const eventExists = await events_model_1.default.exists({ _id: payment.event });
    if (!eventExists) {
        throw new event_service_1.AppError("The event for this payment no longer exists", 409);
    }
    for (let attempt = 1; attempt <= MAX_ISSUE_ATTEMPTS; attempt++) {
        try {
            const ticket = await tickets_model_1.default.create({
                user: payment.user,
                event: payment.event,
                payment: payment._id,
                ticketNumber: (0, qr_service_1.generateTicketNumber)(),
                token: (0, qr_service_1.generateTicketToken)(),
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
        }
        catch (error) {
            const field = duplicateKeyField(error);
            if (field === null)
                throw error;
            if (field === "payment") {
                const winner = await tickets_model_1.default.findOne({ payment: payment._id });
                if (winner)
                    return { ticket: winner, created: false };
            }
        }
    }
    throw new Error("Unable to generate a unique ticket after several attempts");
};
exports.issueTicketForPayment = issueTicketForPayment;
const loadTicketDetails = async (userId) => {
    const tickets = await tickets_model_1.default.find({ user: userId })
        .populate("event", "title description location startDate endDate price")
        .populate("user", "username email fullName occupation")
        .populate("payment", "amount currency")
        .lean();
    const details = {};
    for (const ticket of tickets) {
        const { event, user, payment } = ticket;
        details[String(ticket._id)] = {
            _id: String(ticket._id),
            ticketNumber: ticket.ticketNumber,
            issuedAt: ticket.issuedAt,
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
const getTicketsForUser = async (userId) => {
    if (!mongoose_1.Types.ObjectId.isValid(userId))
        throw new event_service_1.AppError("Invalid user ID");
    const live = await tickets_model_1.default.find({ user: userId })
        .select("status checkedInAt +token")
        .sort({ createdAt: -1 })
        .lean();
    if (live.length === 0)
        return [];
    const key = (0, ticket_cache_1.userTicketsKey)(userId);
    let details = (await getCache(key)) ?? {};
    if (!live.every((t) => details[String(t._id)])) {
        details = await loadTicketDetails(userId);
        await setCache(key, details, ticket_cache_1.TICKET_CACHE_SECONDS);
    }
    return Promise.all(live
        .filter((t) => details[String(t._id)])
        .map(async (ticket) => {
        let qrCode = null;
        if (ticket.status === "valid") {
            try {
                qrCode = await (0, qr_service_1.generateQrDataUrl)(ticket.token);
            }
            catch (error) {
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
    }));
};
exports.getTicketsForUser = getTicketsForUser;
const CHECK_IN_OPENS_BEFORE_MS = 6 * 60 * 60 * 1000;
const checkInWindow = (event, now = new Date()) => {
    if (now.getTime() > event.endDate.getTime())
        return "ended";
    if (now.getTime() < event.startDate.getTime() - CHECK_IN_OPENS_BEFORE_MS)
        return "not_yet";
    return "open";
};
const getScannableEvents = async (creatorId) => {
    if (!mongoose_1.Types.ObjectId.isValid(creatorId))
        throw new event_service_1.AppError("Invalid user ID");
    const events = await events_model_1.default.find({ createdBy: creatorId })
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
exports.getScannableEvents = getScannableEvents;
const checkInTicket = async (creatorId, eventId, token) => {
    if (!mongoose_1.Types.ObjectId.isValid(creatorId))
        throw new event_service_1.AppError("Invalid user ID");
    if (typeof eventId !== "string" || !mongoose_1.Types.ObjectId.isValid(eventId)) {
        throw new event_service_1.AppError("Invalid event ID");
    }
    const event = await events_model_1.default.findOne({ _id: eventId, createdBy: creatorId })
        .select("title location startDate endDate")
        .lean();
    if (!event)
        throw new event_service_1.AppError("Event not found or you don't have permission", 404);
    const window = checkInWindow(event);
    if (window !== "open") {
        return {
            outcome: "event_not_open",
            message: window === "ended"
                ? "This event has ended, so check-in is closed."
                : "Check-in for this event hasn't opened yet.",
        };
    }
    if (!(0, qr_service_1.isWellFormedToken)(token)) {
        return { outcome: "invalid", message: "This QR code is not a valid ticket." };
    }
    const ticket = await tickets_model_1.default.findOne({ token })
        .populate("user", "username email fullName occupation")
        .lean();
    if (!ticket) {
        logger.warn("checkInTicket: unknown token", { creatorId: String(creatorId), eventId });
        return { outcome: "invalid", message: "Ticket not found. This QR code is not valid." };
    }
    if (String(ticket.event) !== String(event._id)) {
        logger.warn("checkInTicket: ticket scanned at the wrong event", {
            creatorId: String(creatorId),
            ticketId: String(ticket._id),
            scannedAtEventId: eventId,
        });
        return { outcome: "wrong_event", message: "This ticket is for a different event." };
    }
    const summary = (checkedInAt) => ({
        ticketNumber: ticket.ticketNumber,
        checkedInAt,
        attendee: {
            name: ticket.user?.fullName?.trim() || ticket.user?.username || "Attendee",
            occupation: ticket.user?.occupation?.trim() || null,
        },
        event: { title: event.title, location: event.location, startDate: event.startDate },
    });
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
    const paid = await payment_model_1.default.exists({ _id: ticket.payment, status: "successful" });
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
    const checkedInAt = new Date();
    const updated = await tickets_model_1.default.findOneAndUpdate({ _id: ticket._id, event: event._id, status: "valid" }, { $set: { status: "used", checkedInAt, checkedInBy: creatorId } }, { new: true }).lean();
    if (!updated) {
        const current = await tickets_model_1.default.findById(ticket._id).select("status checkedInAt").lean();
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
exports.checkInTicket = checkInTicket;
//# sourceMappingURL=ticket.service.js.map