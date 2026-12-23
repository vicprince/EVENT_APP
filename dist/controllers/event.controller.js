"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getEventsAdvanced = void 0;
const { createEvent, getAllEvents, getEventById, updateEvent, deleteEvent, searchEvents } = require('../services/event.service');
const currentUser = (req) => req.user;
const createEventController = async (req, res, next) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            res.status(401).json({
                success: false,
                message: 'Authentication required'
            });
            return;
        }
        const event = await createEvent(req.body, userId);
        res.status(201).json({
            success: true,
            message: 'Event created successfully',
            data: event
        });
    }
    catch (error) {
        next(error);
    }
};
const getAllEventsController = async (_req, res, next) => {
    try {
        const result = await getAllEvents();
        res.status(200).json({
            success: true,
            source: result.source,
            data: result.data
        });
    }
    catch (error) {
        next(error);
    }
};
const getEventByIdController = async (req, res, next) => {
    try {
        const result = await getEventById(req.params.id);
        res.status(200).json({
            success: true,
            source: result.source,
            data: result.data
        });
    }
    catch (error) {
        next(error);
    }
};
const updateEventController = async (req, res, next) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            res.status(401).json({
                success: false,
                message: 'Authentication required'
            });
            return;
        }
        const event = await updateEvent(req.params.id, userId, req.body);
        res.status(200).json({
            success: true,
            message: 'Event updated successfully',
            data: event
        });
    }
    catch (error) {
        next(error);
    }
};
const deleteEventController = async (req, res, next) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            res.status(401).json({
                success: false,
                message: 'Authentication required'
            });
            return;
        }
        await deleteEvent(req.params.id, userId);
        res.status(200).json({
            success: true,
            message: 'Event deleted successfully'
        });
    }
    catch (error) {
        next(error);
    }
};
const getEventsAdvanced = async (req, res, next) => {
    try {
        const { search, status, mine, page, limit } = req.query;
        const user = currentUser(req);
        const result = await searchEvents({
            search,
            status,
            mine: mine === "true",
            page: Number(page) || 1,
            limit: Number(limit) || 9,
        }, user?._id.toString());
        res.status(200).json({ success: true, source: result.source, data: result.items, pagination: result.pagination });
    }
    catch (error) {
        next(error);
    }
};
exports.getEventsAdvanced = getEventsAdvanced;
module.exports = {
    createEventController,
    getAllEventsController,
    getEventByIdController,
    updateEventController,
    deleteEventController,
    getEventsAdvanced: exports.getEventsAdvanced
};
//# sourceMappingURL=event.controller.js.map