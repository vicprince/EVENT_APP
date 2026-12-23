import { Router } from "express";

const {verifyPaymentController,getMyPaymentsController,getCreatorSummaryController,webhookController} = require('../controllers/payment.controller')

const { ensureAuth} = require('../middleware/ensure-auth');

const paymentRouter = Router();

paymentRouter.get('/verify', verifyPaymentController);
paymentRouter.get('/history', ensureAuth, getMyPaymentsController);
paymentRouter.get('/creator-summary', ensureAuth, getCreatorSummaryController);
paymentRouter.post('/webhook', webhookController);

module.exports = { paymentRouter }

