"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const crypto = require("crypto");
const mongoose_1 = require("mongoose");
const events_model_1 = __importDefault(require("../models/events.model"));
const payment_model_1 = __importDefault(require("../models/payment.model"));
const tickets_model_1 = __importDefault(require("../models/tickets.model"));
const ticket_service_1 = require("./ticket.service");
const paystackService = require("./paystack.service");
const logger = require("../utils/logger");
const CURRENCY = "NGN";
function fail(message, status = 400) {
    const err = new Error(message);
    err.status = status;
    return err;
}
function newReference() {
    return `EVT-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
}
const initiatePayment = async (user, eventId) => {
    if (!user?._id || !user.email)
        throw fail("Authentication required", 401);
    if (user.role !== "attendee") {
        throw fail("Only attendee accounts can buy tickets", 403);
    }
    if (!eventId || !mongoose_1.Types.ObjectId.isValid(eventId))
        throw fail("Invalid event ID");
    const event = await events_model_1.default.findById(eventId);
    if (!event)
        throw fail("Event not found", 404);
    if (event.status !== "open")
        throw fail("This event is closed for registration");
    if (new Date(event.endDate) <= new Date())
        throw fail("This event has already ended");
    const price = Number(event.price);
    if (!Number.isFinite(price) || price <= 0) {
        throw fail("This event is free, so there is nothing to pay for");
    }
    const alreadyPaid = await payment_model_1.default.exists({
        user: user._id,
        event: event._id,
        status: "successful",
    });
    if (alreadyPaid)
        throw fail("You already have a ticket for this event");
    if (event.capacity) {
        const sold = await payment_model_1.default.countDocuments({
            event: event._id,
            status: "successful",
        });
        if (sold >= event.capacity)
            throw fail("This event is sold out");
    }
    const reference = newReference();
    const payment = await payment_model_1.default.create({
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
    }
    catch (error) {
        payment.status = "failed";
        await payment.save();
        logger.error("initiatePayment: Paystack initialization failed", {
            reference,
            message: error.message,
        });
        throw fail("Unable to start payment. Please try again.", 502);
    }
};
const ensureTicket = async (payment) => {
    if (!payment || payment.status !== "successful")
        return;
    try {
        await (0, ticket_service_1.issueTicketForPayment)(payment._id);
    }
    catch (error) {
        logger.error("finalizePayment: ticket issuance failed", {
            reference: payment.reference,
            message: error.message,
        });
    }
};
const finalizePayment = async (reference) => {
    if (!reference || typeof reference !== "string")
        throw fail("Missing payment reference");
    const payment = await payment_model_1.default.findOne({ reference });
    if (!payment)
        throw fail("Payment not found", 404);
    if (payment.status === "successful") {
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
            return ((await payment_model_1.default.findOneAndUpdate({ reference, status: { $ne: "successful" } }, {
                $set: {
                    status: "failed",
                    gatewayResponse: "Amount or currency mismatch",
                },
            }, { new: true })) ?? (await payment_model_1.default.findOne({ reference })));
        }
        const updated = await payment_model_1.default.findOneAndUpdate({ reference, status: { $ne: "successful" } }, {
            $set: {
                status: "successful",
                paidAt: data.paid_at ? new Date(data.paid_at) : new Date(),
                gatewayResponse: data.gateway_response ?? null,
            },
        }, { new: true });
        const settled = updated ?? (await payment_model_1.default.findOne({ reference }));
        await ensureTicket(settled);
        return settled;
    }
    let status = "pending";
    if (data.status === "failed" ||
        data.status === "reversed" ||
        data.status === "abandoned") {
        status = "failed";
    }
    return ((await payment_model_1.default.findOneAndUpdate({ reference, status: { $ne: "successful" } }, { $set: { status, gatewayResponse: data.gateway_response ?? null } }, { new: true })) ?? (await payment_model_1.default.findOne({ reference })));
};
const getUserPayments = async (userId) => {
    if (!mongoose_1.Types.ObjectId.isValid(userId))
        throw fail("Invalid user ID");
    return await payment_model_1.default.find({ user: userId })
        .populate("event", "title")
        .sort({ createdAt: -1 });
};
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
function eventOwnerField() {
    const field = OWNER_FIELD_CANDIDATES.find((f) => events_model_1.default.schema.path(f));
    if (!field) {
        throw new Error("Event model has no creator field. Expected one of: " +
            OWNER_FIELD_CANDIDATES.join(", "));
    }
    return field;
}
const getCreatorSalesSummary = async (creatorId) => {
    if (!mongoose_1.Types.ObjectId.isValid(creatorId))
        throw fail("Invalid user ID");
    const events = await events_model_1.default.find({ [eventOwnerField()]: creatorId })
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
    const [sales, scans] = await Promise.all([
        payment_model_1.default.aggregate([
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
        tickets_model_1.default.aggregate([
            { $match: { event: { $in: eventIds }, status: "used" } },
            { $group: { _id: "$event", ticketsScanned: { $sum: 1 } } },
        ]),
    ]);
    const byEvent = new Map(sales.map((s) => [String(s._id), s]));
    const scannedByEvent = new Map(scans.map((s) => [String(s._id), s.ticketsScanned]));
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
            totalAmount: s?.totalAmount ?? 0,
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
const isValidWebhookSignature = (rawBody, signature) => {
    if (!rawBody || !signature || !process.env.PAYSTACK_SECRET_KEY)
        return false;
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
//# sourceMappingURL=payment.service.js.map