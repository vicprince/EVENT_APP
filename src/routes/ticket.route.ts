import { Router } from "express";

const {
  getMyTicketsController,
  getScannableEventsController,
  checkInTicketController,
} = require("../controllers/ticket.controller");
const { ensureAuth, ensureCreator } = require("../middleware/ensure-auth");

const ticketRouter = Router();

// Attendee
ticketRouter.get("/mine", ensureAuth, getMyTicketsController);

// Creator (Scan Events)
ticketRouter.get("/scan/events", ensureAuth, ensureCreator, getScannableEventsController);
ticketRouter.post("/scan/check-in", ensureAuth, ensureCreator, checkInTicketController);

module.exports = { ticketRouter };