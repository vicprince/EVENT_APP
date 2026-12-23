import { Request, Response, NextFunction } from 'express';

const  {createEvent,getAllEvents,getEventById, updateEvent,deleteEvent,searchEvents } = require('../services/event.service')

interface SessionUser {
  _id: { toString(): string };
  role?: string;
}
const currentUser = (req: Request): SessionUser | undefined =>
  req.user as unknown as SessionUser | undefined;


// CREATE EVENT
const createEventController = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const userId = req.user?._id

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

    } catch (error) {
        next(error);
    }
};


// GET ALL EVENTS

const getAllEventsController = async (
    _req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const result = await getAllEvents();

        res.status(200).json({
            success: true,
            source: result.source,
            data: result.data
        });

    } catch (error) {
        next(error)
    }
};




// GET SINGLE EVENT
const getEventByIdController = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const result = await getEventById(req.params.id);

        res.status(200).json({
            success: true,
            source: result.source,
            data: result.data
        });

    } catch (error) {
        next(error);
    }
};


// UPDATE EVENT
const updateEventController = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const userId = req.user?._id;

        if (!userId) {
            res.status(401).json({
                success: false,
                message: 'Authentication required'
            });
            return;
        }

        const event = await updateEvent(
            req.params.id,
            userId,
            req.body
        );

        res.status(200).json({
            success: true,
            message: 'Event updated successfully',
            data: event
        });

    } catch (error) {
        next(error);
    }
};


// DELETE EVENT
const deleteEventController = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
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

    } catch (error) {
        next(error);
    }
};

export const getEventsAdvanced = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { search, status, mine, page, limit } = req.query as Record<string, string | undefined>;
    const user = currentUser(req);

    const result = await searchEvents(
      {
        search,
        status,
        mine: mine === "true",
        page: Number(page) || 1,
        limit: Number(limit) || 9,
      },
      user?._id.toString(),
    );

    res.status(200).json({ success: true, source:result.source, data: result.items, pagination: result.pagination });
  } catch (error) {
    next(error);
  }
};

module.exports = {
    createEventController,
    getAllEventsController,
    getEventByIdController,
    updateEventController,
    deleteEventController,
    getEventsAdvanced
}
