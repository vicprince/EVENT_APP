"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loginRateLimiter = void 0;
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const logger = require("../utils/logger");
exports.loginRateLimiter = (0, express_rate_limit_1.default)({
    windowMs: 5 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res, _next) => {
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
        });
    }
});
//# sourceMappingURL=auth-rate-limit.js.map