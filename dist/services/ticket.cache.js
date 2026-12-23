"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.invalidateTicketsForEvent = exports.userTicketsKey = exports.TICKET_CACHE_SECONDS = void 0;
const tickets_model_1 = __importDefault(require("../models/tickets.model"));
const { delCache } = require('./cache.services');
const logger = require('../utils/logger');
exports.TICKET_CACHE_SECONDS = 60;
const userTicketsKey = (userId) => `tickets:user:${userId}`;
exports.userTicketsKey = userTicketsKey;
const invalidateTicketsForEvent = async (eventId) => {
    try {
        const userIds = await tickets_model_1.default.distinct("user", { event: eventId });
        await Promise.all(userIds.map((id) => delCache((0, exports.userTicketsKey)(String(id)))));
        logger.info("Ticket cache invalidation successful");
    }
    catch (error) {
        logger.warn("Ticket cache invalidation failed", { eventId, message: error.message });
    }
};
exports.invalidateTicketsForEvent = invalidateTicketsForEvent;
//# sourceMappingURL=ticket.cache.js.map