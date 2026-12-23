import {rateLimit, type RateLimitRequestHandler} from "express-rate-limit";
import { Request, Response, NextFunction} from "express";

const logger = require("../utils/logger");

export const loginRateLimiter: RateLimitRequestHandler = rateLimit({
    windowMs: 5 * 60 * 1000, //5 minutes
    limit: 5,
    skipSuccessfulRequests:true,

    standardHeaders: "draft-8",
    legacyHeaders: false,

    handler: (req:Request,res:Response, _next: NextFunction) :void => {
        logger.warn("Login rate limit exceeded", {
            username: req.body?.username,
            ip: req.ip,
            userAgent: req.get("user-agent"),
            method: req.method,
            path: req.originalUrl,
            timestamp: new Date().toISOString
        });
        res.status(429).json({
            success: false,
            code: "TOO_MANY_LOGIN_ATTEMPTS",
            message: "Too many login attempts. Please try again in 5 minutes."
        })
    }
});