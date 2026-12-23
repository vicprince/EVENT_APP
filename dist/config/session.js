"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const session = require("express-session");
const MongoStore = require("connect-mongo").default;
const SESSION_IDLE_MINUTES = 120;
const sessionMiddleware = session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: MongoStore.create({
        mongoUrl: process.env.MONGODB_URI,
    }),
    cookie: {
        maxAge: SESSION_IDLE_MINUTES * 60 * 1000,
        httpOnly: true
    }
});
module.exports = sessionMiddleware;
//# sourceMappingURL=session.js.map