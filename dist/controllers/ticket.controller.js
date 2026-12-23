"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkInTicketController = exports.getScannableEventsController = exports.getMyTicketsController = void 0;
const ticket_service_1 = require("../services/ticket.service");
const getMyTicketsController = async (req, res, next) => {
    try {
        const user = req.user;
        if (!user?._id) {
            res.status(401).json({
                success: false,
                message: "Authentication required",
            });
            return;
        }
        if (user.role !== "attendee") {
            res.status(403).json({
                success: false,
                message: "Only attendee accounts hold tickets.",
            });
            return;
        }
        const tickets = await (0, ticket_service_1.getTicketsForUser)(user._id);
        res.status(200).json({ success: true, data: tickets });
    }
    catch (error) {
        next(error);
    }
};
exports.getMyTicketsController = getMyTicketsController;
const getScannableEventsController = async (req, res, next) => {
    try {
        const user = req.user;
        if (!user?._id) {
            res.status(401).json({ success: false, message: "Authentication required" });
            return;
        }
        if (user.role !== "creator") {
            res.status(403).json({ success: false, message: "Only event creators can scan tickets." });
            return;
        }
        const events = await (0, ticket_service_1.getScannableEvents)(user._id);
        res.status(200).json({ success: true, data: events });
    }
    catch (error) {
        next(error);
    }
};
exports.getScannableEventsController = getScannableEventsController;
const OUTCOME_STATUS = {
    checked_in: 200,
    invalid: 404,
    wrong_event: 409,
    already_used: 409,
    cancelled: 409,
    payment_unconfirmed: 409,
    event_not_open: 409,
};
const checkInTicketController = async (req, res, next) => {
    try {
        const user = req.user;
        if (!user?._id) {
            res.status(401).json({ success: false, message: "Authentication required" });
            return;
        }
        if (user.role !== "creator") {
            res.status(403).json({ success: false, message: "Only event creators can scan tickets." });
            return;
        }
        const { eventId, token } = (req.body ?? {});
        const result = await (0, ticket_service_1.checkInTicket)(user._id, eventId, token);
        res.status(OUTCOME_STATUS[result.outcome]).json({
            success: result.outcome === "checked_in",
            ...result,
        });
    }
    catch (error) {
        next(error);
    }
};
exports.checkInTicketController = checkInTicketController;
//# sourceMappingURL=ticket.controller.js.map