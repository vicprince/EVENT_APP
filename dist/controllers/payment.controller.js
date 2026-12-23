"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const paymentService = require('../services/payment.service');
const logger = require('../utils/logger');
function publicMessage(error, fallback) {
    return error?.status && error.status < 500 ? error.message : fallback;
}
const payTicketHandler = async (user, payload, callback) => {
    try {
        console.log("========== PAYMENT DEBUG ==========");
        console.log("1. User:", user);
        console.log("2. Event ID:", payload?.eventId);
        if (!user) {
            console.log("ERROR: User is not authenticated");
            return callback?.({
                success: false,
                code: "UNAUTHENTICATED",
                message: "Please log in to buy a ticket"
            });
        }
        const { eventId } = payload || {};
        if (!eventId) {
            console.log("ERROR: Event ID is missing");
            return callback?.({
                success: false,
                code: "INVALID_REQUEST",
                message: "Event is required"
            });
        }
        console.log("3. Calling paymentService.initiatePayment...");
        const result = await paymentService.initiatePayment(user, eventId);
        console.log("4. Payment result:", result);
        logger.info("payTicket: payment initialized", {
            reference: result.reference,
            userId: String(user._id)
        });
        return callback?.({
            success: true,
            message: "Redirecting you to complete payment...",
            data: {
                reference: result.reference,
                authorizationUrl: result.authorizationUrl
            }
        });
    }
    catch (error) {
        console.error("========== PAYMENT ERROR ==========");
        console.error("Error message:", error.message);
        console.error("Error stack:", error.stack);
        console.error("===================================");
        logger.error("payTicket error", {
            message: error.message,
            stack: error.stack
        });
        return callback?.({
            success: false,
            status: error?.status && error.status < 500 ? error.status : 500,
            code: error?.status === 403
                ? "FORBIDDEN"
                : error?.status && error.status < 500
                    ? "INVALID_PAYMENT"
                    : "SERVER_ERROR",
            message: publicMessage(error, "Unable to checkout. Please try again")
        });
    }
};
const verifyPaymentController = async (req, res) => {
    const reference = String(req.query.reference || req.query.trxref || '');
    try {
        const payment = await paymentService.finalizePayment(reference);
        res.redirect(`/payments?payment=${payment.status}&reference=${encodeURIComponent(payment.reference)}`);
    }
    catch (error) {
        logger.error('verifyPayment error', { reference, message: error.message });
        res.redirect(`/payments?payment=error`);
    }
};
const getMyPaymentsController = async (req, res, next) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            res.status(401).json({
                success: false,
                message: 'Authentication required'
            });
            return;
        }
        const payments = await paymentService.getUserPayments(String(userId));
        res.status(200).json({
            success: true,
            data: payments.map((p) => ({
                _id: p._id,
                email: p.email,
                eventName: p.event?.title || p.eventTitle,
                reference: p.reference,
                amount: p.amount,
                currency: p.currency,
                status: p.status,
                paidAt: p.status === 'successful' ? p.paidAt : null,
                createdAt: p.createdAt
            }))
        });
    }
    catch (error) {
        next(error);
    }
};
const getCreatorSummaryController = async (req, res, next) => {
    try {
        const user = req.user;
        if (!user?._id) {
            res.status(401).json({
                success: false,
                message: 'Authentication required'
            });
            return;
        }
        if (user.role !== 'creator') {
            res.status(403).json({
                success: false,
                message: 'Only event creators can view ticket sales.'
            });
            return;
        }
        const data = await paymentService.getCreatorSalesSummary(String(user._id));
        res.status(200).json({ success: true, data });
    }
    catch (error) {
        next(error);
    }
};
const webhookController = async (req, res) => {
    const rawBody = req.rawBody;
    const signature = req.headers['x-paystack-signature'];
    if (!paymentService.isValidWebhookSignature(rawBody, signature)) {
        res.sendStatus(401);
        return;
    }
    res.sendStatus(200);
    try {
        const event = req.body;
        if (event?.event === 'charge.success' && event.data?.reference) {
            await paymentService.finalizePayment(event.data.reference);
        }
    }
    catch (error) {
        logger.error('webhook error', { message: error.message });
    }
};
module.exports = {
    payTicketHandler,
    verifyPaymentController,
    getMyPaymentsController,
    getCreatorSummaryController,
    webhookController
};
//# sourceMappingURL=payment.controller.js.map