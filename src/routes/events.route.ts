import { Router } from 'express';

const {
    createEventController,
    getAllEventsController,
    getEventByIdController,
    updateEventController,
    deleteEventController,
    getEventsAdvanced
} = require('../controllers/event.controller')

const  { ensureAuth }  = require('../middleware/ensure-auth')

const eventRouter = Router();

eventRouter.post('/', ensureAuth, createEventController);


eventRouter.get('/', getAllEventsController);

eventRouter.get('/search', getEventsAdvanced)

eventRouter.get('/:id', getEventByIdController);

eventRouter.patch('/:id', ensureAuth, updateEventController);

eventRouter.delete('/:id', ensureAuth, deleteEventController);

module.exports = { eventRouter}


