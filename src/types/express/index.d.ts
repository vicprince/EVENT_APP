import 'express';

declare global {
    namespace Express {
        interface User {
            _id: import('mongoose').Types.ObjectId;
            email: string;
            role: 'creator' | 'attendee';
        }
    }
}