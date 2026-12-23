"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const { createEventController, getAllEventsController, getEventByIdController, updateEventController, deleteEventController, getEventsAdvanced } = require('../controllers/event.controller');
const { ensureAuth } = require('../middleware/ensure-auth');
const eventRouter = (0, express_1.Router)();
eventRouter.post('/', ensureAuth, createEventController);
eventRouter.get('/', getAllEventsController);
eventRouter.get('/search', getEventsAdvanced);
eventRouter.get('/:id', getEventByIdController);
eventRouter.patch('/:id', ensureAuth, updateEventController);
eventRouter.delete('/:id', ensureAuth, deleteEventController);
module.exports = { eventRouter };
//# sourceMappingURL=events.route.js.map