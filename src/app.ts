require("dotenv").config();

import type { Express, NextFunction, Request, Response} from 'express'
const express = require('express');
const passport = require('passport');
const path = require("path");
const logger = require('./utils/logger')

const userModel = require('./models/users.model')
const {userRouter} = require('./routes/user.route')
const { eventRouter} = require('./routes/events.route')
const  {paymentRouter}  = require('./routes/payment.route')
const { ticketRouter } = require('./routes/ticket.route')
const sessionMiddleware = require('./config/session')

const app: Express = express();
app.use(express.static(path.join(__dirname,"..", "public")));

// app.use(express.static(path.join(__dirname, '..', "node_modules/html5-qrcode")))

// app.use("/vendor/html5-qrcode", express.static(path.join(__dirname, "../")));
app.use("/vendor/html5-qrcode", express.static(path.join(__dirname, "../node_modules/html5-qrcode")));

// Browser build of html-to-image (turns the ticket on screen into a PNG). Only its dist
// folder is exposed, and it is served from node_modules so it always matches the installed version.
app.use(
    "/vendor/html-to-image",
    express.static(path.join(__dirname, "..", "node_modules", "html-to-image", "dist"))
);

app.use(sessionMiddleware);

app.use(express.json({
    verify:(req:any, _res: Response, buf: Buffer) => { req.rawBody = buf}
}));
app.use(express.urlencoded({ extended: true }));
app.use(passport.initialize());

app.use(passport.session());

//passport strategy
passport.use(userModel.createStrategy());
passport.serializeUser(userModel.serializeUser());
passport.deserializeUser(userModel.deserializeUser());


app.set("views", path.join(__dirname, "..", "views"));
app.set("view engine", "ejs");



// //user 
app.use('/auth', userRouter);

// //event
app.use('/event', eventRouter);

// //payment
app.use('/payment', paymentRouter);

// //ticket
app.use('/ticket', ticketRouter);

// app.get('/', (req: Request,res: Response<{message: string}>): void => {
//     res.json({
//         message: 'server is live'
//     })
// })
app.use('/', require('./routes/pages.route').pagesRouter);

app.use((err:any, _req:Request, res:Response, _next: NextFunction): void => {
  const status = err.status || (err.name === 'ValidationError' || err.name === 'CastError' ? 400 :500);
  if(status >= 500) logger.error(err)
  res.status(status).json({
    success:false,
    message: status >= 500 ? 'Internal server error' : err.message
  });
})

module.exports = app



