"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv").config();
const express = require('express');
const passport = require('passport');
const path = require("path");
const logger = require('./utils/logger');
const userModel = require('./models/users.model');
const { userRouter } = require('./routes/user.route');
const { eventRouter } = require('./routes/events.route');
const { paymentRouter } = require('./routes/payment.route');
const { ticketRouter } = require('./routes/ticket.route');
const sessionMiddleware = require('./config/session');
const app = express();
app.use(express.static(path.join(__dirname, "..", "public")));
app.use("/vendor/html5-qrcode", express.static(path.join(__dirname, "../node_modules/html5-qrcode")));
app.use("/vendor/html-to-image", express.static(path.join(__dirname, "..", "node_modules", "html-to-image", "dist")));
app.use(sessionMiddleware);
app.use(express.json({
    verify: (req, _res, buf) => { req.rawBody = buf; }
}));
app.use(express.urlencoded({ extended: true }));
app.use(passport.initialize());
app.use(passport.session());
passport.use(userModel.createStrategy());
passport.serializeUser(userModel.serializeUser());
passport.deserializeUser(userModel.deserializeUser());
app.set("views", path.join(__dirname, "..", "views"));
app.set("view engine", "ejs");
app.use('/auth', userRouter);
app.use('/event', eventRouter);
app.use('/payment', paymentRouter);
app.use('/ticket', ticketRouter);
app.use('/', require('./routes/pages.route').pagesRouter);
app.use((err, _req, res, _next) => {
    const status = err.status || (err.name === 'ValidationError' || err.name === 'CastError' ? 400 : 500);
    if (status >= 500)
        logger.error(err);
    res.status(status).json({
        success: false,
        message: status >= 500 ? 'Internal server error' : err.message
    });
});
module.exports = app;
//# sourceMappingURL=app.js.map