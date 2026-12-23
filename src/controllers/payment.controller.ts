import { Request, Response, NextFunction} from 'express';

const paymentService = require('../services/payment.service');
const logger = require('../utils/logger');

function publicMessage(error: any, fallback:string): string {
    return error?.status && error.status < 500 ? error.message : fallback;
}

// const payTicketHandler = async (user:any,payload: { eventId?: string} | undefined,callback?:(res:any) => void): Promise<void> => {
//     try {
//         if(!user){
//             return callback?.({ success:false, code: 'UNAUTHENTICATED', message: 'Please log in to buy a ticket'});
//         }
//         const { eventId } = payload || {};
//         if(!eventId){
//             return callback?.({ success:false, code: 'INVALID_REQUEST', message: 'Event is required'});
//         }
//         const result = await paymentService.initiatePayment(user, eventId);
//         logger.info('payTicket: payment initialized', { reference: result.reference, userId: String(user._id)});
//         return callback?.({
//             success: true,
//             messasge: 'Redirecting you to complete payment...',
//             data: {
//                 reference: result.reference,
//                 authorizationUrl: result.authorizationUrl
//             }
//         });
//     } catch (error: any) {
//         logger.error('payTicket error', { message: error.message});
//         return callback?.({
//             success:false,
//             code: error?.status && error.status < 500 ? 'INVALID_PAYMENT': 'SERVER_ERROR',
//             message: publicMessage(error, 'Unable to checkout. Plesase try again')
//         });
        
//     }
// };

const payTicketHandler = async (
  user: any,
  payload: { eventId?: string } | undefined,
  callback?: (res: any) => void
): Promise<void> => {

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

  } catch (error: any) {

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
const verifyPaymentController = async(req: Request, res:Response): Promise<void> => {
    const reference = String(req.query.reference || req.query.trxref || '');
    try {
        const payment = await paymentService.finalizePayment(reference);
        res.redirect(`/payments?payment=${payment.status}&reference=${encodeURIComponent(payment.reference)}`);
    } catch (error:any) {
        logger.error('verifyPayment error',{ reference, message: error.message});
        res.redirect(`/payments?payment=error`);
    }
}

//get all payments
const getMyPaymentsController = async(req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const userId = (req.user as any)?._id;
        if(!userId){
            res.status(401).json({
                success: false,
                message: 'Authentication required'
            });
            return;
        }
        const payments = await paymentService.getUserPayments(String(userId));
        res.status(200).json({
            success:true,
            data: payments.map((p:any) => ({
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
    } catch (error) {
        next(error);
        
    }
};

//creator dashboard: money received per event (creators only, own events only)
const getCreatorSummaryController = async(req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const user = req.user as any;
        if(!user?._id){
            res.status(401).json({
                success: false,
                message: 'Authentication required'
            });
            return;
        }
        if(user.role !== 'creator'){
            res.status(403).json({
                success: false,
                message: 'Only event creators can view ticket sales.'
            });
            return;
        }
        const data = await paymentService.getCreatorSalesSummary(String(user._id));
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

//webhook
const webhookController = async(req: Request, res: Response): Promise<void> => {
    const rawBody = (req as any).rawBody;
    const signature = req.headers['x-paystack-signature'] as string | undefined;

    if(!paymentService.isValidWebhookSignature(rawBody, signature)){
        res.sendStatus(401);
        return;
    }
    //paystack retries on non-200
    res.sendStatus(200);

    try {
        const event = req.body;
        if(event?.event === 'charge.success' && event.data?.reference){
            await paymentService.finalizePayment(event.data.reference);

        }
    } catch (error:any) {
        logger.error('webhook error', {message: error.message})
       
    }
}

module.exports = {
    payTicketHandler,
    verifyPaymentController,
    getMyPaymentsController,
    getCreatorSummaryController,
    webhookController
};

