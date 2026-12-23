import { Request, Response, NextFunction } from "express";
import {
  checkInTicket,
  CheckInOutcome,
  getScannableEvents,
  getTicketsForUser,
} from "../services/ticket.service";


// GET /ticket/mine: the signed-in attendee's own tickets.
// The role check lives here on the server; hiding the page from creators is only cosmetic.
export const getMyTicketsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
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


    const tickets = await getTicketsForUser(user._id);
    res.status(200).json({ success: true, data: tickets });
  } catch (error) {
    next(error);
  }
};

// GET /ticket/scan/events: the signed-in creator's own events, for the Scan Events picker.
export const getScannableEventsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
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

    const events = await getScannableEvents(user._id);
    res.status(200).json({ success: true, data: events });
  } catch (error) {
    next(error);
  }
};

// Every scan outcome is an expected result, not a server fault, so each maps to a 2xx/4xx.
const OUTCOME_STATUS: Record<CheckInOutcome, number> = {
  checked_in: 200,
  invalid: 404,
  wrong_event: 409,
  already_used: 409,
  cancelled: 409,
  payment_unconfirmed: 409,
  event_not_open: 409,
};

// POST /ticket/scan/check-in  { eventId, token }
// The creator id comes from the session. Ownership of eventId is verified in the service.
export const checkInTicketController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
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

    const { eventId, token } = (req.body ?? {}) as { eventId?: unknown; token?: unknown };
    const result = await checkInTicket(user._id, eventId, token);

    res.status(OUTCOME_STATUS[result.outcome]).json({
      success: result.outcome === "checked_in",
      ...result,
    });
  } catch (error) {
    next(error);
  }
};