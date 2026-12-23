const session = require("express-session");
const MongoStore = require("connect-mongo").default;

// An idle timeout, not an absolute limit: `rolling` renews the cookie on every response, so
// someone who keeps using the app (a creator scanning tickets at the door, say) stays signed in
// and only an idle session expires.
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
