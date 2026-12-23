"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const { getMyTicketsController, getScannableEventsController, checkInTicketController, } = require("../controllers/ticket.controller");
const { ensureAuth, ensureCreator } = require("../middleware/ensure-auth");
const ticketRouter = (0, express_1.Router)();
ticketRouter.get("/mine", ensureAuth, getMyTicketsController);
ticketRouter.get("/scan/events", ensureAuth, ensureCreator, getScannableEventsController);
ticketRouter.post("/scan/check-in", ensureAuth, ensureCreator, checkInTicketController);
module.exports = { ticketRouter };
//# sourceMappingURL=ticket.route.js.map