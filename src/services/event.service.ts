import { Types } from "mongoose";
import Event, { IEvent } from "../models/events.model";
import Payment from "../models/payment.model";
import { invalidateTicketsForEvent } from "./ticket.cache";
const eventKeys = require("../utils/cacheKeys");
const {
  getCache,
  invalidateEventLists,
  invalidateEventCache,
  setEventListCache,
} = require("../services/cache.services");

interface EventListResult {
  source: "redis" | "mongo";
  data: any[]
}

interface EventResult {
  source: "redis" | "mongo";
  data: IEvent | null
}

interface EventSearchResult{
  source: "redis" | "mongo";
  items: any[];
  pagination:{
    currentPage: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

// Only these fields can be set from a request body (blocks createdBy etc.)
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
] as const;

//extract only permitted fields
function pickEditable(
  source: Record<string, any> = {},
): Record<string, unknown> {
  const editableFields: Record<string, unknown> = {};

  for (const key of EDITABLE) {
    // Skip fields that were not provided.
    if (source[key] === undefined) {
      continue;
    }

    // If coverImage is empty, set it to null.
    if (key === "coverImage" && !source[key]) {
      editableFields[key] = null;
      continue;
    }

    // Copy the provided value.
    editableFields[key] = source[key];
  }

  return editableFields;
}

function assertDates(start: unknown, end: unknown): void {
  const s = new Date(start as string);
  const e = new Date(end as string);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) {
    throw new AppError("Start and end dates must be valid dates");
  }
  if (s >= e) throw new AppError("Event end date must be after the start date");
}

function assertId(id: string, label: string): void {
  if (!Types.ObjectId.isValid(id)) throw new AppError(`Invalid ${label} ID`);
}

const escapeRegex = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// CREATE
export const createEvent = async (
  body: Record<string, any>,
  userId: string,
) => {
  assertId(userId, "user");
  const data = pickEditable(body);
  assertDates(data.startDate, data.endDate);
  //invalidate cache
  await invalidateEventLists();
  return Event.create({ ...data, createdBy: userId });
};

// READ (all)
export const getAllEvents = async (): Promise<EventListResult> => {
    const cackeKey = eventKeys.all;

    const cacheEvents = await getCache(cackeKey);

    //cache hit
    if (cacheEvents !== null) {
      return{
        source: "redis",
        data: cacheEvents,
      }
    }
    //cache miss
    const events = await Event.find().sort({ createdAt: -1 });
    //save to cache
    await setEventListCache(cackeKey, events, 300);
    return{
      source: "mongo",
      data: events,
    }
};
// export const getAllEvents = async () => Event.find().sort({ createdAt: -1 });

// READ (one)
export const getEventById = async (eventId: string) :Promise<EventResult> => {
  assertId(eventId, "event");
  const cacheKey = eventKeys.byId(eventId)

  //check redis
  const cachedEvent = await getCache(cacheKey)
  //cache hit
  if(cachedEvent !== null){
    return {
      source: "redis",
      data: cachedEvent
    }
  }
  //cache miss
  const event = await Event.findById(eventId);
  // if (!event) throw new AppError("Event not found", 404);
  await setEventListCache(cacheKey, event, 300);
  return {
    source: "mongo",
    data: event
  }
};

// READ (search + filter + pagination)
export interface EventSearch {
  search?: string;
  status?: string;
  mine?: boolean;
  page?: number;
  limit?: number;
}

export const searchEvents = async (q: EventSearch, userId?: string) :Promise<EventSearchResult> => {
  const page = Math.max(1, Math.floor(q.page || 1));
  const limit = Math.min(50, Math.max(1, Math.floor(q.limit || 9)));

  const term = q.search?.trim();

  //generate unique cache key for each search combiation
  const cacheKey = eventKeys.search(
    JSON.stringify({
      term: term?.toLowerCase(),
      status: q.status || "all",
      mine: Boolean(q.mine && userId),
      userId: q.mine && userId ? userId : "all",
      page,
      limit
    })
  )

  //check redis first
  const cacheEvents = await getCache(cacheKey);
  //cache hit
  if(cacheEvents !== null){
    return{
      source: "redis",
      ...cacheEvents
    }
  }
  //cache miss
  const filter: Record<string, unknown> = {};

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

  // 3. Fetch from MongoDB
  const [items, totalItems] = await Promise.all([
    Event.find(filter)
      .sort({ startDate: 1 })
      .skip((page - 1) * limit)
      .limit(limit),

    Event.countDocuments(filter)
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

  // 4. Save result to Redis
  await setEventListCache(cacheKey, result, 300);

  return {
    source: "mongo",
    ...result
  };
}

// UPDATE (owner only)
export const updateEvent = async (
  eventId: string,
  userId: string,
  body: Record<string, any>,
) => {
  assertId(eventId, "event");
  const event = await Event.findOne({ _id: eventId, createdBy: userId });
  if (!event)
    throw new AppError("Event not found or you don't have permission", 404);

  const data = pickEditable(body);
  assertDates(data.startDate ?? event.startDate, data.endDate ?? event.endDate);

  event.set(data);
  await event.save(); // runs schema validators
  //invalidate cache
  await invalidateEventCache(eventId);
  await invalidateTicketsForEvent(eventId);
  return event;
};

// DELETE (owner only, and only while no tickets have been sold)
export const deleteEvent = async (eventId: string, userId: string) => {
  assertId(eventId, "event");

  // Ownership first, so a non-owner learns nothing about another creator's sales.
  const owned = await Event.exists({ _id: eventId, createdBy: userId });
  if (!owned)
    throw new AppError("Event not found or you don't have permission", 404);

  // Deleting an event with paid tickets would leave attendees holding tickets for nothing.
  const hasSales = await Payment.exists({
    event: eventId,
    status: "successful",
  });
  if (hasSales) {
    throw new AppError(
      "This event has sold tickets, so it can't be deleted. Close it to stop new registrations instead.",
      409,
    );
  }

  const event = await Event.findOneAndDelete({
    _id: eventId,
    createdBy: userId,
  });
  if (!event)
    throw new AppError("Event not found or you don't have permission", 404);
  //invalidate cache
  await invalidateEventCache(eventId)
  return event;
};
