"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteEvent = exports.updateEvent = exports.searchEvents = exports.getEventById = exports.getAllEvents = exports.createEvent = exports.AppError = void 0;
const mongoose_1 = require("mongoose");
const events_model_1 = __importDefault(require("../models/events.model"));
const payment_model_1 = __importDefault(require("../models/payment.model"));
const ticket_cache_1 = require("./ticket.cache");
const eventKeys = require("../utils/cacheKeys");
const { getCache, invalidateEventLists, invalidateEventCache, setEventListCache, } = require("../services/cache.services");
class AppError extends Error {
    status;
    constructor(message, status = 400) {
        super(message);
        this.name = "AppError";
        this.status = status;
    }
}
exports.AppError = AppError;
const EDITABLE = [
    "title",
    "description",
    "location",
    "startDate",
    "endDate",
    "price",
    "capacity",
    "coverImage",
    "status",
];
function pickEditable(source = {}) {
    const editableFields = {};
    for (const key of EDITABLE) {
        if (source[key] === undefined) {
            continue;
        }
        if (key === "coverImage" && !source[key]) {
            editableFields[key] = null;
            continue;
        }
        editableFields[key] = source[key];
    }
    return editableFields;
}
function assertDates(start, end) {
    const s = new Date(start);
    const e = new Date(end);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) {
        throw new AppError("Start and end dates must be valid dates");
    }
    if (s >= e)
        throw new AppError("Event end date must be after the start date");
}
function assertId(id, label) {
    if (!mongoose_1.Types.ObjectId.isValid(id))
        throw new AppError(`Invalid ${label} ID`);
}
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const createEvent = async (body, userId) => {
    assertId(userId, "user");
    const data = pickEditable(body);
    assertDates(data.startDate, data.endDate);
    await invalidateEventLists();
    return events_model_1.default.create({ ...data, createdBy: userId });
};
exports.createEvent = createEvent;
const getAllEvents = async () => {
    const cackeKey = eventKeys.all;
    const cacheEvents = await getCache(cackeKey);
    if (cacheEvents !== null) {
        return {
            source: "redis",
            data: cacheEvents,
        };
    }
    const events = await events_model_1.default.find().sort({ createdAt: -1 });
    await setEventListCache(cackeKey, events, 300);
    return {
        source: "mongo",
        data: events,
    };
};
exports.getAllEvents = getAllEvents;
const getEventById = async (eventId) => {
    assertId(eventId, "event");
    const cacheKey = eventKeys.byId(eventId);
    const cachedEvent = await getCache(cacheKey);
    if (cachedEvent !== null) {
        return {
            source: "redis",
            data: cachedEvent
        };
    }
    const event = await events_model_1.default.findById(eventId);
    await setEventListCache(cacheKey, event, 300);
    return {
        source: "mongo",
        data: event
    };
};
exports.getEventById = getEventById;
const searchEvents = async (q, userId) => {
    const page = Math.max(1, Math.floor(q.page || 1));
    const limit = Math.min(50, Math.max(1, Math.floor(q.limit || 9)));
    const term = q.search?.trim();
    const cacheKey = eventKeys.search(JSON.stringify({
        term: term?.toLowerCase(),
        status: q.status || "all",
        mine: Boolean(q.mine && userId),
        userId: q.mine && userId ? userId : "all",
        page,
        limit
    }));
    const cacheEvents = await getCache(cacheKey);
    if (cacheEvents !== null) {
        return {
            source: "redis",
            ...cacheEvents
        };
    }
    const filter = {};
    if (term) {
        const rx = new RegExp(escapeRegex(term), "i");
        filter.$or = [
            { title: rx },
            { location: rx },
            { description: rx }
        ];
    }
    if (q.status === "open" || q.status === "closed") {
        filter.status = q.status;
    }
    if (q.mine && userId) {
        filter.createdBy = userId;
    }
    const [items, totalItems] = await Promise.all([
        events_model_1.default.find(filter)
            .sort({ startDate: 1 })
            .skip((page - 1) * limit)
            .limit(limit),
        events_model_1.default.countDocuments(filter)
    ]);
    const result = {
        items,
        pagination: {
            currentPage: page,
            pageSize: limit,
            totalItems,
            totalPages: Math.max(1, Math.ceil(totalItems / limit))
        }
    };
    await setEventListCache(cacheKey, result, 300);
    return {
        source: "mongo",
        ...result
    };
};
exports.searchEvents = searchEvents;
const updateEvent = async (eventId, userId, body) => {
    assertId(eventId, "event");
    const event = await events_model_1.default.findOne({ _id: eventId, createdBy: userId });
    if (!event)
        throw new AppError("Event not found or you don't have permission", 404);
    const data = pickEditable(body);
    assertDates(data.startDate ?? event.startDate, data.endDate ?? event.endDate);
    event.set(data);
    await event.save();
    await invalidateEventCache(eventId);
    await (0, ticket_cache_1.invalidateTicketsForEvent)(eventId);
    return event;
};
exports.updateEvent = updateEvent;
const deleteEvent = async (eventId, userId) => {
    assertId(eventId, "event");
    const owned = await events_model_1.default.exists({ _id: eventId, createdBy: userId });
    if (!owned)
        throw new AppError("Event not found or you don't have permission", 404);
    const hasSales = await payment_model_1.default.exists({
        event: eventId,
        status: "successful",
    });
    if (hasSales) {
        throw new AppError("This event has sold tickets, so it can't be deleted. Close it to stop new registrations instead.", 409);
    }
    const event = await events_model_1.default.findOneAndDelete({
        _id: eventId,
        createdBy: userId,
    });
    if (!event)
        throw new AppError("Event not found or you don't have permission", 404);
    await invalidateEventCache(eventId);
    return event;
};
exports.deleteEvent = deleteEvent;
//# sourceMappingURL=event.service.js.map