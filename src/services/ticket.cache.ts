import  {Types}  from "mongoose";
import Ticket from "../models/tickets.model";

const {delCache} = require('./cache.services');
const logger = require('../utils/logger');

export const TICKET_CACHE_SECONDS = 60 //1 minute

export const userTicketsKey = (userId: Types.ObjectId | string) :string => `tickets:user:${userId}`;

//invalidate when an event is edited
export const invalidateTicketsForEvent = async (eventId: string): Promise<void> => {
    try {
        const userIds = await Ticket.distinct("user", {event: eventId});
        await Promise.all(userIds.map((id) => delCache(userTicketsKey(String(id)))));
        logger.info("Ticket cache invalidation successful");
    } catch (error: any) {
        logger.warn("Ticket cache invalidation failed", { eventId, message: error.message})
    }
}